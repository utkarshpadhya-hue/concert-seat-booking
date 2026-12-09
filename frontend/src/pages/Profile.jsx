import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { api } from '../services/api.js';
import { formatDateTime } from '../utils/format.js';

// A small form that reports success or the server's message; used for both account forms below.
function useSubmit(action) {
  const [state, setState] = useState({ busy: false, error: '', done: '' });
  async function submit(event) {
    event.preventDefault();
    if (state.busy) return;
    setState({ busy: true, error: '', done: '' });
    try {
      setState({ busy: false, error: '', done: await action() });
    } catch (err) {
      setState({ busy: false, error: err.message, done: '' });
    }
  }
  return [state, submit];
}

export default function Profile() {
  useDocumentTitle('My account');
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();

  const [details, setDetails] = useState({ fullName: user.fullName, email: user.email, currentPassword: '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });
  const emailChanged = details.email.trim().toLowerCase() !== user.email;

  const [detailsState, saveDetails] = useSubmit(async () => {
    const body = { fullName: details.fullName };
    if (emailChanged) Object.assign(body, { email: details.email, currentPassword: details.currentPassword });
    const res = await api.updateProfile(body);
    setUser(res.data);
    setDetails({ fullName: res.data.fullName, email: res.data.email, currentPassword: '' });
    return 'Your details were saved.';
  });

  const [passwordState, savePassword] = useSubmit(async () => {
    await api.changePassword(passwords);
    setPasswords({ currentPassword: '', newPassword: '' });
    return 'Your password was changed.';
  });

  async function handleLogout() {
    await logout();
    navigate('/', { replace: true });
  }

  const feedback = ({ error, done }) => (
    <>
      {error && <p className="form-error" role="alert">{error}</p>}
      {done && <p className="form-success" role="status">{done}</p>}
    </>
  );

  return (
    <div className="container container--narrow page">
      <div className="page-header">
        <h1>My account</h1>
        <p>
          {user.fullName} · {user.email}
          {formatDateTime(user.createdAt) && <><br />Member since {formatDateTime(user.createdAt)}</>}
        </p>
      </div>

      <div className="account-grid">
        <section className="booking-card account-card" aria-labelledby="details-heading">
          <h2 id="details-heading" className="seat-summary__title">Profile details</h2>
          <form onSubmit={saveDetails} noValidate>
            {feedback(detailsState)}
            <div className="field">
              <label htmlFor="fullName">Full name</label>
              <input id="fullName" type="text" autoComplete="name" maxLength={100} required
                value={details.fullName} onChange={(e) => setDetails((d) => ({ ...d, fullName: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" type="email" autoComplete="email" required
                value={details.email} onChange={(e) => setDetails((d) => ({ ...d, email: e.target.value }))} />
            </div>
            {emailChanged && (
              <div className="field">
                <label htmlFor="emailPassword">Current password</label>
                <input id="emailPassword" type="password" autoComplete="current-password" required maxLength={128}
                  aria-describedby="emailPassword-hint"
                  value={details.currentPassword} onChange={(e) => setDetails((d) => ({ ...d, currentPassword: e.target.value }))} />
                <p id="emailPassword-hint" className="field__hint">Needed to change your email address.</p>
              </div>
            )}
            <button type="submit" className="button button--primary" disabled={detailsState.busy}>
              {detailsState.busy ? 'Saving…' : 'Save details'}
            </button>
          </form>
        </section>

        <section className="booking-card account-card" aria-labelledby="password-heading">
          <h2 id="password-heading" className="seat-summary__title">Change password</h2>
          <form onSubmit={savePassword} noValidate>
            {feedback(passwordState)}
            <div className="field">
              <label htmlFor="currentPassword">Current password</label>
              <input id="currentPassword" type="password" autoComplete="current-password" required maxLength={128}
                value={passwords.currentPassword} onChange={(e) => setPasswords((p) => ({ ...p, currentPassword: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="newPassword">New password</label>
              <input id="newPassword" type="password" autoComplete="new-password" required maxLength={128}
                aria-describedby="newPassword-hint"
                value={passwords.newPassword} onChange={(e) => setPasswords((p) => ({ ...p, newPassword: e.target.value }))} />
              <p id="newPassword-hint" className="field__hint">At least 8 characters, with a letter and a number.</p>
            </div>
            <button type="submit" className="button button--primary" disabled={passwordState.busy}>
              {passwordState.busy ? 'Changing…' : 'Change password'}
            </button>
          </form>
        </section>
      </div>

      <div className="state-message__actions account-actions">
        <Link to="/my-bookings" className="button button--outline">My bookings</Link>
        <button type="button" className="button button--ghost" onClick={handleLogout}>Log out</button>
      </div>
    </div>
  );
}
