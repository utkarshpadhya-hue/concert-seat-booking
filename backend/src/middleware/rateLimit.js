// Small in-memory rate limiter (per client IP, fixed window). Enough to slow down password guessing
// on a single server. Behind a load balancer, or for several server processes, use a shared store instead.
export function createRateLimiter({ max, windowMs, message = 'Too many attempts. Please try again later.' }) {
  const hits = new Map(); // ip -> { count, resetAt }

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of hits) if (entry.resetAt <= now) hits.delete(ip);
  }, windowMs);
  sweep.unref(); // never keeps the process alive

  return function rateLimit(req, res, next) {
    const now = Date.now();
    const ip = req.ip;
    let entry = hits.get(ip);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(ip, entry);
    }
    entry.count += 1;

    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({ error: message });
    }
    return next();
  };
}
