import express from 'express';
import type { Response } from 'express';
import {
  countActiveApiKeysByOwner,
  createApiKeyRecord,
  listApiKeysByOwner,
  revokeApiKeyByOwner,
  type StoredApiKeyPublic,
} from '../db/apiKeys.ts';
import { type AuthRequest, requirePrincipal } from '../middleware/auth.ts';
import {
  generateApiKeySecret,
  isValidApiKeyId,
  MAX_API_KEYS_PER_USER,
  normalizeApiKeyScopes,
  parseApiKeyExpiry,
  sanitizeApiKeyName,
} from './apiKeysHelpers.ts';

function formatApiKeyResponse(record: StoredApiKeyPublic) {
  return {
    id: record.id,
    name: record.name,
    keyPrefix: record.keyPrefix,
    scopes: record.scopes,
    expiresAt: record.expiresAt ? record.expiresAt.toISOString() : null,
    lastUsedAt: record.lastUsedAt ? record.lastUsedAt.toISOString() : null,
    revokedAt: record.revokedAt ? record.revokedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
  };
}

export function createApiKeyRouter() {
  const router = express.Router();
  const requireFirebaseUser = requirePrincipal({ firebaseOnly: true });

  router.use(requireFirebaseUser);

  router.get('/', async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    try {
      const keys = await listApiKeysByOwner(uid);
      res.status(200).json({
        apiKeys: keys.map(formatApiKeyResponse),
      });
    } catch (error) {
      console.error('GET /api/v1/api-keys failed:', error);
      res.status(500).json({ error: 'Failed to load API keys.' });
    }
  });

  router.post('/', express.json({ limit: '16kb' }), async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = sanitizeApiKeyName(body.name);
    if (!name) {
      res.status(400).json({ error: 'API key name is required.' });
      return;
    }

    const scopes = normalizeApiKeyScopes(body.scopes);
    const expiresAt = parseApiKeyExpiry(body.expiresInDays);

    try {
      const activeCount = await countActiveApiKeysByOwner(uid);
      if (activeCount >= MAX_API_KEYS_PER_USER) {
        res.status(400).json({
          error: `You can have at most ${MAX_API_KEYS_PER_USER} active API keys. Revoke an unused key first.`,
        });
        return;
      }

      const generated = generateApiKeySecret();
      const created = await createApiKeyRecord({
        id: generated.id,
        ownerId: uid,
        name,
        keyPrefix: generated.keyPrefix,
        keyHash: generated.keyHash,
        scopes,
        expiresAt,
      });

      res.status(201).json({
        apiKey: formatApiKeyResponse(created),
        secret: generated.rawKey,
      });
    } catch (error) {
      console.error('POST /api/v1/api-keys failed:', error);
      res.status(500).json({ error: 'Failed to create API key.' });
    }
  });

  router.delete('/:id', async (req: AuthRequest, res: Response) => {
    const uid = req.authPrincipal?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    const keyId = req.params.id;
    if (!isValidApiKeyId(keyId)) {
      res.status(400).json({ error: 'Invalid API key ID.' });
      return;
    }

    try {
      const revoked = await revokeApiKeyByOwner(keyId, uid);
      if (!revoked) {
        res.status(404).json({ error: 'API key not found.' });
        return;
      }
      res.status(200).json({
        revoked: true,
        apiKey: formatApiKeyResponse(revoked),
      });
    } catch (error) {
      console.error(`DELETE /api/v1/api-keys/${keyId} failed:`, error);
      res.status(500).json({ error: 'Failed to revoke API key.' });
    }
  });

  return router;
}
