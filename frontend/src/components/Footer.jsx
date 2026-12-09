import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import ApiStatus from './ApiStatus.jsx';
import { GithubIcon } from './icons.jsx';

const REPO_URL = 'https://github.com/utkarshpadhya-hue/concert-seat-booking';

export default function Footer() {
  const { isLoggedIn } = useAuth();
  return (
    <footer className="site-footer">
      <div className="container site-footer__grid">
        <div className="site-footer__about">
          <p className="brand brand--static">Front Row</p>
          <p>
            Discover upcoming live concerts, compare ticket categories and see seat availability before
            you decide.
          </p>
        </div>

        <nav aria-label="Footer">
          <h2 className="site-footer__heading">Explore</h2>
          <ul className="footer-links">
            <li><Link to="/">Home</Link></li>
            <li><Link to="/concerts">Explore Concerts</Link></li>
            <li><Link to="/my-bookings">My Bookings</Link></li>
            {!isLoggedIn && (
              <>
                <li><Link to="/login">Login</Link></li>
                <li><Link to="/register">Register</Link></li>
              </>
            )}
          </ul>
        </nav>

        <div>
          <h2 className="site-footer__heading">Contact</h2>
          <p className="site-footer__muted">Contact details will be added here.</p>
          <h2 className="site-footer__heading site-footer__heading--spaced">Follow</h2>
          <a className="social-link" href={REPO_URL} target="_blank" rel="noopener noreferrer">
            <GithubIcon size={18} />
            Project on GitHub
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
          <p className="site-footer__muted">Other social channels are not set up yet.</p>
        </div>
      </div>

      <div className="container site-footer__bottom">
        <small>© {new Date().getFullYear()} Front Row. All rights reserved.</small>
        <ApiStatus />
      </div>
    </footer>
  );
}
