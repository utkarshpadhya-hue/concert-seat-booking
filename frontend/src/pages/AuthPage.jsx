import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const MODES = {
  login: {
    title: 'Log in',
    lead: 'Welcome back. Log in to pick seats and see your bookings.',
    submit: 'Log in',
    busy: 'Logging in…',
    switchText: "Don't have an account?",
    switchLink: { to: '/register', label: 'Register' },
  },
  register: {
    title: 'Create your account',
    lead: 'It takes a minute. You need an account to book seats.',
    submit: 'Create account',
    busy: 'Creating account…',
    switchText: 'Already have an account?',
    switchLink: { to: '/login', label: 'Log in' },
  },
};

// Only same-site paths are accepted as a return address, so a crafted link cannot send users elsewhere.
const safeReturnPath = (value) => (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/');

// One form component for both /login and /register (they differ by a single field and the API call).
export default function AuthPage({ mode }) {
  const config = MODES[mode];
  const isRegister = mode === 'register';
  useDocumentTitle(config.title);

  const { isLoggedIn, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = safeReturnPath(location.state?.from);

  const [form, setForm] = useState({ fullName: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isLoggedIn && !submitting) return <Navigate to={returnTo} replace />;

  const update = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      if (isRegister) await register(form);
      else await login({ email: form.email, password: form.password });
      navigate(returnTo, { replace: true });
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  }

  return (
    <div className="container page">
      <div className="auth-card">
        <h1>{config.title}</h1>
        <p className="auth-card__lead">{config.lead}</p>

        <form onSubmit={handleSubmit} noValidate>
          {error && <p className="form-error" role="alert">{error}</p>}

          {isRegister && (
            <div className="field">
              <label htmlFor="fullName">Full name</label>
              <input id="fullName" type="text" autoComplete="name" required maxLength={100}
                value={form.fullName} onChange={update('fullName')} />
            </div>
          )}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" required
              value={form.email} onChange={update('email')} />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" type="password" required maxLength={128}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              aria-describedby={isRegister ? 'password-hint' : undefined}
              value={form.password} onChange={update('password')} />
            {isRegister && (
              <p id="password-hint" className="field__hint">At least 8 characters, with a letter and a number.</p>
            )}
          </div>

          <button type="submit" className="button button--primary button--lg button--block" disabled={submitting}>
            {submitting ? config.busy : config.submit}
          </button>
        </form>

        <p className="auth-card__switch">
          {config.switchText}{' '}
          <Link to={config.switchLink.to} state={location.state} className="text-link">{config.switchLink.label}</Link>
        </p>
      </div>
    </div>
  );
}
