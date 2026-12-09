import { SearchIcon } from './icons.jsx';

export const SORT_OPTIONS = [
  { value: 'date-asc', label: 'Date: soonest first', sort: 'date', order: 'asc' },
  { value: 'date-desc', label: 'Date: latest first', sort: 'date', order: 'desc' },
  { value: 'price-asc', label: 'Price: low to high', sort: 'price', order: 'asc' },
  { value: 'price-desc', label: 'Price: high to low', sort: 'price', order: 'desc' },
  { value: 'title-asc', label: 'Title: A to Z', sort: 'title', order: 'asc' },
  { value: 'artist-asc', label: 'Artist: A to Z', sort: 'artist', order: 'asc' },
];

// Controlled, presentational form. The page owns the state (it lives in the URL).
export default function ConcertFilters({
  searchText,
  onSearchTextChange,
  onSearchSubmit,
  filters,
  cities,
  onChange,
  hasFilters,
  onClear,
}) {
  // Keep the selected city selectable even if it is not in the (capped) city list.
  const cityNames = cities.map((c) => c.name);
  if (filters.city && !cityNames.includes(filters.city)) cityNames.unshift(filters.city);

  return (
    <form className="filters" role="search" aria-label="Filter concerts" onSubmit={onSearchSubmit}>
      <div className="field field--search">
        <label htmlFor="filter-search">Search</label>
        <div className="input-icon">
          <SearchIcon size={18} />
          <input
            id="filter-search"
            type="search"
            name="search"
            placeholder="Artist or concert title"
            value={searchText}
            onChange={(event) => onSearchTextChange(event.target.value)}
            autoComplete="off"
          />
        </div>
      </div>

      <div className="field field--full">
        <label htmlFor="filter-city">City</label>
        <select id="filter-city" value={filters.city} onChange={(e) => onChange({ city: e.target.value })}>
          <option value="">All cities</option>
          {cityNames.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="filter-from">From date</label>
        <input
          id="filter-from"
          type="date"
          value={filters.from}
          max={filters.to || undefined}
          onChange={(e) => onChange({ from: e.target.value })}
        />
      </div>

      <div className="field">
        <label htmlFor="filter-to">To date</label>
        <input
          id="filter-to"
          type="date"
          value={filters.to}
          min={filters.from || undefined}
          onChange={(e) => onChange({ to: e.target.value })}
        />
      </div>

      <div className="field field--full">
        <label htmlFor="filter-sort">Sort by</label>
        <select id="filter-sort" value={filters.sort} onChange={(e) => onChange({ sort: e.target.value })}>
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </div>

      {hasFilters && (
        <button type="button" className="button button--ghost filters__clear" onClick={onClear}>
          Clear filters
        </button>
      )}
    </form>
  );
}
