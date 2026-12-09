import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import BookingSummary from '../components/BookingSummary.jsx';
import StateMessage from '../components/StateMessage.jsx';
import { useBooking } from '../hooks/useBookings.js';
import { useCountdown } from '../hooks/useCountdown.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { api } from '../services/api.js';
import { formatCountdown, formatPrice } from '../utils/format.js';

const TEST_CARD = { cardholderName: 'Demo Customer', cardNumber: '4111 1111 1111 1111', expiry: '12/30', cvv: '123' };

// "4111111111111111" -> "4111 1111 1111 1111"
const groupCardNumber = (value) => value.replace(/\D/g, '').slice(0, 16).replace(/(.{4})/g, '$1 ').trim();
// "1230" -> "12/30"
const formatExpiry = (value) => {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
};

// Step 2 of booking: review, then pay (simulated). The seats are held until the countdown ends.
export default function Checkout() {
  const { reference } = useParams();
  useDocumentTitle('Checkout');
  const query = useBooking(reference);

  // `booking` starts from the server copy and is replaced by newer copies that payment attempts return.
  const [booking, setBooking] = useState(null);
  useEffect(() => {
    if (query.data) setBooking(query.data.data);
  }, [query.data]);

  const [method, setMethod] = useState('CARD');
  const [card, setCard] = useState({ cardholderName: '', cardNumber: '', expiry: '', cvv: '' });
  const [upiId, setUpiId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [attemptsRemaining, setAttemptsRemaining] = useState(null);
  const [notice, setNotice] = useState(''); // why the seats were released, when it was not the timer

  const pending = booking?.status === 'PENDING';
  const msLeft = useCountdown(pending ? booking.holdExpiresAt : null);
  const timeUp = pending && msLeft === 0;

  // When the countdown ends, ask the server (it is the judge): the booking comes back EXPIRED.
  useEffect(() => {
    if (timeUp) query.retry();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp]);

  const setCardField = (field, format = (v) => v) => (event) => setCard((prev) => ({ ...prev, [field]: format(event.target.value) }));

  async function handlePay(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const body = method === 'CARD' ? { method, ...card } : { method, upiId: upiId.trim() };
      await api.payBooking(reference, body);
      // Showing CONFIRMED makes this page redirect (with replace, so Back never returns to a paid payment form).
      setBooking({ ...booking, status: 'CONFIRMED' });
    } catch (err) {
      setError(err.message);
      if (err.status === 402) {
        // Declined: the hold stays, so the person can try again (until the attempts run out).
        if (err.data) setBooking(err.data);
        setAttemptsRemaining(err.meta?.attemptsRemaining ?? null);
        if (err.meta?.attemptsRemaining === 0) setNotice('The payment failed too many times, so your seats were released.');
        setCard((prev) => ({ ...prev, cvv: '' }));
      } else if (err.status === 410 || err.status === 409) {
        query.retry(); // the hold ran out, or the booking changed: reload its real state
      }
      setSubmitting(false);
    }
  }

  async function handleRelease() {
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api.releaseBooking(reference);
      setNotice('You gave up the hold on these seats.');
      setBooking(res.data);
    } catch (err) {
      setError(err.message);
      query.retry();
    }
    setSubmitting(false);
  }

  if (query.status === 'error') {
    const notFound = query.error.status === 404 || query.error.status === 400;
    return (
      <div className="container page">
        <StateMessage
          level={1}
          tone="error"
          title={notFound ? 'Booking not found' : "We couldn't load your checkout"}
          actions={
            <>
              {!notFound && <button type="button" className="button button--primary" onClick={query.retry}>Try again</button>}
              <Link to="/my-bookings" className="button button--outline">My bookings</Link>
            </>
          }
        >
          {notFound ? 'Check the link, or look for the booking under My Bookings.' : query.error.message}
        </StateMessage>
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="container page" role="status" aria-label="Loading checkout">
        <span className="skeleton skeleton--line skeleton--title" aria-hidden="true" />
        <div className="skeleton skeleton--block" style={{ marginTop: 'var(--space-5)' }} aria-hidden="true" />
      </div>
    );
  }

  if (booking.status === 'CONFIRMED') {
    return <Navigate to={`/bookings/${booking.reference}`} replace state={{ justPaid: true }} />;
  }

  if (!pending) {
    const expired = booking.status === 'EXPIRED';
    return (
      <div className="container page">
        <StateMessage
          level={1}
          tone={expired ? 'error' : 'neutral'}
          title={expired ? 'Your seat hold has expired' : 'Your seats were released'}
          actions={
            <>
              <Link to={`/concerts/${booking.concert.id}/book`} className="button button--primary">Choose seats again</Link>
              <Link to="/my-bookings" className="button button--outline">My bookings</Link>
            </>
          }
        >
          {expired
            ? 'The seats were not paid for in time, so they have been released for other people. Nothing was charged.'
            : `${notice || 'This booking was cancelled.'} Nothing was charged.`}
        </StateMessage>
      </div>
    );
  }

  const urgent = msLeft !== null && msLeft <= 60_000;

  return (
    <div className="container page">
      <div className="page-header">
        <h1>Checkout</h1>
        <p>Booking ID <strong>{booking.reference}</strong></p>
      </div>

      <p className={`hold-timer${urgent ? ' hold-timer--urgent' : ''}`} role="timer" aria-label="Time left to pay">
        Your seats are held for <strong>{formatCountdown(msLeft ?? 0)}</strong>. Pay before the time runs out or they are released.
      </p>

      <div className="seat-layout checkout-layout">
        <div>
          <BookingSummary booking={booking} />
        </div>

        <form className="booking-card pay-form" onSubmit={handlePay} noValidate aria-label="Payment">
          <h2 className="seat-summary__title">Payment</h2>
          <p className="pay-form__amount">
            <span>Amount to pay</span>
            <strong>{formatPrice(booking.totalPaise)}</strong>
          </p>

          <div className="pay-tabs" role="radiogroup" aria-label="Payment method">
            {[['CARD', 'Card'], ['UPI', 'UPI']].map(([value, label]) => (
              <label key={value} className={`pay-tab${method === value ? ' is-active' : ''}`}>
                <input type="radio" name="method" value={value} checked={method === value} onChange={() => { setMethod(value); setError(''); }} />
                {label}
              </label>
            ))}
          </div>

          {error && (
            <p className="form-error" role="alert">
              {error}
              {attemptsRemaining > 0 && ` You have ${attemptsRemaining} ${attemptsRemaining === 1 ? 'attempt' : 'attempts'} left.`}
            </p>
          )}

          {method === 'CARD' ? (
            <>
              <div className="field">
                <label htmlFor="cardholderName">Name on card</label>
                <input id="cardholderName" type="text" autoComplete="cc-name" maxLength={100} required
                  value={card.cardholderName} onChange={setCardField('cardholderName')} />
              </div>
              <div className="field">
                <label htmlFor="cardNumber">Card number</label>
                <input id="cardNumber" type="text" inputMode="numeric" autoComplete="cc-number" placeholder="1234 5678 9012 3456" required
                  value={card.cardNumber} onChange={setCardField('cardNumber', groupCardNumber)} />
              </div>
              <div className="pay-form__row">
                <div className="field">
                  <label htmlFor="expiry">Expiry (MM/YY)</label>
                  <input id="expiry" type="text" inputMode="numeric" autoComplete="cc-exp" placeholder="MM/YY" required
                    value={card.expiry} onChange={setCardField('expiry', formatExpiry)} />
                </div>
                <div className="field">
                  <label htmlFor="cvv">CVV</label>
                  <input id="cvv" type="password" inputMode="numeric" autoComplete="cc-csc" maxLength={3} required
                    value={card.cvv} onChange={setCardField('cvv', (v) => v.replace(/\D/g, ''))} />
                </div>
              </div>
            </>
          ) : (
            <div className="field">
              <label htmlFor="upiId">UPI ID</label>
              <input id="upiId" type="text" autoComplete="off" placeholder="name@bank" required
                value={upiId} onChange={(e) => setUpiId(e.target.value)} />
            </div>
          )}

          <button type="submit" className="button button--primary button--lg button--block" disabled={submitting}>
            {submitting ? 'Processing payment…' : `Pay ${formatPrice(booking.totalPaise)}`}
          </button>
          <button type="button" className="button button--ghost button--block" onClick={handleRelease} disabled={submitting}>
            Release seats and cancel
          </button>

          <details className="pay-form__help">
            <summary>Demo payment help</summary>
            <p>This is a simulated payment: no real money moves and card details are never stored.</p>
            <ul>
              <li>Card 4111 1111 1111 1111: approved</li>
              <li>Card 4000 0000 0000 0002: declined</li>
              <li>Card 4000 0000 0000 9995: insufficient funds</li>
              <li>UPI: any name@bank is approved; an ID starting with &ldquo;fail&rdquo; is declined</li>
            </ul>
            {method === 'CARD' && (
              <button type="button" className="button button--outline" onClick={() => setCard(TEST_CARD)}>Fill the approved test card</button>
            )}
          </details>
        </form>
      </div>
    </div>
  );
}
