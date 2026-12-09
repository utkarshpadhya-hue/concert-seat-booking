import ConcertCard from './ConcertCard.jsx';

export function ConcertGrid({ concerts, busy = false }) {
  return (
    <div className={`concert-grid${busy ? ' is-busy' : ''}`} aria-busy={busy}>
      {concerts.map((concert) => (
        <ConcertCard key={concert.id} concert={concert} />
      ))}
    </div>
  );
}

// Placeholder cards with the same dimensions as real ones, so the layout does not jump on load.
export function ConcertGridSkeleton({ count = 3 }) {
  return (
    <div className="concert-grid" role="status" aria-label="Loading concerts">
      {Array.from({ length: count }, (_, i) => (
        <div className="concert-card concert-card--skeleton" key={i} aria-hidden="true">
          <div className="concert-card__media skeleton" />
          <div className="concert-card__body">
            <span className="skeleton skeleton--line skeleton--short" />
            <span className="skeleton skeleton--line skeleton--title" />
            <span className="skeleton skeleton--line" />
            <span className="skeleton skeleton--line" />
          </div>
        </div>
      ))}
    </div>
  );
}
