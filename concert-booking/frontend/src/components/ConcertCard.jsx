import { Link } from 'react-router-dom';
import ConcertImage from './ConcertImage.jsx';
import { CalendarIcon, PinIcon } from './icons.jsx';
import { dateParts, formatDate, formatPrice, formatTime, seatSummary } from '../utils/format.js';

// Reusable card for the homepage and the listing. Optional fields are simply omitted when missing.
// The title is the single link; its ::after stretches over the card so the whole card is clickable
// while screen readers still hear one clean link per concert.
export default function ConcertCard({ concert }) {
  const { id, title, artistName, venue, city, date, time, bannerImage, startingPricePaise } = concert;
  const parts = dateParts(date);
  const when = [formatDate(date), formatTime(time)].filter(Boolean).join(', ');
  const place = [venue, city].filter(Boolean).join(', ');
  const price = formatPrice(startingPricePaise);
  const seats = seatSummary(concert.availableSeats, concert.totalSeats);
  const soldOut = seats === 'Sold out';

  return (
    <article className="concert-card">
      <div className="concert-card__media">
        <ConcertImage src={bannerImage} artistName={artistName} />
        {parts && (
          <span className="date-chip">
            <strong>{parts.day}</strong>
            {parts.month}
          </span>
        )}
        {soldOut && <span className="badge badge--danger">Sold out</span>}
      </div>

      <div className="concert-card__body">
        {artistName && <p className="concert-card__artist">{artistName}</p>}
        <h3 className="concert-card__title">
          <Link to={`/concerts/${id}`} className="concert-card__link">
            {title}
          </Link>
        </h3>

        <ul className="meta-list">
          {place && (
            <li>
              <PinIcon size={16} />
              {place}
            </li>
          )}
          {when && (
            <li>
              <CalendarIcon size={16} />
              {when}
            </li>
          )}
        </ul>

        <div className="concert-card__footer">
          <div>
            <span className="concert-card__price-label">Tickets from</span>
            <span className="concert-card__price">{price ?? 'Pricing soon'}</span>
            {seats && !soldOut && <span className="concert-card__seats">{seats}</span>}
          </div>
          <span className="concert-card__cta" aria-hidden="true">
            View details
          </span>
        </div>
      </div>
    </article>
  );
}
