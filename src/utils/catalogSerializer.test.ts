import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState, STARTER_DEFINITIONS } from '../data/starterLibrary';
import { STARTER_MCP_SERVERS } from './mcpConfig';
import { createInitialWorkspace } from './workspaceStore';
import {
  CATALOG_LIMITS,
  deserializeBinaryFileFromFirestore,
  deserializeDefinitionFromFirestore,
  deserializeWorkflowCollectionFromFirestore,
  deserializeWorkflowFromFirestore,
  mergeCatalogWithStarters,
  sanitizeCatalogId,
  serializeBinaryFileForFirestore,
  serializeDefinitionForFirestore,
  serializeMcpServerForFirestore,
  serializeWorkflowCollectionForFirestore,
  serializeWorkflowForFirestore,
} from './catalogSerializer';

test('catalog round trips mandatory policy metadata and multiple assignments', () => {
  const state = createInitialPipelineState();
  const policy = { ...state.definitions.find((def) => def.kind === 'workflow')!, mandatory: true };
  const serializedPolicy = serializeDefinitionForFirestore(policy, 'owner');
  assert.equal(deserializeDefinitionFromFirestore({ ...serializedPolicy })?.mandatory, true);
  state.definitions.push({ ...policy, id: 'required-two', filename: 'required-two.md' });
  state.workflow.workflowPolicyIds = [policy.id];
  const record = createInitialWorkspace(state).workflows[0];
  const serialized = serializeWorkflowForFirestore(record, 'owner');
  assert.deepEqual(serialized.workflowPolicyIds, [policy.id, 'required-two']);
  const restored = deserializeWorkflowFromFirestore({ ...serialized }, state.definitions, []);
  assert.deepEqual(restored?.state.workflow.workflowPolicyIds, serialized.workflowPolicyIds);
  delete serialized.workflowPolicyIds;
  const legacy = deserializeWorkflowFromFirestore({ ...serialized }, state.definitions, []);
  assert.equal(legacy?.state.workflow.workflowPolicyIds, undefined);
  assert.equal(legacy?.state.workflow.workflowTemplateId, state.workflow.workflowTemplateId);
  record.state.workflow.workflowPolicyIds = Array.from({ length: 101 }, (_, index) => `policy-${index}`);
  assert.throws(() => serializeWorkflowForFirestore(record, 'owner'), /more than 100 policies/);
});

test('station widths survive catalog round trips while legacy widths remain optional', () => {
  const workspace = createInitialWorkspace(createInitialPipelineState());
  const record = workspace.workflows[0];
  record.state.stations[0].width = 480;
  const serialized = serializeWorkflowForFirestore(record, 'owner');
  assert.equal(serialized.stations[0].width, 480);
  assert.equal(serialized.stations[1].width, undefined);
  const restored = deserializeWorkflowFromFirestore({ ...serialized }, record.state.definitions, []);
  assert.equal(restored?.state.stations[0].width, 480);
  assert.equal(restored?.state.stations[1].width, undefined);
  const bounded = serializeWorkflowForFirestore({
    ...record,
    state: { ...record.state, stations: [{ ...record.state.stations[0], width: 5000 }] },
  }, 'owner');
  assert.equal(bounded.stations[0].width, 720);
});

test('optional station settings survive catalog round trips without changing legacy stations', () => {
  const record = createInitialWorkspace(createInitialPipelineState()).workflows[0];
  record.state.stations[0].optional = true;
  record.state.stations[1].optional = false;
  const serialized = serializeWorkflowForFirestore(record, 'owner');
  assert.equal(serialized.stations[0].optional, true);
  assert.equal(serialized.stations[1].optional, false);
  assert.equal(serialized.stations[2].optional, undefined);
  const restored = deserializeWorkflowFromFirestore({ ...serialized }, record.state.definitions, []);
  assert.deepEqual(restored?.state.stations.map((station) => station.optional), record.state.stations.map((station) => station.optional));
});

test('published workflows round-trip canvas annotations and remove dangling station membership', () => {
  const record = createInitialWorkspace(createInitialPipelineState()).workflows[0];
  record.state.canvasAnnotations = {
    phaseFrames: [{
      id: 'phase-build',
      label: 'Build',
      stationIds: [record.state.stations[0].id, 'deleted-station'],
    }],
    stickyNotes: [{ id: 'note-design', text: 'Design-only', x: 80, y: 120 }],
  };
  const serialized = serializeWorkflowForFirestore(record, 'owner');
  assert.deepEqual(serialized.canvasAnnotations.phaseFrames[0].stationIds, [
    record.state.stations[0].id,
  ]);
  const restored = deserializeWorkflowFromFirestore(
    { ...serialized },
    record.state.definitions,
    [],
  );
  assert.deepEqual(restored?.state.canvasAnnotations, {
    phaseFrames: [{
      id: 'phase-build',
      label: 'Build',
      stationIds: [record.state.stations[0].id],
    }],
    stickyNotes: [{ id: 'note-design', text: 'Design-only', x: 80, y: 120 }],
  });
});

