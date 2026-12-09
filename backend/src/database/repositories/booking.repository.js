import { generateBookingReference } from '../../utils/bookingReference.js';
import {
  BookingError,
  BookingNotFoundError,
  HoldExpiredError,
  InvalidStatusChangeError,
  SeatNotFoundError,
  SeatUnavailableError,
} from '../errors.js';

const MAX_SEATS_PER_BOOKING = 10;
// After this many declined payments the hold is released, so a seat cannot be blocked forever by retries.
export const MAX_FAILED_PAYMENTS = 3;

// Allowed status transitions. CANCELLED and EXPIRED are final.
const TRANSITIONS = {
  PENDING: ['CONFIRMED', 'CANCELLED', 'EXPIRED'],
  CONFIRMED: ['CANCELLED'],
  CANCELLED: [],
  EXPIRED: [],
};

/**
 * Seat lifecycle (Phase 5-7):
 *   AVAILABLE --create()--> HELD (booking PENDING, lapses at hold_expires_at)
 *   HELD --pay() approved--> BOOKED (booking CONFIRMED)
 *   HELD --releaseHold() / hold lapses / too many failed payments--> AVAILABLE again
 * A seat is "taken" exactly while it has a booking_seats row with is_active = 1, so the Phase 2 partial unique
 * index guards holds and bookings alike. Lapsed holds are released lazily (releaseExpiredHolds runs before every
 * seat read and every booking write) and by a background timer in server.js.
 *
 * `clock` is injectable so tests can move time without waiting.
 */
