import { HttpError } from '../utils/httpError.js';

const MAX_NAME = 100;
const MAX_EMAIL = 254;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;
// Deliberately simple: something@something.tld. The database also has a CHECK on emails.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const badRequest = (message) => new HttpError(400, message);

function readText(body, name, label) {
  const value = body?.[name];
  if (typeof value !== 'string') throw badRequest(`${label} is required`);
  return value;
}

function readEmail(body) {
  const email = readText(body, 'email', 'Email').trim().toLowerCase();
  if (email.length > MAX_EMAIL || !EMAIL_PATTERN.test(email)) throw badRequest('Enter a valid email address');
  return email;
}

export function parseRegisterBody(body) {
  const fullName = readText(body, 'fullName', 'Full name').trim().replace(/\s+/g, ' ');
  if (fullName.length < 2) throw badRequest('Full name must be at least 2 characters');
  if (fullName.length > MAX_NAME) throw badRequest(`Full name must be at most ${MAX_NAME} characters`);

  const email = readEmail(body);

  const password = readText(body, 'password', 'Password');
  if (password.length < MIN_PASSWORD) throw badRequest(`Password must be at least ${MIN_PASSWORD} characters`);
  if (password.length > MAX_PASSWORD) throw badRequest(`Password must be at most ${MAX_PASSWORD} characters`);
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw badRequest('Password must contain at least one letter and one number');
  }

  return { fullName, email, password };
}

export function parseLoginBody(body) {
  const email = readEmail(body);
  const password = readText(body, 'password', 'Password');
  if (password.length === 0 || password.length > MAX_PASSWORD) throw badRequest('Enter your password');
  return { email, password };
}
