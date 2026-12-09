import { pathToFileURL } from 'node:url';
import { hashPassword } from '../utils/password.js';
import { concerts, demoUsers, DEMO_PASSWORD, SEAT_LAYOUT } from './seedData.js';

/** Deletes all rows (children first, because of foreign keys) and resets id counters. */
export function clearData(db) {
  db.transaction(() => {
    db.exec(`
      DELETE FROM payments;
      DELETE FROM revoked_tokens;
      DELETE FROM booking_seats;
      DELETE FROM bookings;
      DELETE FROM seats;
      DELETE FROM concerts;
      DELETE FROM users;
      DELETE FROM sqlite_sequence
        WHERE name IN ('payments', 'booking_seats', 'bookings', 'seats', 'concerts', 'users');
    `);
  })();
}

/**
 * Inserts demo users, concerts and seats inside ONE transaction, so a failure
 * halfway leaves the database untouched. Skips if concerts already exist,
 * which makes `npm run db:seed` safe to run repeatedly.
 */
export function seedDatabase(db, { reset = false } = {}) {
  if (reset) clearData(db);

  const existing = db.prepare('SELECT COUNT(*) AS n FROM concerts').get().n;
  if (existing > 0) {
    return { skipped: true, concerts: existing };
  }

  const insertUser = db.prepare(
    'INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)'
  );
  const insertConcert = db.prepare(`
    INSERT INTO concerts (artist_name, concert_title, description, venue, city,
                          concert_date, concert_time, banner_image)
    VALUES (@artist_name, @concert_title, @description, @venue, @city,
            @concert_date, @concert_time, @banner_image)
  `);
  const insertSeat = db.prepare(
    'INSERT INTO seats (concert_id, seat_number, section, price) VALUES (?, ?, ?, ?)'
  );

  return db.transaction(() => {
    for (const u of demoUsers) {
      insertUser.run(u.fullName, u.email.toLowerCase(), hashPassword(DEMO_PASSWORD));
    }

    let seatCount = 0;
    for (const { prices, ...concert } of concerts) {
      const concertId = insertConcert.run(concert).lastInsertRowid;
      for (const { section, prefix, count } of SEAT_LAYOUT) {
        for (let n = 1; n <= count; n += 1) {
          const seatNumber = `${prefix}-${String(n).padStart(2, '0')}`;
          insertSeat.run(concertId, seatNumber, section, prices[section]);
          seatCount += 1;
        }
      }
    }
    return { skipped: false, users: demoUsers.length, concerts: concerts.length, seats: seatCount };
  })();
}

// Run from the command line: `node src/database/seed.js [--reset]`
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Dynamic import so that merely importing this file (e.g. in tests) never opens the real DB.
  const { default: db } = await import('./db.js');
  const reset = process.argv.includes('--reset');
  const result = seedDatabase(db, { reset });

  if (result.skipped) {
    console.log(`Seed skipped: ${result.concerts} concerts already exist. Use --reset to start over.`);
  } else {
    console.log(
      `Seeded ${result.users} users, ${result.concerts} concerts, ${result.seats} seats` +
        (reset ? ' (after reset).' : '.')
    );
  }
  db.close();
}
