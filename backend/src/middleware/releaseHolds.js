import { bookings } from '../database/index.js';

// Seat and availability reads must never show a seat as held after its hold has run out.
// One indexed UPDATE per request keeps the answer exact without waiting for the background sweep.
export function releaseHolds(req, res, next) {
  bookings.releaseExpiredHolds();
  next();
}
