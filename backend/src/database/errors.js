// Domain errors thrown by the repositories. Controllers can map them to HTTP codes
// through the `status` property (the errorHandler middleware already reads it).

export class BookingError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
  }
}

export class SeatNotFoundError extends BookingError {
  constructor(seatIds) {
    super(`Seat(s) not found for this concert: ${seatIds.join(', ')}`, 404);
    this.seatIds = seatIds;
  }
}

export class SeatUnavailableError extends BookingError {
  constructor(seatIds) {
    super(`Seat(s) already booked: ${seatIds.join(', ')}`, 409);
    this.seatIds = seatIds;
  }
}

export class BookingNotFoundError extends BookingError {
  constructor(ref) {
    super(`Booking not found: ${ref}`, 404);
  }
}

export class InvalidStatusChangeError extends BookingError {
  constructor(from, to) {
    super(`Cannot change booking status from ${from} to ${to}`, 409);
  }
}

export class HoldExpiredError extends BookingError {
  constructor() {
    super('Your seat hold has expired and the seats were released. Please select seats again.', 410);
  }
}
