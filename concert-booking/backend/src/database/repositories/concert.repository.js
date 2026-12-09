const SORT_COLUMNS = {
  date: ['c.concert_date', 'c.concert_time'],
  title: ['c.concert_title COLLATE NOCASE'],
  artist: ['c.artist_name COLLATE NOCASE'],
  price: ['min_price'],
};

// Lets a search for "50%" match the literal text instead of acting as a wildcard.
function escapeLike(text) {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function buildFilters({ search, city, date, from, to }) {
  const conditions = [];
  const params = [];

  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    conditions.push(`(c.concert_title LIKE ? ESCAPE '\\' OR c.artist_name LIKE ? ESCAPE '\\')`);
    params.push(pattern, pattern);
  }
  if (city) {
    conditions.push('c.city = ? COLLATE NOCASE');
    params.push(city);
  }
  if (date) {
    conditions.push('c.concert_date = ?');
    params.push(date);
  }
  if (from) {
    conditions.push('c.concert_date >= ?');
    params.push(from);
  }
  if (to) {
    conditions.push('c.concert_date <= ?');
    params.push(to);
  }

  return {
    whereClause: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

export function createConcertRepository(db) {
  // Lowest seat price is included so a listing page can show "from ₹X" cheaply.
  const list = db.prepare(`
    SELECT c.*, MIN(s.price) AS min_price, COUNT(s.id) AS total_seats
    FROM concerts c
    LEFT JOIN seats s ON s.concert_id = c.id
    GROUP BY c.id
    ORDER BY c.concert_date, c.concert_time
  `);
  const listByCity = db.prepare(`
    SELECT c.*, MIN(s.price) AS min_price, COUNT(s.id) AS total_seats
    FROM concerts c
    LEFT JOIN seats s ON s.concert_id = c.id
    WHERE c.city = ? COLLATE NOCASE
    GROUP BY c.id
    ORDER BY c.concert_date, c.concert_time
  `);
  const byId = db.prepare('SELECT * FROM concerts WHERE id = ?');
  // One row per ticket category. In this schema a ticket category is a seat section (VIP / PREMIUM / GENERAL).
  const categoriesForConcert = db.prepare(`
    SELECT s.section,
           MIN(s.price) AS min_price,
           COUNT(s.id) AS total_seats,
           COUNT(s.id) - COUNT(bs.id) AS available_seats
    FROM seats s
    LEFT JOIN booking_seats bs ON bs.seat_id = s.id AND bs.is_active = 1
    WHERE s.concert_id = ?
    GROUP BY s.section
    ORDER BY MIN(s.price) DESC
  `);

  return {
    list: ({ city } = {}) => (city ? listByCity.all(city) : list.all()),
    findById: (id) => byId.get(id),

    /**
     * Filtered, sorted, paginated listing with starting price and available seat count.
     * A seat is unavailable when it has an ACTIVE (PENDING/CONFIRMED) booking line; the partial unique
     * index allows at most one per seat, so COUNT(bs.id) is the number of unavailable seats.
     */
    search(options) {
      const { page, limit, sort, order } = options;
      const { whereClause, params } = buildFilters(options);

      const direction = order === 'desc' ? 'DESC' : 'ASC';
      const orderBy = [...SORT_COLUMNS[sort].map((column) => `${column} ${direction}`), 'c.id ASC'].join(', ');

      const { total } = db
        .prepare(`SELECT COUNT(*) AS total FROM concerts c ${whereClause}`)
        .get(...params);

      const rows = db
        .prepare(
          `SELECT c.id, c.artist_name, c.concert_title, c.venue, c.city, c.concert_date, c.concert_time,
                  c.banner_image,
                  MIN(s.price) AS min_price,
                  COUNT(s.id) AS total_seats,
                  COUNT(s.id) - COUNT(bs.id) AS available_seats
           FROM concerts c
           LEFT JOIN seats s ON s.concert_id = c.id
           LEFT JOIN booking_seats bs ON bs.seat_id = s.id AND bs.is_active = 1
           ${whereClause}
           GROUP BY c.id
           ORDER BY ${orderBy}
           LIMIT ? OFFSET ?`
        )
        .all(...params, limit, (page - 1) * limit);

      return { rows, total };
    },

    /** The concert plus its ticket categories (sections) with price and availability. */
    findDetailsById(id) {
      const concert = byId.get(id);
      if (!concert) return undefined;
      return { ...concert, categories: categoriesForConcert.all(id) };
    },
  };
}
