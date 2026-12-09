import { generateBookingReference } from '../../utils/bookingReference.js';
import {
  BookingNotFoundError,
  InvalidStatusChangeError,
  SeatNotFoundError,
  SeatUnavailableError,
  BookingError,
} from '../errors.js';

const MAX_SEATS_PER_BOOKING = 10;

// Allowed status transitions. CANCELLED and EXPIRED are final.
const TRANSITIONS = {
  PENDING: ['CONFIRMED', 'CANCELLED', 'EXPIRED'],
  CONFIRMED: ['CANCELLED'],
  CANCELLED: [],
  EXPIRED: [],
};

export function createBookingRepository(db) {
  const insertBooking = db.prepare(`
    INSERT INTO bookings (user_id, concert_id, total_amount, booking_status, booking_reference)
    VALUES (?, ?, ?, 'PENDING', ?)
  `);
  const insertLine = db.prepare(
    'INSERT INTO booking_seats (booking_id, seat_id, price) VALUES (?, ?, ?)'
  );
  const bookingById = db.prepare('SELECT * FROM bookings WHERE id = ?');
  const bookingByRef = db.prepare('SELECT * FROM bookings WHERE booking_reference = ?');
  const linesForBooking = db.prepare(`
    SELECT bs.seat_id, s.seat_number, s.section, bs.price
    FROM booking_seats bs JOIN seats s ON s.id = bs.seat_id
    WHERE bs.booking_id = ?
    ORDER BY bs.id
  `);
  const bookingsForUser = db.prepare(`
    SELECT b.*, c.artist_name, c.concert_title, c.venue, c.city, c.concert_date, c.concert_time
    FROM bookings b JOIN concerts c ON c.id = b.concert_id
    WHERE b.user_id = ?
    ORDER BY b.created_at DESC, b.id DESC
  `);
  const setStatus = db.prepare('UPDATE bookings SET booking_status = ? WHERE id = ?');

  function withSeats(booking) {
    return booking ? { ...booking, seats: linesForBooking.all(booking.id) } : undefined;
  }

  // db.transaction wraps the function in BEGIN / COMMIT, and ROLLBACK on any thrown error,
  // so a booking is all-or-nothing: either the booking AND every seat line are saved, or nothing is.
  // `.immediate()` starts it as BEGIN IMMEDIATE, taking the write lock up front, so two
  // requests cannot both read "seat is free" and then both write.
  const createTx = db.transaction((userId, concertId, seatIds) => {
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
    const info = insertBooking.run(userId, concertId, total, generateBookingReference());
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

  return {
    /** Creates a PENDING booking holding the given seats. Returns the booking with its seats. */
    create({ userId, concertId, seatIds }) {
      const unique = [...new Set(seatIds)];
      if (unique.length === 0) throw new BookingError('Select at least one seat');
      if (unique.length !== seatIds.length) throw new BookingError('Duplicate seats in request');
      if (unique.length > MAX_SEATS_PER_BOOKING) {
        throw new BookingError(`You can book at most ${MAX_SEATS_PER_BOOKING} seats at once`);
      }

      let bookingId;
      try {
        bookingId = createTx.immediate(userId, concertId, unique);
      } catch (err) {
        // Safety net: if the partial unique index fires (e.g. a second process wrote in
        // between), report it as a normal "seat taken" error instead of a raw SQLite error.
        if (err.code === 'SQLITE_CONSTRAINT_UNIQUE' && /booking_seats\.seat_id/.test(err.message)) {
          throw new SeatUnavailableError(unique);
        }
        throw err;
      }
      return withSeats(bookingById.get(bookingId));
    },

    confirm(bookingId) {
      changeStatusTx.immediate(bookingId, 'CONFIRMED');
      return withSeats(bookingById.get(bookingId));
    },
    cancel(bookingId) {
      changeStatusTx.immediate(bookingId, 'CANCELLED');
      return withSeats(bookingById.get(bookingId));
    },
    expire(bookingId) {
      changeStatusTx.immediate(bookingId, 'EXPIRED');
      return withSeats(bookingById.get(bookingId));
    },

    findById: (id) => withSeats(bookingById.get(id)),
    findByReference: (ref) => withSeats(bookingByRef.get(ref)),
    listForUser: (userId) => bookingsForUser.all(userId).map(withSeats),
  };
}
