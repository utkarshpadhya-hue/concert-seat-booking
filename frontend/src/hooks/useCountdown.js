import { useEffect, useState } from 'react';

/**
 * Milliseconds left until `isoTime`, updating every second; null when there is no deadline.
 * It reads the visitor's clock, which can differ a little from the server's, so the server stays the
 * judge: a payment after the hold has really run out is refused with 410 whatever this shows.
 */
export function useCountdown(isoTime) {
  const target = isoTime ? Date.parse(isoTime) : null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (target === null || Number.isNaN(target)) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [target]);

  return target === null || Number.isNaN(target) ? null : Math.max(0, target - now);
}
