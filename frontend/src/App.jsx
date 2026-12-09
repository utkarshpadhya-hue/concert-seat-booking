import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import AuthPage from './pages/AuthPage.jsx';
import BookingConfirmation from './pages/BookingConfirmation.jsx';
import Checkout from './pages/Checkout.jsx';
import ConcertDetails from './pages/ConcertDetails.jsx';
import Concerts from './pages/Concerts.jsx';
import Home from './pages/Home.jsx';
import MyBookings from './pages/MyBookings.jsx';
import NotFound from './pages/NotFound.jsx';
import Profile from './pages/Profile.jsx';
import SeatSelection from './pages/SeatSelection.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="concerts" element={<Concerts />} />
        <Route path="concerts/:id" element={<ConcertDetails />} />
        <Route path="login" element={<AuthPage mode="login" />} />
        <Route path="register" element={<AuthPage mode="register" />} />

        {/* Everything below needs a login; logged-out visitors are sent to /login and brought back afterwards. */}
        <Route element={<ProtectedRoute />}>
          <Route path="concerts/:id/book" element={<SeatSelection />} />
          <Route path="checkout/:reference" element={<Checkout />} />
          <Route path="bookings/:reference" element={<BookingConfirmation />} />
          <Route path="my-bookings" element={<MyBookings />} />
          <Route path="profile" element={<Profile />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
