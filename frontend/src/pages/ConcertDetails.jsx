import { Link, useParams } from 'react-router-dom';
import ConcertImage from '../components/ConcertImage.jsx';
import { CalendarIcon, ClockIcon, PinIcon, TicketIcon } from '../components/icons.jsx';
import StateMessage from '../components/StateMessage.jsx';
import { useConcert } from '../hooks/useConcertData.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { formatCategoryName, formatDate, formatPrice, formatTime, seatSummary, todayISO } from '../utils/format.js';

function BackToConcerts() {
  return (
    <Link to="/concerts" className="button button--primary">
      Browse concerts
    </Link>
  );
}

function DetailsSkeleton() {
  return (
    <div role="status" aria-label="Loading concert">
      <div className="detail-hero detail-hero--skeleton skeleton" aria-hidden="true" />
      <div className="container detail-layout" aria-hidden="true">
        <div className="booking-card skeleton skeleton--block" />
        <div className="detail-main">
          <span className="skeleton skeleton--line skeleton--title" />
          <span className="skeleton skeleton--line" />
          <span className="skeleton skeleton--line" />
        </div>
      </div>
    </div>
  );
}

export default function ConcertDetails() {
  const { id } = useParams();
  const isValidId = /^[1-9]\d*$/.test(id); // matches the backend rule: a positive integer
  const { status, data, error, retry } = useConcert(id, isValidId);

  const concert = data?.data;
  useDocumentTitle(concert?.title ?? 'Concert');

  if (!isValidId) {
    return (
      <div className="container page">
        <StateMessage level={1} title="That concert link isn't valid" actions={<BackToConcerts />}>
          Concert links end in a number, like /concerts/1. Check the address or pick a concert from the list.
        </StateMessage>
      </div>
    );
  }

  if (status === 'error') {
    const notFound = error.status === 404;
    return (
      <div className="container page">
        <StateMessage
          level={1}
          tone="error"
          title={notFound ? 'Concert not found' : "We couldn't load this concert"}
          actions={
            <>
              {!notFound && (
                <button type="button" className="button button--primary" onClick={retry}>
                  Try again
                </button>
              )}
              {notFound ? <BackToConcerts /> : <Link to="/concerts" className="button button--outline">Browse concerts</Link>}
            </>
          }
        >
          {notFound ? 'It may have been removed, or the link may be wrong.' : error.message}
        </StateMessage>
      </div>
    );
  }

  if (status !== 'success' || !concert) return <DetailsSkeleton />;

  const { title, artistName, venue, city, date, time, bannerImage, description, ticketCategories = [] } = concert;
  const price = formatPrice(concert.startingPricePaise);
  const seats = seatSummary(concert.availableSeats, concert.totalSeats);
  const place = [venue, city].filter(Boolean).join(', ');
  const soldOut = concert.totalSeats > 0 && concert.availableSeats === 0;
  const isPast = Boolean(date) && date < todayISO();

  return (
    <article>
      <header className="detail-hero">
        <ConcertImage src={bannerImage} artistName={artistName} className="detail-hero__image" priority />
        <div className="detail-hero__shade" />
        <div className="container detail-hero__content">
          <Link to="/concerts" className="back-link">Back to concerts</Link>
          {artistName && <p className="detail-hero__artist">{artistName}</p>}
          <h1>{title}</h1>
          <ul className="meta-list meta-list--large">
            {formatDate(date) && (
              <li><CalendarIcon size={20} />{formatDate(date)}</li>
            )}
            {formatTime(time) && (
              <li><ClockIcon size={20} />{formatTime(time)}</li>
            )}
            {place && (
              <li><PinIcon size={20} />{place}</li>
            )}
          </ul>
        </div>
      </header>

      <div className="container detail-layout">
        <aside className="booking-card" aria-label="Tickets">
          <p className="booking-card__label">Tickets from</p>
          <p className="booking-card__price">{price ?? 'Pricing soon'}</p>
          {seats && (
            <p className={`booking-card__seats${seats === 'Sold out' ? ' is-soldout' : ''}`}>{seats}</p>
          )}
          {soldOut ? (
            <button type="button" className="button button--primary button--lg button--block" disabled>
              Sold out
            </button>
          ) : isPast ? (
            <button type="button" className="button button--primary button--lg button--block" disabled>
              Concert has ended
            </button>
          ) : (
            <Link to={`/concerts/${concert.id}/book`} className="button button--primary button--lg button--block">
              <TicketIcon size={20} />
              Book Tickets
            </Link>
          )}
          <p className="booking-card__note">You choose your exact seats on the next step. A free account is needed to book.</p>
        </aside>

        <div className="detail-main">
          <section aria-labelledby="about-title">
            <h2 id="about-title">About this concert</h2>
            <p className="detail-description">{description || "A full description hasn't been added yet."}</p>
          </section>

          <section aria-labelledby="categories-title">
            <h2 id="categories-title">Ticket categories</h2>
            {ticketCategories.length === 0 ? (
              <p className="detail-description">Ticket categories will be announced soon.</p>
            ) : (
              <ul className="category-list">
                {ticketCategories.map((category) => {
                  const categorySeats = seatSummary(category.availableSeats, category.totalSeats);
                  const share = category.totalSeats > 0 ? (category.availableSeats / category.totalSeats) * 100 : 0;
                  return (
                    <li key={category.name} className="category">
                      <div className="category__head">
                        <h3>{formatCategoryName(category.name)}</h3>
                        <p className="category__price">
                          <span>From</span> {formatPrice(category.startingPricePaise) ?? 'Pricing soon'}
                        </p>
                      </div>
                      {categorySeats && (
                        <>
                          <span className="meter" aria-hidden="true">
                            <span className="meter__fill" style={{ width: `${share}%` }} />
                          </span>
                          <p className="category__seats">{categorySeats}</p>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

    </article>
  );
}
