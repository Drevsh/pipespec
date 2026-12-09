import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { findApiKeyByHash, touchApiKeyLastUsed } from '../db/apiKeys.ts';
import { getOrCreateUser } from '../db/users.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  type ApiKeyScope,
  hasRequiredScope,
  hashApiKey,
  isApiKeyActive,
  isApiKeyToken,
  verifyApiKeyHash,
} from '../server/apiKeysHelpers.ts';

export interface AuthPrincipal {
  uid: string;
  email?: string;
  authType: 'firebase' | 'api-key';
  apiKeyId?: string;
  scopes: ApiKeyScope[];
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  authPrincipal?: AuthPrincipal;
}

export interface RequirePrincipalOptions {
  scope?: ApiKeyScope;
  firebaseOnly?: boolean;
}

async function resolveBearerToken(
  token: string,
  options: RequirePrincipalOptions,
): Promise<
  | { ok: true; principal: AuthPrincipal; decodedToken?: DecodedIdToken }
  | { ok: false; status: number; error: string }
> {
  if (isApiKeyToken(token)) {
    if (options.firebaseOnly) {
      return {
        ok: false,
        status: 403,
        error: 'API keys cannot manage API keys. Sign in with Google to manage keys.',
      };
    }

    let record;
    try {
      const keyHash = hashApiKey(token);
      record = await findApiKeyByHash(keyHash);
    } catch (error) {
      console.error('API key lookup failed:', error);
      return {
        ok: false,
        status: 500,
        error: 'Unable to validate API key right now.',
      };
    }

    if (!record || !verifyApiKeyHash(token, record.keyHash)) {
      return {
        ok: false,
        status: 401,
        error: 'Unauthorized: Invalid API key.',
      };
    }

    if (!isApiKeyActive(record)) {
      return {
        ok: false,
        status: 401,
        error: 'Unauthorized: API key has been revoked or expired.',
      };
    }

    if (options.scope && !hasRequiredScope(record.scopes, options.scope)) {
      return {
        ok: false,
        status: 403,
        error: `Forbidden: API key lacks required scope (${options.scope}).`,
      };
    }

    void touchApiKeyLastUsed(record.id);

    return {
      ok: true,
      principal: {
        uid: record.ownerId,
        authType: 'api-key',
        apiKeyId: record.id,
        scopes: record.scopes,
      },
    };
  }

  let decodedToken: DecodedIdToken;
  try {
    decodedToken = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return {
      ok: false,
      status: 401,
      error: 'Unauthorized: Invalid or expired sign-in token.',
    };
  }

  if (decodedToken.email_verified !== true) {
    return {
      ok: false,
      status: 403,
      error: 'A verified Google account email is required to modify shared catalog resources.',
    };
  }

  try {
    await getOrCreateUser(decodedToken.uid, decodedToken.email || '');
  } catch (error) {
    console.error('Failed to sync authenticated user to Cloud SQL:', error);
    return {
      ok: false,
      status: 500,
      error: 'Unable to prepare your account in the database right now.',
    };
  }

  return {
    ok: true,
    decodedToken,
    principal: {
      uid: decodedToken.uid,
      email: decodedToken.email || '',
      authType: 'firebase',
      scopes: ['read:catalog', 'write:catalog'],
    },
  };
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  return token || null;
}

export function requirePrincipal(options: RequirePrincipalOptions = {}) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        error: options.firebaseOnly
          ? 'Sign in with Google to manage API keys.'
          : 'Authorization required. Provide a valid Bearer token or API key.',
      });
      return;
    }

    const result = await resolveBearerToken(token, options);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    req.authPrincipal = result.principal;
    if (result.decodedToken) {
      req.user = result.decodedToken;
    } else {
      // Compatibility shim for routes that inspect req.user?.uid
      req.user = {
        uid: result.principal.uid,
        email: result.principal.email ?? '',
      } as DecodedIdToken;
    }
    next();
  };
}

/**
 * Allows public anonymous catalog reads, while still validating any supplied
 * Authorization header (so synchronizers with revoked/expired keys get 401
 * and active keys have their lastUsedAt timestamp recorded).
 */
export const verifyOptionalReadAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    next();
    return;
  }

  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Malformed Authorization header.' });
    return;
  }

  const result = await resolveBearerToken(token, { scope: 'read:catalog' });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  req.authPrincipal = result.principal;
  if (result.decodedToken) {
    req.user = result.decodedToken;
  }
  next();
};

export const requireAuth = requirePrincipal({ scope: 'write:catalog' });
