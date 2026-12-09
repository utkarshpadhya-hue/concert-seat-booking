import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import StateMessage from '../components/StateMessage.jsx';
import { useMyBookings } from '../hooks/useBookings.js';
import { useCountdown } from '../hooks/useCountdown.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { formatCountdown, formatDate, formatDateTime, formatPrice, formatTime, STATUS_LABEL } from '../utils/format.js';

const TABS = [
  { id: 'upcoming', label: 'Upcoming', empty: 'No upcoming bookings', emptyText: 'Seats you hold or have paid for, for concerts that have not happened yet, show up here.' },
  { id: 'previous', label: 'Previous', empty: 'No previous bookings', emptyText: 'Past concerts and cancelled or expired bookings will show up here.' },
];

// A confirmed booking for a concert that is over reads "Completed" rather than "Confirmed".
const statusLabel = (booking) => (booking.status === 'CONFIRMED' && !booking.isUpcoming ? 'Completed' : STATUS_LABEL[booking.status] ?? booking.status);

// Live "held for m:ss" line for an unpaid booking; reloads the list when the hold runs out so it moves to Previous.
function HoldLeft({ holdExpiresAt, onExpire }) {
  const msLeft = useCountdown(holdExpiresAt);
  useEffect(() => {
    if (msLeft === 0) onExpire();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msLeft === 0]);
  return <p className="booking-item__hold" role="timer">Seats held for {formatCountdown(msLeft ?? 0)}</p>;
}

export default function MyBookings() {
  useDocumentTitle('My bookings');
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.id === params.get('tab')) ?? TABS[0];
  const { status, data, error, retry } = useMyBookings(tab.id);
  const bookings = data?.data ?? [];

  return (
    <div className="container page">
      <div className="page-header">
        <h1>My bookings</h1>
        <p>Your tickets, payments and booking IDs. <Link to="/profile" className="text-link">Manage your account</Link></p>
      </div>

      <div className="tabs" role="tablist" aria-label="Bookings">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={t.id === tab.id}
            className={`tab${t.id === tab.id ? ' is-active' : ''}`}
            onClick={() => setParams(t.id === 'upcoming' ? {} : { tab: t.id }, { replace: true })}
          >
            {t.label}
          </button>
        ))}
      </div>

      {status === 'error' ? (
        <StateMessage tone="error" title="We couldn't load your bookings" actions={<button type="button" className="button button--primary" onClick={retry}>Try again</button>}>
          {error.message}
        </StateMessage>
      ) : status !== 'success' ? (
        <div role="status" aria-label="Loading bookings" className="booking-list">
          {[0, 1].map((n) => <div key={n} className="skeleton skeleton--block" aria-hidden="true" />)}
        </div>
      ) : bookings.length === 0 ? (
        <StateMessage title={tab.empty} actions={<Link to="/concerts" className="button button--primary">Explore Concerts</Link>}>
          {tab.emptyText}
        </StateMessage>
      ) : (
        <ul className="booking-list">
          {bookings.map((booking) => (
            <li key={booking.id} className="booking-item">
              <div className="booking-item__main">
                <p className={`status status--${booking.status.toLowerCase()}`}>{statusLabel(booking)}</p>
                <h2>
                  <Link to={`/bookings/${booking.reference}`} className="booking-item__link">{booking.concert.title}</Link>
                </h2>
                <p className="booking-item__meta">
                  {booking.concert.artistName} · {[formatDate(booking.concert.date), formatTime(booking.concert.time)].filter(Boolean).join(' · ')}
                </p>
                <p className="booking-item__meta">{[booking.concert.venue, booking.concert.city].filter(Boolean).join(', ')}</p>
                <p className="booking-item__meta">
                  {booking.seats.length} {booking.seats.length === 1 ? 'seat' : 'seats'}: {booking.seats.map((seat) => seat.seatNumber).join(', ')}
                </p>
                {booking.status === 'PENDING' && <HoldLeft holdExpiresAt={booking.holdExpiresAt} onExpire={retry} />}
                <div className="booking-item__actions">
                  {booking.status === 'PENDING' && <Link to={`/checkout/${booking.reference}`} className="button button--primary">Pay now</Link>}
                  <Link to={`/bookings/${booking.reference}`} className="button button--outline">
                    {booking.status === 'CONFIRMED' ? 'View receipt' : 'View details'}
                  </Link>
                </div>
              </div>
              <div className="booking-item__side">
                <strong>{formatPrice(booking.totalPaise)}</strong>
                <span>{booking.reference}</span>
                {formatDateTime(booking.createdAt) && <small>{formatDateTime(booking.createdAt)}</small>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
