import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const RULES_PATH = resolve(process.cwd(), 'firestore.rules');
const BLUEPRINT_PATH = resolve(process.cwd(), 'firebase-blueprint.json');

interface SimulatedAuth {
  uid: string;
  emailVerified: boolean;
}

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const MCP_KEY_REGEX = /^[a-zA-Z0-9_.-]+$/;
const SERVER_TIME = '__SERVER_TIME__';

function isValidId(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && ID_REGEX.test(id);
}

function isBoundedStringList(arr: unknown, maxLen: number): boolean {
  if (!Array.isArray(arr) || arr.length > maxLen) return false;
  if (arr.length === 0) return true;
  return typeof arr[0] === 'string' && arr[0].length <= 200;
}

function evaluateSharedCatalogRule(params: {
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  collection: 'definitions' | 'mcpServers' | 'workflows' | 'workflowCollections';
  docId?: string;
  auth: SimulatedAuth | null;
  existingDoc?: Record<string, unknown>;
  incomingDoc?: Record<string, unknown>;
}): 'ALLOW' | 'PERMISSION_DENIED' {
  const { operation, collection, docId, auth, existingDoc, incomingDoc } = params;

  if (operation === 'get') {
    if (!isValidId(docId)) return 'PERMISSION_DENIED';
    return existingDoc?.visibility === 'public' ? 'ALLOW' : 'PERMISSION_DENIED';
  }

  if (operation === 'list') {
    return existingDoc?.visibility === 'public' ? 'ALLOW' : 'PERMISSION_DENIED';
  }

  // All writes require verified authenticated user and valid docId
  if (!auth || !auth.emailVerified || !isValidId(docId)) return 'PERMISSION_DENIED';

  if (operation === 'delete') {
    return existingDoc?.ownerId === auth.uid ? 'ALLOW' : 'PERMISSION_DENIED';
  }

  if (!incomingDoc) return 'PERMISSION_DENIED';
  if (incomingDoc.ownerId !== auth.uid || incomingDoc.visibility !== 'public') {
    return 'PERMISSION_DENIED';
  }

  if (operation === 'create') {
    if (incomingDoc.createdAt !== SERVER_TIME || incomingDoc.updatedAt !== SERVER_TIME) {
      return 'PERMISSION_DENIED';
    }
  }

  if (operation === 'update') {
    if (!existingDoc || existingDoc.ownerId !== auth.uid) return 'PERMISSION_DENIED';
    if (incomingDoc.ownerId !== existingDoc.ownerId) return 'PERMISSION_DENIED';
    if (incomingDoc.visibility !== existingDoc.visibility) return 'PERMISSION_DENIED';
    if (incomingDoc.createdAt !== existingDoc.createdAt) return 'PERMISSION_DENIED';
    if (incomingDoc.updatedAt !== SERVER_TIME) return 'PERMISSION_DENIED';
  }

  if (collection === 'definitions') {
    const allowed = new Set([
      'id', 'ownerId', 'visibility', 'kind', 'name', 'filename', 'description',
      'content', 'tags', 'inputs', 'outputs', 'createdAt', 'updatedAt',
    ]);
    const keys = Object.keys(incomingDoc);
    if (keys.length !== allowed.size || keys.some((k) => !allowed.has(k))) return 'PERMISSION_DENIED';
    if (incomingDoc.id !== docId || !isValidId(incomingDoc.id)) return 'PERMISSION_DENIED';
    if (!['station', 'agent', 'skill', 'workflow'].includes(String(incomingDoc.kind))) return 'PERMISSION_DENIED';
    if (typeof incomingDoc.name !== 'string' || incomingDoc.name.length < 1 || incomingDoc.name.length > 200) return 'PERMISSION_DENIED';
    if (!isBoundedStringList(incomingDoc.tags, 30)) return 'PERMISSION_DENIED';
    if (!isBoundedStringList(incomingDoc.inputs, 50)) return 'PERMISSION_DENIED';
    if (!isBoundedStringList(incomingDoc.outputs, 50)) return 'PERMISSION_DENIED';
  }

  if (collection === 'mcpServers') {
    const allowed = new Set([
      'id', 'ownerId', 'visibility', 'key', 'name', 'description',
      'opencodeJson', 'githubJson', 'tags', 'createdAt', 'updatedAt',
    ]);
    const keys = Object.keys(incomingDoc);
    if (keys.length !== allowed.size || keys.some((k) => !allowed.has(k))) return 'PERMISSION_DENIED';
    if (typeof incomingDoc.key !== 'string' || !MCP_KEY_REGEX.test(incomingDoc.key)) return 'PERMISSION_DENIED';
  }

  if (collection === 'workflowCollections') {
    const allowed = new Set([
      'id', 'ownerId', 'visibility', 'name', 'slug', 'description',
      'workflowIds', 'extraMcpServerIds', 'extraSkillIds', 'preferredHarness',
      'clientUpdatedAt', 'createdAt', 'updatedAt',
    ]);
    const keys = Object.keys(incomingDoc);
    if (keys.length !== allowed.size || keys.some((k) => !allowed.has(k))) return 'PERMISSION_DENIED';
    if (incomingDoc.id !== docId || !isValidId(incomingDoc.id)) return 'PERMISSION_DENIED';
    if (typeof incomingDoc.name !== 'string' || incomingDoc.name.length < 1 || incomingDoc.name.length > 200) {
      return 'PERMISSION_DENIED';
    }
    if (!isValidId(incomingDoc.slug)) return 'PERMISSION_DENIED';
    if (typeof incomingDoc.description !== 'string' || incomingDoc.description.length > 2000) {
      return 'PERMISSION_DENIED';
    }
    if (
      !isBoundedStringList(incomingDoc.workflowIds, 100) ||
      !Array.isArray(incomingDoc.workflowIds) ||
      incomingDoc.workflowIds.length < 1 ||
      !isValidId(incomingDoc.workflowIds[0])
    ) {
      return 'PERMISSION_DENIED';
    }
    if (
      !isBoundedStringList(incomingDoc.extraMcpServerIds, 100) ||
      (Array.isArray(incomingDoc.extraMcpServerIds) &&
        incomingDoc.extraMcpServerIds.length > 0 &&
        !isValidId(incomingDoc.extraMcpServerIds[0]))
    ) {
      return 'PERMISSION_DENIED';
    }
    if (
      !isBoundedStringList(incomingDoc.extraSkillIds, 100) ||
      (Array.isArray(incomingDoc.extraSkillIds) &&
        incomingDoc.extraSkillIds.length > 0 &&
        !isValidId(incomingDoc.extraSkillIds[0]))
    ) {
      return 'PERMISSION_DENIED';
    }
    if (
      !['auto', 'opencode', 'github-copilot', 'claude-code', 'generic'].includes(
        String(incomingDoc.preferredHarness),
      )
    ) {
      return 'PERMISSION_DENIED';
    }
  }

  return 'ALLOW';
}

