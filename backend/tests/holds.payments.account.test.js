// Phases 5-7 over HTTP against a throwaway database: seat holds, payment and confirmation, accounts.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'concert-p567-'));
process.env.DB_PATH = path.join(tempDir, 'test.db');
process.env.AUTH_RATE_LIMIT_MAX = '1000';

const { default: app } = await import('../src/app.js');
const { db, bookings } = await import('../src/database/index.js');
const { createDatabase } = await import('../src/database/init.js');
const { createBookingRepository } = await import('../src/database/repositories/booking.repository.js');
const { seedDatabase } = await import('../src/database/seed.js');

let server;
let baseUrl;
let counter = 0;

async function call(method, url, { body, token } = {}) {
  const res = await fetch(`${baseUrl}/api${url}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function newUser(name = 'Test Person') {
  counter += 1;
  const email = `p567-${counter}@example.com`;
  const { body } = await call('POST', '/auth/register', { body: { fullName: name, email, password: 'Secret123' } });
  return { token: body.data.token, user: body.data.user, email };
}

// Seats are handed out from a per-concert cursor so tests never fight over the same seat.
const cursors = new Map();
function freeSeats(concertId, count, section = 'GENERAL') {
  const key = `${concertId}:${section}`;
  const offset = cursors.get(key) ?? 0;
  cursors.set(key, offset + count);
  return db.prepare('SELECT id FROM seats WHERE concert_id = ? AND section = ? ORDER BY id LIMIT ? OFFSET ?')
    .all(concertId, section, count, offset).map((r) => r.id);
}

async function hold(token, concertId = 1, count = 2) {
  const seatIds = freeSeats(concertId, count);
  const res = await call('POST', '/bookings', { token, body: { concertId, seatIds } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { ...res.body.data, seatIds };
}

const card = (number = '4111111111111111', extra = {}) => ({
  method: 'CARD', cardNumber: number, cardholderName: 'Asha Rao', expiry: '12/30', cvv: '123', ...extra,
});
const pay = (token, reference, body = card()) => call('POST', `/bookings/${reference}/pay`, { token, body });
const seatStatus = async (concertId, seatId) =>
  (await call('GET', `/concerts/${concertId}/seats`)).body.data.find((s) => s.id === seatId).status;
const expireHoldNow = (reference) =>
  db.prepare("UPDATE bookings SET hold_expires_at = '2000-01-01T00:00:00.000Z' WHERE booking_reference = ?").run(reference);

before(async () => {
  seedDatabase(db);
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Phase 5: seat holds', () => {
  test('selected seats are HELD for everyone else and a second user cannot take them', async () => {
    const a = await newUser();
    const b = await newUser();
    const held = await hold(a.token);
    assert.equal(held.status, 'PENDING');
    assert.ok(Date.parse(held.holdExpiresAt) - Date.now() <= 10 * 60_000 + 1000);

    assert.equal(await seatStatus(1, held.seatIds[0]), 'HELD');
    const rival = await call('POST', '/bookings', { token: b.token, body: { concertId: 1, seatIds: held.seatIds } });
    assert.equal(rival.status, 409);
    // The same user cannot double-hold them either.
    const again = await call('POST', '/bookings', { token: a.token, body: { concertId: 1, seatIds: held.seatIds } });
    assert.equal(again.status, 409);
  });

  test('a hold that runs out releases its seats, and the booking reads as EXPIRED', async () => {
    const a = await newUser();
    const b = await newUser();
    const held = await hold(a.token);
    expireHoldNow(held.reference);

    // Reading the seat map is enough to release them.
    assert.equal(await seatStatus(1, held.seatIds[0]), 'AVAILABLE');
    const stolen = await call('POST', '/bookings', { token: b.token, body: { concertId: 1, seatIds: held.seatIds } });
    assert.equal(stolen.status, 201);

    const old = await call('GET', `/bookings/${held.reference}`, { token: a.token });
    assert.equal(old.body.data.status, 'EXPIRED');
    assert.equal(old.body.data.holdExpiresAt, null);
    const late = await pay(a.token, held.reference);
    assert.equal(late.status, 410);
    assert.match(late.body.error, /expired/i);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM payments WHERE booking_id = ?').get(held.id).n, 0, 'no payment is attempted for a lapsed hold');
  });

  test('the sweep releases lapsed holds even when nobody reads anything', async () => {
    const a = await newUser();
    const held = await hold(a.token, 3, 1);
    expireHoldNow(held.reference);
    assert.ok(bookings.releaseExpiredHolds() >= 1);
    assert.equal(db.prepare('SELECT booking_status FROM bookings WHERE id = ?').get(held.id).booking_status, 'EXPIRED');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM booking_seats WHERE booking_id = ? AND is_active = 1').get(held.id).n, 0);
  });

  test('an unpaid hold can be released by its owner, once', async () => {
    const a = await newUser();
    const b = await newUser();
    const held = await hold(a.token);

    assert.equal((await call('POST', `/bookings/${held.reference}/cancel`, { token: b.token })).status, 404, 'not someone else\'s');
    const released = await call('POST', `/bookings/${held.reference}/cancel`, { token: a.token });
    assert.equal(released.status, 200);
    assert.equal(released.body.data.status, 'CANCELLED');
    assert.equal(await seatStatus(1, held.seatIds[0]), 'AVAILABLE');

    assert.equal((await call('POST', `/bookings/${held.reference}/cancel`, { token: a.token })).status, 409);
    assert.equal((await pay(a.token, held.reference)).status, 409, 'a released booking cannot be paid');
  });

  test('exactly one of many simultaneous holds on a seat wins', async () => {
    const users = await Promise.all([1, 2, 3, 4].map(() => newUser()));
    const seatIds = freeSeats(4, 1, 'VIP');
    const results = await Promise.all(users.map((u) => call('POST', '/bookings', { token: u.token, body: { concertId: 4, seatIds } })));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409]);
  });

  test('the hold length comes from the repository option (injected clock, no waiting)', () => {
    const memory = createDatabase(':memory:');
    seedDatabase(memory);
    memory.prepare("INSERT INTO users (full_name, email, password_hash) VALUES ('U', 'u@example.com', 'x')").run();
    let now = new Date('2027-01-01T10:00:00.000Z');
    const repo = createBookingRepository(memory, { holdMinutes: 5, clock: () => now });
    const booking = repo.create({ userId: 1, concertId: 1, seatIds: [1] });
    assert.equal(booking.hold_expires_at, '2027-01-01T10:05:00.000Z');

    now = new Date('2027-01-01T10:04:59.000Z');
    assert.equal(repo.releaseExpiredHolds(), 0);
    now = new Date('2027-01-01T10:05:00.000Z');
    assert.equal(repo.releaseExpiredHolds(), 1);
    assert.equal(repo.findById(booking.id).booking_status, 'EXPIRED');
    assert.doesNotThrow(() => repo.create({ userId: 1, concertId: 1, seatIds: [1] }), 'seat is free again');
    memory.close();
  });
});

describe('Phase 7: payment and confirmation', () => {
  test('an approved card payment confirms the booking and produces a receipt', async () => {
    const a = await newUser();
    const held = await hold(a.token);
    const res = await pay(a.token, held.reference, card('4111 1111 1111 1111', { amountPaise: 1, status: 'CONFIRMED' }));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const booking = res.body.data;
    assert.equal(booking.status, 'CONFIRMED');
    assert.equal(booking.reference, held.reference, 'the booking ID is the reference created with the hold');
    assert.equal(booking.holdExpiresAt, null);
    assert.match(booking.payment.transactionId, /^TXN-[A-Z2-9]{12}$/);
    assert.equal(booking.payment.detail, 'Visa ending 1111');
    assert.equal(booking.payment.amountPaise, held.totalPaise, 'the client cannot choose the amount');
    assert.equal(booking.payment.method, 'CARD');

    assert.equal(await seatStatus(1, held.seatIds[0]), 'BOOKED');
    // The hold timer no longer matters.
    expireHoldNow(held.reference);
    assert.equal((await call('GET', `/bookings/${held.reference}`, { token: a.token })).body.data.status, 'CONFIRMED');

    // Neither the full card number nor the CVV is stored anywhere in the database.
    const stored = JSON.stringify(db.prepare('SELECT * FROM payments').all());
    assert.equal(stored.includes('4111111111111111'), false);
    assert.equal(stored.includes('"cvv"'), false);
  });

  test('paying twice is refused and charges only once', async () => {
    const a = await newUser();
    const held = await hold(a.token);
    const results = await Promise.all([pay(a.token, held.reference), pay(a.token, held.reference), pay(a.token, held.reference)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409]);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM payments WHERE booking_id = ? AND payment_status = 'SUCCESS'").get(held.id).n, 1);
    assert.throws(
      () => db.prepare("INSERT INTO payments (booking_id, amount, method, payment_status, transaction_id, payment_detail) VALUES (?, 1, 'CARD', 'SUCCESS', 'TXN-DUPLICATE', 'x')").run(held.id),
      /UNIQUE/, 'the database itself refuses a second successful payment'
    );
  });

  test('a declined payment keeps the hold; a retry can succeed', async () => {
    const a = await newUser();
    const held = await hold(a.token);
    const failed = await pay(a.token, held.reference, card('4000000000000002'));
    assert.equal(failed.status, 402);
    assert.match(failed.body.error, /declined/i);
    assert.equal(failed.body.meta.attemptsRemaining, 2);
    assert.equal(failed.body.data.status, 'PENDING');
    assert.equal(failed.body.data.payment, null);
    assert.equal(await seatStatus(1, held.seatIds[0]), 'HELD');

    const insufficient = await pay(a.token, held.reference, card('4000000000009995'));
    assert.equal(insufficient.status, 402);
    assert.match(insufficient.body.error, /insufficient/i);

    const ok = await pay(a.token, held.reference, { method: 'UPI', upiId: 'asha@okbank' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.status, 'CONFIRMED');
    assert.equal(ok.body.data.payment.detail, 'asha@okbank');
    assert.equal(ok.body.data.failedPaymentAttempts, 2);
  });

  test('three declines release the seats', async () => {
    const a = await newUser();
    const held = await hold(a.token);
    for (const expectedLeft of [2, 1, 0]) {
      const res = await pay(a.token, held.reference, { method: 'UPI', upiId: 'fail@upi' });
      assert.equal(res.status, 402);
      assert.equal(res.body.meta.attemptsRemaining, expectedLeft);
    }
    assert.equal(await seatStatus(1, held.seatIds[0]), 'AVAILABLE');
    assert.equal((await call('GET', `/bookings/${held.reference}`, { token: a.token })).body.data.status, 'CANCELLED');
    assert.equal((await pay(a.token, held.reference)).status, 409);
  });

  test('rejects malformed payment details before anything is recorded', async () => {
    const a = await newUser();
    const held = await hold(a.token);
    const cases = [
      [{}, /payment method/],
      [{ method: 'CASH' }, /payment method/],
      [card('4111111111111112'), /card number/],      // fails the Luhn check
      [card('411111'), /card number/],
      [card('4111111111111111', { expiry: '01/20' }), /expired/],
      [card('4111111111111111', { expiry: '13/30' }), /MM\/YY/],
      [card('4111111111111111', { cvv: '12' }), /CVV/],
      [card('4111111111111111', { cardholderName: '' }), /name on the card/],
      [{ method: 'UPI', upiId: 'not-an-upi' }, /UPI ID/],
    ];
    for (const [payload, message] of cases) {
      const res = await pay(a.token, held.reference, payload);
      assert.equal(res.status, 400, JSON.stringify(payload));
      assert.match(res.body.error, message);
    }
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM payments WHERE booking_id = ?').get(held.id).n, 0);
  });

  test('is protected: login required, and other people\'s bookings are 404', async () => {
    const a = await newUser();
    const b = await newUser();
    const held = await hold(a.token);
    assert.equal((await call('POST', `/bookings/${held.reference}/pay`, { body: card() })).status, 401);
    assert.equal((await pay(b.token, held.reference)).status, 404);
    assert.equal((await pay(a.token, 'nope')).status, 400);
    assert.equal(await seatStatus(1, held.seatIds[0]), 'HELD', 'a rejected attempt changes nothing');
  });
});

describe('Phase 6: accounts, bookings dashboard, logout', () => {
  test('logout revokes the token on the server', async () => {
    const a = await newUser();
    assert.equal((await call('GET', '/auth/me', { token: a.token })).status, 200);
    assert.equal((await call('POST', '/auth/logout', { token: a.token })).status, 204);
    assert.equal((await call('GET', '/auth/me', { token: a.token })).status, 401);
    assert.equal((await call('GET', '/bookings', { token: a.token })).status, 401);
    // Logging in again gives a working, different token.
    const again = await call('POST', '/auth/login', { body: { email: a.email, password: 'Secret123' } });
    assert.equal((await call('GET', '/auth/me', { token: again.body.data.token })).status, 200);
  });

  test('profile: name can change freely, email needs the current password and must be unique', async () => {
    const a = await newUser('Old Name');
    const b = await newUser();

    const renamed = await call('PATCH', '/users/me', { token: a.token, body: { fullName: '  New   Name ' } });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.data.fullName, 'New Name');
    assert.equal(renamed.body.data.email, a.email);

    assert.equal((await call('PATCH', '/users/me', { token: a.token, body: {} })).status, 400);
    assert.equal((await call('PATCH', '/users/me', { token: a.token, body: { email: 'x@example.com' } })).status, 400, 'password required');
    assert.equal((await call('PATCH', '/users/me', { token: a.token, body: { email: 'x@example.com', currentPassword: 'Wrong1234' } })).status, 403);
    assert.equal((await call('PATCH', '/users/me', { token: a.token, body: { email: b.email.toUpperCase(), currentPassword: 'Secret123' } })).status, 409);
    assert.equal((await call('PATCH', '/users/me', { token: a.token, body: { email: 'not-an-email', currentPassword: 'Secret123' } })).status, 400);

    const moved = await call('PATCH', '/users/me', { token: a.token, body: { email: 'Moved@Example.com', currentPassword: 'Secret123' } });
    assert.equal(moved.status, 200);
    assert.equal(moved.body.data.email, 'moved@example.com');
    assert.equal((await call('POST', '/auth/login', { body: { email: 'moved@example.com', password: 'Secret123' } })).status, 200);
    assert.equal((await call('PATCH', '/users/me', {  body: { fullName: 'Nope Nope' } })).status, 401);
  });

  test('password change checks the current password and the usual strength rules', async () => {
    const a = await newUser();
    const put = (body) => call('PUT', '/users/me/password', { token: a.token, body });
    assert.equal((await put({ currentPassword: 'Wrong1234', newPassword: 'Another123' })).status, 403);
    assert.equal((await put({ currentPassword: 'Secret123', newPassword: 'short1' })).status, 400);
    assert.equal((await put({ currentPassword: 'Secret123', newPassword: 'onlyletters' })).status, 400);
    assert.equal((await put({ currentPassword: 'Secret123', newPassword: 'Secret123' })).status, 400);
    assert.equal((await put({ newPassword: 'Another123' })).status, 400);

    assert.equal((await put({ currentPassword: 'Secret123', newPassword: 'Another123' })).status, 204);
    assert.equal((await call('POST', '/auth/login', { body: { email: a.email, password: 'Secret123' } })).status, 401);
    assert.equal((await call('POST', '/auth/login', { body: { email: a.email, password: 'Another123' } })).status, 200);
    assert.match(db.prepare('SELECT password_hash FROM users WHERE email = ?').get(a.email).password_hash, /^scrypt\$/);
  });

  test('My Bookings splits upcoming from previous and shows status and payment', async () => {
    const a = await newUser();
    const confirmed = await hold(a.token, 1, 1);
    await pay(a.token, confirmed.reference);
    const pending = await hold(a.token, 2, 1);
    const released = await hold(a.token, 3, 1);
    await call('POST', `/bookings/${released.reference}/cancel`, { token: a.token });

    // A confirmed booking for a concert that has already happened.
    const pastConcert = db.prepare(`INSERT INTO concerts (artist_name, concert_title, venue, city, concert_date, concert_time)
      VALUES ('Old Band', 'Old Show', 'Old Hall', 'Pune', '2020-01-01', '19:00')`).run().lastInsertRowid;
    const pastSeat = db.prepare("INSERT INTO seats (concert_id, seat_number, section, price) VALUES (?, 'A1', 'GENERAL', 100000)").run(pastConcert).lastInsertRowid;
    const past = bookings.create({ userId: a.user.id, concertId: pastConcert, seatIds: [pastSeat], status: 'CONFIRMED' });

    const up = (await call('GET', '/bookings?scope=upcoming', { token: a.token })).body;
    assert.deepEqual(up.data.map((b) => b.reference).sort(), [confirmed.reference, pending.reference].sort());
    assert.ok(up.data.every((b) => b.isUpcoming));
    assert.equal(up.data.find((b) => b.reference === confirmed.reference).payment.status, 'SUCCESS');
    assert.ok(up.data.find((b) => b.reference === pending.reference).holdExpiresAt);

    const prev = (await call('GET', '/bookings?scope=previous', { token: a.token })).body;
    assert.deepEqual(prev.data.map((b) => b.reference).sort(), [past.booking_reference, released.reference].sort());
    assert.equal(prev.data.find((b) => b.reference === released.reference).status, 'CANCELLED');

    assert.equal((await call('GET', '/bookings', { token: a.token })).body.data.length, 4);
    const bad = await call('GET', '/bookings?scope=soon', { token: a.token });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /scope/);
  });
});

describe('Upgrading a database created before Phase 5', () => {
  test('adds hold_expires_at, keeps existing bookings and lets old PENDING bookings lapse', async () => {
    // Build a genuine pre-Phase-5 database: the current schema minus the hold column and its index.
    const { default: Database } = await import('better-sqlite3');
    const schema = fs.readFileSync(new URL('../src/database/schema.sql', import.meta.url), 'utf8')
      .replace(/,\n  -- Phase 5:[\s\S]*?hold_expires_at   TEXT\n\)/, '\n)')
      .replace(/CREATE INDEX IF NOT EXISTS idx_bookings_hold.*\n/, '');
    assert.equal(schema.includes('hold_expires_at'), false, 'test setup: the column is really gone');

    const file = path.join(tempDir, 'old.db');
    const raw = new Database(file);
    raw.pragma('foreign_keys = ON');
    raw.exec(schema);
    seedDatabase(raw);
    raw.prepare("INSERT INTO users (full_name, email, password_hash) VALUES ('Old', 'old@example.com', 'x')").run();
    const addBooking = (status, ref, seatId) => {
      const id = raw.prepare('INSERT INTO bookings (user_id, concert_id, total_amount, booking_status, booking_reference) VALUES (1, 1, 100, ?, ?)')
        .run(status, ref).lastInsertRowid;
      raw.prepare('INSERT INTO booking_seats (booking_id, seat_id, price) VALUES (?, ?, 100)').run(id, seatId);
      return id;
    };
    const pendingId = addBooking('PENDING', 'CB-OLDPEND2', 1);
    const confirmedId = addBooking('CONFIRMED', 'CB-OLDCONF2', 2);
    raw.close();

    const upgraded = createDatabase(file); // runs the migration, then schema.sql
    const columns = upgraded.prepare('PRAGMA table_info(bookings)').all().map((c) => c.name);
    assert.ok(columns.includes('hold_expires_at'));

    const repo = createBookingRepository(upgraded);
    assert.equal(repo.releaseExpiredHolds(), 1, 'the old PENDING booking has no timer, so it lapses');
    assert.equal(repo.findById(pendingId).booking_status, 'EXPIRED');
    assert.equal(repo.findById(confirmedId).booking_status, 'CONFIRMED');
    assert.doesNotThrow(() => repo.create({ userId: 1, concertId: 1, seatIds: [1] }), 'its seat is free again');
    assert.doesNotThrow(() => createDatabase(file).close(), 'upgrading twice is harmless');
    upgraded.close();
  });
});
