// Database tests using Node's built-in test runner (no extra dependencies).
// Every test gets a fresh in-memory database, so tests never touch data/concert.db.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { createDatabase } from '../src/database/init.js';
import { seedDatabase } from '../src/database/seed.js';
import { createUserRepository } from '../src/database/repositories/user.repository.js';
import { createBookingRepository } from '../src/database/repositories/booking.repository.js';
import { createSeatRepository } from '../src/database/repositories/seat.repository.js';
import { SeatUnavailableError, SeatNotFoundError, InvalidStatusChangeError } from '../src/database/errors.js';
import { hashPassword, verifyPassword } from '../src/utils/password.js';

let db;
beforeEach(() => {
  db = createDatabase(':memory:');
});

// ---- small helpers ----
const addUser = (email = 'a@example.com') =>
  db.prepare('INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)').run('Test User', email, 'x').lastInsertRowid;

const addConcert = (title = 'Show') =>
  db.prepare(`INSERT INTO concerts (artist_name, concert_title, venue, city, concert_date, concert_time)
              VALUES ('Artist', ?, 'Venue', 'City', '2027-05-01', '19:00')`).run(title).lastInsertRowid;

const addSeat = (concertId, number = 'A1', section = 'GENERAL', price = 100000) =>
  db.prepare('INSERT INTO seats (concert_id, seat_number, section, price) VALUES (?, ?, ?, ?)')
    .run(concertId, number, section, price).lastInsertRowid;

const addBooking = (userId, concertId, ref = 'CB-TEST0001', status = 'PENDING') =>
  db.prepare('INSERT INTO bookings (user_id, concert_id, total_amount, booking_status, booking_reference) VALUES (?, ?, 0, ?, ?)')
    .run(userId, concertId, status, ref).lastInsertRowid;

const addLine = (bookingId, seatId, price = 100000) =>
  db.prepare('INSERT INTO booking_seats (booking_id, seat_id, price) VALUES (?, ?, ?)').run(bookingId, seatId, price);

describe('1. Database initialization', () => {
  test('creates all tables', () => {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
    for (const t of ['users', 'concerts', 'seats', 'bookings', 'booking_seats', 'app_meta', 'payments', 'revoked_tokens']) {
      assert.ok(tables.includes(t), `missing table ${t}`);
    }
  });

  test('foreign key enforcement is ON', () => {
    assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
  });

  test('creates the expected indexes, including the partial unique index', () => {
    const idx = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((i) => i.name);
    for (const name of ['idx_seats_concert_section', 'idx_bookings_user', 'idx_booking_seats_seat', 'ux_booking_seats_one_active_per_seat']) {
      assert.ok(idx.includes(name), `missing index ${name}`);
    }
  });

  test('schema is idempotent (running it again does not fail)', () => {
    const sql = fs.readFileSync(new URL('../src/database/schema.sql', import.meta.url), 'utf8');
    assert.doesNotThrow(() => db.exec(sql));
  });

  test('schema_version is 3', () => {
    assert.equal(db.prepare("SELECT value FROM app_meta WHERE key = 'schema_version'").get().value, '3');
  });
});

