import test from 'node:test';
import assert from 'node:assert/strict';
import { mapCollectionRow } from './catalog';
import { workflowCollections } from './schema';
import { deserializeWorkflowCollectionFromFirestore } from '../utils/firestoreSerializer';

test('SQL workspace rows retain file references through the catalog response and client deserializer', () => {
  const row: typeof workflowCollections.$inferSelect = {
    id: 'col-resources', ownerId: 'owner', name: 'Resources', slug: 'resources',
    description: '', workflowIds: [], extraMcpServerIds: ['mcp-example'],
    extraSkillIds: [], extraAgentIds: ['agent-reviewer'], fileIds: ['file-brief'], preferredHarness: 'auto',
    clientUpdatedAt: '2026-12-09T12:00:00.000Z', contentHash: 'hash',
    createdAt: new Date('2026-12-09T12:00:00Z'), updatedAt: new Date('2026-12-09T12:00:00Z'),
  };
  const response = mapCollectionRow(row);
  assert.deepEqual(response.fileIds, ['file-brief']);
  assert.deepEqual(response.extraAgentIds, ['agent-reviewer']);
  const workspace = deserializeWorkflowCollectionFromFirestore(response);
  assert.equal(workspace?.id, row.id);
  assert.deepEqual(workspace?.workflowIds, []);
  assert.deepEqual(workspace?.fileIds, ['file-brief']);
  assert.deepEqual(workspace?.extraAgentIds, ['agent-reviewer']);
});
