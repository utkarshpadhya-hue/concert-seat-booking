-- =====================================================================
-- Concert Seat Booking: database schema (SQLite)
-- Safe to run on every startup: every statement is IF NOT EXISTS.
--
-- Conventions
--   * Money is stored as INTEGER PAISE (1 rupee = 100 paise). Integers avoid
--     floating point rounding errors (0.1 + 0.2 != 0.3). Convert to rupees
--     only when displaying. CHECK (typeof(x) = 'integer') makes SQLite reject
--     floats and strings, because SQLite columns are otherwise loosely typed.
--   * Timestamps are ISO-8601 UTC text, e.g. 2027-02-14T18:30:00.000Z.
--   * Foreign keys are enforced per connection with PRAGMA foreign_keys = ON
--     (set explicitly in init.js; plain SQLite leaves it OFF by default).
-- =====================================================================

-- ---------------------------------------------------------------------
-- app_meta (from Phase 1): small key/value table for schema versioning
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- ---------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name     TEXT    NOT NULL CHECK (length(trim(full_name)) > 0),
  -- COLLATE NOCASE: "A@x.com" and "a@x.com" count as the same email.
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE CHECK (email LIKE '%_@_%.__%'),
  -- Never store plain passwords. Only a salted hash goes here.
  password_hash TEXT    NOT NULL,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ---------------------------------------------------------------------
-- concerts
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS concerts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  artist_name   TEXT NOT NULL CHECK (length(trim(artist_name)) > 0),
  concert_title TEXT NOT NULL CHECK (length(trim(concert_title)) > 0),
  description   TEXT,
  venue         TEXT NOT NULL,
  city          TEXT NOT NULL,
  -- Date and time are separate text columns in sortable formats
  -- (YYYY-MM-DD and HH:MM, 24-hour, venue local time). SQLite has no date type.
  concert_date  TEXT NOT NULL CHECK (concert_date GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'
                                     AND date(concert_date) = concert_date),
  concert_time  TEXT NOT NULL CHECK (concert_time GLOB '[0-2][0-9]:[0-5][0-9]'),
  banner_image  TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ---------------------------------------------------------------------
-- seats: one row per physical seat PER CONCERT.
-- Seats are stored per concert (not per venue) because price and section
-- layout can differ between shows at the same venue.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS seats (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  -- CASCADE: deleting a concert removes its seats. (Concerts that already have
  -- bookings cannot be deleted at all, because bookings.concert_id is RESTRICT.)
  concert_id  INTEGER NOT NULL REFERENCES concerts(id) ON DELETE CASCADE,
  seat_number TEXT    NOT NULL CHECK (length(trim(seat_number)) > 0),
  section     TEXT    NOT NULL CHECK (section IN ('VIP', 'PREMIUM', 'GENERAL')),
  price       INTEGER NOT NULL CHECK (typeof(price) = 'integer' AND price > 0),  -- paise
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  -- A seat number may repeat across concerts, but never inside one concert.
  UNIQUE (concert_id, seat_number)
);

-- ---------------------------------------------------------------------
-- bookings: one row per checkout. Its seats live in booking_seats.
-- ---------------------------------------------------------------------
-- Statuses:
--   PENDING   seats are held, payment not done yet (still counts as active)
--   CONFIRMED paid / completed                      (active)
--   CANCELLED cancelled by the user or an admin     (seats released)
--   EXPIRED   a pending hold timed out              (seats released)
CREATE TABLE IF NOT EXISTS bookings (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  -- RESTRICT: a user or concert with bookings cannot be deleted. Booking history
  -- must never disappear silently.
  user_id           INTEGER NOT NULL REFERENCES users(id)    ON DELETE RESTRICT,
  concert_id        INTEGER NOT NULL REFERENCES concerts(id) ON DELETE RESTRICT,
  total_amount      INTEGER NOT NULL CHECK (typeof(total_amount) = 'integer' AND total_amount >= 0),  -- paise
  booking_status    TEXT    NOT NULL DEFAULT 'PENDING'
                    CHECK (booking_status IN ('PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED')),
  -- Human-friendly code shown to the customer, e.g. CB-7K2M9QXA.
  booking_reference TEXT    NOT NULL UNIQUE,
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  -- Phase 5: a PENDING booking is a temporary seat HOLD that lapses at this time (ISO UTC).
  -- NULL for CONFIRMED/CANCELLED/EXPIRED bookings. Databases created before Phase 5 get this
  -- column from the migration in init.js, which runs BEFORE this file.
  hold_expires_at   TEXT
);

-- ---------------------------------------------------------------------
-- booking_seats: join table between bookings and seats (many-to-many).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS booking_seats (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  -- CASCADE: deleting a booking removes its seat lines.
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  -- RESTRICT: a seat that appears in any booking line cannot be deleted.
  seat_id    INTEGER NOT NULL REFERENCES seats(id)    ON DELETE RESTRICT,
  -- Price SNAPSHOT (paise) at booking time. If seat prices change later,
  -- old bookings still show what the customer actually paid.
  price      INTEGER NOT NULL CHECK (typeof(price) = 'integer' AND price > 0),
  -- DENORMALISED FLAG, kept in sync by triggers below (do not set it by hand).
  -- 1 = parent booking is PENDING/CONFIRMED, 0 = CANCELLED/EXPIRED.
  -- Why it exists: SQLite cannot make a unique index depend on a column of
  -- ANOTHER table (bookings.booking_status). Copying the "is active" fact here
  -- lets one partial unique index enforce "a seat is in at most one active
  -- booking" inside the database itself, with no race conditions.
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  UNIQUE (booking_id, seat_id)   -- the same seat cannot appear twice in one booking
);

