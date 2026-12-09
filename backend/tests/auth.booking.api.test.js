// HTTP-level tests for registration, login, protected routes and booking, run against the real Express app
// with a throwaway database (DB_PATH is set BEFORE the app is imported, so data/concert.db is never touched).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'concert-auth-'));
process.env.DB_PATH = path.join(tempDir, 'test.db');
process.env.AUTH_RATE_LIMIT_MAX = '1000'; // the limiter has its own test below

const { default: app } = await import('../src/app.js');
const { env } = await import('../src/config/env.js');
const { db } = await import('../src/database/index.js');
const { seedDatabase } = await import('../src/database/seed.js');
const { createRateLimiter } = await import('../src/middleware/rateLimit.js');

let server;
let baseUrl;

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

async function registerUser(email, fullName = 'Test Person', password = 'Secret123') {
  const { status, body } = await call('POST', '/auth/register', { body: { fullName, email, password } });
  assert.equal(status, 201);
  return { token: body.data.token, user: body.data.user };
}

const seatIdsOf = (concertId, count, section = 'GENERAL', offset = 0) =>
  db.prepare('SELECT id FROM seats WHERE concert_id = ? AND section = ? ORDER BY id LIMIT ? OFFSET ?')
    .all(concertId, section, count, offset)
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

describe('POST /api/auth/register', () => {
  test('creates an account, returns a token, and stores only a hash', async () => {
    const { status, body } = await call('POST', '/auth/register', {
      body: { fullName: '  Asha   Rao ', email: 'Asha@Example.com', password: 'Secret123' },
    });
    assert.equal(status, 201);
    assert.equal(body.data.user.fullName, 'Asha Rao');
    assert.equal(body.data.user.email, 'asha@example.com');
    assert.equal(typeof body.data.token, 'string');
    assert.equal(JSON.stringify(body).includes('Secret123'), false);
    assert.equal('passwordHash' in body.data.user, false);

    const stored = db.prepare('SELECT password_hash FROM users WHERE email = ?').get('asha@example.com');
    assert.match(stored.password_hash, /^scrypt\$/);
  });

  test('rejects a duplicate email regardless of letter case', async () => {
    const { status, body } = await call('POST', '/auth/register', {
      body: { fullName: 'Someone Else', email: 'ASHA@example.com', password: 'Secret123' },
    });
    assert.equal(status, 409);
    assert.match(body.error, /already exists/);
  });

  test('validates the input', async () => {
    const cases = [
      [{ email: 'a@b.co', password: 'Secret123' }, /Full name is required/],
      [{ fullName: 'A', email: 'a@b.co', password: 'Secret123' }, /at least 2/],
      [{ fullName: 'Valid Name', email: 'not-an-email', password: 'Secret123' }, /valid email/],
      [{ fullName: 'Valid Name', email: 'a@b.co', password: 'short1' }, /at least 8/],
      [{ fullName: 'Valid Name', email: 'a@b.co', password: 'onlyletters' }, /letter and one number/],
      [{ fullName: 'Valid Name', email: 'a@b.co', password: 'x'.repeat(129) + '1' }, /at most 128/],
      [{ fullName: 'Valid Name', email: 'a@b.co', password: 12345678 }, /Password is required/],
    ];
    for (const [payload, message] of cases) {
      const { status, body } = await call('POST', '/auth/register', { body: payload });
      assert.equal(status, 400, JSON.stringify(payload));
      assert.match(body.error, message);
    }
  });

  test('rejects malformed JSON with 400', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops',
    });
    assert.equal(res.status, 400);
  });
});

