import { randomBytes } from 'node:crypto';

// SIMULATED payment gateway. No money moves and nothing leaves this process. It behaves like a real gateway
// at the edges that matter: it approves or declines, returns a transaction id, and the app only ever stores
// a masked description (never the full card number or CVV).
//
// Deterministic test inputs, so every outcome can be tried (and tested) on purpose:
//   Card  4111 1111 1111 1111  -> approved          (any other valid card number is approved too)
//   Card  4000 0000 0000 0002  -> declined by the bank
//   Card  4000 0000 0000 9995  -> insufficient funds
//   UPI   an id starting with "fail" (e.g. fail@upi) -> declined;  any other valid UPI id -> approved

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateTransactionId() {
  let code = '';
  for (const b of randomBytes(12)) code += ALPHABET[b % ALPHABET.length];
  return `TXN-${code}`;
}

export function cardBrand(number) {
  if (/^4/.test(number)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(number)) return 'Mastercard';
  if (/^3[47]/.test(number)) return 'Amex';
  if (/^(60|65|81|82)/.test(number)) return 'RuPay';
  return 'Card';
}

const DECLINES = {
  '4000000000000002': 'Your card was declined by the bank.',
  '4000000000009995': 'Insufficient funds on this card.',
};

/**
 * `payment` is already validated (see payment.validator.js).
 * Returns { approved, transactionId, detail, failureReason }.
 */
export function chargeSimulated(payment) {
  const transactionId = generateTransactionId();

  if (payment.method === 'CARD') {
    const detail = `${cardBrand(payment.cardNumber)} ending ${payment.cardNumber.slice(-4)}`;
    const failureReason = DECLINES[payment.cardNumber] ?? null;
    return { approved: !failureReason, transactionId, detail, failureReason };
  }

  const failed = /^fail/i.test(payment.upiId);
  return {
    approved: !failed,
    transactionId,
    detail: payment.upiId,
    failureReason: failed ? 'The UPI payment was declined. Please try again or use another method.' : null,
  };
}
