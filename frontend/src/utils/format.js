// Display helpers. The API sends prices as integer paise and dates/times as plain strings.

const priceFormat = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatPrice(paise) {
  return Number.isFinite(paise) ? priceFormat.format(paise / 100) : null;
}

// 'YYYY-MM-DD' parsed as a local date; new Date('2027-02-13') would be UTC and can show the wrong day.
function parseDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
}

export function formatDate(value) {
  const date = parseDate(value);
  return date
    ? date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    : null;
}

export function dateParts(value) {
  const date = parseDate(value);
  if (!date) return null;
  return {
    day: date.toLocaleDateString('en-GB', { day: 'numeric' }),
    month: date.toLocaleDateString('en-GB', { month: 'short' }),
  };
}

// '19:30' -> '7:30 PM'
export function formatTime(value) {
  const match = /^(\d{2}):(\d{2})$/.exec(value ?? '');
  if (!match) return null;
  const hours = Number(match[1]);
  return `${hours % 12 || 12}:${match[2]} ${hours >= 12 ? 'PM' : 'AM'}`;
}

// Today as YYYY-MM-DD in the visitor's timezone, used to ask the API for upcoming concerts.
export function todayISO() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function formatCategoryName(name) {
  if (!name) return '';
  return name === 'VIP' ? 'VIP' : name.charAt(0) + name.slice(1).toLowerCase();
}

// Returns null when the API did not send seat counts, so callers can simply hide the line.
export function seatSummary(availableSeats, totalSeats) {
  if (!Number.isFinite(availableSeats) || !Number.isFinite(totalSeats) || totalSeats <= 0) return null;
  return availableSeats === 0 ? 'Sold out' : `${availableSeats} of ${totalSeats} seats available`;
}

// ISO timestamp (UTC, as stored by the API) -> "9 Dec 2026, 3:05 pm" in the visitor's timezone.
export function formatDateTime(value) {
  const date = new Date(value ?? '');
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

// 125000 -> "2:05"
export function formatCountdown(ms) {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export const STATUS_LABEL = { CONFIRMED: 'Confirmed', PENDING: 'Awaiting payment', CANCELLED: 'Cancelled', EXPIRED: 'Expired' };

export const PAYMENT_METHOD_LABEL = { CARD: 'Card', UPI: 'UPI' };
