import { bookings, concerts } from '../database/index.js';
import { HttpError } from '../utils/httpError.js';
import { chargeSimulated } from '../services/paymentGateway.js';
import { parseBookingListQuery, parseBookingReference, parseCreateBookingBody } from '../validators/booking.validator.js';
import { parsePaymentBody } from '../validators/payment.validator.js';

// Works for a full concerts row and for the concert columns joined onto a booking listing row.
function toConcertSummary(concertId, row) {
  return {
    id: concertId,
    title: row.concert_title,
    artistName: row.artist_name,
    venue: row.venue,
    city: row.city,
    date: row.concert_date,
    time: row.concert_time,
    bannerImage: row.banner_image ?? null,
  };
}

// Today as YYYY-MM-DD (UTC). Concert dates are plain venue-local dates, so a concert is only treated as
// "over" once its whole date is before today; that never rejects a show that is still on tonight.
const todayISO = () => new Date().toISOString().slice(0, 10);

function toPayment(row) {
  return {
    transactionId: row.transaction_id,
    method: row.method,
    status: row.payment_status,
    detail: row.payment_detail, // masked, e.g. "Visa ending 1111"
    amountPaise: row.amount,
    failureReason: row.failure_reason,
    createdAt: row.created_at,
  };
}

function toBooking(booking, concertRow) {
  const active = booking.booking_status === 'PENDING' || booking.booking_status === 'CONFIRMED';
  const payments = booking.payments.map(toPayment);
  return {
    id: booking.id,
    reference: booking.booking_reference,
    status: booking.booking_status,
    totalPaise: booking.total_amount,
    createdAt: booking.created_at,
    // Only set while the seats are held and unpaid; the client shows a countdown from it.
    holdExpiresAt: booking.booking_status === 'PENDING' ? booking.hold_expires_at : null,
    // Upcoming = still valid (held or paid) for a concert that has not taken place yet.
    isUpcoming: active && concertRow.concert_date >= todayISO(),
    payment: payments.find((p) => p.status === 'SUCCESS') ?? null, // the receipt data
    failedPaymentAttempts: payments.filter((p) => p.status === 'FAILED').length,
    concert: toConcertSummary(booking.concert_id, concertRow),
    seats: booking.seats.map((seat) => ({
      id: seat.seat_id,
      seatNumber: seat.seat_number,
      section: seat.section,
      pricePaise: seat.price,
    })),
  };
}

/**
 * POST /api/bookings   body: { concertId, seatIds: [..] }
 * The user comes from the token, never from the body, and seat prices come from the database, never from the client.
 * Booking is a single transaction (see booking.repository.js); a seat that is taken in the meantime gives a 409.
 * The booking starts PENDING: its seats are held for HOLD_MINUTES. POST /:reference/pay confirms it.
 */
export function createBooking(req, res) {
  const { concertId, seatIds } = parseCreateBookingBody(req.body);

  const concert = concerts.findById(concertId);
  if (!concert) throw new HttpError(404, 'Concert not found');
  if (concert.concert_date < todayISO()) throw new HttpError(409, 'This concert has already taken place');

  // The seats are HELD (booking is PENDING) until the payment succeeds or the hold runs out.
  const booking = bookings.create({ userId: req.user.id, concertId, seatIds });
  res.status(201).json({ data: toBooking(booking, concert), meta: { holdMinutes: bookings.holdMinutes } });
}

/**
 * GET /api/bookings?scope=upcoming|previous|all
 * upcoming: held or paid bookings for concerts that have not happened yet, soonest first.
 * previous: past concerts plus cancelled and expired bookings, most recent first. all: newest booking first.
 */
export function listMyBookings(req, res) {
  const { scope } = parseBookingListQuery(req.query);
  let list = bookings.listForUser(req.user.id).map((row) => toBooking(row, row));

  if (scope === 'upcoming') {
    list = list.filter((b) => b.isUpcoming).sort((a, b) => `${a.concert.date}${a.concert.time}`.localeCompare(`${b.concert.date}${b.concert.time}`));
  } else if (scope === 'previous') {
    list = list.filter((b) => !b.isUpcoming).sort((a, b) => `${b.concert.date}${b.concert.time}`.localeCompare(`${a.concert.date}${a.concert.time}`));
  }
  res.json({ data: list, meta: { total: list.length, scope } });
}

/** GET /api/bookings/:reference: one of the logged-in user's bookings. */
export function getMyBooking(req, res) {
  const booking = findOwnBooking(req);
  res.json({ data: toBooking(booking, concerts.findById(booking.concert_id)) });
}

function findOwnBooking(req) {
  const booking = bookings.findByReference(parseBookingReference(req.params.reference));
  // Someone else's booking looks exactly like a missing one, so references cannot be probed.
  if (!booking || booking.user_id !== req.user.id) throw new HttpError(404, 'Booking not found');
  return booking;
}

/**
 * POST /api/bookings/:reference/pay   body: { method: 'CARD' | 'UPI', ...details }
 * SIMULATED payment (see services/paymentGateway.js). Approved: the booking becomes CONFIRMED (200).
 * Declined: 402, the hold stays so the user can try again, until MAX_FAILED_PAYMENTS declines release the seats.
 * The amount is always the booking total stored on the server; the client cannot choose what to pay.
 */
export function payForBooking(req, res) {
  const booking = findOwnBooking(req);
  const payment = parsePaymentBody(req.body);

  const result = bookings.pay(booking.id, payment.method, () => chargeSimulated(payment));
  const data = toBooking(result.booking, concerts.findById(booking.concert_id));

  if (!result.approved) {
    return res.status(402).json({ error: result.failureReason, data, meta: { attemptsRemaining: result.attemptsRemaining } });
  }
  return res.json({ data });
}

/** POST /api/bookings/:reference/cancel: gives up an unpaid hold; the seats are released immediately. */
export function cancelMyBooking(req, res) {
  const booking = findOwnBooking(req);
  const released = bookings.releaseHold(booking.id);
  res.json({ data: toBooking(released, concerts.findById(booking.concert_id)) });
}