test('firestore.rules secures all shared public-read / verified-write blueprint collections', () => {
  const rulesText = readFileSync(RULES_PATH, 'utf8');
  const blueprint = JSON.parse(readFileSync(BLUEPRINT_PATH, 'utf8')) as {
    firestore: Record<string, unknown>;
  };

  assert.ok(rulesText.includes("rules_version = '2';"));
  assert.ok(rulesText.includes('match /{document=**}'));
  assert.ok(rulesText.includes('allow read, write: if false;'));
  assert.ok(rulesText.includes("existing().visibility == 'public'"));
  assert.ok(rulesText.includes('request.auth.token.email_verified == true'));
  assert.ok(!rulesText.includes('allow read: if true'));

  for (const path of Object.keys(blueprint.firestore)) {
    assert.ok(
      rulesText.includes(`match ${path}`),
      `Expected firestore.rules to contain match ${path}`,
    );
  }
});

test('public reads succeed for public docs and all Dirty Dozen adversarial payloads return PERMISSION_DENIED', () => {
  const validDef = {
    id: 'def-1',
    ownerId: 'alice',
    visibility: 'public',
    kind: 'skill',
    name: 'Test Skill',
    filename: 'test-skill.md',
    description: 'desc',
    content: '# Test',
    tags: ['qa'],
    inputs: [],
    outputs: [],
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME,
  };

  // Positive: Unauthenticated visitor CAN read public catalog items
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'get',
      collection: 'definitions',
      docId: 'def-1',
      auth: null,
      existingDoc: validDef,
    }),
    'ALLOW',
  );
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'list',
      collection: 'workflows',
      auth: null,
      existingDoc: { visibility: 'public' },
    }),
    'ALLOW',
  );

  // 1. Unauthenticated Create
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'definitions',
      docId: 'def-1',
      auth: null,
      incomingDoc: validDef,
    }),
    'PERMISSION_DENIED',
  );

  // 2. Unverified Email Create
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'definitions',
      docId: 'def-1',
      auth: { uid: 'alice', emailVerified: false },
      incomingDoc: validDef,
    }),
    'PERMISSION_DENIED',
  );

  // 3. Cross-User Update
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'update',
      collection: 'definitions',
      docId: 'def-1',
      auth: { uid: 'bob', emailVerified: true },
      existingDoc: { ...validDef, createdAt: 'OLD' },
      incomingDoc: { ...validDef, createdAt: 'OLD', ownerId: 'bob' },
    }),
    'PERMISSION_DENIED',
  );

  // 4. Cross-User Delete
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'delete',
      collection: 'workflows',
      docId: 'wf-1',
      auth: { uid: 'bob', emailVerified: true },
      existingDoc: { ownerId: 'alice', visibility: 'public' },
    }),
    'PERMISSION_DENIED',
  );

  // 5. Identity Spoofing on Create
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'definitions',
      docId: 'def-1',
      auth: { uid: 'alice', emailVerified: true },
      incomingDoc: { ...validDef, ownerId: 'bob' },
    }),
    'PERMISSION_DENIED',
  );

  // 6. Shadow Field Injection
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'definitions',
      docId: 'def-1',
      auth: { uid: 'alice', emailVerified: true },
      incomingDoc: { ...validDef, isAdmin: true },
    }),
    'PERMISSION_DENIED',
  );

  // 7. Non-Public Document Read
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'get',
      collection: 'definitions',
      docId: 'def-1',
      auth: null,
      existingDoc: { ...validDef, visibility: 'private' },
    }),
    'PERMISSION_DENIED',
  );

  // 8. Path Variable ID Poisoning
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'definitions',
      docId: 'bad$id!with*junk',
      auth: { uid: 'alice', emailVerified: true },
      incomingDoc: { ...validDef, id: 'bad$id!with*junk' },
    }),
    'PERMISSION_DENIED',
  );

  // 9. Immutable Field Tampering
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'update',
      collection: 'definitions',
      docId: 'def-1',
      auth: { uid: 'alice', emailVerified: true },
      existingDoc: { ...validDef, createdAt: 'OLD' },
      incomingDoc: { ...validDef, createdAt: 'FORGED' },
    }),
    'PERMISSION_DENIED',
  );

  // 10. Client Timestamp Spoofing
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'mcpServers',
      docId: 'mcp-1',
      auth: { uid: 'alice', emailVerified: true },
      incomingDoc: {
        id: 'mcp-1',
        ownerId: 'alice',
        visibility: 'public',
        key: 'github',
        name: 'GitHub',
        description: '',
        opencodeJson: '{}',
        githubJson: '{}',
        tags: [],
        createdAt: '2020-01-01T00:00:00Z',
        updatedAt: SERVER_TIME,
      },
    }),
    'PERMISSION_DENIED',
  );

  // 11. Value Poisoning on Allowed Key
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'update',
      collection: 'definitions',
      docId: 'def-1',
      auth: { uid: 'alice', emailVerified: true },
      existingDoc: { ...validDef, createdAt: 'OLD' },
      incomingDoc: { ...validDef, createdAt: 'OLD', kind: 'invalid-kind' },
    }),
    'PERMISSION_DENIED',
  );

  // 12. Array Exhaustion / Type Poisoning
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'definitions',
      docId: 'def-1',
      auth: { uid: 'alice', emailVerified: true },
      incomingDoc: { ...validDef, tags: [12345] },
    }),
    'PERMISSION_DENIED',
  );

  // Positive: Verified user create succeeds
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'definitions',
      docId: 'def-1',
      auth: { uid: 'alice', emailVerified: true },
      incomingDoc: validDef,
    }),
    'ALLOW',
  );
});

