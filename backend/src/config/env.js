import dotenv from 'dotenv';

dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';

// Tokens are signed with this secret, so anyone who knows it can forge a login.
// Production refuses to start without a real one; development/test fall back to a fixed
// placeholder so `npm run dev` works out of the box (it is NOT safe for a deployed server).
const DEV_JWT_SECRET = 'dev-only-secret-change-me-before-deploying';
const jwtSecret = process.env.JWT_SECRET || (nodeEnv === 'production' ? '' : DEV_JWT_SECRET);

if (nodeEnv === 'production' && jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be set to a random string of at least 32 characters in production.');
}

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  dbPath: process.env.DB_PATH || './data/concert.db',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  // How long selected seats stay held (booking status PENDING) while the user pays.
  holdMinutes: Number(process.env.HOLD_MINUTES) || 10,
  // How often the server releases lapsed holds in the background (they are also released on every read).
  holdSweepIntervalMs: Number(process.env.HOLD_SWEEP_INTERVAL_MS) || 30 * 1000,
  // Failed/total attempts allowed per IP in one window on the register and login endpoints.
  authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX) || 20,
  authRateLimitWindowMs: Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
};
