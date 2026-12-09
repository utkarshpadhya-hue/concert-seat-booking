import { useEffect, useState } from 'react';
import { api } from '../services/api.js';

// Calls GET /api/health once on load, so you can see frontend and backend are connected.
export default function ApiStatus() {
  const [state, setState] = useState({ label: 'Checking server…', tone: 'pending' });

  useEffect(() => {
    let cancelled = false;

    api
      .getHealth()
      .then((data) => {
        if (!cancelled) setState({ label: `Server online, database ${data.database}`, tone: 'ok' });
      })
      .catch(() => {
        if (!cancelled) setState({ label: 'Server unreachable. Start the backend.', tone: 'error' });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <span className={`api-status api-status--${state.tone}`} role="status">
      <span className="api-status__dot" aria-hidden="true" />
      {state.label}
    </span>
  );
}
