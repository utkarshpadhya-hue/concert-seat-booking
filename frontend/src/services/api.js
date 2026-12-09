// Relative URLs: in development Vite proxies /api to the Express server (see vite.config.js).
// This is the only place that talks to the backend; components and hooks go through `api`.

export class ApiError extends Error {
  constructor(message, status, body = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status; // 0 = server unreachable
    this.data = body.data; // some errors carry data, e.g. a declined payment returns the booking
    this.meta = body.meta;
  }
}

// Drops empty values so URLs stay clean (the backend ignores them anyway).
function toQuery(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  });
  const text = query.toString();
  return text ? `?${text}` : '';
}

// The login token lives in localStorage so a refresh keeps the user logged in. Storage can be blocked
// (private mode, browser settings), so every access is guarded; without it the user just logs in each visit.
const TOKEN_KEY = 'frontrow.token';

export const tokenStore = {
  get() {
    try { return window.localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set(token) {
    try { window.localStorage.setItem(TOKEN_KEY, token); } catch { /* ignore */ }
  },
  clear() {
    try { window.localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  },
};

// AuthContext registers a callback here, so any 401 from a request that carried a token (expired or
// revoked login) logs the user out in one place instead of every page handling it.
let onSessionExpired = null;
export function setSessionExpiredHandler(handler) {
  onSessionExpired = handler;
}

async function request(path, { auth = false, body, headers, ...options } = {}) {
  const token = auth ? tokenStore.get() : null;
  let res;
  try {
    res = await fetch(`/api${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error; // a cancelled request is not a failure
    throw new ApiError('Cannot reach the server. Check that the backend is running.', 0);
  }

  const data = await res.json().catch(() => ({}));

  if (res.status === 401 && token && onSessionExpired) onSessionExpired();
  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status, data);
  }
  return data;
}

// `options` accepts a fetch `signal` so callers can cancel stale requests.
export const api = {
  getHealth: () => request('/health'),
  getConcerts: (params, options) => request(`/concerts${toQuery(params)}`, options),
  getConcert: (id, options) => request(`/concerts/${id}`, options),
  getConcertSeats: (id, params, options) => request(`/concerts/${id}/seats${toQuery(params)}`, options),

  // Accounts (register and login return { data: { token, user } })
  register: (body) => request('/auth/register', { method: 'POST', body }),
  login: (body) => request('/auth/login', { method: 'POST', body }),
  logout: () => request('/auth/logout', { method: 'POST', auth: true }),
  getMe: (options) => request('/auth/me', { auth: true, ...options }),

  // Bookings (all need a login)
  createBooking: (body) => request('/bookings', { method: 'POST', auth: true, body }),
  // scope: 'upcoming' | 'previous' (omit for all)
  getMyBookings: (params, options) => request(`/bookings${toQuery(params)}`, { auth: true, ...options }),
  getBooking: (reference, options) => request(`/bookings/${encodeURIComponent(reference)}`, { auth: true, ...options }),
  // Simulated payment: { method: 'CARD', cardNumber, cardholderName, expiry, cvv } or { method: 'UPI', upiId }.
  // A declined payment rejects with ApiError status 402 (error.data = the booking, error.meta.attemptsRemaining).
  payBooking: (reference, body) => request(`/bookings/${encodeURIComponent(reference)}/pay`, { method: 'POST', auth: true, body }),
  // Gives up an unpaid hold so the seats are released immediately.
  releaseBooking: (reference) => request(`/bookings/${encodeURIComponent(reference)}/cancel`, { method: 'POST', auth: true }),

  // Account
  updateProfile: (body) => request('/users/me', { method: 'PATCH', auth: true, body }),
  changePassword: (body) => request('/users/me/password', { method: 'PUT', auth: true, body }),
};
