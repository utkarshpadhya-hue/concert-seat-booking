import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

// Wraps routes that need a login. Logged-out visitors are sent to /login and returned here afterwards.
export default function ProtectedRoute() {
  const { status, isLoggedIn } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="container page" role="status" aria-label="Checking your login">
        <span className="skeleton skeleton--line skeleton--title" aria-hidden="true" />
      </div>
    );
  }
  if (!isLoggedIn) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <Outlet />;
}
