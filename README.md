# Concert Seat Booking System

React (Vite) frontend + Express backend + SQLite.

```
concert-booking/
├── backend/    Express API, SQLite (better-sqlite3)
└── frontend/   React + Vite app
```

## Run

```bash
# Terminal 1
cd backend && cp .env.example .env && npm install && npm run dev

# Terminal 2
cd frontend && cp .env.example .env && npm install && npm run dev
```

Frontend: http://localhost:5173  ·  API health: http://localhost:5000/api/health

For a production build: `cd frontend && npm run build && npm run preview` (preview runs on http://localhost:4173 and proxies `/api` to the backend, which must be running).

## Database (Phase 2)

```bash
cd backend
npm run db:seed    # insert demo users, 6 concerts, 360 seats (skips if data exists)
npm run db:reset   # wipe all data and seed again
npm test           # database, concert API, auth/booking, hold/payment/account tests (in-memory or temp databases); never touch data/concert.db
```

Details and relationship explanation: `backend/docs/DATABASE.md`.
Demo login (seed only): `demo@example.com` / `Password@123`.
Backend settings live in `backend/.env` (copy `.env.example`). `JWT_SECRET` signs login tokens: a placeholder works for development, but **production refuses to start without a random secret of 32+ characters**.

## Concert API (Phase 3A)

| Endpoint | Description |
| --- | --- |
| `GET /api/concerts` | Paginated list. Query: `page`, `limit` (max 50), `search` (title or artist), `city`, `date`, `from`, `to` (YYYY-MM-DD), `sort` (`date`, `title`, `artist`, `price`), `order` (`asc`, `desc`) |
| `GET /api/concerts/:id` | Concert details, ticket categories with starting price and availability, total/available seats |
| `GET /api/concerts/:id/seats` | Seats with section, price and availability. Optional: `section` (VIP, PREMIUM, GENERAL), `available=true` |

Success responses are `{ data, pagination | meta }`; errors are `{ error }`. Prices are integer **paise** (`startingPricePaise`, `pricePaise`).
These endpoints are read-only; bookings must go through the booking repository.

## Accounts, seat holds and payment API (Phases 5-7)

Login uses a signed JWT (HS256, `JWT_EXPIRES_IN`, default 12h) sent as `Authorization: Bearer <token>`. Passwords use the scrypt helper in `utils/password.js`. Every token carries a random id (`jti`); **logout stores it in `revoked_tokens`, so a copied token stops working immediately** (rows are purged after the token's own expiry).

| Endpoint | Auth | Description |
| --- | --- | --- |
| `POST /api/auth/register` | no | `{ fullName, email, password }` (password: 8+ chars, a letter and a number). Returns `{ data: { token, user } }`; duplicate email is `409` |
| `POST /api/auth/login` | no | `{ email, password }`. Same response; wrong email and wrong password give the same `401` |
| `GET /api/auth/me` | yes | The logged-in user |
| `POST /api/auth/logout` | yes | `204`. Revokes this token on the server |
| `PATCH /api/users/me` | yes | `{ fullName?, email?, currentPassword? }`. Changing the email needs `currentPassword` (`403` if wrong, `409` if the email is taken) |
| `PUT /api/users/me/password` | yes | `{ currentPassword, newPassword }` -> `204`. Same strength rules as registration |
| `GET /api/concerts/:id/seats` | no | Each seat has `isAvailable` and `status`: `AVAILABLE`, `HELD` (someone is paying; it can come back) or `BOOKED` |
| `POST /api/bookings` | yes | **Step 1, hold seats.** `{ concertId, seatIds: [..] }` (1 to 10). Creates a `PENDING` booking whose seats are held for `HOLD_MINUTES` (default 10); returns `201` with `holdExpiresAt`. `409` if any seat is taken/held or the concert is over |
| `POST /api/bookings/:reference/pay` | yes | **Step 2, simulated payment.** `{ method: "CARD", cardNumber, cardholderName, expiry: "MM/YY", cvv }` or `{ method: "UPI", upiId }`. Approved: `200`, booking `CONFIRMED`, `payment` receipt data. Declined: `402` with `{ error, data: booking, meta: { attemptsRemaining } }`; the hold stays so the user can retry, and the **3rd decline releases the seats**. Hold lapsed: `410`. Already paid or released: `409` |
| `POST /api/bookings/:reference/cancel` | yes | Gives up an **unpaid** hold; seats are free at once. `409` if not `PENDING` |
| `GET /api/bookings?scope=upcoming\|previous` | yes | The user's bookings. `upcoming`: held or paid, concert not yet over, soonest first. `previous`: past concerts, cancelled and expired, latest first. No `scope` = everything, newest first |
| `GET /api/bookings/:reference` | yes | One booking with seats, status, `holdExpiresAt` and `payment` (the receipt). Someone else's booking is a `404` |

Booking status flow: `PENDING` (held) -> `CONFIRMED` (paid), or `CANCELLED` (released / 3 declines) or `EXPIRED` (hold ran out). The **booking ID** is the `CB-XXXXXXXX` reference created with the hold; the payment adds a `TXN-...` transaction id.

**How a seat can never be sold twice** (four layers): (1) holding and paying each run in a `BEGIN IMMEDIATE` transaction that re-checks the seats/booking inside the write lock; (2) the user comes from the token and prices and the amount come from the database, never the request body; (3) the Phase 2 partial unique index `ux_booking_seats_one_active_per_seat` allows one active (held or paid) booking per seat even if application code is bypassed; (4) `ux_payments_one_success_per_booking` allows one successful payment per booking, so two simultaneous pay requests charge once.

**How holds are released:** `releaseExpiredHolds()` marks lapsed `PENDING` bookings `EXPIRED` (a trigger frees their seats). It runs before every seat/availability read, before every booking write and read, and every `HOLD_SWEEP_INTERVAL_MS` (30s) in the background, so a seat is never shown as held after its time is up.

**Simulated payment** (`services/paymentGateway.js`): no money moves. Card `4111 1111 1111 1111` is approved, `4000 0000 0000 0002` is declined, `4000 0000 0000 9995` is "insufficient funds" (any other Luhn-valid card is approved); UPI ids starting with `fail` are declined, others approved. Card numbers and CVVs are validated and **never stored**: only a masked description (`Visa ending 1111`) is kept in `payments`.

`register`, `login` and the two account endpoints are rate limited per IP (`AUTH_RATE_LIMIT_MAX` per `AUTH_RATE_LIMIT_WINDOW_MS`, default 20 per 15 minutes).

**Upgrading an existing database:** just start the server. `init.js` adds `bookings.hold_expires_at` to a Phase 2-4 database before applying `schema.sql` (which adds `payments` and `revoked_tokens`); old `PENDING` bookings lapse on the first sweep. `schema_version` is now `3`.

## Frontend (Phase 3B)

React 18 + Vite + plain CSS, with `react-router-dom` for routing and self-hosted fonts (`@fontsource-variable/*`). No state library, no UI framework.

| Route | Page |
| --- | --- |
| `/` | Hero, featured concerts, how it works, cities |
| `/concerts` | Search, city, date range and sort; paginated grid. State lives in the URL, e.g. `/concerts?city=Delhi&sort=price-asc` |
| `/concerts/:id` | Banner, schedule, description, ticket categories with availability, Book Tickets (links to seat selection) |
| `/login`, `/register` | Account forms (Phase 3C). Logged-in visitors are redirected away |
| `/concerts/:id/book` | **Protected.** Seat map (available / selected / held / booked), selection summary with total, **Hold seats and continue** |
| `/checkout/:reference` | **Protected.** Held-seat countdown, booking summary, card or UPI payment (simulated), retry on decline, release seats |
| `/bookings/:reference` | **Protected.** Booking confirmation and printable receipt (booking ID, transaction ID, payment method, amount) |
| `/my-bookings` | **Protected.** Upcoming and Previous tabs with status; unpaid holds show a countdown and **Pay now** |
| `/profile` | **Protected.** Edit name and email, change password, log out |

Protected routes send logged-out visitors to `/login` and bring them back afterwards. Auth state lives in `context/AuthContext.jsx` (token in `localStorage`, restored through `GET /api/auth/me` on refresh; any `401` logs the user out).

```
frontend/src/
├── services/api.js        only place that calls the backend (ApiError, abortable requests)
├── context/               AuthContext (login, register, logout, session restore)
├── hooks/                 useFetch (loading/error/retry), useConcertData, useBookings, useCountdown, useDocumentTitle
├── utils/format.js        paise -> ₹, date and time formatting
├── components/            Header, Footer, Layout, ConcertCard, ConcertImage, ConcertGrid, ConcertFilters, ...
├── pages/                 Home, Concerts, ConcertDetails, AuthPage, SeatSelection, Checkout, BookingConfirmation, MyBookings, Profile, NotFound
└── styles/                tokens.css (design tokens) -> base, layout, components, pages
```

### How the frontend uses the API

| Need | Request |
| --- | --- |
| Featured concerts | `GET /api/concerts?from=<today>&limit=3&sort=date&order=asc` |
| Listing | `GET /api/concerts?page&limit=9&search&city&from&to&sort&order` (the sort dropdown maps to `sort` + `order`) |
| City options and counts | `GET /api/concerts?limit=50` (see limitations) |
| Details | `GET /api/concerts/:id` (`ticketCategories` with `startingPricePaise`, `availableSeats`, `totalSeats`) |

The seat list endpoint (`/api/concerts/:id/seats`) now feeds the seat map on `/concerts/:id/book`.

### Artwork

The seed data points at `/images/banners/*.jpg`, which did not exist in the repository. `frontend/public/images/` now holds abstract placeholder artwork at exactly those paths (no database change), plus the hero image. They are generated by `frontend/scripts/generate-artwork.py` (Pillow + NumPy; only needed to regenerate). Replace the files with licensed photography whenever you like; the file names are the only contract. Missing or broken images fall back to a styled placeholder.

### Known limitations

- **No "list cities" endpoint.** City options come from the first 50 concerts (the API's page-size cap), so a catalogue larger than 50 concerts could hide some cities from the dropdown. A small `GET /api/cities` endpoint would fix this properly.
- **No "featured" flag.** Featured = the next three concerts from today, in date order.
- **The listing does not hide past concerts**; the API has no "upcoming only" default. Use the date filters.
- **Availability is a snapshot** taken when the page loads; there is no live refresh yet.
- **Images and `/api` use relative URLs.** In production, serve `frontend/dist` and proxy `/api` to the backend from the same origin (as Vite does in dev and preview).
- **Token in `localStorage`.** Simple and survives refreshes, but readable by any script on the page, so keep the site free of third-party scripts. Logout now revokes the token on the server; changing your password does **not** log out your other devices (they keep working until their token expires).
- **Payment is simulated.** There is no real gateway, no refunds, and no emailed receipt. Confirmed bookings cannot be cancelled (only unpaid holds can be released), and there is no account deletion.
- **Seat availability is a snapshot.** The seat map does not poll: a seat held or taken by someone else after the page loaded is discovered when you press Hold (the page then refreshes the map and drops it from your selection).
- **The hold countdown uses the browser's clock.** The server decides: a payment after the real expiry is refused (`410`) whatever the timer shows.
- **One server process.** SQLite, the in-memory rate limiter and the hold sweeper assume a single backend process.
