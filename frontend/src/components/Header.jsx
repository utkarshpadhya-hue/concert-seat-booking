import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { CloseIcon, MenuIcon } from './icons.jsx';

const navClass = ({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`;

export default function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const { user, isLoggedIn, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/', { replace: true });
  }

  // Close the mobile menu after navigating, and on Escape.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (event) => event.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <header className="site-header">
      <div className="site-header__inner container">
        <Link to="/" className="brand" aria-label="Front Row, home">
          <svg className="brand__mark" viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
            <rect width="32" height="32" rx="9" fill="var(--color-purple)" />
            <path d="M9 21c0-6 3-10 7-10s7 4 7 10" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="16" cy="21" r="2.4" fill="#fff" />
          </svg>
          <span>Front Row</span>
        </Link>

        <button
          type="button"
          className="nav-toggle"
          aria-expanded={menuOpen}
          aria-controls="site-nav"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <CloseIcon size={22} /> : <MenuIcon size={22} />}
          <span className="visually-hidden">{menuOpen ? 'Close menu' : 'Open menu'}</span>
        </button>

        <nav id="site-nav" className={`site-nav${menuOpen ? ' is-open' : ''}`} aria-label="Main">
          <ul className="site-nav__links">
            <li>
              <NavLink to="/" end className={navClass}>
                Home
              </NavLink>
            </li>
            <li>
              <NavLink to="/concerts" className={navClass}>
                Explore Concerts
              </NavLink>
            </li>
            <li>
              <NavLink to="/my-bookings" className={navClass}>
                My Bookings
              </NavLink>
            </li>
          </ul>
          <ul className="site-nav__actions">
            {isLoggedIn ? (
              <>
                <li className="nav-user">
                  <NavLink to="/profile" className={navClass} aria-label={`My account (${user.fullName})`}>
                    {user.fullName}
                  </NavLink>
                </li>
                <li>
                  <button type="button" className="button button--outline" onClick={handleLogout}>
                    Logout
                  </button>
                </li>
              </>
            ) : (
              <>
                <li>
                  <NavLink to="/login" className={navClass}>
                    Login
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/register" className={({ isActive }) => `button button--outline${isActive ? ' is-active' : ''}`}>
                    Register
                  </NavLink>
                </li>
              </>
            )}
          </ul>
        </nav>
      </div>
    </header>
  );
}
