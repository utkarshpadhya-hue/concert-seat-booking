export function createSeatRepository(db) {
  // A seat is available when it has no ACTIVE booking line. Otherwise it is HELD (the booking is PENDING and
  // unpaid) or BOOKED (CONFIRMED).
  // The partial index on booking_seats(seat_id) WHERE is_active = 1 makes this join cheap.
  const forConcert = db.prepare(`
    SELECT s.id, s.concert_id, s.seat_number, s.section, s.price,
           CASE WHEN bs.id IS NULL THEN 1 ELSE 0 END AS is_available,
           CASE WHEN bs.id IS NULL THEN 'AVAILABLE' WHEN b.booking_status = 'PENDING' THEN 'HELD' ELSE 'BOOKED' END AS seat_status
    FROM seats s
    LEFT JOIN booking_seats bs ON bs.seat_id = s.id AND bs.is_active = 1
    LEFT JOIN bookings b ON b.id = bs.booking_id
    WHERE s.concert_id = ?
    ORDER BY s.id
  `);
  const availabilityBySection = db.prepare(`
    SELECT s.section,
           COUNT(*) AS total,
           SUM(CASE WHEN bs.id IS NULL THEN 1 ELSE 0 END) AS available,
           MIN(s.price) AS price
    FROM seats s
    LEFT JOIN booking_seats bs ON bs.seat_id = s.id AND bs.is_active = 1
    WHERE s.concert_id = ?
    GROUP BY s.section
  `);

  return {
    listForConcert: (concertId) => forConcert.all(concertId),

    /** Same availability rule as listForConcert, with optional section / only-available filters. */
    findForConcert(concertId, { section, onlyAvailable = false } = {}) {
      const conditions = ['s.concert_id = ?'];
      const params = [concertId];
      if (section) {
        conditions.push('s.section = ?');
        params.push(section);
      }
      if (onlyAvailable) conditions.push('bs.id IS NULL');

      return db
        .prepare(
          `SELECT s.id, s.seat_number, s.section, s.price,
                  CASE WHEN bs.id IS NULL THEN 1 ELSE 0 END AS is_available,
                  CASE WHEN bs.id IS NULL THEN 'AVAILABLE' WHEN b.booking_status = 'PENDING' THEN 'HELD' ELSE 'BOOKED' END AS seat_status
           FROM seats s
           LEFT JOIN booking_seats bs ON bs.seat_id = s.id AND bs.is_active = 1
           LEFT JOIN bookings b ON b.id = bs.booking_id
           WHERE ${conditions.join(' AND ')}
           ORDER BY s.id`
        )
        .all(...params);
    },

    availabilityBySection: (concertId) => availabilityBySection.all(concertId),
  };
}
