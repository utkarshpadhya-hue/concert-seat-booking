import app from './app.js';
import { env } from './config/env.js';
import { bookings, db } from './database/index.js'; // opens the SQLite connection and applies the schema
import { purgeExpiredTokens } from './utils/token.js';

const server = app.listen(env.port, () => {
  console.log(`API running on http://localhost:${env.port} (${env.nodeEnv}); seat holds last ${env.holdMinutes} min`);
});

// Releases lapsed holds even when nobody is browsing, and forgets revoked tokens that have expired anyway.
const sweeper = setInterval(() => {
  try {
    const released = bookings.releaseExpiredHolds();
    if (released > 0) console.log(`Released ${released} expired seat hold(s)`);
    purgeExpiredTokens();
  } catch (err) {
    console.error('Hold sweep failed', err);
  }
}, env.holdSweepIntervalMs);
sweeper.unref();

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    clearInterval(sweeper);
    server.close(() => {
      db.close();
      process.exit(0);
    });
  });
}
