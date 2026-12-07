import test from 'node:test';
import assert from 'node:assert/strict';
import type { WorkflowCollection } from '../types/pipeline';
import {
  buildCollectionShareUrl,
  findCollectionByLinkParam,
  readCollectionQueryParam,
  stripCollectionQueryParam,
} from './collectionLink';

const SAMPLE_COLLECTIONS: WorkflowCollection[] = [
  {
    id: 'col-abc123',
    name: 'Core Engineering Starter',
    slug: 'core-engineering-starter',
    description: 'Core workflows',
    workflowIds: ['wf-1'],
    extraMcpServerIds: [],
    extraSkillIds: [],
    preferredHarness: 'opencode',
    updatedAt: '2026-12-06T12:00:00.000Z',
  },
  {
    id: 'col-xyz789',
    name: 'Ops Pack',
    slug: 'ops-pack',
    description: 'Ops workflows',
    workflowIds: ['wf-2'],
    extraMcpServerIds: ['mcp-mattermost'],
    extraSkillIds: [],
    preferredHarness: 'auto',
    updatedAt: '2026-12-06T12:00:00.000Z',
  },
];

test('reads, builds, and strips collection deep-link query params cleanly', () => {
  assert.equal(readCollectionQueryParam('?collection=ops-pack'), 'ops-pack');
  assert.equal(readCollectionQueryParam('?foo=1&collection=ops-pack'), 'ops-pack');
  assert.equal(readCollectionQueryParam('?collection=%20%20'), null);
  assert.equal(readCollectionQueryParam(''), null);

  assert.equal(
    buildCollectionShareUrl('https://pipespec.dev', '/', 'core-engineering-starter'),
    'https://pipespec.dev/?collection=core-engineering-starter',
  );

  assert.equal(
    stripCollectionQueryParam('/', '?collection=ops-pack', ''),
    '/',
  );
  assert.equal(
    stripCollectionQueryParam('/app', '?tab=1&collection=ops-pack', '#top'),
    '/app?tab=1#top',
  );
});

test('resolves collections by slug case-insensitively with ID fallback', () => {
  const bySlug = findCollectionByLinkParam(SAMPLE_COLLECTIONS, 'OPS-PACK');
  assert.equal(bySlug?.id, 'col-xyz789');

  const byId = findCollectionByLinkParam(SAMPLE_COLLECTIONS, 'col-abc123');
  assert.equal(byId?.slug, 'core-engineering-starter');

  assert.equal(findCollectionByLinkParam(SAMPLE_COLLECTIONS, 'missing-slug'), null);
});
