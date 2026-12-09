export type ApiKeyScope = 'read:catalog' | 'write:catalog';

export interface ApiKeySummary {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: ApiKeyScope[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface CreateApiKeyResponse {
  apiKey: ApiKeySummary;
  secret: string;
}

const API_KEYS_URL = '/api/v1/api-keys';

async function parseError(response: Response, fallback: string): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    if (body && typeof body.error === 'string' && body.error.trim()) {
      return body.error.trim();
    }
  } catch {
    // ignore non-JSON body
  }
  return `${fallback} (HTTP ${response.status})`;
}

export async function listApiKeysFromApi(idToken: string): Promise<ApiKeySummary[]> {
  const response = await fetch(API_KEYS_URL, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(await parseError(response, 'Failed to load API keys'));
  }
  const data = (await response.json()) as { apiKeys?: ApiKeySummary[] };
  return Array.isArray(data.apiKeys) ? data.apiKeys : [];
}

export async function createApiKeyInApi(params: {
  name: string;
  scopes: ApiKeyScope[];
  expiresInDays: number | null;
  idToken: string;
}): Promise<CreateApiKeyResponse> {
  const response = await fetch(API_KEYS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
      Accept: 'application/json',
    },
    body: JSON.stringify({
      name: params.name,
      scopes: params.scopes,
      expiresInDays: params.expiresInDays,
    }),
  });
  if (!response.ok) {
    throw new Error(await parseError(response, 'Failed to create API key'));
  }
  return (await response.json()) as CreateApiKeyResponse;
}

export async function revokeApiKeyInApi(
  keyId: string,
  idToken: string,
): Promise<ApiKeySummary> {
  const response = await fetch(`${API_KEYS_URL}/${encodeURIComponent(keyId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  });
  if (!response.ok) {
    throw new Error(await parseError(response, 'Failed to revoke API key'));
  }
  const data = (await response.json()) as { apiKey: ApiKeySummary };
  return data.apiKey;
}
