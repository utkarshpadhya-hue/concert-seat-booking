import { randomBytes } from 'node:crypto';

// No 0/O/1/I so references are easy to read out over the phone.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateBookingReference() {
  const bytes = randomBytes(8);
  let code = '';
  for (const b of bytes) code += ALPHABET[b % ALPHABET.length];
  return `CB-${code}`;
}
