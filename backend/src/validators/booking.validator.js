import { HttpError } from '../utils/httpError.js';

// Keep in sync with MAX_SEATS_PER_BOOKING in booking.repository.js (the repository enforces it too).
const MAX_SEATS = 10;

const badRequest = (message) => new HttpError(400, message);
const isPositiveInt = (value) => Number.isInteger(value) && value > 0;

export function parseCreateBookingBody(body) {
  const { concertId, seatIds } = body ?? {};

  if (!isPositiveInt(concertId)) throw badRequest('"concertId" must be a positive integer');
  if (!Array.isArray(seatIds) || seatIds.length === 0) throw badRequest('Select at least one seat');
  if (seatIds.length > MAX_SEATS) throw badRequest(`You can book at most ${MAX_SEATS} seats at once`);
  if (!seatIds.every(isPositiveInt)) throw badRequest('"seatIds" must be a list of positive integers');
  if (new Set(seatIds).size !== seatIds.length) throw badRequest('Duplicate seats in request');

  return { concertId, seatIds };
}

export function parseBookingReference(value) {
  if (!/^CB-[A-Z0-9]{8}$/.test(value)) throw badRequest('Invalid booking reference');
  return value;
}

const SCOPES = ['all', 'upcoming', 'previous'];

/** GET /api/bookings?scope=upcoming|previous|all (default all) */
export function parseBookingListQuery(query) {
  const scope = query?.scope === undefined ? 'all' : String(query.scope).toLowerCase();
  if (!SCOPES.includes(scope)) throw badRequest(`"scope" must be one of: ${SCOPES.join(', ')}`);
  return { scope };
}
