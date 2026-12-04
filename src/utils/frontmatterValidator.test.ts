import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStandardFrontmatterTemplate,
  checkDefinitionHarnessConformance,
  isDefinitionCompatibleWithHarness,
  validateDefinitionFrontmatter,
} from './frontmatterValidator';
import { PIPELINE_PRESETS, STARTER_DEFINITIONS } from '../data/starterLibrary';

test('validates compliant OpenCode and GitHub/Claude SKILL.md frontmatter cleanly', () => {
  const md = `---
name: pdf-processing
description: Extract text, fill forms, and merge PDF files when handling documents.
license: MIT
compatibility: opencode
tags: [pdf, documents]
---

# PDF Processing
`;
  const report = validateDefinitionFrontmatter('skill', md);
  assert.equal(report.applicable, true);
  assert.equal(report.opencode.valid, true);
  assert.equal(report.githubClaude.valid, true);
  assert.equal(report.hasErrors, false);
  assert.equal(report.hasWarnings, false);
});

test('flags invalid skill name format and missing description for both standards', () => {
  const md = `---
name: Invalid Skill Name!
---

# Bad Skill
`;
  const report = validateDefinitionFrontmatter('skill', md);
  assert.equal(report.opencode.valid, false);
  assert.equal(report.githubClaude.valid, false);
  assert.ok(report.opencode.errors.some((e) => e.field === 'name'));
  assert.ok(report.opencode.errors.some((e) => e.field === 'description'));
  assert.ok(report.githubClaude.errors.some((e) => e.field === 'name'));
  assert.ok(report.githubClaude.errors.some((e) => e.field === 'description'));
});

test('recognizes Claude Code skill extensions and warns for OpenCode cross-harness compatibility', () => {
  const md = `---
name: deploy-release
description: Deploy a release build to staging when requested by the engineer.
disable-model-invocation: true
argument-hint: "[environment]"
---

# Deploy Release
`;
  const report = validateDefinitionFrontmatter('skill', md);
  assert.equal(report.githubClaude.valid, true);
  assert.equal(report.githubClaude.warnings.length, 0);
  assert.equal(report.opencode.valid, true);
  assert.ok(
    report.opencode.warnings.some((w) => w.field === 'disable-model-invocation'),
  );
});

test('validates OpenCode custom agent fields and catches invalid mode or temperature', () => {
  const validOpenCode = `---
name: code-reviewer
description: Read-only code reviewer that audits diffs for security regressions.
mode: subagent
model: anthropic/claude-sonnet-4-5
temperature: 0.2
tools:
  read: true
  write: false
  bash: false
---

# Reviewer
`;
  const okReport = validateDefinitionFrontmatter('agent', validOpenCode);
  assert.equal(okReport.opencode.valid, true);
  assert.equal(okReport.opencode.warnings.length, 0);
  // GitHub/Claude warns on OpenCode-specific fields & boolean map tools
  assert.equal(okReport.githubClaude.valid, true);
  assert.ok(okReport.githubClaude.warnings.some((w) => w.field === 'tools'));
  assert.ok(okReport.githubClaude.warnings.some((w) => w.field === 'mode'));

  const invalidOpenCode = `---
name: broken-agent
description: Agent with bad OpenCode config.
mode: turbo
temperature: 3.5
---
`;
  const badReport = validateDefinitionFrontmatter('agent', invalidOpenCode);
  assert.equal(badReport.opencode.valid, false);
  assert.ok(badReport.opencode.errors.some((e) => e.field === 'mode'));
  assert.ok(badReport.opencode.errors.some((e) => e.field === 'temperature'));
});

test('validates GitHub Copilot / Claude Code subagent fields and catches invalid permissionMode/isolation', () => {
  const validClaude = `---
name: safe-refactor
description: Refactors code in an isolated worktree and runs tests before finishing.
model: sonnet
tools:
  - Read
  - Write
  - Edit
  - Bash
permissionMode: acceptEdits
isolation: worktree
maxTurns: 25
---

# Safe Refactor
`;
  const okReport = validateDefinitionFrontmatter('agent', validClaude);
  assert.equal(okReport.githubClaude.valid, true);
  assert.equal(okReport.githubClaude.warnings.length, 0);
  assert.equal(okReport.opencode.valid, true);
  assert.ok(okReport.opencode.warnings.some((w) => w.field === 'permissionMode'));

  const invalidClaude = `---
name: unsafe-agent
description: Bad Claude config.
permissionMode: yolo
isolation: docker
maxTurns: -5
---
`;
  const badReport = validateDefinitionFrontmatter('agent', invalidClaude);
  assert.equal(badReport.githubClaude.valid, false);
  assert.ok(badReport.githubClaude.errors.some((e) => e.field === 'permissionMode'));
  assert.ok(badReport.githubClaude.errors.some((e) => e.field === 'isolation'));
  assert.ok(badReport.githubClaude.errors.some((e) => e.field === 'maxTurns'));
});

