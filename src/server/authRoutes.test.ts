import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { createAuthRouter } from './authRoutes.ts';
import { hashPassword, SESSION_COOKIE, verifyPassword } from './adminAuthHelpers.ts';

test('passwords use salted hashes and reject wrong passwords', () => {
  const password = randomBytes(16).toString('hex');
  const hash = hashPassword(password);
  assert.notEqual(hash, hashPassword(password));
  assert.equal(verifyPassword(password, hash), true);
  assert.equal(verifyPassword(`${password}!`, hash), false);
  assert.equal(verifyPassword(password, 'invalid'), false);
});

test('admin login, restoration, expiry, logout, and absent registration', async () => {
  const password = randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password);
  const sessions = new Map<string, Date>();
  const app = express();
  app.use('/api/auth', createAuthRouter({
    findAdminPasswordHash: async () => passwordHash,
    storeSession: async (token, expiresAt) => { sessions.set(token, expiresAt); },
    isSessionActive: async (token) => (sessions.get(token)?.getTime() ?? 0) > Date.now(),
    deleteSession: async (token) => { sessions.delete(token); },
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/auth`;
  const login = (username: unknown, suppliedPassword: unknown) => fetch(`${base}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: suppliedPassword }),
  });
  try {
    assert.equal((await login('other-user', password)).status, 401);
    assert.equal((await login('admin', 'incorrect')).status, 401);
    assert.equal((await login('admin', 123)).status, 400);
    assert.equal((await fetch(`${base}/register`, { method: 'POST' })).status, 404);
    const signedIn = await login('admin', password);
    assert.equal(signedIn.status, 200);
    const cookie = signedIn.headers.get('set-cookie')!;
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    assert.match(cookie, /Path=\/api\/auth/i);
    assert.equal(signedIn.headers.get('cache-control'), 'no-store');
    const session = await signedIn.json();
    assert.equal(session.user.uid, 'admin');
    assert.equal('passwordHash' in session.user, false);
    assert.match(session.token, /^[a-f0-9]{64}$/);
    assert.ok(new Date(session.expiresAt).getTime() > Date.now());
    const headers = { Cookie: `${SESSION_COOKIE}=${session.token}` };
    const restored = await fetch(`${base}/session`, { headers });
    assert.equal(restored.status, 200);
    assert.equal((await restored.json()).token, session.token);
    sessions.set(session.token, new Date(0));
    assert.equal((await fetch(`${base}/session`, { headers })).status, 401);
    sessions.set(session.token, new Date(Date.now() + 60_000));
    assert.equal((await fetch(`${base}/logout`, { method: 'POST', headers })).status, 204);
    assert.equal(sessions.has(session.token), false);
    assert.equal((await fetch(`${base}/session`, { headers })).status, 401);
    for (let index = 0; index < 5; index += 1) await login('admin', 'incorrect');
    assert.equal((await login('admin', password)).status, 429);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('first-run admin setup claims password once, locks itself, and respects ADMIN_PASSWORD override', async () => {
  let storedHash: string | null = null;
  const sessions = new Map<string, Date>();
  const app = express();
  app.use('/api/auth', createAuthRouter({
    findAdminPasswordHash: async () => storedHash,
    claimAdminPasswordHash: async (hash) => {
      if (storedHash) return false;
      storedHash = hash;
      return true;
    },
    storeSession: async (token, expiresAt) => { sessions.set(token, expiresAt); },
    isSessionActive: async (token) => (sessions.get(token)?.getTime() ?? 0) > Date.now(),
    deleteSession: async (token) => { sessions.delete(token); },
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/auth`;
  const previousEnv = process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD;
  try {
    assert.deepEqual(await (await fetch(`${base}/status`)).json(), { configured: false });
    const unconfiguredLogin = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'password123' }),
    });
    assert.equal(unconfiguredLogin.status, 503);
    assert.equal((await unconfiguredLogin.json()).needsSetup, true);

    const shortSetup = await fetch(`${base}/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'short' }),
    });
    assert.equal(shortSetup.status, 400);

    const firstPassword = `first-${randomBytes(8).toString('hex')}`;
    const setupRes = await fetch(`${base}/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: firstPassword }),
    });
    assert.equal(setupRes.status, 201);
    const setupBody = await setupRes.json();
    assert.equal(setupBody.user.uid, 'admin');
    assert.match(setupBody.token, /^[a-f0-9]{64}$/);
    assert.deepEqual(await (await fetch(`${base}/status`)).json(), { configured: true });

    const secondSetup = await fetch(`${base}/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'another-password-123' }),
    });
    assert.equal(secondSetup.status, 409);

    const loginWithClaimed = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: firstPassword }),
    });
    assert.equal(loginWithClaimed.status, 200);

    const envPassword = `env-${randomBytes(8).toString('hex')}`;
    process.env.ADMIN_PASSWORD = envPassword;
    const loginClaimedOverridden = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: firstPassword }),
    });
    assert.equal(loginClaimedOverridden.status, 401);
    const loginWithEnv = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: envPassword }),
    });
    assert.equal(loginWithEnv.status, 200);
  } finally {
    if (previousEnv === undefined) {
      delete process.env.ADMIN_PASSWORD;
    } else {
      process.env.ADMIN_PASSWORD = previousEnv;
    }
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