describe('2. Constraints and foreign keys', () => {
  test('duplicate email is rejected, case-insensitively', () => {
    addUser('same@example.com');
    assert.throws(() => addUser('SAME@example.com'), /UNIQUE constraint failed: users.email/);
  });

  test('seat with a non-existent concert is rejected (FK)', () => {
    assert.throws(() => addSeat(9999, 'A1'), /FOREIGN KEY constraint failed/);
  });

  test('booking with a non-existent user or concert is rejected (FK)', () => {
    const concertId = addConcert();
    const userId = addUser();
    assert.throws(() => addBooking(9999, concertId), /FOREIGN KEY constraint failed/);
    assert.throws(() => addBooking(userId, 9999, 'CB-TEST0002'), /FOREIGN KEY constraint failed/);
  });

  test('booking line with a non-existent seat is rejected', () => {
    const bookingId = addBooking(addUser(), addConcert());
    assert.throws(() => addLine(bookingId, 9999), /FOREIGN KEY constraint failed|does not belong/);
  });

  test('cannot delete a user, concert or seat that is referenced by a booking (RESTRICT)', () => {
    const userId = addUser();
    const concertId = addConcert();
    const seatId = addSeat(concertId);
    const bookingId = addBooking(userId, concertId);
    addLine(bookingId, seatId);

    assert.throws(() => db.prepare('DELETE FROM users WHERE id = ?').run(userId), /FOREIGN KEY constraint failed/);
    assert.throws(() => db.prepare('DELETE FROM concerts WHERE id = ?').run(concertId), /FOREIGN KEY constraint failed/);
    assert.throws(() => db.prepare('DELETE FROM seats WHERE id = ?').run(seatId), /FOREIGN KEY constraint failed/);
  });

  test('deleting a concert without bookings cascades to its seats', () => {
    const concertId = addConcert();
    addSeat(concertId, 'A1');
    addSeat(concertId, 'A2');
    db.prepare('DELETE FROM concerts WHERE id = ?').run(concertId);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM seats').get().n, 0);
  });

  test('CHECK constraints: bad section, float price, zero price, bad status, bad date/time', () => {
    const c = addConcert();
    assert.throws(() => addSeat(c, 'B1', 'BALCONY'), /CHECK constraint failed/);
    assert.throws(() => addSeat(c, 'B2', 'GENERAL', 99.5), /CHECK constraint failed/);
    assert.throws(() => addSeat(c, 'B3', 'GENERAL', 0), /CHECK constraint failed/);
    assert.throws(() => addBooking(addUser(), c, 'CB-BAD00001', 'DONE'), /CHECK constraint failed/);
    assert.throws(() => db.prepare(`INSERT INTO concerts (artist_name, concert_title, venue, city, concert_date, concert_time)
      VALUES ('A','T','V','C','2027-13-45','19:00')`).run(), /CHECK constraint failed/);
    assert.throws(() => db.prepare(`INSERT INTO concerts (artist_name, concert_title, venue, city, concert_date, concert_time)
      VALUES ('A','T','V','C','2027-05-01','7pm')`).run(), /CHECK constraint failed/);
  });

  test('duplicate booking_reference is rejected', () => {
    const u = addUser(); const c = addConcert();
    addBooking(u, c, 'CB-DUPLICATE');
    assert.throws(() => addBooking(u, c, 'CB-DUPLICATE'), /UNIQUE constraint failed: bookings.booking_reference/);
  });

  test('a booking cannot be moved to another concert or user', () => {
    const u = addUser(); const c1 = addConcert('One'); const c2 = addConcert('Two');
    const b = addBooking(u, c1);
    assert.throws(() => db.prepare('UPDATE bookings SET concert_id = ? WHERE id = ?').run(c2, b), /cannot be changed/);
  });
});

describe('3. Duplicate seat prevention', () => {
  test('same seat_number twice in one concert is rejected', () => {
    const c = addConcert();
    addSeat(c, 'VIP-01');
    assert.throws(() => addSeat(c, 'VIP-01'), /UNIQUE constraint failed: seats.concert_id, seats.seat_number/);
  });

  test('same seat_number in a different concert is allowed', () => {
    const c1 = addConcert('One'); const c2 = addConcert('Two');
    addSeat(c1, 'VIP-01');
    assert.doesNotThrow(() => addSeat(c2, 'VIP-01'));
  });

  test('same seat cannot be in two ACTIVE bookings (raw SQL, DB-level guard)', () => {
    const u = addUser(); const c = addConcert(); const s = addSeat(c);
    addLine(addBooking(u, c, 'CB-FIRST001'), s);
    const second = addBooking(u, c, 'CB-SECOND01');
    assert.throws(() => addLine(second, s), /UNIQUE constraint failed: booking_seats.seat_id/);
  });

  test('same seat can be re-booked after the first booking is CANCELLED', () => {
    const u = addUser(); const c = addConcert(); const s = addSeat(c);
    const first = addBooking(u, c, 'CB-FIRST001');
    addLine(first, s);
    db.prepare("UPDATE bookings SET booking_status = 'CANCELLED' WHERE id = ?").run(first);
    assert.equal(db.prepare('SELECT is_active FROM booking_seats WHERE booking_id = ?').get(first).is_active, 0);

    const second = addBooking(u, c, 'CB-SECOND01');
    assert.doesNotThrow(() => addLine(second, s));
  });

  test('a cancelled booking cannot be re-activated if its seat was taken meanwhile', () => {
    const u = addUser(); const c = addConcert(); const s = addSeat(c);
    const first = addBooking(u, c, 'CB-FIRST001');
    addLine(first, s);
    db.prepare("UPDATE bookings SET booking_status = 'CANCELLED' WHERE id = ?").run(first);
    addLine(addBooking(u, c, 'CB-SECOND01'), s);
    assert.throws(() => db.prepare("UPDATE bookings SET booking_status = 'CONFIRMED' WHERE id = ?").run(first), /UNIQUE constraint failed/);
  });

  test('cannot add seats to a cancelled booking', () => {
    const u = addUser(); const c = addConcert(); const s = addSeat(c);
    const b = addBooking(u, c, 'CB-CANCEL01', 'CANCELLED');
    assert.throws(() => addLine(b, s), /not active/);
  });

  test('same seat twice inside one booking is rejected', () => {
    const u = addUser(); const c = addConcert(); const s = addSeat(c);
    const b = addBooking(u, c);
    addLine(b, s);
    assert.throws(() => addLine(b, s), /UNIQUE constraint failed/);
  });

  test('a seat from a different concert cannot be added to a booking', () => {
    const u = addUser(); const c1 = addConcert('One'); const c2 = addConcert('Two');
    const otherSeat = addSeat(c2, 'A1');
    const b = addBooking(u, c1);
    assert.throws(() => addLine(b, otherSeat), /does not belong to the concert/);
  });
});

