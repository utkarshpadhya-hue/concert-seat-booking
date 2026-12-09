import { api } from '../services/api.js';
import { useFetch } from './useFetch.js';

// GET /api/bookings?scope=... (the logged-in user's bookings; scope is 'upcoming' or 'previous')
export function useMyBookings(scope) {
  return useFetch((signal) => api.getMyBookings({ scope }, { signal }), `my-bookings:${scope ?? 'all'}`);
}

// GET /api/bookings/:reference
export function useBooking(reference) {
  return useFetch((signal) => api.getBooking(reference, { signal }), reference);
}

// GET /api/concerts/:id/seats. Call `retry()` to reload the seats (e.g. after someone else took one).
export function useConcertSeats(concertId, enabled = true) {
  return useFetch((signal) => api.getConcertSeats(concertId, undefined, { signal }), concertId, enabled);
}
