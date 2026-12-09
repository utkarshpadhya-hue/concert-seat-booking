import { Link, useLocation, useParams } from 'react-router-dom';
import BookingSummary from '../components/BookingSummary.jsx';
import StateMessage from '../components/StateMessage.jsx';
import { useBooking } from '../hooks/useBookings.js';
import { useCountdown } from '../hooks/useCountdown.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { formatCountdown, formatDateTime, formatPrice, PAYMENT_METHOD_LABEL, STATUS_LABEL } from '../utils/format.js';

// Booking details and receipt: shown right after paying, and reachable later from My Bookings (/bookings/:reference).
export default function BookingConfirmation() {
  const { reference } = useParams();
  const { state } = useLocation();
  const { status, data, error, retry } = useBooking(reference);
  const booking = data?.data;
  useDocumentTitle(booking ? `Booking ${booking.reference}` : 'Booking');
  const msLeft = useCountdown(booking?.status === 'PENDING' ? booking.holdExpiresAt : null);

  if (status === 'error') {
    const notFound = error.status === 404 || error.status === 400;
    return (
      <div className="container page">
        <StateMessage
          level={1}
          tone="error"
          title={notFound ? 'Booking not found' : "We couldn't load this booking"}
          actions={
            <>
              {!notFound && <button type="button" className="button button--primary" onClick={retry}>Try again</button>}
              <Link to="/my-bookings" className="button button--outline">My bookings</Link>
            </>
          }
        >
          {notFound ? 'Check the reference, or look for it under My Bookings.' : error.message}
        </StateMessage>
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="container page" role="status" aria-label="Loading booking">
        <span className="skeleton skeleton--line skeleton--title" aria-hidden="true" />
        <div className="skeleton skeleton--block" style={{ marginTop: 'var(--space-5)' }} aria-hidden="true" />
      </div>
    );
  }

  const { payment } = booking;
  const confirmed = booking.status === 'CONFIRMED';
  const pending = booking.status === 'PENDING';
  const heading = confirmed
    ? state?.justPaid ? "Payment successful. You're going!" : 'Booking confirmed'
    : pending ? 'Waiting for payment' : booking.status === 'EXPIRED' ? 'This seat hold expired' : 'This booking was cancelled';

  return (
    <div className="container container--narrow page">
      <div className="confirmation">
        <p className={`status status--${booking.status.toLowerCase()}`}>{STATUS_LABEL[booking.status] ?? booking.status}</p>
        <h1>{heading}</h1>
        <p className="confirmation__ref">
          Booking ID <strong>{booking.reference}</strong>
        </p>

        {pending && (
          <p className="hold-timer" role="timer" aria-label="Time left to pay">
            Your seats are held for <strong>{formatCountdown(msLeft ?? 0)}</strong>. They are released if the payment is not completed.
          </p>
        )}
        {(booking.status === 'EXPIRED' || booking.status === 'CANCELLED') && (
          <p className="confirmation__time">The seats were released and nothing was charged.</p>
        )}

        <BookingSummary booking={booking} />

        {payment && (
          <section className="confirmation__card receipt" aria-labelledby="receipt-heading">
            <h2 id="receipt-heading">Payment receipt</h2>
            <dl className="receipt__list">
              <div><dt>Booking ID</dt><dd>{booking.reference}</dd></div>
              <div><dt>Transaction ID</dt><dd>{payment.transactionId}</dd></div>
              <div><dt>Paid with</dt><dd>{PAYMENT_METHOD_LABEL[payment.method] ?? payment.method}: {payment.detail}</dd></div>
              <div><dt>Paid on</dt><dd>{formatDateTime(payment.createdAt)}</dd></div>
              <div><dt>Amount paid</dt><dd><strong>{formatPrice(payment.amountPaise)}</strong></dd></div>
            </dl>
            <p className="confirmation__time">Demo payment: no real money was taken.</p>
          </section>
        )}
        {formatDateTime(booking.createdAt) && <p className="confirmation__time">Booked on {formatDateTime(booking.createdAt)}</p>}

        <div className="state-message__actions no-print">
          {pending && <Link to={`/checkout/${booking.reference}`} className="button button--primary">Complete payment</Link>}
          {confirmed && <button type="button" className="button button--primary" onClick={() => window.print()}>Print receipt</button>}
          {!confirmed && !pending && <Link to={`/concerts/${booking.concert.id}/book`} className="button button--primary">Choose seats again</Link>}
          <Link to="/my-bookings" className="button button--outline">My bookings</Link>
          <Link to="/concerts" className="button button--outline">Explore more concerts</Link>
        </div>
      </div>
    </div>
  );
}