test('all starter skills, agents, and built-in templates pass OpenCode or GitHub/Claude validation cleanly', () => {
  const openCodeDemoAgents = new Set([
    'agent-orchestrator',
    'agent-systems-architect',
    'agent-opencode-engineer',
    'agent-opencode-qa',
  ]);
  const githubClaudeDemoAgents = new Set([
    'agent-senior-engineer',
    'agent-qa-auditor',
    'agent-claude-orchestrator',
    'agent-claude-architect',
  ]);

  for (const def of STARTER_DEFINITIONS) {
    if (def.kind === 'skill') {
      const report = validateDefinitionFrontmatter('skill', def.content);
      assert.equal(report.opencode.valid, true, `${def.id} failed OpenCode skill validation`);
      assert.equal(
        report.githubClaude.valid,
        true,
        `${def.id} failed GitHub/Claude skill validation`,
      );
      assert.equal(report.hasErrors, false, `${def.id} should have 0 frontmatter errors`);
    } else if (def.kind === 'agent') {
      const report = validateDefinitionFrontmatter('agent', def.content);
      assert.ok(
        report.opencode.valid || report.githubClaude.valid,
        `${def.id} must be valid for OpenCode or GitHub/Claude`,
      );
      if (openCodeDemoAgents.has(def.id)) {
        assert.equal(report.opencode.valid, true, `${def.id} should be valid OpenCode agent`);
        assert.equal(
          report.opencode.warnings.length,
          0,
          `${def.id} should have 0 OpenCode warnings`,
        );
      }
      if (githubClaudeDemoAgents.has(def.id)) {
        assert.equal(
          report.githubClaude.valid,
          true,
          `${def.id} should be valid GitHub/Claude agent`,
        );
        assert.equal(
          report.githubClaude.warnings.length,
          0,
          `${def.id} should have 0 GitHub/Claude warnings`,
        );
      }
    }
  }

  const ocSkill = buildStandardFrontmatterTemplate('skill', 'opencode', 'API Audit', ['api']);
  assert.equal(validateDefinitionFrontmatter('skill', ocSkill).opencode.valid, true);
  assert.equal(isDefinitionCompatibleWithHarness({ kind: 'skill', content: ocSkill }, 'opencode'), true);
  assert.equal(isDefinitionCompatibleWithHarness({ kind: 'skill', content: ocSkill }, 'github-claude'), false);

  const claudeAgent = buildStandardFrontmatterTemplate('agent', 'github-claude', 'Test Writer', ['qa']);
  assert.equal(validateDefinitionFrontmatter('agent', claudeAgent).githubClaude.valid, true);
  assert.equal(isDefinitionCompatibleWithHarness({ kind: 'agent', content: claudeAgent }, 'github-claude'), true);
  assert.equal(isDefinitionCompatibleWithHarness({ kind: 'agent', content: claudeAgent }, 'opencode'), false);
});

test('strict workflow harness conformance separates OpenCode and GitHub/Claude definitions and aligns all presets', () => {
  const byId = new Map(STARTER_DEFINITIONS.map((d) => [d.id, d]));

  // OpenCode agent conforms to opencode only
  assert.equal(isDefinitionCompatibleWithHarness(byId.get('agent-orchestrator')!, 'opencode'), true);
  assert.equal(isDefinitionCompatibleWithHarness(byId.get('agent-orchestrator')!, 'github-claude'), false);

  // GitHub/Claude agent conforms to github-claude only
  assert.equal(isDefinitionCompatibleWithHarness(byId.get('agent-senior-engineer')!, 'github-claude'), true);
  assert.equal(isDefinitionCompatibleWithHarness(byId.get('agent-senior-engineer')!, 'opencode'), false);

  // Shared skill conforms to both harnesses
  assert.equal(isDefinitionCompatibleWithHarness(byId.get('skill-git-hygiene')!, 'opencode'), true);
  assert.equal(isDefinitionCompatibleWithHarness(byId.get('skill-git-hygiene')!, 'github-claude'), true);

  // OpenCode-only skill conforms to opencode only
  assert.equal(isDefinitionCompatibleWithHarness(byId.get('skill-tdd-verification')!, 'opencode'), true);
  assert.equal(
    checkDefinitionHarnessConformance(byId.get('skill-tdd-verification')!, 'github-claude').conforms,
    false,
  );

  // Claude-extension skill conforms to github-claude only
  assert.equal(isDefinitionCompatibleWithHarness(byId.get('skill-security-review')!, 'github-claude'), true);
  assert.equal(isDefinitionCompatibleWithHarness(byId.get('skill-security-review')!, 'opencode'), false);

  // Stations and workflow policies always conform to both harnesses
  assert.equal(isDefinitionCompatibleWithHarness(byId.get('station-implementation')!, 'opencode'), true);
  assert.equal(isDefinitionCompatibleWithHarness(byId.get('station-implementation')!, 'github-claude'), true);
  assert.equal(isDefinitionCompatibleWithHarness(byId.get('workflow-strict-handoff')!, 'opencode'), true);
  assert.equal(isDefinitionCompatibleWithHarness(byId.get('workflow-strict-handoff')!, 'github-claude'), true);

  // Every preset for both harnesses assigns ONLY conforming agents & skills
  for (const preset of PIPELINE_PRESETS) {
    for (const harness of ['opencode', 'github-claude'] as const) {
      const built = preset.build(harness);
      assert.equal(built.workflow.targetHarness, harness);
      const defMap = new Map(built.definitions.map((d) => [d.id, d]));
      const assignedIds = [
        ...built.workflow.globalAgentIds,
        ...built.workflow.globalSkillIds,
        ...built.stations.flatMap((s) => [...s.agentIds, ...s.skillIds]),
      ];
      for (const id of assignedIds) {
        const def = defMap.get(id);
        assert.ok(def, `Preset ${preset.id} (${harness}) references missing definition ${id}`);
        assert.equal(
          isDefinitionCompatibleWithHarness(def, harness),
          true,
          `Preset ${preset.id} (${harness}) assigned incompatible definition ${id}`,
        );
      }
    }
  }
});


