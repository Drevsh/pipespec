import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const ADMIN_UID = 'admin';
export const SESSION_DURATION_MS = 12 * 60 * 60 * 1000;
export const SESSION_COOKIE = 'pipespec_session';

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, hash] = storedHash.split(':');
  if (!salt || !hash || !/^[a-f0-9]{128}$/.test(hash)) return false;
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(hash, 'hex'));
}

export function verifyEnvAdminPassword(suppliedPassword: string, envPassword: string): boolean {
  const suppliedDigest = createHash('sha256').update(suppliedPassword).digest();
  const expectedDigest = createHash('sha256').update(envPassword).digest();
  return timingSafeEqual(suppliedDigest, expectedDigest);
}

export function createSessionToken(): string {
  return randomBytes(32).toString('hex');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
