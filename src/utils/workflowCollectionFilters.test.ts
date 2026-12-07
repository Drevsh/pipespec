import test from 'node:test';
import assert from 'node:assert/strict';
import type { PipelineState, WorkflowCollection, WorkflowHarness } from '../types/pipeline';
import type { SavedWorkflowRecord } from './workspaceStore';
import {
  buildWorkflowCollectionMembershipMap,
  computeBulkSelectUpdate,
  computeCollectionMembershipUpdate,
  filterAndSortWorkflows,
} from './workflowCollectionFilters';

function makeWorkflow(
  id: string,
  title: string,
  options: {
    slug?: string;
    description?: string;
    harness?: WorkflowHarness;
    updatedAt?: string;
  } = {},
): SavedWorkflowRecord {
  const state: PipelineState = {
    workflow: {
      title,
      slug: options.slug ?? title.toLowerCase().replace(/\s+/g, '-'),
      description: options.description ?? '',
      executionNotes: '',
      targetHarness: options.harness ?? 'opencode',
      globalAgentIds: [],
      globalSkillIds: [],
      mcpServerIds: [],
      workflowTemplateId: null,
      inlineDefinitions: false,
      variables: [],
    },
    definitions: [],
    mcpServers: [],
    stations: [],
    edges: [],
  };
  return {
    id,
    updatedAt: options.updatedAt ?? '2026-01-01T00:00:00.000Z',
    state,
  };
}

