import { Link } from 'react-router-dom';
import StateMessage from '../components/StateMessage.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

export default function NotFound() {
  useDocumentTitle('Page not found');

  return (
    <div className="container page">
      <StateMessage
        level={1}
        title="Page not found"
        actions={<Link to="/" className="button button--primary">Back to home</Link>}
      >
        The page you are looking for does not exist or has moved.
      </StateMessage>
    </div>
  );
}
