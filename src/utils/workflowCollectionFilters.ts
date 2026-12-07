import type { WorkflowCollection, WorkflowHarness } from '../types/pipeline';
import { slugify } from './markdownParser';
import type { SavedWorkflowRecord } from './workspaceStore';

export type WorkflowScopeFilter = 'all' | 'selected' | 'mine' | 'shared' | 'draft';
export type WorkflowHarnessFilter = 'all' | WorkflowHarness;
export type WorkflowSortOption = 'selected-first' | 'updated-desc' | 'title-asc';
/** `'all'` = no filter, `'none'` = not in any collection, otherwise a collection ID */
export type WorkflowCollectionFilter = 'all' | 'none' | string;

export interface WorkflowFilterOptions {
  query?: string;
  harness?: WorkflowHarnessFilter;
  scope?: WorkflowScopeFilter;
  collectionFilter?: WorkflowCollectionFilter;
  sortBy?: WorkflowSortOption;
  selectedIds?: ReadonlySet<string>;
  membershipMap?: ReadonlyMap<string, WorkflowCollection[]>;
  isWorkflowPublished?: (workflowId: string) => boolean;
  isWorkflowOwnedByUser?: (workflowId: string) => boolean;
}

/**
 * Builds a lookup map from workflowId -> sorted list of collections containing it.
 */
export function buildWorkflowCollectionMembershipMap(
  collections: readonly WorkflowCollection[],
): Map<string, WorkflowCollection[]> {
  const map = new Map<string, WorkflowCollection[]>();
  const sortedCollections = [...collections].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );

  for (const col of sortedCollections) {
    const seenInCollection = new Set<string>();
    for (const wfId of col.workflowIds) {
      if (!wfId || seenInCollection.has(wfId)) continue;
      seenInCollection.add(wfId);
      const list = map.get(wfId);
      if (list) {
        list.push(col);
      } else {
        map.set(wfId, [col]);
      }
    }
  }

  return map;
}

function getRecordHarness(record: SavedWorkflowRecord): WorkflowHarness {
  return record.state.workflow.targetHarness === 'github-claude'
    ? 'github-claude'
    : 'opencode';
}

function getRecordTitle(record: SavedWorkflowRecord): string {
  return (record.state.workflow.title || 'Untitled AI Pipeline').trim();
}

function getRecordSlug(record: SavedWorkflowRecord): string {
  return slugify(record.state.workflow.slug || record.state.workflow.title || record.id);
}

/**
 * Filters and sorts workflows for both the Collection Modal picker and the Workflows tab.
 */
export function filterAndSortWorkflows(
  workflows: readonly SavedWorkflowRecord[],
  options: WorkflowFilterOptions = {},
): SavedWorkflowRecord[] {
  const {
    query = '',
    harness = 'all',
    scope = 'all',
    collectionFilter = 'all',
    sortBy = 'updated-desc',
    selectedIds,
    membershipMap,
    isWorkflowPublished,
    isWorkflowOwnedByUser,
  } = options;

  const trimmedQuery = query.trim().toLowerCase();

  const filtered = workflows.filter((rec) => {
    // 1. Harness filter
    if (harness !== 'all' && getRecordHarness(rec) !== harness) {
      return false;
    }

    // 2. Scope filter
    if (scope === 'selected') {
      if (!selectedIds || !selectedIds.has(rec.id)) return false;
    } else if (scope === 'shared') {
      if (isWorkflowPublished && !isWorkflowPublished(rec.id)) return false;
    } else if (scope === 'draft') {
      if (isWorkflowPublished && isWorkflowPublished(rec.id)) return false;
    } else if (scope === 'mine') {
      const published = isWorkflowPublished ? isWorkflowPublished(rec.id) : false;
      const owned = isWorkflowOwnedByUser ? isWorkflowOwnedByUser(rec.id) : false;
      if (published && !owned) return false;
    }

    // 3. Collection membership filter
    if (collectionFilter !== 'all') {
      const memberOf = membershipMap?.get(rec.id) || [];
      if (collectionFilter === 'none') {
        if (memberOf.length > 0) return false;
      } else {
        if (!memberOf.some((col) => col.id === collectionFilter)) return false;
      }
    }

    // 4. Text search (title, slug, description)
    if (trimmedQuery) {
      const title = getRecordTitle(rec).toLowerCase();
      const slug = getRecordSlug(rec).toLowerCase();
      const description = (rec.state.workflow.description || '').toLowerCase();
      if (
        !title.includes(trimmedQuery) &&
        !slug.includes(trimmedQuery) &&
        !description.includes(trimmedQuery)
      ) {
        return false;
      }
    }

    return true;
  });

  const compareUpdatedDesc = (a: SavedWorkflowRecord, b: SavedWorkflowRecord) => {
    const tA = Date.parse(a.updatedAt || '') || 0;
    const tB = Date.parse(b.updatedAt || '') || 0;
    if (tB !== tA) return tB - tA;
    return getRecordTitle(a).localeCompare(getRecordTitle(b), undefined, {
      sensitivity: 'base',
    });
  };

  const compareTitleAsc = (a: SavedWorkflowRecord, b: SavedWorkflowRecord) =>
    getRecordTitle(a).localeCompare(getRecordTitle(b), undefined, {
      sensitivity: 'base',
    });

  return [...filtered].sort((a, b) => {
    if (sortBy === 'selected-first' && selectedIds) {
      const selA = selectedIds.has(a.id) ? 1 : 0;
      const selB = selectedIds.has(b.id) ? 1 : 0;
      if (selB !== selA) return selB - selA;
      return compareUpdatedDesc(a, b);
    }
    if (sortBy === 'title-asc') {
      return compareTitleAsc(a, b);
    }
    return compareUpdatedDesc(a, b);
  });
}

