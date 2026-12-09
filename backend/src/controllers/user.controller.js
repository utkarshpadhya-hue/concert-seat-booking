import { users } from '../database/index.js';
import { HttpError } from '../utils/httpError.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { parsePasswordChange, parseProfileUpdate } from '../validators/user.validator.js';
import { toUser } from './auth.controller.js';

const assertPassword = (userId, password) => {
  const account = users.findByIdForLogin(userId);
  if (!account || !verifyPassword(password, account.password_hash)) throw new HttpError(403, 'Your current password is not correct');
};

/** PATCH /api/users/me: change name and/or email. Changing the email needs the current password. */
export function updateProfile(req, res) {
  const { fullName, email, currentPassword } = parseProfileUpdate(req.body);
  if (email !== undefined) assertPassword(req.user.id, currentPassword);

  let user;
  try {
    user = users.updateProfile(req.user.id, {
      fullName: fullName ?? req.user.full_name,
      email: email ?? req.user.email,
    });
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') throw new HttpError(409, 'An account with this email already exists');
    throw err;
  }
  res.json({ data: toUser(user) });
}

/** PUT /api/users/me/password: needs the current password; the new one is stored only as a salted hash. */
export function changePassword(req, res) {
  const { currentPassword, newPassword } = parsePasswordChange(req.body);
  assertPassword(req.user.id, currentPassword);
  users.updatePassword(req.user.id, hashPassword(newPassword));
  res.status(204).end();
}