test('workflow network policy survives catalog serialization and rejects corrupt data', () => {
  const record = createInitialWorkspace(createInitialPipelineState()).workflows[0];
  record.state.workflow.networkPolicy = {
    enabled: true,
    destinations: [{ host: 'db.internal', port: 5432, protocol: 'tcp', operations: ['CONNECT'] }],
  };
  const serialized = serializeWorkflowForFirestore(record, 'owner');
  const restored = deserializeWorkflowFromFirestore({ ...serialized }, record.state.definitions, []);
  assert.deepEqual(restored?.state.workflow.networkPolicy, record.state.workflow.networkPolicy);
  assert.throws(() => deserializeWorkflowFromFirestore({ ...serialized, networkPolicyJson: '{}' }, [], []), /Invalid network policy/);
});

test('invalid published network policies do not prevent other workflows loading', () => {
  const record = createInitialWorkspace(createInitialPipelineState()).workflows[0];
  const valid = serializeWorkflowForFirestore(record, 'owner');
  const previous = console.error;
  const messages: string[] = [];
  console.error = (message: unknown) => { messages.push(String(message)); };
  try {
    const merged = mergeCatalogWithStarters({
      starterDefinitions: [], starterMcpServers: [],
      remoteDefinitionDocs: [], remoteMcpServerDocs: [],
      remoteWorkflowDocs: [{ ...valid, id: 'invalid', networkPolicyJson: '{' }, { ...valid }],
      remoteCollectionDocs: [],
    });
    assert.deepEqual(merged.workflows.map((workflow) => workflow.id), [valid.id]);
    assert.match(messages[0], /Skipping published workflow invalid/);
  } finally {
    console.error = previous;
  }
});

test('sanitizeCatalogId strips unsafe characters and respects 128-char limit', () => {
  assert.equal(sanitizeCatalogId('my workflow / id!@#'), 'my-workflow-id');
  assert.equal(sanitizeCatalogId('valid_id-123'), 'valid_id-123');
  const huge = 'a'.repeat(300);
  const clamped = sanitizeCatalogId(huge);
  assert.equal(clamped.length, CATALOG_LIMITS.maxIdLength);
  assert.ok(CATALOG_LIMITS.idPattern.test(clamped));
  assert.ok(sanitizeCatalogId('!!!', 'wf').startsWith('wf-'));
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

  assert.ok(CATALOG_LIMITS.idPattern.test(def.id));
  assert.equal(def.ownerId, 'user-123');
  assert.equal(def.visibility, 'public');
  assert.equal(def.name.length, CATALOG_LIMITS.maxNameLength);
  assert.equal(def.filename.length, CATALOG_LIMITS.maxFilenameLength);
  assert.equal(def.description.length, CATALOG_LIMITS.maxDescriptionLength);
  assert.equal(def.content.length, CATALOG_LIMITS.maxContentLength);
  assert.equal(def.tags.length, CATALOG_LIMITS.maxTags);
  assert.equal(def.inputs.length, CATALOG_LIMITS.maxInputsOutputs);
  assert.equal(def.outputs.length, CATALOG_LIMITS.maxInputsOutputs);
});

test('workflow collection serializer enforces schema bounds and round-trips cleanly', () => {
  const serialized = serializeWorkflowCollectionForFirestore(
    {
      id: 'col/team onboarding!',
      name: 'Backend Team Onboarding',
      slug: '',
      description: 'Core engineering workflows',
      workflowIds: ['wf-1', 'wf-1', 'bad$id', 'wf-2'],
      extraMcpServerIds: ['mcp-mattermost', 'mcp-mattermost', 'bad!id'],
      extraSkillIds: ['skill-audit', 'skill-testing'],
      extraAgentIds: ['agent-reviewer', 'agent-reviewer', 'invalid!id'],
      preferredHarness: 'opencode',
      updatedAt: '2026-12-06T12:00:00.000Z',
    },
    'uid-lead',
  );

  assert.equal(serialized.id, 'col-team-onboarding');
  assert.equal(serialized.ownerId, 'uid-lead');
  assert.equal(serialized.visibility, 'public');
  assert.equal(serialized.slug, 'backend-team-onboarding');
  assert.deepEqual(serialized.workflowIds, ['wf-1', 'wf-2']);
  assert.deepEqual(serialized.extraMcpServerIds, ['mcp-mattermost']);
  assert.deepEqual(serialized.extraSkillIds, ['skill-audit', 'skill-testing']);
  assert.deepEqual(serialized.extraAgentIds, ['agent-reviewer']);
  assert.equal(serialized.preferredHarness, 'opencode');

  const roundTrip = deserializeWorkflowCollectionFromFirestore(
    serialized as unknown as Record<string, unknown>,
  );
  assert.ok(roundTrip);
  assert.equal(roundTrip.name, 'Backend Team Onboarding');
  assert.deepEqual(roundTrip.workflowIds, ['wf-1', 'wf-2']);
  assert.deepEqual(roundTrip.extraMcpServerIds, ['mcp-mattermost']);
  assert.deepEqual(roundTrip.extraSkillIds, ['skill-audit', 'skill-testing']);
  assert.deepEqual(roundTrip.extraAgentIds, ['agent-reviewer']);
  assert.equal(roundTrip.preferredHarness, 'opencode');

  // Legacy collection docs without extra attachment arrays deserialize cleanly to []
  const legacy = deserializeWorkflowCollectionFromFirestore({
    id: 'col-legacy',
    name: 'Legacy Bundle',
    slug: 'legacy-bundle',
    description: '',
    workflowIds: ['wf-1'],
    preferredHarness: 'auto',
    clientUpdatedAt: '2026-12-06T10:00:00.000Z',
  });
  assert.ok(legacy);
  assert.deepEqual(legacy.extraMcpServerIds, []);
  assert.deepEqual(legacy.extraSkillIds, []);
  assert.deepEqual(legacy.extraAgentIds, []);
});

