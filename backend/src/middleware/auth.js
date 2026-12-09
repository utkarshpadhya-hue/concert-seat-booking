import { users } from '../database/index.js';
import { HttpError } from '../utils/httpError.js';
import { readToken } from '../utils/token.js';

/**
 * Protects a route. Expects `Authorization: Bearer <token>`, and sets req.user = { id, full_name, email, created_at }.
 * The user is loaded from the database on every request, so a deleted account stops working immediately.
 */
export function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    throw new HttpError(401, 'Please log in to continue');
  }

  const session = readToken(token);
  const user = session ? users.findById(session.userId) : undefined;
  if (!user) throw new HttpError(401, 'Your session has expired. Please log in again');

  req.user = user;
  req.session = session; // { jti, exp }: logout revokes this exact token
  next();
}
