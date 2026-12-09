import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import SeatMap from '../components/SeatMap.jsx';
import StateMessage from '../components/StateMessage.jsx';
import { useConcert } from '../hooks/useConcertData.js';
import { useConcertSeats } from '../hooks/useBookings.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { api } from '../services/api.js';
import { formatCategoryName, formatDate, formatPrice, formatTime, todayISO } from '../utils/format.js';

// Matches MAX_SEATS_PER_BOOKING on the server, which enforces it as well.
const MAX_SEATS = 10;

export default function SeatSelection() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isValidId = /^[1-9]\d*$/.test(id);

  const concertQuery = useConcert(id, isValidId);
  const seatsQuery = useConcertSeats(id, isValidId);
  const concert = concertQuery.data?.data;
  useDocumentTitle(concert ? `Choose seats: ${concert.title}` : 'Choose seats');

  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const seats = useMemo(() => seatsQuery.data?.data ?? [], [seatsQuery.data]);
  const seatsById = useMemo(() => new Map(seats.map((seat) => [seat.id, seat])), [seats]);

  // When fresh seat data arrives (e.g. after a conflict), drop selected seats that someone else has taken.
  useEffect(() => {
    setSelectedIds((prev) => {
      const stillFree = [...prev].filter((seatId) => seatsById.get(seatId)?.isAvailable);
      return stillFree.length === prev.size ? prev : new Set(stillFree);
    });
  }, [seatsById]);

  const selectedSeats = useMemo(
    () => [...selectedIds].map((seatId) => seatsById.get(seatId)).filter(Boolean).sort((a, b) => a.id - b.id),
    [selectedIds, seatsById]
  );
  // Shown for information only: the server works out the real total from its own prices.
  const totalPaise = selectedSeats.reduce((sum, seat) => sum + seat.pricePaise, 0);

  function toggleSeat(seatId) {
    setError('');
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(seatId)) next.delete(seatId);
      else if (next.size < MAX_SEATS) next.add(seatId);
      return next;
    });
  }

  // Holding the seats is step 1; checkout (step 2) takes the payment that confirms them.
  async function holdSeats() {
    if (submitting || selectedSeats.length === 0) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api.createBooking({ concertId: Number(id), seatIds: selectedSeats.map((seat) => seat.id) });
      navigate(`/checkout/${res.data.reference}`, { replace: true });
    } catch (err) {
      if (err.status === 409) {
        setError('Sorry, some of those seats were just taken or are being held by someone else. The seat map has been refreshed, so please choose again.');
        seatsQuery.retry();
      } else {
        setError(err.message);
      }
      setSubmitting(false);
    }
  }

  const backLink = (
    <Link to={isValidId ? `/concerts/${id}` : '/concerts'} className="button button--outline">
      {isValidId ? 'Back to concert' : 'Browse concerts'}
    </Link>
  );

  if (!isValidId) {
    return (
      <div className="container page">
        <StateMessage level={1} title="That concert link isn't valid" actions={backLink}>
          Concert links end in a number, like /concerts/1/book.
        </StateMessage>
      </div>
    );
  }

  const failed = concertQuery.status === 'error' ? concertQuery : seatsQuery.status === 'error' ? seatsQuery : null;
  if (failed) {
    const notFound = failed.error.status === 404;
    return (
      <div className="container page">
        <StateMessage
          level={1}
          tone="error"
          title={notFound ? 'Concert not found' : "We couldn't load the seats"}
          actions={
            <>
              {!notFound && (
                <button type="button" className="button button--primary" onClick={() => { concertQuery.retry(); seatsQuery.retry(); }}>
                  Try again
                </button>
              )}
              {backLink}
            </>
          }
        >
          {notFound ? 'It may have been removed, or the link may be wrong.' : failed.error.message}
        </StateMessage>
      </div>
    );
  }

  if (!concert || !seatsQuery.data) {
    return (
      <div className="container page" role="status" aria-label="Loading seats">
        <span className="skeleton skeleton--line skeleton--title" aria-hidden="true" />
        <div className="skeleton skeleton--block" style={{ marginTop: 'var(--space-5)' }} aria-hidden="true" />
      </div>
    );
  }

  if (concert.date < todayISO()) {
    return (
      <div className="container page">
        <StateMessage level={1} title="This concert has already taken place" actions={<Link to="/concerts" className="button button--primary">Browse concerts</Link>}>
          Tickets are no longer on sale for {concert.title}.
        </StateMessage>
      </div>
    );
  }

  const limitReached = selectedSeats.length >= MAX_SEATS;
  const when = [formatDate(concert.date), formatTime(concert.time)].filter(Boolean).join(' · ');
  const where = [concert.venue, concert.city].filter(Boolean).join(', ');

  return (
    <div className="container page">
      <Link to={`/concerts/${id}`} className="back-link">Back to concert</Link>
      <div className="page-header">
        <h1>Choose your seats</h1>
        <p>{concert.title} · {concert.artistName}<br />{[when, where].filter(Boolean).join(' · ')}</p>
      </div>

      <div className="seat-layout">
        <div className={seatsQuery.status === 'loading' ? 'seat-layout__map is-busy' : 'seat-layout__map'}>
          <SeatMap seats={seats} selectedIds={selectedIds} onToggle={toggleSeat} limitReached={limitReached} />
        </div>

        <aside className="booking-card seat-summary" aria-label="Your selection">
          <h2 className="seat-summary__title">Your selection</h2>

          {selectedSeats.length === 0 ? (
            <p className="seat-summary__empty">Pick up to {MAX_SEATS} seats from the map.</p>
          ) : (
            <ul className="seat-summary__list">
              {selectedSeats.map((seat) => (
                <li key={seat.id}>
                  <span>
                    <strong>{seat.seatNumber}</strong> <small>{formatCategoryName(seat.section)}</small>
                  </span>
                  <span>{formatPrice(seat.pricePaise)}</span>
                </li>
              ))}
            </ul>
          )}
          {limitReached && <p className="seat-summary__note">You can book up to {MAX_SEATS} seats at a time.</p>}

          <p className="seat-summary__total" aria-live="polite">
            <span>Total ({selectedSeats.length} {selectedSeats.length === 1 ? 'seat' : 'seats'})</span>
            <strong>{formatPrice(totalPaise) ?? formatPrice(0)}</strong>
          </p>

          {error && <p className="form-error" role="alert">{error}</p>}

          <button
            type="button"
            className="button button--primary button--lg button--block"
            disabled={selectedSeats.length === 0 || submitting}
            onClick={holdSeats}
          >
            {submitting ? 'Holding your seats…' : 'Hold seats and continue'}
          </button>
          <p className="booking-card__note">
            Your seats are held for a few minutes while you pay on the next step, then released automatically if the booking is not completed. No real payment is taken in this demo.
          </p>
        </aside>
      </div>
    </div>
  );
}
