# 🎵 Concert Seat Booking Platform

A modern full-stack web application for discovering concerts, exploring event details, and managing concert ticket bookings.

Built using React, Node.js, Express, and SQLite, with a responsive user interface and a RESTful backend.

🔗 **GitHub Repository:** [Concert Seat Booking](https://github.com/utkarshpadhya-hue/concert-seat-booking)

---

## 🚀 Features

### Concert Discovery
- Browse upcoming concerts.
- Search concerts by artist or event name.
- Filter concerts by city and date.
- View concert information, venue details, and pricing.
- Explore ticket categories and seat availability.

### User Accounts
- User registration and login.
- Secure password hashing.
- Authentication and protected user routes.
- User-specific booking history.

### Booking Management
- Concert ticket booking workflow.
- Seat selection and availability management.
- Transaction-based booking operations.
- Protection against duplicate seat bookings.

### User Interface
- Modern dark-themed design.
- Responsive layout for desktop, tablet, and mobile.
- Concert artwork and event cards.
- Loading, error, and empty states.
- Reusable React components.

---

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| React | Frontend UI |
| Vite | Frontend development and build |
| JavaScript | Application logic |
| CSS | Responsive styling |
| Node.js | Backend runtime |
| Express.js | REST API |
| SQLite | Database |
| better-sqlite3 | Database integration |
| Git & GitHub | Version control |

---

## 📂 Project Structure

```text
concert-seat-booking/
│
├── frontend/
│   ├── public/
│   │   └── images/
│   └── src/
│       ├── components/
│       ├── hooks/
│       ├── pages/
│       ├── styles/
│       ├── utils/
│       ├── App.jsx
│       └── main.jsx
│
├── backend/
│   ├── routes/
│   ├── controllers/
│   ├── repositories/
│   ├── middleware/
│   ├── database/
│   └── server.js
│
├── README.md
└── package.json
```

*The structure may vary slightly depending on the final project implementation.*

---

## ⚙️ Installation & Setup

### Prerequisites

- Node.js (LTS)
- npm
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/utkarshpadhya-hue/concert-seat-booking.git
cd concert-seat-booking
```

### 2. Install Dependencies

Install the backend dependencies:

```bash
cd backend
npm install
```

Install the frontend dependencies:

```bash
cd ../frontend
npm install
```

### 3. Configure Environment

Create a `.env` file in the backend directory if required.

Configure the database path, port, and authentication settings according to the project configuration.

### 4. Start the Backend

```bash
cd backend
npm run dev
```

### 5. Start the Frontend

Open another terminal:

```bash
cd frontend
npm run dev
```

Open the local URL provided by Vite in your browser.

*If the final package.json scripts differ, follow the actual project scripts.*

---

## 🗄️ Database

The application uses SQLite for persistent data storage.

The database architecture supports:

- Users
- Artists
- Venues
- Concerts
- Ticket Categories
- Seats
- Bookings
- Booking Seats

Database transactions and constraints are used to maintain booking consistency and prevent duplicate active seat reservations.

---

## 🔌 REST API

The backend exposes RESTful endpoints for concert discovery and concert details.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/concerts` | Retrieve concerts with pagination and filters |
| GET | `/api/concerts/:id` | Retrieve concert details |
| GET | `/api/concerts/:id/seats` | Retrieve concert seat availability |
| GET | `/api/health` | Check backend health |

Additional authentication and booking endpoints depend on the final backend implementation.

---

## 🧪 Testing

Run the available backend test suite:

```bash
cd backend
npm test
```

Build the frontend for production:

```bash
cd frontend
npm run build
```

---

## 🎯 Project Objective

This project demonstrates practical full-stack development skills, including:

- REST API development
- React component architecture
- Database design and integration
- Authentication and authorization
- Transaction-safe booking operations
- Responsive UI development
- API integration and error handling
- Software testing and version control

---

## 🔮 Future Enhancements

- Online payment gateway integration
- Booking confirmation and digital tickets
- Email notifications
- Advanced concert recommendations
- Admin dashboard for concert management

---

## 👨‍💻 Developer

**Utkarsh Padhya**

GitHub: [utkarshpadhya-hue](https://github.com/utkarshpadhya-hue)

---

⭐ If you find this project interesting, feel free to explore the repository and provide feedback.
