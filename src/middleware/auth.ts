import type { NextFunction, Request, Response } from 'express';
import { findApiKeyByHash, touchApiKeyLastUsed } from '../db/apiKeys.ts';
import { isSessionActive } from '../db/authSessions.ts';
import { ADMIN_UID } from '../server/adminAuthHelpers.ts';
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
  authType: 'session' | 'api-key';
  apiKeyId?: string;
  scopes: ApiKeyScope[];
}

export interface AuthRequest extends Request {
  user?: { uid: string; email?: string };
  authPrincipal?: AuthPrincipal;
}

export interface RequirePrincipalOptions {
  scope?: ApiKeyScope;
  sessionOnly?: boolean;
}

async function resolveBearerToken(
  token: string,
  options: RequirePrincipalOptions,
): Promise<
  | { ok: true; principal: AuthPrincipal }
  | { ok: false; status: number; error: string }
> {
  if (isApiKeyToken(token)) {
    if (options.sessionOnly) {
      return {
        ok: false,
        status: 403,
        error: 'API keys cannot manage API keys. Sign in as admin to manage keys.',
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

    if (!record || record.ownerId !== ADMIN_UID || !verifyApiKeyHash(token, record.keyHash)) {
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

  let active: boolean;
  try {
    active = await isSessionActive(token);
  } catch (error) {
    console.error('Session validation failed:', error);
    return {
      ok: false,
      status: 500,
      error: 'Unable to validate your session right now.',
    };
  }

  if (!active) {
    return {
      ok: false,
      status: 401,
      error: 'Unauthorized: Invalid or expired sign-in session.',
    };
  }

  return {
    ok: true,
    principal: {
      uid: ADMIN_UID,
      authType: 'session',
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
        error: options.sessionOnly
          ? 'Sign in as admin to manage API keys.'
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
    req.user = { uid: result.principal.uid, email: result.principal.email };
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
  req.user = { uid: result.principal.uid, email: result.principal.email };
  next();
};

export const requireAuth = requirePrincipal({ scope: 'write:catalog' });