describe('4. Booking <-> seat relationships (repository + transaction)', () => {
  let users, bookings, seatsRepo, userId, concertId, seatIds;

  beforeEach(() => {
    users = createUserRepository(db);
    bookings = createBookingRepository(db);
    seatsRepo = createSeatRepository(db);
    userId = users.create({ fullName: 'Repo User', email: 'Repo@Example.com', passwordHash: 'x' }).id;
    concertId = addConcert();
    seatIds = [addSeat(concertId, 'VIP-01', 'VIP', 1000000), addSeat(concertId, 'PRM-01', 'PREMIUM', 500000), addSeat(concertId, 'GEN-01', 'GENERAL', 200000)];
  });

  test('create() stores booking, seat lines and total in paise', () => {
    const b = bookings.create({ userId, concertId, seatIds });
    assert.equal(b.booking_status, 'PENDING');
    assert.equal(b.total_amount, 1700000);
    assert.match(b.booking_reference, /^CB-[A-Z2-9]{8}$/);
    assert.equal(b.seats.length, 3);
    assert.deepEqual(b.seats.map((s) => s.seat_number), ['VIP-01', 'PRM-01', 'GEN-01']);
    assert.equal(b.seats.reduce((n, s) => n + s.price, 0), b.total_amount);
  });

  test('emails are stored lowercase', () => {
    assert.equal(users.findByEmailForLogin('REPO@example.COM').email, 'repo@example.com');
  });

  test('second booking of an already-booked seat throws SeatUnavailableError and saves nothing', () => {
    bookings.create({ userId, concertId, seatIds: [seatIds[0]] });
    const before = db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n;

    // Seat 0 is taken, seat 1 is free. The whole booking must fail (atomic), seat 1 must stay free.
    assert.throws(() => bookings.create({ userId, concertId, seatIds: [seatIds[1], seatIds[0]] }), SeatUnavailableError);

    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n, before);
    const avail = seatsRepo.listForConcert(concertId);
    assert.equal(avail.find((s) => s.id === seatIds[1]).is_available, 1);
  });

  test('a seat from another concert throws SeatNotFoundError', () => {
    const otherConcert = addConcert('Other');
    const otherSeat = addSeat(otherConcert, 'A1');
    assert.throws(() => bookings.create({ userId, concertId, seatIds: [otherSeat] }), SeatNotFoundError);
  });

  test('transaction rolls back if a later statement fails', () => {
    // Force a failure AFTER the booking row is inserted: unknown user -> FK error.
    assert.throws(() => bookings.create({ userId: 9999, concertId, seatIds }), /FOREIGN KEY constraint failed/);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM booking_seats').get().n, 0);
  });

  test('invalid requests are rejected: empty, duplicates, too many', () => {
    assert.throws(() => bookings.create({ userId, concertId, seatIds: [] }), /at least one seat/);
    assert.throws(() => bookings.create({ userId, concertId, seatIds: [seatIds[0], seatIds[0]] }), /Duplicate/);
    assert.throws(() => bookings.create({ userId, concertId, seatIds: Array.from({ length: 11 }, (_, i) => i + 1) }), /at most 10/);
  });

  test('cancel() releases seats; they become available and bookable again', () => {
    const b = bookings.create({ userId, concertId, seatIds });
    assert.equal(seatsRepo.listForConcert(concertId).filter((s) => s.is_available).length, 0);

    bookings.cancel(b.id);
    assert.equal(seatsRepo.listForConcert(concertId).filter((s) => s.is_available).length, 3);
    assert.doesNotThrow(() => bookings.create({ userId, concertId, seatIds }));
  });

  test('status transitions are validated', () => {
    const b = bookings.create({ userId, concertId, seatIds: [seatIds[0]] });
    assert.equal(bookings.confirm(b.id).booking_status, 'CONFIRMED');
    assert.throws(() => bookings.expire(b.id), InvalidStatusChangeError);
    bookings.cancel(b.id);
    assert.throws(() => bookings.confirm(b.id), InvalidStatusChangeError);
  });

  test('deleting a booking cascades to its seat lines and frees the seats', () => {
    const b = bookings.create({ userId, concertId, seatIds });
    db.prepare('DELETE FROM bookings WHERE id = ?').run(b.id);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM booking_seats').get().n, 0);
    assert.equal(seatsRepo.listForConcert(concertId).every((s) => s.is_available === 1), true);
  });

  test('availabilityBySection and listForUser join correctly', () => {
    bookings.create({ userId, concertId, seatIds: [seatIds[0]] });
    const vip = seatsRepo.availabilityBySection(concertId).find((r) => r.section === 'VIP');
    assert.deepEqual([vip.total, vip.available], [1, 0]);
    const mine = bookings.listForUser(userId);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].seats.length, 1);
    assert.equal(mine[0].city, 'City');
  });
});

