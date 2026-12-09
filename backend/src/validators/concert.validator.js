import { HttpError } from '../utils/httpError.js';

const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;
const SORT_FIELDS = ['date', 'title', 'artist', 'price'];
const SORT_ORDERS = ['asc', 'desc'];
// Must match the CHECK constraint on seats.section in schema.sql.
const SECTIONS = ['VIP', 'PREMIUM', 'GENERAL'];

function badRequest(message) {
  return new HttpError(400, message);
}

// Query params can arrive as arrays (?city=a&city=b); only plain strings are accepted.
function readString(query, name) {
  const value = query[name];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw badRequest(`"${name}" must be a single value`);

  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function readPositiveInt(query, name, fallback) {
  const raw = readString(query, name);
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw) || Number(raw) < 1) throw badRequest(`"${name}" must be a positive integer`);
  return Number(raw);
}

function readDate(query, name) {
  const raw = readString(query, name);
  if (raw === undefined) return undefined;

  const isRealDate =
    /^\d{4}-\d{2}-\d{2}$/.test(raw) && new Date(`${raw}T00:00:00Z`).toISOString().slice(0, 10) === raw;
  if (!isRealDate) throw badRequest(`"${name}" must be a valid date in YYYY-MM-DD format`);
  return raw;
}

export function parseConcertId(value) {
  if (!/^\d+$/.test(value) || Number(value) < 1) throw badRequest('Concert id must be a positive integer');
  return Number(value);
}

export function parseConcertListQuery(query) {
  const page = readPositiveInt(query, 'page', 1);
  const limit = readPositiveInt(query, 'limit', DEFAULT_PAGE_SIZE);
  if (limit > MAX_PAGE_SIZE) throw badRequest(`"limit" cannot be greater than ${MAX_PAGE_SIZE}`);

  const sort = readString(query, 'sort') ?? 'date';
  if (!SORT_FIELDS.includes(sort)) throw badRequest(`"sort" must be one of: ${SORT_FIELDS.join(', ')}`);

  const order = (readString(query, 'order') ?? 'asc').toLowerCase();
  if (!SORT_ORDERS.includes(order)) throw badRequest('"order" must be asc or desc');

  const from = readDate(query, 'from');
  const to = readDate(query, 'to');
  if (from && to && from > to) throw badRequest('"from" cannot be later than "to"');

  return {
    page,
    limit,
    sort,
    order,
    search: readString(query, 'search'),
    city: readString(query, 'city'),
    date: readDate(query, 'date'),
    from,
    to,
  };
}

export function parseSeatListQuery(query) {
  const available = readString(query, 'available');
  if (available !== undefined && !['true', 'false'].includes(available)) {
    throw badRequest('"available" must be true or false');
  }

  const section = readString(query, 'section')?.toUpperCase();
  if (section !== undefined && !SECTIONS.includes(section)) {
    throw badRequest(`"section" must be one of: ${SECTIONS.join(', ')}`);
  }

  return { section, onlyAvailable: available === 'true' };
}