describe('POST /api/auth/login, GET /api/auth/me, POST /api/auth/logout', () => {
  test('logs in the seeded demo user (existing password hashing is reused)', async () => {
    const { status, body } = await call('POST', '/auth/login', { body: { email: 'demo@example.com', password: 'Password@123' } });
    assert.equal(status, 200);
    assert.equal(body.data.user.email, 'demo@example.com');

    const me = await call('GET', '/auth/me', { token: body.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.data.id, body.data.user.id);
  });

  test('gives the same error for a wrong password and an unknown email', async () => {
    const wrongPassword = await call('POST', '/auth/login', { body: { email: 'demo@example.com', password: 'Wrong@1234' } });
    const unknownEmail = await call('POST', '/auth/login', { body: { email: 'nobody@example.com', password: 'Wrong@1234' } });
    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownEmail.status, 401);
    assert.deepEqual(wrongPassword.body, unknownEmail.body);
  });

  test('rejects missing, malformed, tampered, expired and unsigned tokens', async () => {
    const { token, user } = await registerUser('tokens@example.com');

    assert.equal((await call('GET', '/auth/me')).status, 401);
    assert.equal((await call('GET', '/auth/me', { token: 'garbage' })).status, 401);
    assert.equal((await call('GET', '/auth/me', { token: token.slice(0, -2) + 'xx' })).status, 401);

    const expired = jwt.sign({}, env.jwtSecret, { subject: String(user.id), expiresIn: -10 });
    assert.equal((await call('GET', '/auth/me', { token: expired })).status, 401);

    const wrongSecret = jwt.sign({}, 'another-secret', { subject: String(user.id) });
    assert.equal((await call('GET', '/auth/me', { token: wrongSecret })).status, 401);

    const unsigned = jwt.sign({}, '', { algorithm: 'none', subject: String(user.id) });
    assert.equal((await call('GET', '/auth/me', { token: unsigned })).status, 401);

    const ghost = jwt.sign({}, env.jwtSecret, { subject: '99999' }); // valid signature, user does not exist
    assert.equal((await call('GET', '/auth/me', { token: ghost })).status, 401);
  });

  test('logout needs a login and answers 204', async () => {
    const { token } = await registerUser('logout@example.com');
    assert.equal((await call('POST', '/auth/logout')).status, 401);
    assert.equal((await call('POST', '/auth/logout', { token })).status, 204);
  });
});

describe('rate limiter', () => {
  test('blocks after the limit with 429 and Retry-After', () => {
    const limiter = createRateLimiter({ max: 2, windowMs: 60_000 });
    const req = { ip: '203.0.113.9' };
    const results = [];
    for (let i = 0; i < 3; i += 1) {
      const res = {
        headers: {},
        set(k, v) { this.headers[k] = v; },
        status(code) { this.code = code; return this; },
        json() { results.push(this.code); },
      };
      limiter(req, res, () => results.push('next'));
      if (i === 2) assert.ok(Number(res.headers['Retry-After']) > 0);
    }
    assert.deepEqual(results, ['next', 'next', 429]);
  });
});

