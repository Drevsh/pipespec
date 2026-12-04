import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState } from '../data/starterLibrary';
import type { MarkdownDefinition } from '../types/pipeline';
import {
  deduplicateExportPath,
  evaluateHarnessCompatibility,
  resolveDefinitionExportPath,
  resolveSkillDirName,
} from './harnessPresets';
import { buildExportManifest, generateWorkflowMarkdown } from './workflowGenerator';

test('resolveDefinitionExportPath maps OpenCode, Claude Code, and GitHub Copilot layouts accurately', () => {
  const agent: MarkdownDefinition = {
    id: 'ag-1',
    kind: 'agent',
    name: 'Code Reviewer',
    filename: 'code-reviewer.md',
    description: 'Reviews PRs',
    tags: [],
    content: '---\nname: code-reviewer\ndescription: Reviews PRs\nmode: subagent\n---\n',
  };

  const skill: MarkdownDefinition = {
    id: 'sk-1',
    kind: 'skill',
    name: 'Test Driven Dev',
    filename: 'tdd.md',
    description: 'TDD workflow',
    tags: [],
    content: '---\nname: test-driven-dev\ndescription: Write tests first\n---\n',
  };

  const station: MarkdownDefinition = {
    id: 'st-1',
    kind: 'station',
    name: 'Plan',
    filename: 'plan.md',
    description: 'Planning station',
    tags: [],
    content: '# Plan',
  };

  assert.equal(resolveSkillDirName(skill), 'test-driven-dev');

  // Generic PipeSpec
  assert.equal(resolveDefinitionExportPath(agent, 'generic'), 'agents/code-reviewer.md');
  assert.equal(resolveDefinitionExportPath(skill, 'generic'), 'skills/tdd.md');
  assert.equal(resolveDefinitionExportPath(station, 'generic'), 'stations/plan.md');

  // OpenCode
  assert.equal(resolveDefinitionExportPath(agent, 'opencode'), '.opencode/agents/code-reviewer.md');
  assert.equal(
    resolveDefinitionExportPath(skill, 'opencode'),
    '.opencode/skills/test-driven-dev/SKILL.md',
  );
  assert.equal(resolveDefinitionExportPath(station, 'opencode'), '.opencode/stations/plan.md');

  // Claude Code
  assert.equal(resolveDefinitionExportPath(agent, 'claude-code'), '.claude/agents/code-reviewer.md');
  assert.equal(
    resolveDefinitionExportPath(skill, 'claude-code'),
    '.claude/skills/test-driven-dev/SKILL.md',
  );

  // GitHub Copilot
  assert.equal(
    resolveDefinitionExportPath(agent, 'github-copilot'),
    '.github/agents/code-reviewer.agent.md',
  );
  assert.equal(
    resolveDefinitionExportPath(skill, 'github-copilot'),
    '.github/skills/test-driven-dev/SKILL.md',
  );
});

test('deduplicateExportPath preserves SKILL.md and .agent.md conventions on collision', () => {
  const used = new Set([
    '.opencode/skills/audit/SKILL.md',
    '.github/agents/reviewer.agent.md',
    'stations/plan.md',
  ]);

  assert.equal(
    deduplicateExportPath('.opencode/skills/audit/SKILL.md', used),
    '.opencode/skills/audit-2/SKILL.md',
  );
  assert.equal(
    deduplicateExportPath('.github/agents/reviewer.agent.md', used),
    '.github/agents/reviewer-2.agent.md',
  );
  assert.equal(
    deduplicateExportPath('stations/plan.md', used),
    'stations/plan-2.md',
  );
});

test('buildExportManifest rewrites WORKFLOW.md references to match selected harness', () => {
  const state = createInitialPipelineState();

  const ocManifest = buildExportManifest(state, { harness: 'opencode' });
  const ocPaths = ocManifest.map((e) => e.path);
  assert.ok(ocPaths.some((p) => p.startsWith('.opencode/agents/') && p.endsWith('.md')));
  assert.ok(ocPaths.some((p) => p.startsWith('.opencode/skills/') && p.endsWith('/SKILL.md')));
  const ocWorkflow = ocManifest.find((e) => e.path === 'WORKFLOW.md')?.content || '';
  assert.match(ocWorkflow, /target_harness: opencode/);
  assert.match(ocWorkflow, /\.opencode\/agents\//);
  assert.match(ocWorkflow, /\.opencode\/skills\/[^/]+\/SKILL\.md/);

  const ghManifest = buildExportManifest(state, { harness: 'github-copilot' });
  const ghPaths = ghManifest.map((e) => e.path);
  assert.ok(ghPaths.some((p) => p.startsWith('.github/agents/') && p.endsWith('.agent.md')));
  assert.ok(ghPaths.some((p) => p.startsWith('.github/skills/') && p.endsWith('/SKILL.md')));
  const ghWorkflow = generateWorkflowMarkdown(state, { harness: 'github-copilot' });
  assert.match(ghWorkflow, /\.github\/agents\/[^`]+\.agent\.md/);
});

test('evaluateHarnessCompatibility flags schema errors and cross-harness warnings', () => {
  const badAgent: MarkdownDefinition = {
    id: 'ag-bad',
    kind: 'agent',
    name: 'Broken Agent',
    filename: 'broken.md',
    description: 'Missing frontmatter',
    tags: [],
    content: '# Just prose with no YAML frontmatter',
  };

  const opencodeAgent: MarkdownDefinition = {
    id: 'ag-oc',
    kind: 'agent',
    name: 'OpenCode Only',
    filename: 'oc.md',
    description: 'OpenCode agent',
    tags: [],
    content:
      '---\nname: oc-only\ndescription: Valid OpenCode agent\nmode: subagent\ntools:\n  read: true\n---\n',
  };

  const ocReport = evaluateHarnessCompatibility([badAgent, opencodeAgent], 'opencode');
  assert.equal(ocReport.errorCount > 0, true);
  assert.equal(ocReport.items.some((i) => i.definitionId === 'ag-bad' && i.severity === 'error'), true);
  assert.equal(ocReport.items.some((i) => i.definitionId === 'ag-oc'), false);

  const claudeReport = evaluateHarnessCompatibility([opencodeAgent], 'claude-code');
  assert.equal(claudeReport.errorCount, 0);
  assert.equal(claudeReport.warningCount > 0, true);
  assert.equal(claudeReport.items[0].severity, 'warning');
});