describe('5. Seed data', () => {
  test('inserts at least 5 concerts in multiple cities, with 50+ seats and all sections each', () => {
    const result = seedDatabase(db);
    assert.equal(result.skipped, false);

    const concerts = db.prepare('SELECT id, city, venue, artist_name FROM concerts').all();
    assert.ok(concerts.length >= 5);
    assert.ok(new Set(concerts.map((c) => c.city)).size >= 5, 'expected several cities');
    assert.ok(new Set(concerts.map((c) => c.venue)).size >= 5, 'expected several venues');
    assert.ok(new Set(concerts.map((c) => c.artist_name)).size >= 5, 'expected several artists');

    for (const c of concerts) {
      const total = db.prepare('SELECT COUNT(*) AS n FROM seats WHERE concert_id = ?').get(c.id).n;
      assert.ok(total >= 50, `concert ${c.id} has only ${total} seats`);
      const sections = db.prepare('SELECT DISTINCT section FROM seats WHERE concert_id = ?').all(c.id).map((r) => r.section).sort();
      assert.deepEqual(sections, ['GENERAL', 'PREMIUM', 'VIP']);
    }
  });

  test('all seeded prices are integer paise and VIP > PREMIUM > GENERAL', () => {
    seedDatabase(db);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM seats WHERE typeof(price) != 'integer'").get().n, 0);
    for (const { id } of db.prepare('SELECT id FROM concerts').all()) {
      const p = Object.fromEntries(db.prepare('SELECT section, MIN(price) AS p FROM seats WHERE concert_id = ? GROUP BY section').all(id).map((r) => [r.section, r.p]));
      assert.ok(p.VIP > p.PREMIUM && p.PREMIUM > p.GENERAL);
    }
  });

  test('seeding is idempotent, and reset rebuilds cleanly', () => {
    seedDatabase(db);
    const count = () => db.prepare('SELECT COUNT(*) AS n FROM seats').get().n;
    const first = count();
    assert.equal(seedDatabase(db).skipped, true);
    assert.equal(count(), first);

    // reset works even when bookings exist (children are deleted first)
    const u = db.prepare('SELECT id FROM users LIMIT 1').get().id;
    const seat = db.prepare('SELECT id, concert_id FROM seats LIMIT 1').get();
    createBookingRepository(db).create({ userId: u, concertId: seat.concert_id, seatIds: [seat.id] });
    assert.equal(seedDatabase(db, { reset: true }).skipped, false);
    assert.equal(count(), first);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n, 0);
  });

  test('demo user passwords are hashed and verifiable', () => {
    seedDatabase(db);
    const u = createUserRepository(db).findByEmailForLogin('demo@example.com');
    assert.ok(u.password_hash.startsWith('scrypt$'));
    assert.ok(!u.password_hash.includes('Password@123'));
    assert.equal(verifyPassword('Password@123', u.password_hash), true);
    assert.equal(verifyPassword('wrong', u.password_hash), false);
    assert.notEqual(hashPassword('x'), hashPassword('x'), 'salts must differ');
  });
});