-- ---------------------------------------------------------------------
-- payments (Phase 7): every payment ATTEMPT for a booking, successful or not.
-- This is a SIMULATED gateway: no real money moves, and card numbers / CVVs are never stored.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  -- RESTRICT: payment history must never disappear with a booking.
  booking_id     INTEGER NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  amount         INTEGER NOT NULL CHECK (typeof(amount) = 'integer' AND amount >= 0),  -- paise
  method         TEXT    NOT NULL CHECK (method IN ('CARD', 'UPI')),
  payment_status TEXT    NOT NULL CHECK (payment_status IN ('SUCCESS', 'FAILED')),
  transaction_id TEXT    NOT NULL UNIQUE,                 -- e.g. TXN-9F3K2M7QXA4B
  payment_detail TEXT    NOT NULL,                        -- masked: 'Visa ending 1111' or 'asha@okbank'
  failure_reason TEXT,
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments(booking_id);
-- A booking can be paid for only once, enforced by the database itself.
CREATE UNIQUE INDEX IF NOT EXISTS ux_payments_one_success_per_booking
  ON payments(booking_id) WHERE payment_status = 'SUCCESS';

-- ---------------------------------------------------------------------
-- revoked_tokens (Phase 6): logout adds the token's id (jti) here, so a copied token stops working.
-- Rows are deleted once the token would have expired anyway.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS revoked_tokens (
  jti        TEXT    PRIMARY KEY,
  expires_at INTEGER NOT NULL   -- unix seconds
);

-- ---------------------------------------------------------------------
-- Indexes
-- (UNIQUE constraints above already create indexes on email,
--  booking_reference, seats(concert_id, seat_number) and
--  booking_seats(booking_id, seat_id).)
-- ---------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_concerts_city_date     ON concerts(city, concert_date);
CREATE INDEX IF NOT EXISTS idx_concerts_date          ON concerts(concert_date);
CREATE INDEX IF NOT EXISTS idx_seats_concert_section  ON seats(concert_id, section);
CREATE INDEX IF NOT EXISTS idx_bookings_user          ON bookings(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_concert       ON bookings(concert_id, booking_status);
CREATE INDEX IF NOT EXISTS idx_booking_seats_seat     ON booking_seats(seat_id);
CREATE INDEX IF NOT EXISTS idx_bookings_hold          ON bookings(booking_status, hold_expires_at);

-- THE double-booking guard: at most ONE active booking line per seat.
-- Partial index: only rows with is_active = 1 are indexed and compared.
CREATE UNIQUE INDEX IF NOT EXISTS ux_booking_seats_one_active_per_seat
  ON booking_seats(seat_id) WHERE is_active = 1;

-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------

-- 1) A seat line can only be added to an ACTIVE booking, and only for a seat
--    that belongs to the SAME concert as that booking.
CREATE TRIGGER IF NOT EXISTS trg_booking_seats_before_insert
BEFORE INSERT ON booking_seats
BEGIN
  SELECT RAISE(ABORT, 'Booking does not exist or is not active')
  WHERE NOT EXISTS (
    SELECT 1 FROM bookings
    WHERE id = NEW.booking_id AND booking_status IN ('PENDING', 'CONFIRMED')
  );

  SELECT RAISE(ABORT, 'Seat does not belong to the concert of this booking')
  WHERE NOT EXISTS (
    SELECT 1 FROM bookings b
    JOIN seats s ON s.concert_id = b.concert_id
    WHERE b.id = NEW.booking_id AND s.id = NEW.seat_id
  );
END;

-- 2) Keep booking_seats.is_active in sync when a booking changes status.
--    Cancelling/expiring releases the seats; re-activating a booking whose seat
--    was taken meanwhile fails on the unique index above (and rolls back).
CREATE TRIGGER IF NOT EXISTS trg_bookings_status_sync
AFTER UPDATE OF booking_status ON bookings
BEGIN
  UPDATE booking_seats
  SET is_active = CASE WHEN NEW.booking_status IN ('PENDING', 'CONFIRMED') THEN 1 ELSE 0 END
  WHERE booking_id = NEW.id;
END;

-- 3) A booking cannot be moved to another concert or user after creation.
CREATE TRIGGER IF NOT EXISTS trg_bookings_immutable_owner
BEFORE UPDATE OF user_id, concert_id ON bookings
BEGIN
  SELECT RAISE(ABORT, 'user_id and concert_id of a booking cannot be changed');
END;

-- ---------------------------------------------------------------------
-- Schema version (Phase 5-7 bump it to 3)
-- ---------------------------------------------------------------------
INSERT INTO app_meta (key, value) VALUES ('schema_version', '3')
ON CONFLICT(key) DO UPDATE SET value = excluded.value;
