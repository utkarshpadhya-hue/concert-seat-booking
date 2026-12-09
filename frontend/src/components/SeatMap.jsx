import { formatCategoryName, formatPrice } from '../utils/format.js';

const SECTION_ORDER = ['VIP', 'PREMIUM', 'GENERAL'];

// Groups the flat seat list from the API into ticket categories (sections), best section first.
function groupBySection(seats) {
  const groups = new Map();
  seats.forEach((seat) => {
    if (!groups.has(seat.section)) groups.set(seat.section, []);
    groups.get(seat.section).push(seat);
  });
  const rank = (name) => (SECTION_ORDER.includes(name) ? SECTION_ORDER.indexOf(name) : SECTION_ORDER.length);
  return [...groups]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([name, list]) => {
      const prices = list.map((seat) => seat.pricePaise);
      return {
        name,
        seats: list,
        minPrice: Math.min(...prices),
        samePrice: new Set(prices).size === 1,
        available: list.filter((seat) => seat.isAvailable).length,
      };
    });
}

// Seat buttons are real <button>s: keyboard and screen-reader friendly, no custom focus handling needed.
// Booked and held seats are disabled; at the selection limit the remaining free seats are disabled too.
export default function SeatMap({ seats, selectedIds, onToggle, limitReached }) {
  const sections = groupBySection(seats);

  return (
    <div className="seat-map">
      <ul className="seat-legend" aria-label="Seat legend">
        <li><span className="seat-swatch seat-swatch--available" aria-hidden="true" />Available</li>
        <li><span className="seat-swatch seat-swatch--selected" aria-hidden="true" />Selected</li>
        <li><span className="seat-swatch seat-swatch--held" aria-hidden="true" />Held by someone</li>
        <li><span className="seat-swatch seat-swatch--booked" aria-hidden="true" />Booked</li>
      </ul>

      <div className="stage" aria-hidden="true">Stage</div>

      {sections.map((section) => {
        const headingId = `section-${section.name}`;
        return (
          <section key={section.name} className="seat-section" aria-labelledby={headingId}>
            <div className="seat-section__head">
              <h3 id={headingId}>{formatCategoryName(section.name)}</h3>
              <p className="seat-section__price">
                {!section.samePrice && <span>From </span>}
                {formatPrice(section.minPrice)}
                <span> per seat</span>
              </p>
              <p className="seat-section__avail">
                {section.available === 0 ? 'Sold out' : `${section.available} of ${section.seats.length} available`}
              </p>
            </div>

            <ul className="seat-grid">
              {section.seats.map((seat) => {
                const selected = selectedIds.has(seat.id);
                const blocked = !seat.isAvailable || (limitReached && !selected);
                // HELD = someone is paying for it right now; it comes back if they do not finish in time.
                const state = seat.status === 'HELD' ? 'held' : !seat.isAvailable ? 'booked' : selected ? 'selected' : 'available';
                const label = `${seat.seatNumber}, ${formatPrice(seat.pricePaise)}, ${state}`;
                return (
                  <li key={seat.id}>
                    <button
                      type="button"
                      className={`seat seat--${state}`}
                      aria-pressed={seat.isAvailable ? selected : undefined}
                      aria-label={label}
                      disabled={blocked}
                      onClick={() => onToggle(seat.id)}
                    >
                      {seat.seatNumber.split('-').pop()}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