export function createBookingRepository(db, { holdMinutes = 10, clock = () => new Date() } = {}) {
  const nowIso = () => clock().toISOString();

  const insertBooking = db.prepare(`
    INSERT INTO bookings (user_id, concert_id, total_amount, booking_status, booking_reference, hold_expires_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertLine = db.prepare('INSERT INTO booking_seats (booking_id, seat_id, price) VALUES (?, ?, ?)');
  const bookingById = db.prepare('SELECT * FROM bookings WHERE id = ?');
  const bookingByRef = db.prepare('SELECT * FROM bookings WHERE booking_reference = ?');
  const linesForBooking = db.prepare(`
    SELECT bs.seat_id, s.seat_number, s.section, bs.price
    FROM booking_seats bs JOIN seats s ON s.id = bs.seat_id
    WHERE bs.booking_id = ?
    ORDER BY bs.id
  `);
  const paymentsForBooking = db.prepare(`
    SELECT transaction_id, method, payment_status, payment_detail, failure_reason, amount, created_at
    FROM payments WHERE booking_id = ? ORDER BY id
  `);
  const bookingsForUser = db.prepare(`
    SELECT b.*, c.artist_name, c.concert_title, c.venue, c.city, c.concert_date, c.concert_time, c.banner_image
    FROM bookings b JOIN concerts c ON c.id = b.concert_id
    WHERE b.user_id = ?
    ORDER BY b.created_at DESC, b.id DESC
  `);
  // Clearing hold_expires_at on every status change: only a live PENDING booking has a timer.
  const setStatus = db.prepare('UPDATE bookings SET booking_status = ?, hold_expires_at = NULL WHERE id = ?');
  const expireLapsed = db.prepare(`
    UPDATE bookings SET booking_status = 'EXPIRED', hold_expires_at = NULL
    WHERE booking_status = 'PENDING' AND hold_expires_at IS NOT NULL AND hold_expires_at <= ?
  `);
  const insertPayment = db.prepare(`
    INSERT INTO payments (booking_id, amount, method, payment_status, transaction_id, payment_detail, failure_reason)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const failedPayments = db.prepare("SELECT COUNT(*) AS n FROM payments WHERE booking_id = ? AND payment_status = 'FAILED'");

  function hydrate(booking) {
    return booking
      ? { ...booking, seats: linesForBooking.all(booking.id), payments: paymentsForBooking.all(booking.id) }
      : undefined;
  }

  /** Releases every hold whose time is up (the trigger frees their seats). Returns how many were released. */
  function releaseExpiredHolds() {
    return expireLapsed.run(nowIso()).changes;
  }

  // db.transaction wraps the function in BEGIN / COMMIT, and ROLLBACK on any thrown error,
  // so a booking is all-or-nothing: either the booking AND every seat line are saved, or nothing is.
  // `.immediate()` starts it as BEGIN IMMEDIATE, taking the write lock up front, so two
  // requests cannot both read "seat is free" and then both write.
  const createTx = db.transaction((userId, concertId, seatIds, status) => {
    releaseExpiredHolds(); // a lapsed hold must not block these seats
    const placeholders = seatIds.map(() => '?').join(',');

    // Only seats of THIS concert are considered.
    const seats = db
      .prepare(`SELECT id, price FROM seats WHERE concert_id = ? AND id IN (${placeholders})`)
      .all(concertId, ...seatIds);
    if (seats.length !== seatIds.length) {
      const found = new Set(seats.map((s) => s.id));
      throw new SeatNotFoundError(seatIds.filter((id) => !found.has(id)));
    }

    // Friendly pre-check, so the error can list exactly which seats are taken.
    const taken = db
      .prepare(`SELECT seat_id FROM booking_seats WHERE is_active = 1 AND seat_id IN (${placeholders})`)
      .all(...seatIds)
      .map((r) => r.seat_id);
    if (taken.length > 0) throw new SeatUnavailableError(taken);

    // Prices come from the seats table, never from the client.
    const total = seats.reduce((sum, s) => sum + s.price, 0);
    const holdUntil = status === 'PENDING' ? new Date(clock().getTime() + holdMinutes * 60_000).toISOString() : null;
    const info = insertBooking.run(userId, concertId, total, status, generateBookingReference(), holdUntil);
    for (const seat of seats) insertLine.run(info.lastInsertRowid, seat.id, seat.price);

    return info.lastInsertRowid;
  });

  const changeStatusTx = db.transaction((bookingId, newStatus) => {
    const booking = bookingById.get(bookingId);
    if (!booking) throw new BookingNotFoundError(bookingId);
    if (!TRANSITIONS[booking.booking_status].includes(newStatus)) {
      throw new InvalidStatusChangeError(booking.booking_status, newStatus);
    }
    // The trigger trg_bookings_status_sync releases or re-activates the seat lines.
    setStatus.run(newStatus, bookingId);
  });

  // Gives up a hold that is still unpaid. Done in one transaction with the status check, so it can never
  // cancel a booking that a payment confirmed a moment earlier.
  const releaseHoldTx = db.transaction((bookingId) => {
    releaseExpiredHolds();
    const booking = bookingById.get(bookingId);
    if (!booking) throw new BookingNotFoundError(bookingId);
    if (booking.booking_status === 'EXPIRED') throw new HoldExpiredError();
    if (booking.booking_status !== 'PENDING') throw new BookingError('Only an unpaid booking can be released', 409);
    setStatus.run('CANCELLED', bookingId);
  });

  // One payment attempt. The booking is re-checked INSIDE the write lock, so a hold that lapsed, was released,
  // or was already paid can never be charged (or charged twice). `charge(booking)` is the gateway call; it is
  // synchronous here because the gateway is simulated.
  const payTx = db.transaction((bookingId, method, charge) => {
    releaseExpiredHolds();
    const booking = bookingById.get(bookingId);
    if (!booking) throw new BookingNotFoundError(bookingId);
    if (booking.booking_status === 'EXPIRED') throw new HoldExpiredError();
    if (booking.booking_status !== 'PENDING') throw new BookingError('This booking is not waiting for payment', 409);

    const result = charge(booking);
    insertPayment.run(
      bookingId, booking.total_amount, method, result.approved ? 'SUCCESS' : 'FAILED',
      result.transactionId, result.detail, result.failureReason ?? null
    );

    if (result.approved) {
      setStatus.run('CONFIRMED', bookingId);
      return { approved: true, attemptsRemaining: null, failureReason: null };
    }
    const attemptsRemaining = Math.max(0, MAX_FAILED_PAYMENTS - failedPayments.get(bookingId).n);
    if (attemptsRemaining === 0) setStatus.run('CANCELLED', bookingId); // too many failures: release the seats
    return { approved: false, attemptsRemaining, failureReason: result.failureReason };
  });

  return {
    holdMinutes,
    releaseExpiredHolds,

    /**
     * Books the given seats in ONE transaction and returns the booking with its seats.
     * `status` is PENDING (default: seats are HELD for `holdMinutes`, awaiting payment) or CONFIRMED (booked straight away).
     */
    create({ userId, concertId, seatIds, status = 'PENDING' }) {
      if (!['PENDING', 'CONFIRMED'].includes(status)) throw new BookingError('A new booking must be PENDING or CONFIRMED');
      const unique = [...new Set(seatIds)];
      if (unique.length === 0) throw new BookingError('Select at least one seat');
      if (unique.length !== seatIds.length) throw new BookingError('Duplicate seats in request');
      if (unique.length > MAX_SEATS_PER_BOOKING) {
        throw new BookingError(`You can book at most ${MAX_SEATS_PER_BOOKING} seats at once`);
      }

      let bookingId;
      try {
        bookingId = createTx.immediate(userId, concertId, unique, status);
      } catch (err) {
        // Safety net: if the partial unique index fires (e.g. a second process wrote in
        // between), report it as a normal "seat taken" error instead of a raw SQLite error.
        if (err.code === 'SQLITE_CONSTRAINT_UNIQUE' && /booking_seats\.seat_id/.test(err.message)) {
          throw new SeatUnavailableError(unique);
        }
        throw err;
      }
      return hydrate(bookingById.get(bookingId));
    },

    confirm(bookingId) {
      changeStatusTx.immediate(bookingId, 'CONFIRMED');
      return hydrate(bookingById.get(bookingId));
    },
    cancel(bookingId) {
      changeStatusTx.immediate(bookingId, 'CANCELLED');
      return hydrate(bookingById.get(bookingId));
    },
    expire(bookingId) {
      changeStatusTx.immediate(bookingId, 'EXPIRED');
      return hydrate(bookingById.get(bookingId));
    },

    /** User gives up an unpaid hold; the seats become available at once. */
    releaseHold(bookingId) {
      releaseHoldTx.immediate(bookingId);
      return hydrate(bookingById.get(bookingId));
    },

    /** One payment attempt. Returns { booking, approved, attemptsRemaining, failureReason }. */
    pay(bookingId, method, charge) {
      const outcome = payTx.immediate(bookingId, method, charge);
      return { ...outcome, booking: hydrate(bookingById.get(bookingId)) };
    },

    findById: (id) => hydrate(bookingById.get(id)),
    findByReference(ref) {
      releaseExpiredHolds(); // so a hold that has lapsed is reported as EXPIRED, not PENDING
      return hydrate(bookingByRef.get(ref));
    },
    listForUser(userId) {
      releaseExpiredHolds();
      return bookingsForUser.all(userId).map(hydrate);
    },
  };
}
