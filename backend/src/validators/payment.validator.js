import { HttpError } from '../utils/httpError.js';

const badRequest = (message) => new HttpError(400, message);

// Luhn checksum: catches mistyped card numbers before they reach the (simulated) gateway.
function passesLuhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/**
 * POST /api/bookings/:reference/pay
 *   { method: 'CARD', cardNumber, cardholderName, expiry: 'MM/YY', cvv }
 *   { method: 'UPI',  upiId }
 * `now` is a parameter so expiry checks are testable.
 */
export function parsePaymentBody(body, now = new Date()) {
  const method = typeof body?.method === 'string' ? body.method.toUpperCase() : '';

  if (method === 'UPI') {
    const upiId = String(body.upiId ?? '').trim();
    if (!/^[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,32}$/.test(upiId)) throw badRequest('Enter a valid UPI ID, like name@bank');
    return { method, upiId };
  }

  if (method === 'CARD') {
    const cardNumber = String(body.cardNumber ?? '').replace(/[\s-]/g, '');
    if (!/^\d{16}$/.test(cardNumber) || !passesLuhn(cardNumber)) throw badRequest('Enter a valid 16-digit card number');

    const cardholderName = String(body.cardholderName ?? '').trim();
    if (cardholderName.length < 2 || cardholderName.length > 100) throw badRequest('Enter the name on the card');

    const match = /^(0[1-9]|1[0-2])\s*\/\s*(\d{2})$/.exec(String(body.expiry ?? '').trim());
    if (!match) throw badRequest('Enter the expiry date as MM/YY');
    const year = 2000 + Number(match[2]);
    const month = Number(match[1]);
    // A card is valid through the END of its expiry month.
    if (year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1)) {
      throw badRequest('This card has expired');
    }

    const cvv = String(body.cvv ?? '');
    if (!/^\d{3}$/.test(cvv)) throw badRequest('Enter the 3-digit security code (CVV)');

    return { method, cardNumber, cardholderName, expiry: `${match[1]}/${match[2]}`, cvv };
  }

  throw badRequest('Choose a payment method: CARD or UPI');
}
