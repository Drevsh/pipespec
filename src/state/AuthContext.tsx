import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from 'react';

interface AuthUser {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
  getAccessToken: () => Promise<string>;
}

export interface AuthContextValue {
  user: AuthUser | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  requestSignIn: () => void;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function loadSession(path: 'session' | 'login', init?: RequestInit): Promise<AuthUser | null> {
  const response = await fetch(`/api/auth/${path}`, { ...init, credentials: 'same-origin' });
  if (path === 'session' && response.status === 401) return null;
  const data: { error?: unknown; token?: unknown; user?: { uid?: unknown } } = await response.json();
  if (!response.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : 'Unable to sign in.');
  }
  const token = data.token;
  if (data.user?.uid !== 'admin' || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    throw new Error('Invalid sign-in response from the server.');
  }
  return { uid: 'admin', displayName: 'Admin', email: '', photoURL: null, getAccessToken: async () => token };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    let active = true;
    loadSession('session')
      .then((nextUser) => { if (active) setUser(nextUser); })
      .catch((error: unknown) => {
        if (active) setAuthError(error instanceof Error ? error.message : 'Unable to restore session.');
      })
      .finally(() => { if (active) setAuthReady(true); });
    return () => { active = false; };
  }, []);

  const requestSignIn = useCallback(() => {
    setAuthError(null);
    setLoginOpen(true);
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error('Unable to sign out right now.');
      setUser(null);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Unable to sign out right now.');
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    user, authReady, authBusy, authError, requestSignIn, signOutUser,
  }), [user, authReady, authBusy, authError, requestSignIn, signOutUser]);

  return (
    <AuthContext.Provider value={value}>
      {children}
      {loginOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="sign-in-title"
            className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-6 shadow-xl space-y-4"
            onSubmit={async (event) => {
              event.preventDefault();
              setAuthBusy(true);
              setAuthError(null);
              try {
                const nextUser = await loadSession('login', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ username, password }),
                });
                setUser(nextUser);
                setPassword('');
                setLoginOpen(false);
              } catch (error) {
                setAuthError(error instanceof Error ? error.message : 'Unable to sign in.');
              } finally {
                setAuthBusy(false);
              }
            }}
          >
            <h2 id="sign-in-title" className="text-lg font-semibold">Sign-In</h2>
            <label className="block text-sm">
              Username
              <input autoFocus required autoComplete="username" value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 focus:outline-none focus:ring-2 focus:ring-blue-600" />
            </label>
            <label className="block text-sm">
              Password
              <input required type="password" autoComplete="current-password" value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 focus:outline-none focus:ring-2 focus:ring-blue-600" />
            </label>
            {authError && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{authError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={authBusy}
                className="rounded border border-slate-200 dark:border-slate-700 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50"
                onClick={() => { setLoginOpen(false); setPassword(''); }}>Cancel</button>
              <button type="submit" disabled={authBusy}
                className="rounded bg-blue-700 hover:bg-blue-800 px-3 py-2 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50">
                {authBusy ? 'Signing in...' : 'Sign-In'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.');
  return ctx;
}
