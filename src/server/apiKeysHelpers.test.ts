import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  API_KEY_PREFIX,
  generateApiKeySecret,
  hashApiKey,
  hasRequiredScope,
  isApiKeyActive,
  isApiKeyToken,
  isValidApiKeyId,
  normalizeApiKeyScopes,
  parseApiKeyExpiry,
  sanitizeApiKeyName,
  verifyApiKeyHash,
} from './apiKeysHelpers.ts';

describe('apiKeysHelpers', () => {
  it('generates prefixed secrets with matching SHA-256 hash and valid ID', () => {
    const generated = generateApiKeySecret();
    assert.ok(generated.rawKey.startsWith(API_KEY_PREFIX));
    assert.ok(isApiKeyToken(generated.rawKey));
    assert.ok(isValidApiKeyId(generated.id));
    assert.equal(generated.keyPrefix, generated.rawKey.slice(0, API_KEY_PREFIX.length + 8));
    assert.equal(generated.keyHash, hashApiKey(generated.rawKey));
    assert.equal(verifyApiKeyHash(generated.rawKey, generated.keyHash), true);
    assert.equal(verifyApiKeyHash(`${generated.rawKey}x`, generated.keyHash), false);
    assert.equal(verifyApiKeyHash(generated.rawKey, 'not-a-valid-hash'), false);
  });

  it('rejects non-API-key bearer tokens', () => {
    assert.equal(isApiKeyToken('eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.firebase'), false);
    assert.equal(isApiKeyToken('ps_live_short'), false);
  });

  it('normalizes scopes and ensures write:catalog implies read:catalog', () => {
    assert.deepEqual(normalizeApiKeyScopes(undefined), ['read:catalog']);
    assert.deepEqual(normalizeApiKeyScopes(['unknown']), ['read:catalog']);
    assert.deepEqual(normalizeApiKeyScopes(['read:catalog']), ['read:catalog']);
    assert.deepEqual(normalizeApiKeyScopes(['write:catalog']), ['read:catalog', 'write:catalog']);
    assert.equal(hasRequiredScope(['read:catalog'], 'read:catalog'), true);
    assert.equal(hasRequiredScope(['read:catalog'], 'write:catalog'), false);
    assert.equal(hasRequiredScope(['write:catalog'], 'read:catalog'), true);
    assert.equal(hasRequiredScope(['write:catalog'], 'write:catalog'), true);
  });

  it('evaluates active, revoked, and expired lifecycles accurately', () => {
    const now = new Date('2026-06-01T00:00:00.000Z');
    assert.equal(isApiKeyActive({ revokedAt: null, expiresAt: null }, now), true);
    assert.equal(
      isApiKeyActive({ revokedAt: null, expiresAt: new Date('2026-06-02T00:00:00.000Z') }, now),
      true,
    );
    assert.equal(
      isApiKeyActive({ revokedAt: null, expiresAt: new Date('2026-06-01T00:00:00.000Z') }, now),
      false,
    );
    assert.equal(
      isApiKeyActive({ revokedAt: new Date('2026-05-01T00:00:00.000Z'), expiresAt: null }, now),
      false,
    );
  });

  it('sanitizes key names and parses optional expiration days', () => {
    assert.equal(sanitizeApiKeyName('  Prod\n\tSync  Service  '), 'Prod Sync Service');
    assert.equal(sanitizeApiKeyName('   '), '');
    const now = new Date('2026-01-01T00:00:00.000Z');
    assert.equal(parseApiKeyExpiry(null, now), null);
    assert.equal(parseApiKeyExpiry('0', now), null);
    const plus30 = parseApiKeyExpiry(30, now);
    assert.equal(plus30?.toISOString(), '2026-01-31T00:00:00.000Z');
  });
});
