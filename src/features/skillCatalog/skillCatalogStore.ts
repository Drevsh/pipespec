import { normalizeSkillCatalogUrl } from './skillCatalog';

export interface SharedSkillCatalog {
  id: string;
  url: string;
  ownerId: string;
}

const API_URL = '/api/v1/skill-catalogs';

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

export async function listSkillCatalogs(): Promise<SharedSkillCatalog[]> {
  const response = await fetch(API_URL, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(await parseError(response, 'Could not load skill catalogs'));
  }
  const data = (await response.json()) as { skillCatalogs?: unknown[] };
  const rawList = Array.isArray(data.skillCatalogs) ? data.skillCatalogs : [];
  if (rawList.length > 200) {
    throw new Error('More than 200 skill catalogs exist; the list cannot be displayed safely.');
  }
  return rawList
    .map((entry) => {
      const rec = entry as Record<string, unknown>;
      if (
        typeof rec.id !== 'string' ||
        typeof rec.url !== 'string' ||
        typeof rec.ownerId !== 'string'
      ) {
        throw new Error('Invalid skill catalog record returned by server.');
      }
      return {
        id: rec.id,
        url: normalizeSkillCatalogUrl(rec.url),
        ownerId: rec.ownerId,
      };
    })
    .sort((a, b) => a.url.localeCompare(b.url));
}

export async function addSkillCatalog(
  rawUrl: string,
  idToken: string,
): Promise<SharedSkillCatalog> {
  const url = normalizeSkillCatalogUrl(rawUrl);
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
    body: JSON.stringify({ url }),
  });
  if (!response.ok) {
    throw new Error(await parseError(response, 'Could not add the skill catalog'));
  }
  const data = (await response.json()) as { skillCatalog?: SharedSkillCatalog };
  if (!data.skillCatalog) {
    throw new Error('Server did not return the saved skill catalog.');
  }
  return data.skillCatalog;
}

export async function deleteSkillCatalog(id: string, idToken: string): Promise<void> {
  const response = await fetch(`${API_URL}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  });
  if (!response.ok) {
    throw new Error(await parseError(response, 'Could not remove the skill catalog'));
  }
}
