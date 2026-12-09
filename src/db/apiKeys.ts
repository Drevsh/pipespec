import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from './index.ts';
import { apiKeys } from './schema.ts';
import type { ApiKeyScope } from '../server/apiKeysHelpers.ts';
import { normalizeApiKeyScopes } from '../server/apiKeysHelpers.ts';

export interface StoredApiKeyPublic {
  id: string;
  ownerId: string;
  name: string;
  keyPrefix: string;
  scopes: ApiKeyScope[];
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface StoredApiKeyWithHash extends StoredApiKeyPublic {
  keyHash: string;
}

export interface CreateApiKeyInput {
  id: string;
  ownerId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: ApiKeyScope[];
  expiresAt: Date | null;
}

function mapPublicRow(row: {
  id: string;
  ownerId: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}): StoredApiKeyPublic {
  return {
    id: row.id,
    ownerId: row.ownerId,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes: normalizeApiKeyScopes(row.scopes),
    expiresAt: row.expiresAt ?? null,
    lastUsedAt: row.lastUsedAt ?? null,
    revokedAt: row.revokedAt ?? null,
    createdAt: row.createdAt,
  };
}

export async function listApiKeysByOwner(ownerId: string): Promise<StoredApiKeyPublic[]> {
  try {
    const rows = await db
      .select({
        id: apiKeys.id,
        ownerId: apiKeys.ownerId,
        name: apiKeys.name,
        keyPrefix: apiKeys.keyPrefix,
        scopes: apiKeys.scopes,
        expiresAt: apiKeys.expiresAt,
        lastUsedAt: apiKeys.lastUsedAt,
        revokedAt: apiKeys.revokedAt,
        createdAt: apiKeys.createdAt,
      })
      .from(apiKeys)
      .where(eq(apiKeys.ownerId, ownerId))
      .orderBy(desc(apiKeys.createdAt));

    return rows.map(mapPublicRow);
  } catch (error) {
    console.error('Database query failed in listApiKeysByOwner:', error);
    throw new Error('Failed to load API keys. Please try again later.', { cause: error });
  }
}

export async function countActiveApiKeysByOwner(ownerId: string): Promise<number> {
  try {
    const rows = await db
      .select({ id: apiKeys.id })
      .from(apiKeys)
      .where(and(eq(apiKeys.ownerId, ownerId), isNull(apiKeys.revokedAt)));
    return rows.length;
  } catch (error) {
    console.error('Database query failed in countActiveApiKeysByOwner:', error);
    throw new Error('Failed to check API key quota. Please try again later.', { cause: error });
  }
}

export async function createApiKeyRecord(
  input: CreateApiKeyInput,
): Promise<StoredApiKeyPublic> {
  try {
    const rows = await db
      .insert(apiKeys)
      .values({
        id: input.id,
        ownerId: input.ownerId,
        name: input.name,
        keyPrefix: input.keyPrefix,
        keyHash: input.keyHash,
        scopes: input.scopes,
        expiresAt: input.expiresAt,
      })
      .returning({
        id: apiKeys.id,
        ownerId: apiKeys.ownerId,
        name: apiKeys.name,
        keyPrefix: apiKeys.keyPrefix,
        scopes: apiKeys.scopes,
        expiresAt: apiKeys.expiresAt,
        lastUsedAt: apiKeys.lastUsedAt,
        revokedAt: apiKeys.revokedAt,
        createdAt: apiKeys.createdAt,
      });

    return mapPublicRow(rows[0]);
  } catch (error) {
    console.error('Database insert failed in createApiKeyRecord:', error);
    throw new Error('Failed to create API key. Please try again later.', { cause: error });
  }
}

export async function findApiKeyByHash(keyHash: string): Promise<StoredApiKeyWithHash | null> {
  try {
    const rows = await db
      .select({
        id: apiKeys.id,
        ownerId: apiKeys.ownerId,
        name: apiKeys.name,
        keyPrefix: apiKeys.keyPrefix,
        keyHash: apiKeys.keyHash,
        scopes: apiKeys.scopes,
        expiresAt: apiKeys.expiresAt,
        lastUsedAt: apiKeys.lastUsedAt,
        revokedAt: apiKeys.revokedAt,
        createdAt: apiKeys.createdAt,
      })
      .from(apiKeys)
      .where(eq(apiKeys.keyHash, keyHash))
      .limit(1);

    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      ...mapPublicRow(row),
      keyHash: row.keyHash,
    };
  } catch (error) {
    console.error('Database query failed in findApiKeyByHash:', error);
    throw new Error('Failed to verify API key.', { cause: error });
  }
}

export async function touchApiKeyLastUsed(apiKeyId: string): Promise<void> {
  try {
    await db
      .update(apiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(apiKeys.id, apiKeyId));
  } catch (error) {
    console.warn('Non-fatal failure updating API key lastUsedAt:', error);
  }
}

export async function revokeApiKeyByOwner(
  apiKeyId: string,
  ownerId: string,
): Promise<StoredApiKeyPublic | null> {
  try {
    const rows = await db
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiKeys.id, apiKeyId), eq(apiKeys.ownerId, ownerId)))
      .returning({
        id: apiKeys.id,
        ownerId: apiKeys.ownerId,
        name: apiKeys.name,
        keyPrefix: apiKeys.keyPrefix,
        scopes: apiKeys.scopes,
        expiresAt: apiKeys.expiresAt,
        lastUsedAt: apiKeys.lastUsedAt,
        revokedAt: apiKeys.revokedAt,
        createdAt: apiKeys.createdAt,
      });

    if (rows.length === 0) return null;
    return mapPublicRow(rows[0]);
  } catch (error) {
    console.error('Database update failed in revokeApiKeyByOwner:', error);
    throw new Error('Failed to revoke API key. Please try again later.', { cause: error });
  }
}
