import crypto from 'node:crypto';

export const API_KEY_PREFIX = 'ps_live_';
export const VALID_API_KEY_SCOPES = ['read:catalog', 'write:catalog'] as const;
export type ApiKeyScope = (typeof VALID_API_KEY_SCOPES)[number];

export const MAX_API_KEY_NAME_LENGTH = 80;
export const MAX_API_KEYS_PER_USER = 25;
export const MAX_API_KEY_EXPIRY_DAYS = 3650;

export interface GeneratedApiKey {
  id: string;
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
}

export interface ApiKeyLifecycleState {
  revokedAt: Date | null;
  expiresAt: Date | null;
}

export function isApiKeyToken(token: string): boolean {
  return typeof token === 'string' && token.startsWith(API_KEY_PREFIX) && token.length > API_KEY_PREFIX.length + 12;
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey, 'utf8').digest('hex');
}

export function verifyApiKeyHash(rawKey: string, storedHash: string): boolean {
  if (!rawKey || !storedHash || storedHash.length !== 64) {
    return false;
  }
  const computedHex = hashApiKey(rawKey);
  const computedBuf = Buffer.from(computedHex, 'hex');
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (computedBuf.length !== storedBuf.length || computedBuf.length !== 32) {
    return false;
  }
  return crypto.timingSafeEqual(computedBuf, storedBuf);
}

export function generateApiKeySecret(): GeneratedApiKey {
  const randomSecret = crypto.randomBytes(24).toString('base64url');
  const rawKey = `${API_KEY_PREFIX}${randomSecret}`;
  const keyPrefix = rawKey.slice(0, API_KEY_PREFIX.length + 8);
  const keyHash = hashApiKey(rawKey);
  const id = `key_${crypto.randomBytes(12).toString('hex')}`;
  return { id, rawKey, keyPrefix, keyHash };
}

export function sanitizeApiKeyName(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_API_KEY_NAME_LENGTH);
}

export function normalizeApiKeyScopes(input: unknown): ApiKeyScope[] {
  if (!Array.isArray(input)) {
    return ['read:catalog'];
  }
  const allowed = new Set<string>(VALID_API_KEY_SCOPES);
  const result = new Set<ApiKeyScope>();
  for (const item of input) {
    if (typeof item === 'string' && allowed.has(item)) {
      result.add(item as ApiKeyScope);
    }
  }
  // write:catalog implicitly grants read:catalog so publishers can also poll/read
  if (result.has('write:catalog')) {
    result.add('read:catalog');
  }
  if (result.size === 0) {
    return ['read:catalog'];
  }
  return VALID_API_KEY_SCOPES.filter((scope) => result.has(scope));
}

export function parseApiKeyExpiry(expiresInDays: unknown, now: Date = new Date()): Date | null {
  if (expiresInDays === null || expiresInDays === undefined || expiresInDays === '') {
    return null;
  }
  const parsed = typeof expiresInDays === 'number' ? expiresInDays : Number(expiresInDays);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  const clampedDays = Math.min(Math.floor(parsed), MAX_API_KEY_EXPIRY_DAYS);
  if (clampedDays <= 0) return null;
  return new Date(now.getTime() + clampedDays * 24 * 60 * 60 * 1000);
}

export function isApiKeyActive(record: ApiKeyLifecycleState, now: Date = new Date()): boolean {
  if (record.revokedAt !== null) {
    return false;
  }
  if (record.expiresAt !== null && record.expiresAt.getTime() <= now.getTime()) {
    return false;
  }
  return true;
}

export function hasRequiredScope(
  principalScopes: readonly string[],
  requiredScope: ApiKeyScope,
): boolean {
  if (principalScopes.includes(requiredScope)) {
    return true;
  }
  if (requiredScope === 'read:catalog' && principalScopes.includes('write:catalog')) {
    return true;
  }
  return false;
}

export function isValidApiKeyId(id: string): boolean {
  return /^key_[a-f0-9]{16,32}$/.test(id);
}
