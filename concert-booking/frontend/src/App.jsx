import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import ComingSoon from './pages/ComingSoon.jsx';
import ConcertDetails from './pages/ConcertDetails.jsx';
import Concerts from './pages/Concerts.jsx';
import Home from './pages/Home.jsx';
import NotFound from './pages/NotFound.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="concerts" element={<Concerts />} />
        <Route path="concerts/:id" element={<ConcertDetails />} />
        <Route
          path="my-bookings"
          element={
            <ComingSoon title="My bookings">
              Your bookings will appear here once booking is available. Seat selection and booking will arrive in an upcoming release.
            </ComingSoon>
          }
        />
        <Route
          path="login"
          element={
            <ComingSoon title="Login">
              Accounts are not available yet and will arrive in an upcoming release. You can already browse every concert without signing in.
            </ComingSoon>
          }
        />
        <Route
          path="register"
          element={
            <ComingSoon title="Register">
              Registration is not available yet and will arrive in an upcoming release. You can already browse every concert without an account.
            </ComingSoon>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
