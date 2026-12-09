import { formatCategoryName, formatDate, formatPrice, formatTime } from '../utils/format.js';

// The concert, the seats and the total price: shown on checkout, on the confirmation and on the receipt,
// so the person always sees exactly the same details they are paying for.
export default function BookingSummary({ booking }) {
  const { concert } = booking;
  const place = [concert.venue, concert.city].filter(Boolean).join(', ');

  return (
    <>
      <section className="confirmation__card" aria-labelledby="concert-heading">
        <h2 id="concert-heading">{concert.title}</h2>
        <p className="confirmation__artist">{concert.artistName}</p>
        <p>{[formatDate(concert.date), formatTime(concert.time)].filter(Boolean).join(' · ')}</p>
        <p>{place}</p>
      </section>

      <section className="confirmation__card" aria-labelledby="seats-heading">
        <h2 id="seats-heading">Seats</h2>
        <ul className="seat-summary__list">
          {booking.seats.map((seat) => (
            <li key={seat.id}>
              <span>
                <strong>{seat.seatNumber}</strong> <small>{formatCategoryName(seat.section)}</small>
              </span>
              <span>{formatPrice(seat.pricePaise)}</span>
            </li>
          ))}
        </ul>
        <p className="seat-summary__total">
          <span>Total ({booking.seats.length} {booking.seats.length === 1 ? 'ticket' : 'tickets'})</span>
          <strong>{formatPrice(booking.totalPaise)}</strong>
        </p>
      </section>
    </>
  );
}
