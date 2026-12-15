import { asc, gt, sql } from 'drizzle-orm';
import { db } from '../index.ts';
import { syncEvents } from '../schema.ts';
import type { SyncAction, SyncResourceType } from '../../server/catalogApiHelpers.ts';
import type { DbExecutor, SyncEventRecord } from './shared.ts';

export async function recordSyncEvent(
  executor: DbExecutor,
  event: {
    resourceType: SyncResourceType;
    resourceId: string;
    action: SyncAction;
    contentHash: string | null;
    actorId: string;
  },
): Promise<number> {
  const inserted = await executor
    .insert(syncEvents)
    .values({
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      action: event.action,
      contentHash: event.contentHash,
      actorId: event.actorId,
    })
    .returning({ revision: syncEvents.revision });
  return inserted[0]?.revision ?? 0;
}

export async function recordStandaloneSyncEvent(event: {
  resourceType: SyncResourceType;
  resourceId: string;
  action: SyncAction;
  contentHash: string | null;
  actorId: string;
}): Promise<number> {
  try {
    return await recordSyncEvent(db, event);
  } catch (error) {
    console.error('Failed to record sync event:', error);
    return 0;
  }
}

export async function getLatestSyncRevision(): Promise<number> {
  const rows = await db
    .select({ maxRevision: sql<number>`coalesce(max(${syncEvents.revision}), 0)` })
    .from(syncEvents);
  return Number(rows[0]?.maxRevision ?? 0);
}

export async function listSyncEventsSince(
  sinceRevision: number,
  limit: number,
): Promise<{
  latestRevision: number;
  events: SyncEventRecord[];
  hasMore: boolean;
}> {
  const [latestRevision, rows] = await Promise.all([
    getLatestSyncRevision(),
    db
      .select()
      .from(syncEvents)
      .where(gt(syncEvents.revision, sinceRevision))
      .orderBy(asc(syncEvents.revision))
      .limit(limit + 1),
  ]);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return {
    latestRevision,
    hasMore,
    events: page.map((row) => ({
      revision: row.revision,
      resourceType: row.resourceType as SyncResourceType,
      resourceId: row.resourceId,
      action: row.action as SyncAction,
      contentHash: row.contentHash ?? null,
      actorId: row.actorId,
      occurredAt: row.occurredAt.toISOString(),
    })),
  };
}