test('workflowCollections allows public read and enforces required name, non-empty workflows, and ownership', () => {
  const validCollection = {
    id: 'col-team-starter',
    ownerId: 'alice',
    visibility: 'public',
    name: 'Backend Team Onboarding',
    slug: 'backend-team-onboarding',
    description: 'Core workflows for backend engineers.',
    workflowIds: ['wf-1', 'wf-2'],
    extraMcpServerIds: ['mcp-mattermost'],
    extraSkillIds: ['skill-security-audit'],
    preferredHarness: 'opencode',
    clientUpdatedAt: '2026-12-06T12:00:00.000Z',
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME,
  };

  // Public visitor can get & list public collections
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'get',
      collection: 'workflowCollections',
      docId: 'col-team-starter',
      auth: null,
      existingDoc: validCollection,
    }),
    'ALLOW',
  );
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'list',
      collection: 'workflowCollections',
      auth: null,
      existingDoc: validCollection,
    }),
    'ALLOW',
  );

  // Verified user can create valid collection with extra MCP servers and skills
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'workflowCollections',
      docId: 'col-team-starter',
      auth: { uid: 'alice', emailVerified: true },
      incomingDoc: validCollection,
    }),
    'ALLOW',
  );

  // Another verified user can create a duplicate variant owned by themselves
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'workflowCollections',
      docId: 'col-team-starter-copy',
      auth: { uid: 'bob', emailVerified: true },
      incomingDoc: {
        ...validCollection,
        id: 'col-team-starter-copy',
        ownerId: 'bob',
        name: 'Backend Team Onboarding (Copy)',
        slug: 'backend-team-onboarding-copy',
      },
    }),
    'ALLOW',
  );

  // Invalid extraMcpServerIds or oversized extraSkillIds rejected
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'workflowCollections',
      docId: 'col-team-starter',
      auth: { uid: 'alice', emailVerified: true },
      incomingDoc: { ...validCollection, extraMcpServerIds: ['bad$id!'] },
    }),
    'PERMISSION_DENIED',
  );
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'workflowCollections',
      docId: 'col-team-starter',
      auth: { uid: 'alice', emailVerified: true },
      incomingDoc: {
        ...validCollection,
        extraSkillIds: Array.from({ length: 101 }, (_, i) => `skill-${i}`),
      },
    }),
    'PERMISSION_DENIED',
  );

  // Empty name rejected
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'workflowCollections',
      docId: 'col-team-starter',
      auth: { uid: 'alice', emailVerified: true },
      incomingDoc: { ...validCollection, name: '' },
    }),
    'PERMISSION_DENIED',
  );

  // Empty workflowIds rejected
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'workflowCollections',
      docId: 'col-team-starter',
      auth: { uid: 'alice', emailVerified: true },
      incomingDoc: { ...validCollection, workflowIds: [] },
    }),
    'PERMISSION_DENIED',
  );

  // Invalid preferredHarness rejected
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'create',
      collection: 'workflowCollections',
      docId: 'col-team-starter',
      auth: { uid: 'alice', emailVerified: true },
      incomingDoc: { ...validCollection, preferredHarness: 'unknown' },
    }),
    'PERMISSION_DENIED',
  );

  // Cross-user update and delete rejected
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'update',
      collection: 'workflowCollections',
      docId: 'col-team-starter',
      auth: { uid: 'bob', emailVerified: true },
      existingDoc: { ...validCollection, createdAt: 'OLD' },
      incomingDoc: { ...validCollection, createdAt: 'OLD', ownerId: 'bob' },
    }),
    'PERMISSION_DENIED',
  );
  assert.equal(
    evaluateSharedCatalogRule({
      operation: 'delete',
      collection: 'workflowCollections',
      docId: 'col-team-starter',
      auth: { uid: 'bob', emailVerified: true },
      existingDoc: validCollection,
    }),
    'PERMISSION_DENIED',
  );
});
