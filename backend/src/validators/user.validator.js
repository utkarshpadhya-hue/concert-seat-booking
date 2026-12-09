import { HttpError } from '../utils/httpError.js';
import { parseRegisterBody } from './auth.validator.js';

const badRequest = (message) => new HttpError(400, message);

// Reuses the registration rules, so a profile can never hold a name, email or password that sign-up would refuse.
const rules = (overrides) => parseRegisterBody({ fullName: 'Valid Name', email: 'valid@example.com', password: 'Valid1234', ...overrides });

const requiredText = (value, message) => {
  if (typeof value !== 'string' || value.length === 0) throw badRequest(message);
  return value;
};

/** PATCH /api/users/me   { fullName?, email?, currentPassword? } (currentPassword is required to change the email) */
export function parseProfileUpdate(body) {
  const update = {};
  if (body?.fullName !== undefined) update.fullName = rules({ fullName: body.fullName }).fullName;
  if (body?.email !== undefined) update.email = rules({ email: body.email }).email;
  if (Object.keys(update).length === 0) throw badRequest('Nothing to update');
  if (update.email !== undefined) update.currentPassword = requiredText(body.currentPassword, 'Enter your current password to change your email');
  return update;
}

/** PUT /api/users/me/password   { currentPassword, newPassword } */
export function parsePasswordChange(body) {
  const currentPassword = requiredText(body?.currentPassword, 'Enter your current password');
  const { password: newPassword } = rules({ password: body?.newPassword });
  if (newPassword === currentPassword) throw badRequest('Choose a new password that is different from the current one');
  return { currentPassword, newPassword };
}