test('empty workspaces preserve file membership and legacy workspaces need no migration', () => {
  const serialized = serializeWorkflowCollectionForFirestore({
    id: 'col-resources', name: 'Resources', slug: 'resources', description: '',
    workflowIds: [], fileIds: ['file-brief', 'file-brief'], preferredHarness: 'auto', updatedAt: '',
  }, 'owner');
  assert.deepEqual(serialized.workflowIds, []);
  assert.deepEqual(serialized.fileIds, ['file-brief']);
  const restored = deserializeWorkflowCollectionFromFirestore({ ...serialized });
  assert.equal(restored?.id, 'col-resources');
  assert.deepEqual(restored?.fileIds, ['file-brief']);
  const { fileIds, ...legacy } = serialized;
  assert.deepEqual(deserializeWorkflowCollectionFromFirestore(legacy)?.fileIds, []);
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
  const teamCollection = serializeWorkflowCollectionForFirestore(
    {
      id: 'col-onboarding',
      name: 'Team Starter Pack',
      slug: 'team-starter-pack',
      description: 'Download this to get started.',
      workflowIds: [workspace.workflows[0].id],
      preferredHarness: 'auto',
      updatedAt: '2026-12-06T01:00:00.000Z',
    },
    ownerId,
  );

  const merged = mergeCatalogWithStarters({
    starterDefinitions: STARTER_DEFINITIONS,
    starterMcpServers: STARTER_MCP_SERVERS,
    remoteDefinitionDocs: [customDef as unknown as Record<string, unknown>],
    remoteMcpServerDocs: [customMcp as unknown as Record<string, unknown>],
    remoteWorkflowDocs: [publishedWf as unknown as Record<string, unknown>],
    remoteCollectionDocs: [teamCollection as unknown as Record<string, unknown>],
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

  assert.equal(merged.workflowCollections.length, 1);
  assert.equal(merged.workflowCollections[0].name, 'Team Starter Pack');
  assert.equal(merged.ownerByCollectionId['col-onboarding'], ownerId);
});

test('binary file serializer enforces 10 MB cap, HTTPS URL, and round-trips workflow/station attachments', () => {
  const serializedFile = serializeBinaryFileForFirestore(
    {
      id: 'file-spec-pdf',
      name: 'API Specification',
      filename: '../api spec.pdf',
      description: 'Reference PDF for schema validation',
      mimeType: 'application/pdf',
      sizeBytes: 25_000_000, // exceeds 10 MB, clamped
      storagePath: 'public_files/other-user/hack/evil.pdf', // forced into owner namespace
      downloadUrl: 'javascript:alert(1)', // stripped
      tags: ['api', 'pdf'],
      updatedAt: '2026-12-07T06:00:00.000Z',
    },
    'uid-alice',
  );

  assert.equal(serializedFile.filename, 'api-spec.pdf');
  assert.equal(serializedFile.sizeBytes, 10 * 1024 * 1024);
  assert.equal(serializedFile.storagePath, 'public_files/uid-alice/file-spec-pdf/api-spec.pdf');
  assert.equal(serializedFile.downloadUrl, '');

  const restoredFile = deserializeBinaryFileFromFirestore(
    serializedFile as unknown as Record<string, unknown>,
  );
  assert.ok(restoredFile);
  assert.equal(restoredFile.filename, 'api-spec.pdf');
  assert.equal(restoredFile.description, 'Reference PDF for schema validation');

  const workspace = createInitialWorkspace(createInitialPipelineState());
  const record = workspace.workflows[0];
  record.state.workflow.globalBinaryFileIds = ['file-spec-pdf'];
  record.state.stations[0].binaryFileIds = ['file-spec-pdf'];
  const serializedWf = serializeWorkflowForFirestore(record, 'uid-alice');
  assert.deepEqual(serializedWf.globalBinaryFileIds, ['file-spec-pdf']);
  assert.deepEqual(serializedWf.stations[0].binaryFileIds, ['file-spec-pdf']);

  const restoredWf = deserializeWorkflowFromFirestore(
    serializedWf as unknown as Record<string, unknown>,
    record.state.definitions,
    [],
    [restoredFile],
  );
  assert.deepEqual(restoredWf?.state.workflow.globalBinaryFileIds, ['file-spec-pdf']);
  assert.deepEqual(restoredWf?.state.stations[0].binaryFileIds, ['file-spec-pdf']);
  assert.equal(restoredWf?.state.binaryFiles?.length, 1);
});
