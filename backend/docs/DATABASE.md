# Database design (Phase 2)

SQLite via `better-sqlite3`. Schema: `src/database/schema.sql`. Money is stored as **integer paise** (Rs 1 = 100 paise).

## Entity relationships

```
users 1 ───< bookings >─── 1 concerts 1 ───< seats
                 │                              │
                 1                              1
                 │                              │
                 └────────< booking_seats >─────┘
                   (join table: which seats are in which booking)
```

| Relationship | Type | Foreign key | On delete |
|---|---|---|---|
| user → bookings | one-to-many | `bookings.user_id → users.id` | RESTRICT (history is kept) |
| concert → seats | one-to-many | `seats.concert_id → concerts.id` | CASCADE (seats belong to the concert) |
| concert → bookings | one-to-many | `bookings.concert_id → concerts.id` | RESTRICT |
| booking → booking_seats | one-to-many | `booking_seats.booking_id → bookings.id` | CASCADE |
| seat → booking_seats | one-to-many | `booking_seats.seat_id → seats.id` | RESTRICT |
| bookings ↔ seats | many-to-many through `booking_seats` | | |

A seat can appear in many booking lines over time (book, cancel, book again) but in only **one active** line at any moment.

## Tables

- **users**: `email` is UNIQUE and case-insensitive. Only `password_hash` is stored (scrypt, salted).
- **concerts**: `concert_date` is `YYYY-MM-DD`, `concert_time` is `HH:MM` (both validated by CHECK).
- **seats**: `section` is one of VIP / PREMIUM / GENERAL. `price` is integer paise. `UNIQUE (concert_id, seat_number)` stops duplicate seat numbers within a concert while allowing the same number in other concerts.
- **bookings**: `booking_status` is PENDING, CONFIRMED, CANCELLED or EXPIRED. `booking_reference` is UNIQUE (e.g. `CB-7K2M9QXA`). `total_amount` is integer paise.
- **booking_seats**: one row per seat in a booking, with a **price snapshot** so later price changes do not rewrite history.

## Booking statuses

| Status | Meaning | Holds seats? | Allowed next |
|---|---|---|---|
| PENDING | created, awaiting payment (future phase) | yes | CONFIRMED, CANCELLED, EXPIRED |
| CONFIRMED | completed | yes | CANCELLED |
| CANCELLED | cancelled | no | final |
| EXPIRED | pending hold timed out | no | final |

Transitions are checked in `booking.repository.js`.

## How double booking is prevented (three layers)

1. **Database constraint (the real guarantee).** `booking_seats.is_active` is 1 while the parent booking is PENDING/CONFIRMED and 0 otherwise. A partial unique index `ux_booking_seats_one_active_per_seat ON booking_seats(seat_id) WHERE is_active = 1` makes a second active booking of the same seat impossible, even for raw SQL. `is_active` is a deliberate copy of data from `bookings`, because SQLite cannot build an index across two tables. Triggers keep it in sync:
   - `trg_booking_seats_before_insert`: a seat line can only be added to an active booking, and only for a seat of the same concert.
   - `trg_bookings_status_sync`: cancelling or expiring a booking releases its seats; re-activating one whose seat was re-booked fails.
   - `trg_bookings_immutable_owner`: a booking's user and concert cannot be changed.
2. **Transaction.** `bookings.create()` runs in one `BEGIN IMMEDIATE` transaction: validate seats, check availability, insert booking, insert lines. Any error rolls everything back, so a booking is never half-saved.
3. **Friendly errors.** The repository throws `SeatUnavailableError` (HTTP 409) listing the taken seats, instead of a raw SQLite error.

## Indexes

| Index | Used for |
|---|---|
| `users.email` (UNIQUE) | login lookup |
| `idx_concerts_city_date`, `idx_concerts_date` | concert listing, filter by city |
| `seats (concert_id, seat_number)` (UNIQUE) | seat lookup and duplicate guard |
| `idx_seats_concert_section` | seat map grouped by section |
| `idx_bookings_user` | "my bookings" |
| `idx_bookings_concert` | admin / availability by concert and status |
| `bookings.booking_reference` (UNIQUE) | lookup by reference |
| `booking_seats (booking_id, seat_id)` (UNIQUE) | lines of a booking |
| `idx_booking_seats_seat` | which bookings include a seat |
| `ux_booking_seats_one_active_per_seat` (partial UNIQUE) | double-booking guard and availability join |

## Code layout

```
src/database/
  schema.sql            tables, indexes, triggers
  init.js               opens a connection, enables foreign keys, applies schema
  db.js                 the app's shared connection (Phase 1 import still works)
  index.js              exports ready-to-use repositories for controllers
  errors.js             SeatUnavailableError, etc. (carry an HTTP status)
  repositories/         ALL SQL lives here (user, concert, seat, booking)
  seedData.js, seed.js  sample data + seed script
tests/database.test.js     36 tests on in-memory databases
tests/concert.api.test.js  concert API tests (HTTP, temp database file)
```

## Concert APIs and this schema (Phase 3A)

The concert APIs read the Phase 2 tables as they are; **no schema change or migration was needed**.

| API concept | Where it comes from |
|---|---|
| Artist, title, venue, city, date, time | columns of `concerts` (`artist_name`, `concert_title`, `venue`, `city`, `concert_date`, `concert_time`) |
| Ticket category | the seat `section` (VIP / PREMIUM / GENERAL); its price is `MIN(seats.price)` per section |
| Starting price | `MIN(seats.price)` across the concert's seats |
| Seat available | the seat has no `booking_seats` row with `is_active = 1` (same rule as `seat.repository.listForConcert`) |

A seat held by a PENDING booking is reported as unavailable, exactly like a CONFIRMED one.

Not adopted from the earlier Phase 3A draft: separate `artists` / `venues` tables, a `ticket_categories` table and
`seats.status` / `seats.held_until`. Availability must come only from `booking_seats`, otherwise there would be two
reservation systems that can disagree. Normalising artists and venues can be done later with a proper migration if needed.

**Future phase:** PENDING bookings hold seats but nothing expires them yet (the `EXPIRED` status exists, no job sets it).
Timed seat locking is therefore not implemented.


## Phase 5-7 additions (schema version 3)

- `bookings.hold_expires_at` (nullable ISO UTC): when a `PENDING` booking's seat hold lapses; `NULL` for every other status.
  Lapsed holds are flipped to `EXPIRED` by `releaseExpiredHolds()`; the existing trigger then frees the seats.
- `payments`: one row per payment attempt (`SUCCESS` or `FAILED`), amount in paise, masked `payment_detail`, unique `transaction_id`.
  `ux_payments_one_success_per_booking` allows at most one `SUCCESS` per booking. Card numbers and CVVs are never stored.
- `revoked_tokens`: logged-out token ids (`jti`) until the token's own expiry.
- Databases created before this version are upgraded automatically by `migrate()` in `init.js`.
