import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import ConcertFilters, { SORT_OPTIONS } from '../components/ConcertFilters.jsx';
import { ConcertGrid, ConcertGridSkeleton } from '../components/ConcertGrid.jsx';
import Pagination from '../components/Pagination.jsx';
import StateMessage from '../components/StateMessage.jsx';
import { useCityOptions, useConcertList } from '../hooks/useConcertData.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const PAGE_SIZE = 9;
const DEFAULT_SORT = 'date-asc';
const SEARCH_DEBOUNCE_MS = 350;

function readPage(value) {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

// Search, filters, sort and page all live in the URL (?city=Mumbai&sort=price-asc), so a filtered
// view can be bookmarked or shared and the browser Back button behaves as people expect.
export default function Concerts() {
  useDocumentTitle('Explore concerts');
  const [params, setParams] = useSearchParams();

  const requestedSort = params.get('sort');
  const filters = {
    search: params.get('search') ?? '',
    city: params.get('city') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    sort: SORT_OPTIONS.some((option) => option.value === requestedSort) ? requestedSort : DEFAULT_SORT,
  };
  const page = readPage(params.get('page'));
  const hasFilters = Boolean(filters.search || filters.city || filters.from || filters.to);

  const updateParams = useCallback(
    (patch, { replace = false } = {}) => {
      const next = new URLSearchParams(params);
      Object.entries(patch).forEach(([key, value]) => {
        const isDefault = (key === 'sort' && value === DEFAULT_SORT) || (key === 'page' && value === 1);
        if (!value || isDefault) next.delete(key);
        else next.set(key, String(value));
      });
      if (!('page' in patch)) next.delete('page'); // any filter change goes back to page 1
      setParams(next, { replace });
    },
    [params, setParams]
  );

  // The search box keeps its own text so typing feels instant; the URL (and the API) follow after a pause.
  const [searchText, setSearchText] = useState(filters.search);
  useEffect(() => {
    setSearchText((current) => (current.trim() === filters.search ? current : filters.search));
  }, [filters.search]);
  useEffect(() => {
    if (searchText.trim() === filters.search) return undefined;
    const timer = setTimeout(() => updateParams({ search: searchText.trim() }, { replace: true }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  const { cities } = useCityOptions();
  const sortOption = SORT_OPTIONS.find((option) => option.value === filters.sort);
  const { status, data, error, retry } = useConcertList({
    page,
    limit: PAGE_SIZE,
    sort: sortOption.sort,
    order: sortOption.order,
    search: filters.search,
    city: filters.city,
    from: filters.from,
    to: filters.to,
  });

  const concerts = data?.data ?? [];
  const pagination = data?.pagination;

  // A stale ?page=7 beyond the last page would show an empty grid: step back to the last real page.
  useEffect(() => {
    if (pagination && pagination.totalPages > 0 && page > pagination.totalPages) {
      updateParams({ page: pagination.totalPages }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagination, page]);

  const clearFilters = () => {
    setSearchText('');
    updateParams({ search: '', city: '', from: '', to: '' });
  };

  let summary = '';
  if (pagination && concerts.length > 0) {
    const first = (pagination.page - 1) * pagination.limit + 1;
    summary = `Showing ${first}–${first + concerts.length - 1} of ${pagination.total} ${
      pagination.total === 1 ? 'concert' : 'concerts'
    }`;
  }

  let content;
  if (status === 'error') {
    content = (
      <StateMessage
        tone="error"
        title="We couldn't load concerts"
        actions={
          <>
            <button type="button" className="button button--primary" onClick={retry}>
              Try again
            </button>
            {hasFilters && (
              <button type="button" className="button button--outline" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </>
        }
      >
        {error.message}
      </StateMessage>
    );
  } else if (!data || (pagination && pagination.total > 0 && page > pagination.totalPages)) {
    // Still loading, or an out-of-range ?page= that the effect above is about to correct.
    content = <ConcertGridSkeleton count={6} />;
  } else if (concerts.length === 0) {
    content = (
      <StateMessage
        title={hasFilters ? 'No concerts match your filters' : 'No concerts to show yet'}
        actions={
          hasFilters && (
            <button type="button" className="button button--primary" onClick={clearFilters}>
              Clear filters
            </button>
          )
        }
      >
        {hasFilters
          ? 'Try a different search, widen the dates or clear the filters.'
          : 'New concerts will appear here as soon as they are added.'}
      </StateMessage>
    );
  } else {
    content = <ConcertGrid concerts={concerts} busy={status === 'loading'} />;
  }

  return (
    <div className="container page">
      <header className="page-header">
        <h1>Explore concerts</h1>
        <p>Search by artist or title, then narrow by city and date to find a show worth the trip.</p>
      </header>

      <ConcertFilters
        searchText={searchText}
        onSearchTextChange={setSearchText}
        onSearchSubmit={(event) => {
          event.preventDefault();
          updateParams({ search: searchText.trim() });
        }}
        filters={filters}
        cities={cities}
        onChange={(patch) => updateParams(patch)}
        hasFilters={hasFilters}
        onClear={clearFilters}
      />

      <p className="results-summary" aria-live="polite">
        {summary}
      </p>

      {content}

      <Pagination
        page={pagination?.page ?? page}
        totalPages={pagination?.totalPages ?? 1}
        onChange={(next) => {
          updateParams({ page: next });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    </div>
  );
}
