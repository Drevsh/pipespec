import express from 'express';
import {
  deleteSession,
  findAdminPasswordHash,
  isSessionActive,
  storeSession,
} from '../db/authSessions.ts';
import {
  ADMIN_UID,
  createSessionToken,
  SESSION_COOKIE,
  SESSION_DURATION_MS,
  verifyPassword,
} from './adminAuthHelpers.ts';

const user = { uid: ADMIN_UID, displayName: 'Admin', email: '', photoURL: null };
const cookieOptions = {
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/api/auth',
};

function sessionCookie(req: express.Request): string | null {
  const cookie = req.headers.cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const token = cookie?.slice(SESSION_COOKIE.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}

export function createAuthRouter(store = {
  deleteSession, findAdminPasswordHash, isSessionActive, storeSession,
}) {
  const router = express.Router();
  let failedAttempts = 0;
  let blockedUntil = 0;
  router.use(express.json({ limit: '4kb' }));
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  router.post('/login', async (req, res) => {
    if (Date.now() < blockedUntil) {
      res.status(429).json({ error: 'Too many sign-in attempts. Try again in a minute.' });
      return;
    }
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string' || password.length > 1024) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }
    try {
      const passwordHash = await store.findAdminPasswordHash();
      if (!passwordHash) {
        console.error('Admin account is not provisioned. Run npm run db:migrate-admin.');
        res.status(503).json({ error: 'Admin account is not configured. Contact the administrator.' });
        return;
      }
      if (username !== ADMIN_UID || !verifyPassword(password, passwordHash)) {
        failedAttempts += 1;
        if (failedAttempts >= 5) {
          blockedUntil = Date.now() + 60_000;
          failedAttempts = 0;
        }
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }
      failedAttempts = 0;
      const token = createSessionToken();
      const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);
      const previousToken = sessionCookie(req);
      if (previousToken) await store.deleteSession(previousToken);
      await store.storeSession(token, expiresAt);
      res.cookie(SESSION_COOKIE, token, { ...cookieOptions, expires: expiresAt });
      res.json({ user, token, expiresAt: expiresAt.toISOString() });
    } catch (error) {
      console.error('Admin sign-in failed:', error);
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });
  router.get('/session', async (req, res) => {
    try {
      const token = sessionCookie(req);
      if (!token || !await store.isSessionActive(token)) {
        res.clearCookie(SESSION_COOKIE, cookieOptions);
        res.status(401).json({ error: 'Your session has expired. Sign in again.' });
        return;
      }
      res.json({ user, token });
    } catch (error) {
      console.error('Session lookup failed:', error);
      res.status(500).json({ error: 'Unable to restore your session.' });
    }
  });
  router.post('/logout', async (req, res) => {
    try {
      const token = sessionCookie(req);
      if (token) await store.deleteSession(token);
      res.clearCookie(SESSION_COOKIE, cookieOptions);
      res.sendStatus(204);
    } catch (error) {
      console.error('Sign-out failed:', error);
      res.status(500).json({ error: 'Unable to sign out right now.' });
    }
  });
  return router;
}
