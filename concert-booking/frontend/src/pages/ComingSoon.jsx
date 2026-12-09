import { Link } from 'react-router-dom';
import StateMessage from '../components/StateMessage.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

// Honest placeholder for features that are not built yet (login, registration, bookings).
export default function ComingSoon({ title, children }) {
  useDocumentTitle(title);

  return (
    <div className="container page">
      <StateMessage
        level={1}
        title={title}
        actions={
          <>
            <Link to="/concerts" className="button button--primary">Explore Concerts</Link>
            <Link to="/" className="button button--outline">Back to home</Link>
          </>
        }
      >
        {children}
      </StateMessage>
    </div>
  );
}
