// HTTP-level tests for the concert APIs, run against the real Express app and the seeded Phase 2 schema.
// DB_PATH must point at a throwaway file BEFORE the app is imported, so data/concert.db is never touched.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'concert-api-'));
process.env.DB_PATH = path.join(tempDir, 'test.db');

const { default: app } = await import('../src/app.js');
const { db, bookings, users, seats } = await import('../src/database/index.js');
const { seedDatabase } = await import('../src/database/seed.js');
const { SeatUnavailableError } = await import('../src/database/errors.js');
const { hashPassword, verifyPassword } = await import('../src/utils/password.js');

let server;
let baseUrl;

async function get(url) {
  const res = await fetch(`${baseUrl}/api${url}`);
  return { status: res.status, body: await res.json() };
}

const seatIdsOf = (concertId, count, section = 'GENERAL') =>
  db.prepare('SELECT id FROM seats WHERE concert_id = ? AND section = ? ORDER BY id LIMIT ?')
    .all(concertId, section, count)
    .map((row) => row.id);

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

describe('GET /api/concerts', () => {
  test('returns the documented response structure', async () => {
    const { status, body } = await get('/concerts');
    assert.equal(status, 200);
    assert.deepEqual(body.pagination, { page: 1, limit: 10, total: 6, totalPages: 1 });

    const concert = body.data[0];
    assert.deepEqual(Object.keys(concert).sort(), [
      'artistName', 'availableSeats', 'bannerImage', 'city', 'date', 'id',
      'startingPricePaise', 'time', 'title', 'totalSeats', 'venue',
    ]);
    assert.equal(concert.totalSeats, 60);
    assert.equal(concert.availableSeats, 60);
    assert.ok(Number.isInteger(concert.startingPricePaise));
  });

  test('paginates', async () => {
    const first = await get('/concerts?limit=4&page=1');
    const second = await get('/concerts?limit=4&page=2');
    assert.equal(first.body.data.length, 4);
    assert.equal(second.body.data.length, 2);
    assert.equal(first.body.pagination.totalPages, 2);
    assert.equal(new Set([...first.body.data, ...second.body.data].map((c) => c.id)).size, 6);
  });

  test('searches by artist and by title, case-insensitively', async () => {
    const byArtist = await get('/concerts?search=aarav');
    assert.deepEqual(byArtist.body.data.map((c) => c.artistName), ['Aarav Sen']);

    const byTitle = await get('/concerts?search=folk%20roots');
    assert.deepEqual(byTitle.body.data.map((c) => c.title), ['Folk Roots Unplugged']);

    const wildcard = await get('/concerts?search=%25');
    assert.equal(wildcard.body.pagination.total, 0, '% must be matched literally');
  });

  test('filters by city, exact date and date range', async () => {
    const city = await get('/concerts?city=MUMBAI');
    assert.deepEqual(city.body.data.map((c) => c.city), ['Mumbai']);

    const date = await get('/concerts?date=2027-03-12');
    assert.deepEqual(date.body.data.map((c) => c.title), ['Electric Strings']);

    const range = await get('/concerts?from=2027-03-01&to=2027-03-31');
    assert.deepEqual(range.body.data.map((c) => c.date), ['2027-03-12', '2027-03-20']);

    const combined = await get('/concerts?city=Delhi&from=2027-03-01');
    assert.equal(combined.body.pagination.total, 1);
  });

  test('sorts by date, title, artist and price in both directions', async () => {
    const dateDesc = await get('/concerts?sort=date&order=desc');
    const dates = dateDesc.body.data.map((c) => c.date);
    assert.deepEqual(dates, [...dates].sort().reverse());

    const priceAsc = await get('/concerts?sort=price&order=asc');
    const prices = priceAsc.body.data.map((c) => c.startingPricePaise);
    assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
    assert.equal(prices[0], 120000);

    const priceDesc = await get('/concerts?sort=price&order=desc');
    assert.equal(priceDesc.body.data[0].startingPricePaise, 300000);

    const title = await get('/concerts?sort=title');
    const titles = title.body.data.map((c) => c.title);
    assert.deepEqual(titles, [...titles].sort((a, b) => a.localeCompare(b)));

    const artist = await get('/concerts?sort=artist');
    assert.equal(artist.body.data[0].artistName, 'Aarav Sen');
  });

  test('rejects invalid query parameters with 400 and an error message', async () => {
    const badQueries = [
      'page=0', 'page=abc', 'limit=51', 'sort=rating', 'order=sideways',
      'date=2027-02-30', 'from=2027-05-01&to=2027-01-01', 'city=a&city=b',
    ];
    for (const query of badQueries) {
      const { status, body } = await get(`/concerts?${query}`);
      assert.equal(status, 400, query);
      assert.equal(typeof body.error, 'string', query);
    }
  });
});

describe('GET /api/concerts/:id', () => {
  test('returns concert details with ticket categories and availability', async () => {
    const { status, body } = await get('/concerts/1');
    assert.equal(status, 200);

    const concert = body.data;
    assert.equal(concert.title, 'Midnight Ragas Live');
    assert.equal(concert.artistName, 'Aarav Sen');
    assert.equal(concert.venue, 'NSCI Dome');
    assert.equal(concert.city, 'Mumbai');
    assert.equal(concert.date, '2027-02-13');
    assert.equal(concert.time, '19:30');
    assert.ok(concert.description.length > 0);
    assert.equal(concert.startingPricePaise, 250000);
    assert.equal(concert.availableSeats, 60);

    assert.deepEqual(
      concert.ticketCategories.map((c) => [c.name, c.startingPricePaise, c.totalSeats, c.availableSeats]),
      [['VIP', 1200000, 10, 10], ['PREMIUM', 650000, 20, 20], ['GENERAL', 250000, 30, 30]]
    );
  });

  test('returns 404 for an unknown concert and 400 for a malformed id', async () => {
    assert.equal((await get('/concerts/9999')).status, 404);
    assert.equal((await get('/concerts/abc')).status, 400);
    assert.equal((await get('/concerts/0')).status, 400);
  });
});

