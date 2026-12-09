import { concerts, seats } from '../database/index.js';
import { HttpError } from '../utils/httpError.js';
import {
  parseConcertId,
  parseConcertListQuery,
  parseSeatListQuery,
} from '../validators/concert.validator.js';

// Prices are integer paise in the database and stay paise in the API.
function toConcertSummary(row) {
  return {
    id: row.id,
    title: row.concert_title,
    artistName: row.artist_name,
    venue: row.venue,
    city: row.city,
    date: row.concert_date,
    time: row.concert_time,
    bannerImage: row.banner_image,
    startingPricePaise: row.min_price,
    totalSeats: row.total_seats,
    availableSeats: row.available_seats,
  };
}

function toTicketCategory(row) {
  return {
    name: row.section,
    startingPricePaise: row.min_price,
    totalSeats: row.total_seats,
    availableSeats: row.available_seats,
  };
}

function toSeat(row) {
  return {
    id: row.id,
    seatNumber: row.seat_number,
    section: row.section,
    pricePaise: row.price,
    isAvailable: row.is_available === 1,
    // AVAILABLE, HELD (someone is paying for it right now; it may come back) or BOOKED.
    status: row.seat_status,
  };
}

export function listConcerts(req, res) {
  const options = parseConcertListQuery(req.query);
  const { rows, total } = concerts.search(options);

  res.json({
    data: rows.map(toConcertSummary),
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.ceil(total / options.limit),
    },
  });
}

export function getConcert(req, res) {
  const concert = concerts.findDetailsById(parseConcertId(req.params.id));
  if (!concert) throw new HttpError(404, 'Concert not found');

  const ticketCategories = concert.categories.map(toTicketCategory);
  const totalSeats = ticketCategories.reduce((sum, category) => sum + category.totalSeats, 0);
  const availableSeats = ticketCategories.reduce((sum, category) => sum + category.availableSeats, 0);
  const prices = ticketCategories.map((category) => category.startingPricePaise);

  res.json({
    data: {
      ...toConcertSummary({
        ...concert,
        min_price: prices.length > 0 ? Math.min(...prices) : null,
        total_seats: totalSeats,
        available_seats: availableSeats,
      }),
      description: concert.description,
      ticketCategories,
    },
  });
}

export function listConcertSeats(req, res) {
  const concertId = parseConcertId(req.params.id);
  const filters = parseSeatListQuery(req.query);

  if (!concerts.findById(concertId)) throw new HttpError(404, 'Concert not found');

  const rows = seats.findForConcert(concertId, filters);
  res.json({ data: rows.map(toSeat), meta: { concertId, total: rows.length } });
}
