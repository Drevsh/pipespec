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

async function loadSession(path: 'session' | 'login' | 'setup', init?: RequestInit): Promise<AuthUser | null> {
  const response = await fetch(`/api/auth/${path}`, { ...init, credentials: 'same-origin' });
  if (path === 'session' && response.status === 401) return null;
  const data: { error?: unknown; needsSetup?: unknown; token?: unknown; user?: { uid?: unknown } } = await response.json();
  if (!response.ok) {
    const error = new Error(typeof data.error === 'string' ? data.error : 'Unable to sign in.');
    if (data.needsSetup === true) {
      (error as Error & { needsSetup?: boolean }).needsSetup = true;
    }
    throw error;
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
  const [needsSetup, setNeedsSetup] = useState(false);
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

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
    setPassword('');
    setConfirmPassword('');
    setLoginOpen(true);
    void fetch('/api/auth/status', { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { configured?: unknown } | null) => {
        if (data && typeof data.configured === 'boolean') {
          setNeedsSetup(!data.configured);
          if (!data.configured) setUsername('admin');
        }
      })
      .catch(() => {
        // Ignore transient status lookup errors; login response handles setup detection too.
      });
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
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
              if (needsSetup) {
                if (password.length < 8) {
                  setAuthError('Password must be at least 8 characters.');
                  return;
                }
                if (password !== confirmPassword) {
                  setAuthError('Passwords do not match.');
                  return;
                }
              }
              setAuthBusy(true);
              setAuthError(null);
              try {
                const nextUser = await loadSession(needsSetup ? 'setup' : 'login', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ username: needsSetup ? 'admin' : username, password }),
                });
                setUser(nextUser);
                setNeedsSetup(false);
                setPassword('');
                setConfirmPassword('');
                setLoginOpen(false);
              } catch (error) {
                if (error instanceof Error && (error as Error & { needsSetup?: boolean }).needsSetup) {
                  setNeedsSetup(true);
                  setUsername('admin');
                }
                setAuthError(error instanceof Error ? error.message : 'Unable to sign in.');
              } finally {
                setAuthBusy(false);
              }
            }}
          >
            <div>
              <h2 id="sign-in-title" className="text-lg font-semibold">
                {needsSetup ? 'Set Admin Password' : 'Sign-In'}
              </h2>
              {needsSetup && (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Create a password for the <span className="font-mono font-medium">admin</span> account to enable saving and publishing.
                </p>
              )}
            </div>
            <label className="block text-sm">
              Username
              <input
                autoFocus={!needsSetup}
                required
                readOnly={needsSetup}
                autoComplete="username"
                value={needsSetup ? 'admin' : username}
                onChange={(event) => setUsername(event.target.value)}
                className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 read-only:bg-slate-50 dark:read-only:bg-slate-800/60 read-only:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            <label className="block text-sm">
              {needsSetup ? 'New Password' : 'Password'}
              <input
                autoFocus={needsSetup}
                required
                minLength={needsSetup ? 8 : undefined}
                type="password"
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </label>
            {needsSetup && (
              <label className="block text-sm">
                Confirm Password
                <input
                  required
                  minLength={8}
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>
            )}
            {authError && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{authError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={authBusy}
                className="rounded border border-slate-200 dark:border-slate-700 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50"
                onClick={() => { setLoginOpen(false); setPassword(''); setConfirmPassword(''); }}>Cancel</button>
              <button type="submit" disabled={authBusy}
                className="rounded bg-blue-700 hover:bg-blue-800 px-3 py-2 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50">
                {authBusy ? (needsSetup ? 'Saving...' : 'Signing in...') : (needsSetup ? 'Set Password & Sign In' : 'Sign-In')}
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
