import type { WorkflowCollection } from '../types/pipeline';

export const COLLECTION_QUERY_PARAM = 'collection';

export function readCollectionQueryParam(search: string): string | null {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get(COLLECTION_QUERY_PARAM);
    if (!raw) return null;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function buildCollectionShareUrl(
  origin: string,
  pathname: string,
  slugOrId: string,
): string {
  const cleanPath = pathname || '/';
  const params = new URLSearchParams();
  params.set(COLLECTION_QUERY_PARAM, slugOrId.trim());
  return `${origin}${cleanPath}?${params.toString()}`;
}

export function stripCollectionQueryParam(
  pathname: string,
  search: string,
  hash: string,
): string {
  try {
    const params = new URLSearchParams(search);
    params.delete(COLLECTION_QUERY_PARAM);
    const nextQuery = params.toString();
    return `${pathname}${nextQuery ? `?${nextQuery}` : ''}${hash || ''}`;
  } catch {
    return `${pathname}${hash || ''}`;
  }
}

export function findCollectionByLinkParam(
  collections: WorkflowCollection[],
  param: string,
): WorkflowCollection | null {
  const target = param.trim().toLowerCase();
  if (!target) return null;
  const bySlug = collections.find((c) => c.slug.trim().toLowerCase() === target);
  if (bySlug) return bySlug;
  const byId = collections.find((c) => c.id.trim().toLowerCase() === target);
  return byId ?? null;
}