export interface CollectionMembershipUpdateResult {
  nextWorkflowIds: string[];
  changed: boolean;
  blockedBecauseEmpty: boolean;
  addedCount: number;
  removedCount: number;
}

/**
 * Computes an updated `workflowIds` array when adding, removing, or toggling workflows
 * on an existing collection. Enforces the invariant that a collection must retain at least 1 workflow.
 */
export function computeCollectionMembershipUpdate(
  currentWorkflowIds: readonly string[],
  targetWorkflowIds: readonly string[],
  mode: 'toggle' | 'add' | 'remove',
): CollectionMembershipUpdateResult {
  const existing = Array.from(new Set(currentWorkflowIds.filter(Boolean)));
  const targets = Array.from(new Set(targetWorkflowIds.filter(Boolean)));

  if (targets.length === 0) {
    return {
      nextWorkflowIds: existing,
      changed: false,
      blockedBecauseEmpty: false,
      addedCount: 0,
      removedCount: 0,
    };
  }

  const existingSet = new Set(existing);

  if (mode === 'add') {
    const toAdd = targets.filter((id) => !existingSet.has(id));
    if (toAdd.length === 0) {
      return {
        nextWorkflowIds: existing,
        changed: false,
        blockedBecauseEmpty: false,
        addedCount: 0,
        removedCount: 0,
      };
    }
    return {
      nextWorkflowIds: [...existing, ...toAdd],
      changed: true,
      blockedBecauseEmpty: false,
      addedCount: toAdd.length,
      removedCount: 0,
    };
  }

  if (mode === 'remove') {
    const targetSet = new Set(targets);
    const remaining = existing.filter((id) => !targetSet.has(id));
    const removedCount = existing.length - remaining.length;
    if (removedCount === 0) {
      return {
        nextWorkflowIds: existing,
        changed: false,
        blockedBecauseEmpty: false,
        addedCount: 0,
        removedCount: 0,
      };
    }
    if (remaining.length === 0) {
      return {
        nextWorkflowIds: existing,
        changed: false,
        blockedBecauseEmpty: true,
        addedCount: 0,
        removedCount: 0,
      };
    }
    return {
      nextWorkflowIds: remaining,
      changed: true,
      blockedBecauseEmpty: false,
      addedCount: 0,
      removedCount,
    };
  }

  // mode === 'toggle': if all targets are already present, remove them; otherwise add missing ones
  const allPresent = targets.every((id) => existingSet.has(id));
  return computeCollectionMembershipUpdate(
    existing,
    targets,
    allPresent ? 'remove' : 'add',
  );
}

/**
 * Updates a selected workflow ID list scoped to the currently visible/matching subset.
 */
export function computeBulkSelectUpdate(
  currentSelectedIds: readonly string[],
  matchingIds: readonly string[],
  action: 'select-matching' | 'deselect-matching' | 'clear',
): string[] {
  if (action === 'clear') {
    return [];
  }
  if (action === 'select-matching') {
    const seen = new Set(currentSelectedIds);
    const next = [...currentSelectedIds];
    for (const id of matchingIds) {
      if (!seen.has(id)) {
        seen.add(id);
        next.push(id);
      }
    }
    return next;
  }
  const removeSet = new Set(matchingIds);
  return currentSelectedIds.filter((id) => !removeSet.has(id));
}
