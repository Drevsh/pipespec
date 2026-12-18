import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildManifestEtag,
  canonicalJson,
  computeContentHash,
  isValidCatalogResourceId,
  matchesIfNoneMatch,
  normalizeCollectionWriteInput,
  normalizeDefinitionWriteInput,
  normalizeMcpServerWriteInput,
  normalizeWorkflowWriteInput,
  parseExportHarnessParam,
  parseSinceRevision,
  parseSyncLimit,
} from './catalogApiHelpers.ts';

describe('catalogApiHelpers', () => {
  it('normalizes empty workspaces and file membership without changing legacy IDs', () => {
    const workspace = normalizeCollectionWriteInput({
      id: 'col-resources', name: 'Resources', workflowIds: [], fileIds: ['file-brief'], extraAgentIds: ['agent-reviewer', 123],
    }, 'owner');
    assert.equal(workspace.id, 'col-resources');
    assert.deepEqual(workspace.workflowIds, []);
    assert.deepEqual(workspace.fileIds, ['file-brief']);
    assert.deepEqual(workspace.extraAgentIds, ['agent-reviewer']);
  });
  it('produces identical canonical content hashes regardless of key ordering', () => {
    const a = { b: 2, a: 1, nested: { y: 'yes', x: 'no' } };
    const b = { nested: { x: 'no', y: 'yes' }, a: 1, b: 2 };
    assert.equal(canonicalJson(a), canonicalJson(b));
    assert.equal(computeContentHash(a), computeContentHash(b));
    assert.notEqual(computeContentHash(a), computeContentHash({ ...a, a: 99 }));
  });

  it('builds deterministic manifest ETags independent of item order and matches If-None-Match', () => {
    const itemsA = [
      { resourceType: 'definition' as const, id: 'def-b', contentHash: 'bbb' },
      { resourceType: 'workflow' as const, id: 'wf-a', contentHash: 'aaa' },
    ];
    const itemsB = [...itemsA].reverse();

    const etagA = buildManifestEtag(7, itemsA);
    const etagB = buildManifestEtag(7, itemsB);
    assert.equal(etagA, etagB);
    assert.ok(etagA.startsWith('"v1-r7-'));

    assert.equal(matchesIfNoneMatch(etagA, etagA), true);
    assert.equal(matchesIfNoneMatch(`W/${etagA}`, etagA), true);
    assert.equal(matchesIfNoneMatch(`"other", ${etagA}`, etagA), true);
    assert.equal(matchesIfNoneMatch('*', etagA), true);
    assert.equal(matchesIfNoneMatch('"v1-r6-different"', etagA), false);
    assert.equal(matchesIfNoneMatch(undefined, etagA), false);
  });

  it('validates catalog resource IDs and query parameters safely', () => {
    assert.equal(isValidCatalogResourceId('agent-security-reviewer_1'), true);
    assert.equal(isValidCatalogResourceId('../etc/passwd'), false);
    assert.equal(isValidCatalogResourceId(''), false);

    assert.equal(parseExportHarnessParam('claude-code'), 'claude-code');
    assert.equal(parseExportHarnessParam('invalid', 'generic'), 'generic');

    assert.equal(parseSinceRevision('42'), 42);
    assert.equal(parseSinceRevision('-5'), 0);
    assert.equal(parseSinceRevision('abc'), 0);

    assert.equal(parseSyncLimit('50'), 50);
    assert.equal(parseSyncLimit('99999'), 1000);
    assert.equal(parseSyncLimit('invalid'), 200);
  });

  it('normalizes definition, MCP server, flat/nested workflow, and collection write payloads', () => {
    const def = normalizeDefinitionWriteInput(
      {
        kind: 'agent',
        name: 'Release Reviewer',
        content: '# Release Reviewer\nCheck release readiness.',
        tags: ['release', 'qa'],
      },
      'user-123',
      'agent-release-reviewer',
    );
    assert.equal(def.id, 'agent-release-reviewer');
    assert.equal(def.kind, 'agent');
    assert.equal(def.ownerId, 'user-123');
    assert.equal(def.filename, 'release-reviewer.md');

    const mcp = normalizeMcpServerWriteInput(
      { key: 'jira', name: 'Jira MCP', opencodeJson: '{"type":"remote","url":"https://example.com"}' },
      'user-123',
      'mcp-jira',
    );
    assert.equal(mcp.id, 'mcp-jira');
    assert.equal(mcp.key, 'jira');

    const flatWf = normalizeWorkflowWriteInput(
      {
        title: 'Release Pipeline',
        description: 'Automated release workflow',
        targetHarness: 'opencode',
        stations: [
          {
            id: 'st-1',
            definitionId: 'station-build',
            label: 'Build',
            x: 100,
            y: 200,
            agentIds: ['agent-release-reviewer'],
            skillIds: [],
          },
        ],
        edges: [],
        canvasAnnotations: {
          phaseFrames: [{ id: 'phase-build', label: 'Build', stationIds: ['st-1'] }],
          stickyNotes: [{ id: 'note-design', text: 'Design-only', x: 10, y: 20 }],
        },
      },
      'user-123',
      'wf-release',
    );
    assert.equal(flatWf.id, 'wf-release');
    assert.equal(flatWf.title, 'Release Pipeline');
    assert.equal(flatWf.stations.length, 1);
    assert.deepEqual(flatWf.canvasAnnotations.phaseFrames[0].stationIds, ['st-1']);
    assert.equal(flatWf.canvasAnnotations.stickyNotes[0].text, 'Design-only');

    const nestedWf = normalizeWorkflowWriteInput({
      id: 'wf-nested',
      state: {
        workflow: { title: 'Nested Pipeline' },
        stations: [{ id: 'st-2', label: 'Plan', x: 0, y: 0, agentIds: [], skillIds: [] }],
        edges: [],
        canvasAnnotations: {
          phaseFrames: [{ id: 'phase-plan', label: 'Plan', stationIds: ['st-2'] }],
          stickyNotes: [],
        },
      },
    }, 'user-123');
    assert.deepEqual(nestedWf.canvasAnnotations.phaseFrames[0].stationIds, ['st-2']);

    const col = normalizeCollectionWriteInput(
      { name: 'Core Team Bundle', workflowIds: ['wf-release'] },
      'user-123',
      'col-core',
    );
    assert.equal(col.id, 'col-core');
    assert.deepEqual(col.workflowIds, ['wf-release']);
  });
});
