// Relative URLs: in development Vite proxies /api to the Express server (see vite.config.js).
// This is the only place that talks to the backend; components and hooks go through `api`.

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status; // 0 = server unreachable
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

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error; // a cancelled request is not a failure
    throw new ApiError('Cannot reach the server. Check that the backend is running.', 0);
  }

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  return data;
}

// `options` accepts a fetch `signal` so callers can cancel stale requests.
export const api = {
  getHealth: () => request('/health'),
  getConcerts: (params, options) => request(`/concerts${toQuery(params)}`, options),
  getConcert: (id, options) => request(`/concerts/${id}`, options),
  getConcertSeats: (id, params, options) => request(`/concerts/${id}/seats${toQuery(params)}`, options),
};
