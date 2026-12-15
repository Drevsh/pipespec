import type { db } from '../index.ts';
import type { SyncAction, SyncResourceType } from '../../server/catalogApiHelpers.ts';

export class CatalogForbiddenError extends Error {
  readonly statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'CatalogForbiddenError';
  }
}

export class CatalogNotFoundError extends Error {
  readonly statusCode = 404;
  constructor(message: string) {
    super(message);
    this.name = 'CatalogNotFoundError';
  }
}

export type DbExecutor = Pick<typeof db, 'insert' | 'select' | 'update' | 'delete'>;

export interface SyncEventRecord {
  revision: number;
  resourceType: SyncResourceType;
  resourceId: string;
  action: SyncAction;
  contentHash: string | null;
  actorId: string;
  occurredAt: string;
}

export interface SyncManifestItem {
  id: string;
  resourceType: SyncResourceType;
  ownerId: string;
  kind?: string;
  name?: string;
  updatedAt: string;
  contentHash: string;
}
