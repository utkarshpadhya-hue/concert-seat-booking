import { useMemo } from 'react';
import { api } from '../services/api.js';
import { useFetch } from './useFetch.js';

// GET /api/concerts with the given query (page, limit, search, city, from, to, sort, order).
export function useConcertList(params) {
  return useFetch((signal) => api.getConcerts(params, { signal }), JSON.stringify(params));
}

// GET /api/concerts/:id. `enabled` is false for ids that can never be valid, so no request is wasted.
export function useConcert(id, enabled = true) {
  return useFetch((signal) => api.getConcert(id, { signal }), id, enabled);
}

// The API has no "list cities" endpoint, so city options are derived from the concerts it returns
// (at most 50, the API's page-size cap). See the README for this limitation.
export function useCityOptions() {
  const { status, data } = useFetch(
    (signal) => api.getConcerts({ limit: 50, sort: 'date', order: 'asc' }, { signal }),
    'city-options'
  );

  const cities = useMemo(() => {
    const counts = new Map();
    (data?.data ?? []).forEach((concert) => {
      if (concert.city) counts.set(concert.city, (counts.get(concert.city) ?? 0) + 1);
    });
    return [...counts]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data]);

  return { cities, status };
}
