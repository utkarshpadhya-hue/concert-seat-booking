import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setSessionExpiredHandler, tokenStore } from '../services/api.js';

const AuthContext = createContext(null);

// status: 'loading' while a saved token is being checked, then 'ready'. `user` is null when logged out.
export function AuthProvider({ children }) {
  const [state, setState] = useState(() => ({ status: tokenStore.get() ? 'loading' : 'ready', user: null }));

  const clearSession = useCallback(() => {
    tokenStore.clear();
    setState({ status: 'ready', user: null });
  }, []);

  // Restore the session after a page refresh.
  useEffect(() => {
    if (!tokenStore.get()) return undefined;
    const controller = new AbortController();
    api
      .getMe({ signal: controller.signal })
      .then((res) => setState({ status: 'ready', user: res.data }))
      .catch((error) => {
        if (error.name === 'AbortError') return;
        // A rejected token means logged out. A network failure keeps the token so a retry can still work.
        if (error.status === 401) clearSession();
        else setState({ status: 'ready', user: null });
      });
    return () => controller.abort();
  }, [clearSession]);

  useEffect(() => {
    setSessionExpiredHandler(clearSession);
    return () => setSessionExpiredHandler(null);
  }, [clearSession]);

  const startSession = useCallback(({ token, user }) => {
    tokenStore.set(token);
    setState({ status: 'ready', user });
  }, []);

  const value = useMemo(
    () => ({
      status: state.status,
      user: state.user,
      isLoggedIn: Boolean(state.user),
      async login(credentials) {
        const res = await api.login(credentials);
        startSession(res.data);
        return res.data.user;
      },
      async register(details) {
        const res = await api.register(details);
        startSession(res.data);
        return res.data.user;
      },
      // After the profile is edited the header and profile page should show the new name straight away.
      setUser(user) {
        setState((prev) => ({ ...prev, user }));
      },
      async logout() {
        try {
          await api.logout();
        } catch {
          // The token is dropped locally either way; a failed call must not keep the user logged in.
        }
        clearSession();
      },
    }),
    [state, startSession, clearSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
