import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState, STARTER_DEFINITIONS } from '../data/starterLibrary';
import { STARTER_MCP_SERVERS } from './mcpConfig';
import { createInitialWorkspace } from './workspaceStore';
import {
  FIRESTORE_LIMITS,
  mergeCatalogWithStarters,
  sanitizeFirestoreId,
  serializeDefinitionForFirestore,
  serializeMcpServerForFirestore,
  serializeWorkflowForFirestore,
} from './firestoreSerializer';

test('sanitizeFirestoreId strips unsafe characters and respects 128-char limit', () => {
  assert.equal(sanitizeFirestoreId('my workflow / id!@#'), 'my-workflow-id');
  assert.equal(sanitizeFirestoreId('valid_id-123'), 'valid_id-123');
  const huge = 'a'.repeat(300);
  const clamped = sanitizeFirestoreId(huge);
  assert.equal(clamped.length, FIRESTORE_LIMITS.maxIdLength);
  assert.ok(FIRESTORE_LIMITS.idPattern.test(clamped));
  assert.ok(sanitizeFirestoreId('!!!', 'wf').startsWith('wf-'));
});

test('serialization sets public visibility and clamps oversized strings and arrays', () => {
  const def = serializeDefinitionForFirestore(
    {
      id: 'bad$id!name',
      kind: 'skill',
      name: 'N'.repeat(400),
      filename: 'f'.repeat(400),
      description: 'D'.repeat(5000),
      content: 'C'.repeat(120000),
      tags: Array.from({ length: 45 }, (_, i) => `tag-${i}`),
      inputs: Array.from({ length: 60 }, (_, i) => `in-${i}`),
      outputs: Array.from({ length: 60 }, (_, i) => `out-${i}`),
    },
    'user-123',
  );

  assert.ok(FIRESTORE_LIMITS.idPattern.test(def.id));
  assert.equal(def.ownerId, 'user-123');
  assert.equal(def.visibility, 'public');
  assert.equal(def.name.length, FIRESTORE_LIMITS.maxNameLength);
  assert.equal(def.filename.length, FIRESTORE_LIMITS.maxFilenameLength);
  assert.equal(def.description.length, FIRESTORE_LIMITS.maxDescriptionLength);
  assert.equal(def.content.length, FIRESTORE_LIMITS.maxContentLength);
  assert.equal(def.tags.length, FIRESTORE_LIMITS.maxTags);
  assert.equal(def.inputs.length, FIRESTORE_LIMITS.maxInputsOutputs);
  assert.equal(def.outputs.length, FIRESTORE_LIMITS.maxInputsOutputs);
});

test('mergeCatalogWithStarters combines remote public docs with starter library and preserves owner metadata', () => {
  const workspace = createInitialWorkspace(createInitialPipelineState(), '2026-12-06T00:00:00.000Z');
  const ownerId = 'uid-contributor-1';

  const customDef = serializeDefinitionForFirestore(
    {
      id: 'skill-community-audit',
      kind: 'skill',
      name: 'Community Security Audit',
      filename: 'community-security-audit.md',
      description: 'Shared community audit checklist',
      content: '---\nname: community-security-audit\ndescription: Shared audit\n---\n# Audit\n',
      tags: ['security'],
    },
    ownerId,
  );
  const customMcp = serializeMcpServerForFirestore(
    {
      id: 'mcp-custom-linear',
      key: 'linear',
      name: 'Linear',
      description: 'Issue tracker MCP',
      opencodeJson: '{"type":"remote","url":"https://mcp.linear.app/sse"}',
    },
    ownerId,
  );
  const publishedWf = serializeWorkflowForFirestore(workspace.workflows[0], ownerId);

  const merged = mergeCatalogWithStarters({
    starterDefinitions: STARTER_DEFINITIONS,
    starterMcpServers: STARTER_MCP_SERVERS,
    remoteDefinitionDocs: [customDef as unknown as Record<string, unknown>],
    remoteMcpServerDocs: [customMcp as unknown as Record<string, unknown>],
    remoteWorkflowDocs: [publishedWf as unknown as Record<string, unknown>],
  });

  assert.ok(merged.definitions.some((d) => d.id === 'skill-community-audit'));
  assert.equal(merged.definitions.length, STARTER_DEFINITIONS.length + 1);
  assert.equal(merged.ownerByDefId['skill-community-audit'], ownerId);

  assert.ok(merged.mcpServers.some((s) => s.id === 'mcp-custom-linear'));
  assert.equal(merged.mcpServers.length, STARTER_MCP_SERVERS.length + 1);
  assert.equal(merged.ownerByMcpId['mcp-custom-linear'], ownerId);

  assert.equal(merged.workflows.length, 1);
  assert.equal(merged.workflows[0].id, workspace.workflows[0].id);
  assert.equal(merged.ownerByWorkflowId[workspace.workflows[0].id], ownerId);
});
