import { users } from '../database/index.js';
import { HttpError } from '../utils/httpError.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { revokeToken, signToken } from '../utils/token.js';
import { parseLoginBody, parseRegisterBody } from '../validators/auth.validator.js';

// Verified against when the email is unknown, so a login for a missing account takes as long as one
// for a real account. Otherwise response time would reveal which emails are registered.
const DUMMY_HASH = hashPassword('not-a-real-password');

export function toUser(row) {
  return { id: row.id, fullName: row.full_name, email: row.email, createdAt: row.created_at };
}

function sendSession(res, status, user) {
  res.status(status).json({ data: { token: signToken(user), user: toUser(user) } });
}

export function register(req, res) {
  const { fullName, email, password } = parseRegisterBody(req.body);

  if (users.findByEmailForLogin(email)) throw new HttpError(409, 'An account with this email already exists');

  let user;
  try {
    user = users.create({ fullName, email, passwordHash: hashPassword(password) });
  } catch (err) {
    // Two sign-ups with the same email at the same moment: the UNIQUE constraint decides.
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') throw new HttpError(409, 'An account with this email already exists');
    throw err;
  }
  sendSession(res, 201, user);
}

export function login(req, res) {
  const { email, password } = parseLoginBody(req.body);

  const account = users.findByEmailForLogin(email);
  const passwordOk = verifyPassword(password, account ? account.password_hash : DUMMY_HASH);
  if (!account || !passwordOk) throw new HttpError(401, 'Invalid email or password');

  sendSession(res, 200, account);
}

export function me(req, res) {
  res.json({ data: toUser(req.user) });
}

// Logout revokes the token on the server (see revoked_tokens), so a copied token stops working too,
// not just the one the browser forgets.
export function logout(req, res) {
  revokeToken(req.session);
  res.status(204).end();
}