function makeCollection(
  id: string,
  name: string,
  workflowIds: string[],
): WorkflowCollection {
  return {
    id,
    name,
    slug: name.toLowerCase().replace(/\s+/g, '-'),
    description: '',
    workflowIds,
    preferredHarness: 'auto',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

test('buildWorkflowCollectionMembershipMap maps workflows to alphabetically sorted collections without duplicates', () => {
  const collections = [
    makeCollection('c2', 'Security Pack', ['wf-1', 'wf-2', 'wf-1']),
    makeCollection('c1', 'Core Team', ['wf-1']),
  ];
  const map = buildWorkflowCollectionMembershipMap(collections);

  assert.deepEqual(
    map.get('wf-1')?.map((c) => c.name),
    ['Core Team', 'Security Pack'],
  );
  assert.deepEqual(
    map.get('wf-2')?.map((c) => c.name),
    ['Security Pack'],
  );
  assert.equal(map.get('wf-3'), undefined);
});

test('filterAndSortWorkflows filters by query across title, slug, and description', () => {
  const workflows = [
    makeWorkflow('w1', 'Feature Delivery', {
      slug: 'feat-ship',
      description: 'End-to-end sprint workflow',
    }),
    makeWorkflow('w2', 'Bug Triage', {
      slug: 'incident-fix',
      description: 'Fast hotfix pipeline for production',
    }),
    makeWorkflow('w3', 'Docs Sync', {
      slug: 'docs-update',
      description: 'Keeps changelog and README aligned',
    }),
  ];

  assert.deepEqual(
    filterAndSortWorkflows(workflows, { query: 'incident' }).map((w) => w.id),
    ['w2'],
  );
  assert.deepEqual(
    filterAndSortWorkflows(workflows, { query: 'README' }).map((w) => w.id),
    ['w3'],
  );
  assert.deepEqual(
    filterAndSortWorkflows(workflows, { query: 'Feature' }).map((w) => w.id),
    ['w1'],
  );
});

test('filterAndSortWorkflows filters by harness, scope, and collection membership', () => {
  const workflows = [
    makeWorkflow('w1', 'Alpha', { harness: 'opencode', updatedAt: '2026-01-01T00:00:00Z' }),
    makeWorkflow('w2', 'Beta', { harness: 'github-claude', updatedAt: '2026-01-03T00:00:00Z' }),
    makeWorkflow('w3', 'Gamma', { harness: 'opencode', updatedAt: '2026-01-02T00:00:00Z' }),
  ];
  const collections = [makeCollection('c1', 'Core', ['w1'])];
  const membershipMap = buildWorkflowCollectionMembershipMap(collections);
  const publishedSet = new Set(['w1', 'w2']);
  const ownedSet = new Set(['w1']);

  assert.deepEqual(
    filterAndSortWorkflows(workflows, { harness: 'github-claude' }).map((w) => w.id),
    ['w2'],
  );

  // 'mine' includes unpublished local drafts (w3) and owned shared workflows (w1), excludes teammate workflow (w2)
  assert.deepEqual(
    filterAndSortWorkflows(workflows, {
      scope: 'mine',
      isWorkflowPublished: (id) => publishedSet.has(id),
      isWorkflowOwnedByUser: (id) => ownedSet.has(id),
      sortBy: 'title-asc',
    }).map((w) => w.id),
    ['w1', 'w3'],
  );

  assert.deepEqual(
    filterAndSortWorkflows(workflows, {
      scope: 'draft',
      isWorkflowPublished: (id) => publishedSet.has(id),
    }).map((w) => w.id),
    ['w3'],
  );

  assert.deepEqual(
    filterAndSortWorkflows(workflows, {
      collectionFilter: 'none',
      membershipMap,
      sortBy: 'title-asc',
    }).map((w) => w.id),
    ['w2', 'w3'],
  );

  assert.deepEqual(
    filterAndSortWorkflows(workflows, {
      collectionFilter: 'c1',
      membershipMap,
    }).map((w) => w.id),
    ['w1'],
  );
});

test('filterAndSortWorkflows supports selected-first, updated-desc, and title-asc sorting', () => {
  const workflows = [
    makeWorkflow('w1', 'Zeta', { updatedAt: '2026-01-01T00:00:00Z' }),
    makeWorkflow('w2', 'Alpha', { updatedAt: '2026-01-02T00:00:00Z' }),
    makeWorkflow('w3', 'Middle', { updatedAt: '2026-01-05T00:00:00Z' }),
  ];

  assert.deepEqual(
    filterAndSortWorkflows(workflows, {
      sortBy: 'selected-first',
      selectedIds: new Set(['w1']),
    }).map((w) => w.id),
    ['w1', 'w3', 'w2'],
  );

  assert.deepEqual(
    filterAndSortWorkflows(workflows, { sortBy: 'updated-desc' }).map((w) => w.id),
    ['w3', 'w2', 'w1'],
  );

  assert.deepEqual(
    filterAndSortWorkflows(workflows, { sortBy: 'title-asc' }).map((w) => w.id),
    ['w2', 'w3', 'w1'],
  );
});

test('computeCollectionMembershipUpdate handles add, remove, toggle, deduplication, and non-empty invariant', () => {
  const added = computeCollectionMembershipUpdate(['w1'], ['w1', 'w2', 'w3'], 'add');
  assert.deepEqual(added, {
    nextWorkflowIds: ['w1', 'w2', 'w3'],
    changed: true,
    blockedBecauseEmpty: false,
    addedCount: 2,
    removedCount: 0,
  });

  const noopAdd = computeCollectionMembershipUpdate(['w1', 'w2'], ['w1'], 'add');
  assert.equal(noopAdd.changed, false);
  assert.equal(noopAdd.addedCount, 0);

  const toggledOff = computeCollectionMembershipUpdate(['w1', 'w2'], ['w2'], 'toggle');
  assert.deepEqual(toggledOff, {
    nextWorkflowIds: ['w1'],
    changed: true,
    blockedBecauseEmpty: false,
    addedCount: 0,
    removedCount: 1,
  });

  // Removing the last workflow in a collection is blocked
  const blocked = computeCollectionMembershipUpdate(['w1'], ['w1'], 'toggle');
  assert.equal(blocked.changed, false);
  assert.equal(blocked.blockedBecauseEmpty, true);
  assert.deepEqual(blocked.nextWorkflowIds, ['w1']);
});

test('computeBulkSelectUpdate selects or deselects only matching workflows without disturbing hidden selections', () => {
  const selected = computeBulkSelectUpdate(['w1', 'w4'], ['w2', 'w3'], 'select-matching');
  assert.deepEqual(selected, ['w1', 'w4', 'w2', 'w3']);

  const deselected = computeBulkSelectUpdate(['w1', 'w2', 'w4'], ['w2', 'w3'], 'deselect-matching');
  assert.deepEqual(deselected, ['w1', 'w4']);

  assert.deepEqual(computeBulkSelectUpdate(['w1', 'w2'], ['w1'], 'clear'), []);
});