describe('POST /api/bookings', () => {
  test('requires a login', async () => {
    const { status } = await call('POST', '/bookings', { body: { concertId: 1, seatIds: [1] } });
    assert.equal(status, 401);
  });

  test('holds seats (PENDING), takes prices from the database and marks the seats unavailable', async () => {
    const { token, user } = await registerUser('buyer@example.com');
    const seatIds = [...seatIdsOf(1, 2, 'GENERAL'), ...seatIdsOf(1, 1, 'VIP')];
    const expected = db.prepare(`SELECT SUM(price) AS t FROM seats WHERE id IN (${seatIds.join(',')})`).get().t;

    const before = (await call('GET', '/concerts/1')).body.data.availableSeats;
    const { status, body } = await call('POST', '/bookings', {
      token,
      // A tampered client sending its own prices / user is simply ignored.
      body: { concertId: 1, seatIds, totalPaise: 1, userId: 999, prices: [1, 1, 1] },
    });
    assert.equal(status, 201);
    assert.equal(body.data.status, 'PENDING');
    assert.ok(Date.parse(body.data.holdExpiresAt) > Date.now(), 'a hold has a future expiry');
    assert.equal(body.data.totalPaise, expected);
    assert.match(body.data.reference, /^CB-[A-Z2-9]{8}$/);
    assert.equal(body.data.seats.length, 3);
    assert.equal(body.data.concert.id, 1);
    assert.equal(db.prepare('SELECT user_id FROM bookings WHERE booking_reference = ?').get(body.data.reference).user_id, user.id);

    const seatsRes = await call('GET', '/concerts/1/seats');
    for (const seat of seatsRes.body.data.filter((s) => seatIds.includes(s.id))) assert.equal(seat.isAvailable, false);
    assert.equal((await call('GET', '/concerts/1')).body.data.availableSeats, before - 3);
  });

  test('refuses a seat that is already booked (409) and books nothing from that request', async () => {
    const { token } = await registerUser('late@example.com');
    const [taken] = db.prepare(`
      SELECT seat_id FROM booking_seats WHERE is_active = 1 ORDER BY id LIMIT 1`).all().map((r) => r.seat_id);
    const concertId = db.prepare('SELECT concert_id FROM seats WHERE id = ?').get(taken).concert_id;
    const free = db.prepare(`
      SELECT id FROM seats s WHERE concert_id = ? AND NOT EXISTS
        (SELECT 1 FROM booking_seats WHERE seat_id = s.id AND is_active = 1) LIMIT 1`).get(concertId).id;

    const bookingsBefore = db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n;
    const { status, body } = await call('POST', '/bookings', { token, body: { concertId, seatIds: [free, taken] } });
    assert.equal(status, 409);
    assert.match(body.error, /already booked/);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n, bookingsBefore);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM booking_seats WHERE seat_id = ? AND is_active = 1').get(free).n, 0);
  });

  test('lets exactly one of many simultaneous requests win a seat', async () => {
    const users = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => registerUser(`race${n}@example.com`)));
    const [seatId] = seatIdsOf(2, 1, 'PREMIUM');

    const results = await Promise.all(
      users.map(({ token }) => call('POST', '/bookings', { token, body: { concertId: 2, seatIds: [seatId] } }))
    );
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 5);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM booking_seats WHERE seat_id = ? AND is_active = 1').get(seatId).n, 1);
  });

  test('validates the request', async () => {
    const { token } = await registerUser('validate@example.com');
    const [seat] = seatIdsOf(3, 1);
    const [otherConcertSeat] = seatIdsOf(4, 1);
    const tooMany = seatIdsOf(3, 11, 'GENERAL', 5);

    const cases = [
      [{}, 400, /concertId/],
      [{ concertId: '3', seatIds: [seat] }, 400, /concertId/],
      [{ concertId: 3 }, 400, /at least one seat/],
      [{ concertId: 3, seatIds: [] }, 400, /at least one seat/],
      [{ concertId: 3, seatIds: ['1'] }, 400, /positive integers/],
      [{ concertId: 3, seatIds: [seat, seat] }, 400, /Duplicate/],
      [{ concertId: 3, seatIds: tooMany }, 400, /at most 10/],
      [{ concertId: 3, seatIds: [otherConcertSeat] }, 404, /not found/],
      [{ concertId: 9999, seatIds: [seat] }, 404, /Concert not found/],
    ];
    for (const [payload, expectedStatus, message] of cases) {
      const { status, body } = await call('POST', '/bookings', { token, body: payload });
      assert.equal(status, expectedStatus, JSON.stringify(payload));
      assert.match(body.error, message);
    }
  });

  test('does not allow booking a concert that has already taken place', async () => {
    const { token } = await registerUser('past@example.com');
    const concertId = db.prepare(`
      INSERT INTO concerts (artist_name, concert_title, venue, city, concert_date, concert_time)
      VALUES ('Old Band', 'Old Show', 'Old Hall', 'Pune', '2020-01-01', '19:00')`).run().lastInsertRowid;
    const seatId = db.prepare(`INSERT INTO seats (concert_id, seat_number, section, price) VALUES (?, 'A1', 'GENERAL', 100000)`)
      .run(concertId).lastInsertRowid;

    const { status, body } = await call('POST', '/bookings', { token, body: { concertId, seatIds: [seatId] } });
    assert.equal(status, 409);
    assert.match(body.error, /already taken place/);
  });
});

describe('GET /api/bookings and /api/bookings/:reference', () => {
  test('a user only sees their own bookings', async () => {
    const alice = await registerUser('alice@example.com', 'Alice');
    const bob = await registerUser('bob@example.com', 'Bob');
    const [seat] = seatIdsOf(5, 1, 'GENERAL');

    const made = await call('POST', '/bookings', { token: alice.token, body: { concertId: 5, seatIds: [seat] } });
    assert.equal(made.status, 201);
    const { reference } = made.body.data;

    const aliceList = await call('GET', '/bookings', { token: alice.token });
    assert.equal(aliceList.status, 200);
    assert.equal(aliceList.body.data.length, 1);
    assert.equal(aliceList.body.data[0].reference, reference);
    assert.equal(aliceList.body.data[0].concert.title.length > 0, true);
    assert.equal(aliceList.body.data[0].seats.length, 1);

    assert.equal((await call('GET', '/bookings', { token: bob.token })).body.data.length, 0);

    const own = await call('GET', `/bookings/${reference}`, { token: alice.token });
    assert.equal(own.status, 200);
    assert.equal(own.body.data.reference, reference);
    assert.equal(own.body.data.concert.id, 5);

    // Bob gets the same answer as for a booking that does not exist.
    const foreign = await call('GET', `/bookings/${reference}`, { token: bob.token });
    const missing = await call('GET', '/bookings/CB-ZZZZZZZZ', { token: bob.token });
    assert.equal(foreign.status, 404);
    assert.deepEqual(foreign.body, missing.body);

    assert.equal((await call('GET', '/bookings/not-a-reference', { token: bob.token })).status, 400);
    assert.equal((await call('GET', `/bookings/${reference}`)).status, 401);
  });
});
