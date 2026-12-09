import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { db } from '../database/index.js';

// HS256 is pinned on both sides so a token can never choose its own algorithm (e.g. "none").
const ALGORITHM = 'HS256';

const revoke = db.prepare('INSERT OR IGNORE INTO revoked_tokens (jti, expires_at) VALUES (?, ?)');
const isRevoked = db.prepare('SELECT 1 FROM revoked_tokens WHERE jti = ?');
const purge = db.prepare('DELETE FROM revoked_tokens WHERE expires_at <= ?');

// Every token gets a random id (jti) so logout can revoke exactly that token.
export function signToken(user) {
  return jwt.sign({}, env.jwtSecret, {
    algorithm: ALGORITHM,
    subject: String(user.id),
    expiresIn: env.jwtExpiresIn,
    jwtid: randomUUID(),
  });
}

/** Returns { userId, jti, exp } for a valid, unexpired, non-revoked token, otherwise null. */
export function readToken(token) {
  try {
    const payload = jwt.verify(token, env.jwtSecret, { algorithms: [ALGORITHM] });
    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) return null;
    if (payload.jti && isRevoked.get(payload.jti)) return null;
    return { userId, jti: payload.jti ?? null, exp: payload.exp ?? null };
  } catch {
    return null;
  }
}

/** Returns the user id stored in the token, or null when the token is invalid, expired or logged out. */
export function verifyToken(token) {
  return readToken(token)?.userId ?? null;
}

/** Logout: the token stops working immediately, on every device it was copied to. */
export function revokeToken({ jti, exp }) {
  if (jti) revoke.run(jti, exp ?? Math.floor(Date.now() / 1000) + 24 * 3600);
}

export function purgeExpiredTokens() {
  return purge.run(Math.floor(Date.now() / 1000)).changes;
}
