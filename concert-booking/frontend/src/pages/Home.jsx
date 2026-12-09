import { Link } from 'react-router-dom';
import { ConcertGrid, ConcertGridSkeleton } from '../components/ConcertGrid.jsx';
import StateMessage from '../components/StateMessage.jsx';
import { useCityOptions, useConcertList } from '../hooks/useConcertData.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { todayISO } from '../utils/format.js';

const STEPS = [
  {
    title: 'Discover upcoming concerts',
    text: 'Browse live shows by artist, city and date, with starting prices up front.',
  },
  {
    title: 'Explore your preferred event',
    text: 'Open a concert to see the venue, schedule, ticket categories and how many seats are left.',
  },
  {
    title: 'Get ready to reserve your seats',
    text: 'Choose your seats and book in one place. Booking opens in an upcoming release.',
  },
];

export default function Home() {
  useDocumentTitle();

  // "Featured" = the next three concerts from today, in date order. The API has no featured flag.
  const featured = useConcertList({ from: todayISO(), limit: 3, sort: 'date', order: 'asc' });
  const { cities } = useCityOptions();
  const concerts = featured.data?.data ?? [];

  return (
    <>
      <section className="hero">
        <img
          className="hero__art"
          src="/images/hero-stage.jpg"
          alt=""
          width="2000"
          height="1125"
          fetchpriority="high"
        />
        <div className="hero__scrim" />
        <div className="container hero__content">
          <h1>Experience Music. Live the Moment.</h1>
          <p className="hero__lead">
            Discover unforgettable live performances, explore upcoming concerts and secure your place at
            the shows you love.
          </p>
          <div className="hero__actions">
            <Link to="/concerts" className="button button--primary button--lg">
              Explore Concerts
            </Link>
            <a href="#how-it-works" className="button button--outline button--lg">
              How it works
            </a>
          </div>
        </div>
      </section>

      <section className="section container" aria-labelledby="featured-title">
        <div className="section__head">
          <h2 id="featured-title">Featured concerts</h2>
          <Link to="/concerts" className="text-link">
            View all concerts
          </Link>
        </div>

        {featured.status === 'error' ? (
          <StateMessage
            tone="error"
            title="We couldn't load concerts"
            actions={
              <button type="button" className="button button--primary" onClick={featured.retry}>
                Try again
              </button>
            }
          >
            {featured.error.message}
          </StateMessage>
        ) : featured.status !== 'success' ? (
          <ConcertGridSkeleton count={3} />
        ) : concerts.length === 0 ? (
          <StateMessage
            title="No upcoming concerts right now"
            actions={
              <Link to="/concerts" className="button button--outline">
                Browse all concerts
              </Link>
            }
          >
            New shows will appear here as soon as they are announced.
          </StateMessage>
        ) : (
          <ConcertGrid concerts={concerts} />
        )}
      </section>

      <section className="section container" id="how-it-works" aria-labelledby="how-title">
        <div className="section__head">
          <h2 id="how-title">How it works</h2>
        </div>
        <ol className="steps">
          {STEPS.map((step) => (
            <li key={step.title} className="step">
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {cities.length > 0 && (
        <section className="section container" aria-labelledby="cities-title">
          <div className="section__head">
            <h2 id="cities-title">Find a show in your city</h2>
          </div>
          <ul className="chip-list">
            {cities.map(({ name, count }) => (
              <li key={name}>
                <Link to={`/concerts?city=${encodeURIComponent(name)}`} className="chip">
                  {name}
                  <span className="chip__count">
                    {count} {count === 1 ? 'concert' : 'concerts'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
