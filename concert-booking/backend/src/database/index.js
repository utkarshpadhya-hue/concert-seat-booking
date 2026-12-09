// Single entry point for database access from controllers:
//   import { users, concerts, seats, bookings } from '../database/index.js';
import db from './db.js';
import { createUserRepository } from './repositories/user.repository.js';
import { createConcertRepository } from './repositories/concert.repository.js';
import { createSeatRepository } from './repositories/seat.repository.js';
import { createBookingRepository } from './repositories/booking.repository.js';

export { db };
export const users = createUserRepository(db);
export const concerts = createConcertRepository(db);
export const seats = createSeatRepository(db);
export const bookings = createBookingRepository(db);
