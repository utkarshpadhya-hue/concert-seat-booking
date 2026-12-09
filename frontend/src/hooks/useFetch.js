import { useEffect, useState } from 'react';

/**
 * Runs `fetcher(signal)` whenever `key` changes and tracks loading / success / error.
 * Older requests are aborted, so a slow response can never overwrite a newer one.
 * Previous data is kept while reloading so lists can dim instead of flashing empty.
 */
export function useFetch(fetcher, key, enabled = true) {
  const [state, setState] = useState({ status: enabled ? 'loading' : 'idle', data: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setState({ status: 'idle', data: null, error: null });
      return undefined;
    }

    const controller = new AbortController();
    setState((prev) => ({ ...prev, status: 'loading', error: null }));

    fetcher(controller.signal)
      .then((data) => setState({ status: 'success', data, error: null }))
      .catch((error) => {
        if (error.name === 'AbortError') return;
        setState({ status: 'error', data: null, error });
      });

    return () => controller.abort();
    // `key` stands in for the fetcher's inputs; `attempt` lets the UI retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, attempt]);

  return { ...state, retry: () => setAttempt((n) => n + 1) };
}