describe('GET /api/concerts/:id/seats', () => {
  test('returns every seat with id, number, section, price and availability', async () => {
    const { status, body } = await get('/concerts/2/seats');
    assert.equal(status, 200);
    assert.equal(body.meta.total, 60);
    assert.deepEqual(Object.keys(body.data[0]).sort(), ['id', 'isAvailable', 'pricePaise', 'seatNumber', 'section', 'status']);
    assert.ok(body.data.every((seat) => seat.isAvailable === true && seat.status === 'AVAILABLE'));
  });

  test('filters by section (case-insensitive) and by availability', async () => {
    const vip = await get('/concerts/2/seats?section=vip');
    assert.equal(vip.body.data.length, 10);
    assert.ok(vip.body.data.every((seat) => seat.section === 'VIP'));

    assert.equal((await get('/concerts/2/seats?section=BALCONY')).status, 400);
    assert.equal((await get('/concerts/2/seats?available=maybe')).status, 400);
    assert.equal((await get('/concerts/9999/seats')).status, 404);
  });
});

describe('Compatibility with the Phase 2 booking flow', () => {
  let userId;
  before(() => {
    userId = users.create({ fullName: 'Api Tester', email: 'api.tester@example.com', passwordHash: hashPassword('Secret@123') }).id;
  });

  test('a PENDING booking hides its seats; a double booking is refused and changes nothing', async () => {
    const [first, second, third] = seatIdsOf(3, 3);
    const booking = bookings.create({ userId, concertId: 3, seatIds: [first, second] });
    assert.equal(booking.booking_status, 'PENDING');

    const seatList = (await get('/concerts/3/seats')).body.data;
    for (const id of [first, second]) assert.equal(seatList.find((s) => s.id === id).isAvailable, false);
    assert.equal(seatList.find((s) => s.id === third).isAvailable, true);

    const detail = (await get('/concerts/3')).body.data;
    assert.equal(detail.availableSeats, 58);
    assert.equal(detail.ticketCategories.find((c) => c.name === 'GENERAL').availableSeats, 28);

    const listed = (await get('/concerts?city=Delhi')).body.data[0];
    assert.equal(listed.availableSeats, 58);

    assert.throws(() => bookings.create({ userId, concertId: 3, seatIds: [second, third] }), SeatUnavailableError);
    assert.equal((await get('/concerts/3')).body.data.availableSeats, 58, 'failed booking must not hold any seat');

    const onlyFree = (await get('/concerts/3/seats?available=true')).body;
    assert.equal(onlyFree.meta.total, 58);
    assert.ok(onlyFree.data.every((seat) => seat.isAvailable && ![first, second].includes(seat.id)));
  });

  test('a CONFIRMED booking keeps seats unavailable; cancelling releases them for re-booking', async () => {
    const [seatId] = seatIdsOf(4, 1, 'VIP');
    const booking = bookings.create({ userId, concertId: 4, seatIds: [seatId] });
    bookings.confirm(booking.id);
    assert.equal((await get('/concerts/4/seats?section=VIP')).body.data[0].isAvailable, false);

    bookings.cancel(booking.id);
    assert.equal((await get('/concerts/4/seats?section=VIP')).body.data[0].isAvailable, true);
    assert.equal((await get('/concerts/4')).body.data.availableSeats, 60);

    const rebooked = bookings.create({ userId, concertId: 4, seatIds: [seatId] });
    assert.equal(rebooked.booking_status, 'PENDING');
  });

  test('the API view agrees with the existing seat repository', () => {
    const fromApiRepo = seats.findForConcert(3).map(({ id, is_available }) => [id, is_available]);
    const fromPhase2Repo = seats.listForConcert(3).map(({ id, is_available }) => [id, is_available]);
    assert.deepEqual(fromApiRepo, fromPhase2Repo);
  });

  test('the schema only adds the Phase 5-7 tables (payments, revoked_tokens) to the Phase 2 ones', () => {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
      .map((row) => row.name);
    assert.deepEqual(tables, ['app_meta', 'booking_seats', 'bookings', 'concerts', 'payments', 'revoked_tokens', 'seats', 'users']);
    assert.equal(db.prepare("SELECT value FROM app_meta WHERE key = 'schema_version'").get().value, '3');
  });
});

describe('Existing authentication utilities', () => {
  test('passwords are salted, hashed and verifiable; the stored hash is never the password', () => {
    const hash = hashPassword('Secret@123');
    assert.notEqual(hash, 'Secret@123');
    assert.notEqual(hash, hashPassword('Secret@123'));
    assert.equal(verifyPassword('Secret@123', hash), true);
    assert.equal(verifyPassword('wrong', hash), false);
  });

  test('login lookup is case-insensitive and finds the seeded demo user', () => {
    const user = users.findByEmailForLogin('Demo@Example.com');
    assert.ok(user);
    assert.equal(verifyPassword('Password@123', user.password_hash), true);
  });
});
