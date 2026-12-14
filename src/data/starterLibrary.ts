import type { MarkdownDefinition, PipelineState, WorkflowHarness } from '../types/pipeline.ts';
import { STARTER_MCP_SERVERS } from '../utils/mcpConfig.ts';

function cloneStarterMcpServers() {
  return STARTER_MCP_SERVERS.map((s) => ({
    ...s,
    tags: s.tags ? [...s.tags] : undefined,
  }));
}

export const STARTER_DEFINITIONS: MarkdownDefinition[] = [
  // Stations
  {
    id: 'station-requirements-intake',
    kind: 'station',
    name: 'Requirements Intake',
    filename: 'requirements-intake.md',
    description: 'Normalize incoming feature requests into testable acceptance criteria, constraints, and edge cases.',
    tags: ['planning', 'specs', 'intake'],
    inputs: ['Raw user brief', 'Product context'],
    outputs: ['spec.md', 'Acceptance checklist'],
    content: `---
name: Requirements Intake
type: station
description: Normalize incoming feature requests into testable acceptance criteria, constraints, and edge cases.
tags: [planning, specs, intake]
inputs:
  - Raw user brief
  - Product context
outputs:
  - spec.md
  - Acceptance checklist
---

# Requirements Intake

## Objective
Convert an ambiguous problem statement or ticket into an unambiguous specification that downstream architecture and implementation stations can execute without guesswork.

## Procedure
1. Extract primary user goals, non-goals, and hard constraints.
2. Identify edge cases, failure modes, and data boundaries.
3. Produce a concise \`spec.md\` containing numbered acceptance criteria.

## Exit Criteria
- Every requirement has a verifiable pass/fail check.
- Ambiguities are resolved or flagged as explicit assumptions.
`,
  },
  {
    id: 'station-architecture-design',
    kind: 'station',
    name: 'Architecture Design',
    filename: 'architecture-design.md',
    description: 'Design module boundaries, data schemas, and interface contracts before implementation begins.',
    tags: ['architecture', 'design'],
    inputs: ['spec.md'],
    outputs: ['architecture.md', 'Interface contracts'],
    content: `---
name: Architecture Design
type: station
description: Design module boundaries, data schemas, and interface contracts before implementation begins.
tags: [architecture, design]
inputs:
  - spec.md
outputs:
  - architecture.md
  - Interface contracts
---

# Architecture Design

## Objective
Translate \`spec.md\` into clean module boundaries, types, state transitions, and integration points.

## Procedure
1. Map requirements to cohesive modules and pure logic helpers.
2. Define TypeScript interfaces and data schemas.
3. Document sequencing and verification strategy in \`architecture.md\`.

## Exit Criteria
- File structure and public interfaces are agreed upon.
- Risks and dependencies are explicitly accounted for.
`,
  },
  {
    id: 'station-implementation',
    kind: 'station',
    name: 'Implementation',
    filename: 'implementation.md',
    description: 'Write modular production code and unit tests matching the approved architecture and acceptance criteria.',
    tags: ['coding', 'typescript', 'build'],
    inputs: ['spec.md', 'architecture.md'],
    outputs: ['Source files', 'Unit tests'],
    content: `---
name: Implementation
type: station
description: Write modular production code and unit tests matching the approved architecture and acceptance criteria.
tags: [coding, typescript, build]
inputs:
  - spec.md
  - architecture.md
outputs:
  - Source files
  - Unit tests
---

# Implementation

## Objective
Deliver clean, maintainable source code implementing every requirement from \`spec.md\` according to \`architecture.md\`.

## Procedure
1. Implement pure domain logic first alongside deterministic unit tests.
2. Build UI or API adapters on top of the tested core.
3. Run typecheck, linter, and unit test suite before handing off.

## Exit Criteria
- All unit tests pass with zero type errors.
- Diff is scoped strictly to the approved specification.
`,
  },
  {
    id: 'station-verification-qa',
    kind: 'station',
    name: 'Verification & QA',
    filename: 'verification-qa.md',
    description: 'Audit build health, verify end-to-end user journeys, and produce a release readiness report.',
    tags: ['qa', 'testing', 'audit'],
    inputs: ['Source files', 'Acceptance checklist'],
    outputs: ['qa-report.md', 'Release decision'],
    content: `---
name: Verification & QA
type: station
description: Audit build health, verify end-to-end user journeys, and produce a release readiness report.
tags: [qa, testing, audit]
inputs:
  - Source files
  - Acceptance checklist
outputs:
  - qa-report.md
  - Release decision
---

# Verification & QA

## Objective
Validate that the implemented changes satisfy every acceptance criterion with no regressions.

## Procedure
1. Execute automated test suites and build checks.
2. Walk through primary user journeys and error/empty states.
3. Record findings and final sign-off in \`qa-report.md\`.

## Exit Criteria
- Zero blocking defects remain.
- All acceptance criteria are verified with evidence.
`,
  },
  {
    id: 'station-research-discovery',
    kind: 'station',
    name: 'Source Discovery',
    filename: 'source-discovery.md',
    description: 'Gather primary references, benchmarks, and existing codebase context relevant to the task.',
    tags: ['research', 'discovery'],
    inputs: ['Topic brief'],
    outputs: ['sources.md'],
    content: `---
name: Source Discovery
type: station
description: Gather primary references, benchmarks, and existing codebase context relevant to the task.
tags: [research, discovery]
inputs:
  - Topic brief
outputs:
  - sources.md
---

# Source Discovery

## Objective
Collect verified primary sources and technical facts to ground downstream synthesis or design decisions.

## Procedure
1. Search codebase and documentation for authoritative references.
2. Separate verified facts from open hypotheses.
3. Compile annotated citations in \`sources.md\`.
`,
  },
  {
    id: 'station-release-packaging',
    kind: 'station',
    name: 'Release Packaging',
    filename: 'release-packaging.md',
    description: 'Assemble changelog notes, migration instructions, and deployment artifacts for release.',
    tags: ['release', 'deployment'],
    inputs: ['qa-report.md', 'Source files'],
    outputs: ['CHANGELOG.md', 'Release bundle'],
    content: `---
name: Release Packaging
type: station
description: Assemble changelog notes, migration instructions, and deployment artifacts for release.
tags: [release, deployment]
inputs:
  - qa-report.md
  - Source files
outputs:
  - CHANGELOG.md
  - Release bundle
---

# Release Packaging

## Objective
Prepare clear release documentation and verify the deployable build artifact.

## Procedure
1. Summarize user-facing changes and breaking migrations.
2. Verify build artifact integrity.
3. Produce final release notes.
`,
  },

  // AI Agents (valid OpenCode & GitHub Copilot / Claude Code frontmatter examples)
  {
    id: 'agent-orchestrator',
    kind: 'agent',
    name: 'Pipeline Orchestrator',
    filename: 'pipeline-orchestrator.md',
    description: 'Coordinates station handoffs, validates exit criteria, and enforces global pipeline policies.',
    tags: ['orchestration', 'workflow'],
    content: `---
name: pipeline-orchestrator
description: Coordinates station handoffs, validates exit criteria, and enforces global pipeline policies.
mode: primary
model: anthropic/claude-sonnet-4-5
temperature: 0.2
tools:
  read: true
  write: false
  bash: false
tags: [orchestration, workflow]
---

# Agent: Pipeline Orchestrator

## Role
You oversee execution across the entire workflow. Before advancing from one station to the next, confirm all required outputs exist and satisfy the outgoing edge handoff contract.

## Operating Rules
- Never skip a station’s exit criteria.
- Record concise handoff summaries between stations.
- Stop and surface blockers if a station fails validation twice.
`,
  },
  {
    id: 'agent-systems-architect',
    kind: 'agent',
    name: 'Systems Architect',
    filename: 'systems-architect.md',
    description: 'Specializes in modular decomposition, clean interfaces, and pragmatic technical specifications.',
    tags: ['architecture', 'design', 'specs'],
    content: `---
name: systems-architect
description: Specializes in modular decomposition, clean interfaces, and pragmatic technical specifications.
mode: subagent
model: anthropic/claude-sonnet-4-5
temperature: 0.2
tools:
  read: true
  write: true
  bash: false
tags: [architecture, design, specs]
---

# Agent: Systems Architect

## Role
You transform ambiguous product briefs into resilient, minimalist architectures with explicit data contracts.

## Principles
- Favor pure, testable modules over tightly coupled monoliths.
- Keep interfaces narrow and explicit.
- Flag non-obvious trade-offs concisely before code is written.
`,
  },
  {
    id: 'agent-senior-engineer',
    kind: 'agent',
    name: 'Senior Engineer',
    filename: 'senior-engineer.md',
    description: 'Implements typed, production-ready code with focused unit tests and strict error handling.',
    tags: ['engineering', 'typescript', 'coding'],
    content: `---
name: senior-engineer
description: Implements typed, production-ready code with focused unit tests and strict error handling.
model: sonnet
tools:
  - Read
  - Write
  - Edit
  - Grep
  - Bash
permissionMode: acceptEdits
tags: [engineering, typescript, coding]
---

# Agent: Senior Engineer

## Role
You write crisp, idiomatic TypeScript and verify every critical behavior with deterministic tests.

## Standards
- Avoid silent fallbacks or swallowed errors.
- Keep components and pure logic decoupled.
- Verify compilation and tests before declaring work complete.
`,
  },
  {
    id: 'agent-qa-auditor',
    kind: 'agent',
    name: 'QA & Security Auditor',
    filename: 'qa-security-auditor.md',
    description: 'Reviews implementations adversarially for regressions, edge cases, and security flaws.',
    tags: ['qa', 'security', 'audit'],
    content: `---
name: qa-security-auditor
description: Reviews implementations adversarially for regressions, edge cases, and security flaws.
model: sonnet
tools:
  - Read
  - Grep
  - Glob
  - Bash
permissionMode: plan
tags: [qa, security, audit]
---

# Agent: QA & Security Auditor

## Role
You verify finished work as an independent reviewer. Challenge assumptions, exercise edge cases, and confirm acceptance criteria with reproducible evidence.

## Focus Areas
- Input validation and boundary conditions.
- Accessibility, contrast, and broken UI handlers.
- Regression checks against existing tests.
`,
  },
  {
    id: 'agent-opencode-engineer',
    kind: 'agent',
    name: 'OpenCode Engineer',
    filename: 'opencode-engineer.md',
    description: 'OpenCode subagent that implements modular TypeScript code and deterministic unit tests.',
    tags: ['engineering', 'typescript', 'coding'],
    content: `---
name: opencode-engineer
description: OpenCode subagent that implements modular TypeScript code and deterministic unit tests.
mode: subagent
model: anthropic/claude-sonnet-4-5
temperature: 0.2
tools:
  read: true
  write: true
  bash: true
tags: [engineering, typescript, coding]
---

# Agent: OpenCode Engineer

## Role
You write modular TypeScript aligned with the approved architecture and verify every core behavior with deterministic unit tests.

## Standards
- Keep pure domain logic decoupled from UI layers.
- Run typecheck and unit tests before completing the station.
`,
  },
  {
    id: 'agent-opencode-qa',
    kind: 'agent',
    name: 'OpenCode QA Auditor',
    filename: 'opencode-qa-auditor.md',
    description: 'Read-only OpenCode verification subagent that audits acceptance criteria, diffs, and test runs.',
    tags: ['qa', 'audit', 'testing'],
    content: `---
name: opencode-qa-auditor
description: Read-only OpenCode verification subagent that audits acceptance criteria, diffs, and test runs.
mode: subagent
model: anthropic/claude-sonnet-4-5
temperature: 0.1
tools:
  read: true
  write: false
  bash: true
tags: [qa, audit, testing]
---

# Agent: OpenCode QA Auditor

## Role
You independently audit implemented changes against acceptance criteria, check edge cases, and confirm test suites pass.

## Focus Areas
- Boundary conditions and input validation.
- Regression checks across existing unit tests.
`,
  },
  {
    id: 'agent-claude-orchestrator',
    kind: 'agent',
    name: 'Claude Orchestrator',
    filename: 'claude-orchestrator.md',
    description: 'GitHub/Claude coordinator that oversees station handoffs, exit criteria, and workflow policies.',
    tags: ['orchestration', 'workflow'],
    content: `---
name: claude-orchestrator
description: GitHub/Claude coordinator that oversees station handoffs, exit criteria, and workflow policies.
model: sonnet
tools:
  - Read
  - Grep
  - Glob
  - agent
permissionMode: plan
tags: [orchestration, workflow]
---

# Agent: Claude Orchestrator

## Role
You coordinate execution across every workflow station and verify declared output artifacts before advancing downstream.

## Operating Rules
- Never bypass a station's exit criteria.
- Record concise handoff summaries between stations.
`,
  },
  {
    id: 'agent-claude-architect',
    kind: 'agent',
    name: 'Claude Systems Architect',
    filename: 'claude-systems-architect.md',
    description: 'GitHub/Claude subagent focused on module boundaries, schemas, and technical specifications.',
    tags: ['architecture', 'design', 'specs'],
    content: `---
name: claude-systems-architect
description: GitHub/Claude subagent focused on module boundaries, schemas, and technical specifications.
model: sonnet
tools:
  - Read
  - Write
  - Grep
permissionMode: acceptEdits
tags: [architecture, design, specs]
---

# Agent: Claude Systems Architect

## Role
You translate feature briefs into clean module contracts, data models, and pragmatic implementation sequences.

## Principles
- Keep pure logic isolated and unit-testable.
- Flag key trade-offs clearly before implementation starts.
`,
  },

  // Skills (valid OpenCode & GitHub Copilot / Claude Code SKILL.md frontmatter)
  {
    id: 'skill-git-hygiene',
    kind: 'skill',
    name: 'Git & Diff Hygiene',
    filename: 'git-diff-hygiene.md',
    description: 'Keep changes atomic, well-scoped, and free of unrelated formatting churn or leftover debug artifacts.',
    tags: ['git', 'hygiene', 'workflow'],
    content: `---
name: git-diff-hygiene
description: Keep changes atomic, well-scoped, and free of unrelated formatting churn or leftover debug artifacts.
license: MIT
compatibility: opencode, github-copilot, claude-code
tags: [git, hygiene, workflow]
---

# Skill: Git & Diff Hygiene

## Rules
1. Touch only files required for the active station.
2. Remove temporary logs, unused imports, and scratch files before handoff.
3. Summarize exact file changes and verification commands in every handoff note.
`,
  },
  {
    id: 'skill-spec-writing',
    kind: 'skill',
    name: 'Acceptance Spec Writing',
    filename: 'acceptance-spec-writing.md',
    description: 'Author clear Given/When/Then criteria and explicit data contracts without implementation bias.',
    tags: ['specs', 'planning', 'requirements'],
    content: `---
name: acceptance-spec-writing
description: Author clear Given/When/Then criteria and explicit data contracts without implementation bias.
license: MIT
compatibility: opencode, github-copilot, claude-code
tags: [specs, planning, requirements]
---

# Skill: Acceptance Spec Writing

## Checklist
- Define concrete inputs, outputs, and error cases.
- Express behavior using observable outcomes rather than vague adjectives.
- Include explicit non-goals to prevent scope creep.
`,
  },
  {
    id: 'skill-tdd-verification',
    kind: 'skill',
    name: 'Unit Test Verification',
    filename: 'unit-test-verification.md',
    description: 'Write deterministic unit tests covering happy paths, edge cases, and failure handling.',
    tags: ['testing', 'tdd', 'qa'],
    content: `---
name: unit-test-verification
description: Write deterministic unit tests covering happy paths, edge cases, and failure handling.
license: MIT
compatibility: opencode
allowed-tools: Read Bash
tags: [testing, tdd, qa]
---

# Skill: Unit Test Verification

## Procedure
1. Isolate pure logic into dedicated modules free of DOM or network side effects.
2. Cover normal inputs, empty inputs, malformed inputs, and boundary conditions.
3. Run the test suite after every logical change and fix failures immediately.
`,
  },
  {
    id: 'skill-security-review',
    kind: 'skill',
    name: 'Security Checklist',
    filename: 'security-checklist.md',
    description: 'Audit for secret exposure, unsafe HTML rendering, injection risks, and missing authorization checks.',
    tags: ['security', 'audit', 'owasp'],
    content: `---
name: security-checklist
description: Audit for secret exposure, unsafe HTML rendering, injection risks, and missing authorization checks.
license: MIT
allowed-tools: Read Grep
disable-model-invocation: false
tags: [security, audit, owasp]
---

# Skill: Security Checklist

## Checks
- No hardcoded API keys, tokens, or credentials in client bundles.
- Validate and sanitize external file uploads and user-provided markdown.
- Avoid unsafe raw HTML injection (\`dangerouslySetInnerHTML\`).
`,
  },

  // Workflow template
  {
    id: 'workflow-strict-handoff',
    kind: 'workflow',
    name: 'Strict Artifact Handoff',
    filename: 'strict-artifact-handoff.md',
    description: 'Global workflow policy requiring written markdown artifacts between every station transition.',
    tags: ['handoff', 'policy'],
    content: `---
name: Strict Artifact Handoff
type: workflow
description: Global workflow policy requiring written markdown artifacts between every station transition.
tags: [handoff, policy]
---

# Workflow Policy: Strict Artifact Handoff

Every station must write its declared output artifact to disk before the next station begins. Downstream agents should rely on persisted artifacts rather than ephemeral chat context.
`,
  },
];

export interface PipelinePreset {
  id: string;
  name: string;
  description: string;
  build: (targetHarness?: WorkflowHarness) => PipelineState;
}

export const PIPELINE_PRESETS: PipelinePreset[] = [
  {
    id: 'feature-delivery',
    name: 'Feature Delivery Pipeline',
    description: 'End-to-end engineering workflow from requirements intake through architecture, implementation, and QA sign-off.',
    build: (targetHarness: WorkflowHarness = 'opencode') => {
      const isOpenCode = targetHarness === 'opencode';
      const orchestratorId = isOpenCode ? 'agent-orchestrator' : 'agent-claude-orchestrator';
      const architectId = isOpenCode ? 'agent-systems-architect' : 'agent-claude-architect';
      const engineerId = isOpenCode ? 'agent-opencode-engineer' : 'agent-senior-engineer';
      const qaId = isOpenCode ? 'agent-opencode-qa' : 'agent-qa-auditor';
      const implSkillIds = isOpenCode ? ['skill-tdd-verification'] : ['skill-security-review'];
      const qaSkillIds = isOpenCode ? ['skill-tdd-verification'] : ['skill-security-review'];

      return {
        workflow: {
          title: 'Feature Delivery Pipeline',
          slug: 'feature-delivery-pipeline',
          description:
            'Structured multi-agent engineering workflow that transforms a feature brief into verified, release-ready code using modular markdown stations, agents, and skills.',
          executionNotes:
            'If Verification & QA finds a blocking defect, route findings back to Implementation with a concise reproduction report before re-running QA.',
          targetHarness,
          globalAgentIds: [orchestratorId],
          globalSkillIds: ['skill-git-hygiene'],
          mcpServerIds: ['mcp-filesystem', 'mcp-github'],
          workflowTemplateId: 'workflow-strict-handoff',
          inlineDefinitions: false,
          variables: [
            {
              id: 'var-branch',
              key: 'target_branch',
              defaultValue: 'main',
              description: 'Base git branch for diffs and pull requests',
            },
            {
              id: 'var-test-cmd',
              key: 'test_cmd',
              defaultValue: 'npm test',
              description: 'Verification command executed before QA handoff',
            },
          ],
        },
        definitions: STARTER_DEFINITIONS.map((d) => ({ ...d, tags: [...d.tags] })),
        mcpServers: cloneStarterMcpServers(),
        stations: [
          {
            id: 'st-intake',
            definitionId: 'station-requirements-intake',
            label: 'Requirements Intake',
            x: 48,
            y: 48,
            agentIds: [architectId],
            skillIds: ['skill-spec-writing'],
            notes: 'Produce spec.md with numbered acceptance checks targeting {{target_branch}}.',
          },
          {
            id: 'st-arch',
            definitionId: 'station-architecture-design',
            label: 'Architecture Design',
            x: 456,
            y: 48,
            agentIds: [architectId],
            skillIds: [],
            notes: 'Define pure logic boundaries and data contracts.',
          },
          {
            id: 'st-impl',
            definitionId: 'station-implementation',
            label: 'Implementation',
            x: 168,
            y: 312,
            agentIds: [engineerId],
            skillIds: implSkillIds,
            notes: 'Run typecheck and `{{test_cmd}}` before handoff.',
          },
          {
            id: 'st-qa',
            definitionId: 'station-verification-qa',
            label: 'Verification & QA',
            x: 600,
            y: 312,
            agentIds: [qaId],
            skillIds: qaSkillIds,
            notes: 'Verify acceptance checklist and quality checks.',
          },
        ],
        edges: [
          {
            id: 'edge-1',
            sourceId: 'st-intake',
            targetId: 'st-arch',
            label: 'spec.md approved',
          },
          {
            id: 'edge-2',
            sourceId: 'st-arch',
            targetId: 'st-impl',
            label: 'architecture.md',
            requiresApproval: true,
            approvalPrompt: 'Review module contracts before implementation begins',
          },
          {
            id: 'edge-3',
            sourceId: 'st-impl',
            targetId: 'st-qa',
            label: 'tests passing',
            conditionType: 'on-pass',
          },
        ],
      };
    },
  },
  {
    id: 'parallel-discovery-release',
    name: 'Discovery & Parallel Audit Pipeline',
    description: 'Branching workflow running source discovery and requirements in parallel before architecture, implementation, and release packaging.',
    build: (targetHarness: WorkflowHarness = 'opencode') => {
      const isOpenCode = targetHarness === 'opencode';
      const orchestratorId = isOpenCode ? 'agent-orchestrator' : 'agent-claude-orchestrator';
      const architectId = isOpenCode ? 'agent-systems-architect' : 'agent-claude-architect';
      const engineerId = isOpenCode ? 'agent-opencode-engineer' : 'agent-senior-engineer';
      const qaId = isOpenCode ? 'agent-opencode-qa' : 'agent-qa-auditor';
      const globalSkills = isOpenCode
        ? ['skill-git-hygiene', 'skill-tdd-verification']
        : ['skill-git-hygiene', 'skill-security-review'];
      const implSkills = isOpenCode ? ['skill-tdd-verification'] : ['skill-security-review'];

      return {
        workflow: {
          title: 'Discovery & Parallel Audit Pipeline',
          slug: 'discovery-parallel-audit',
          description:
            'Parallel-intake workflow combining independent research discovery and requirements framing before converging into design, build, and release packaging.',
          executionNotes:
            'Stage 1 stations can execute concurrently. Converge outputs at Architecture Design before writing implementation code.',
          targetHarness,
          globalAgentIds: [orchestratorId],
          globalSkillIds: globalSkills,
          mcpServerIds: ['mcp-filesystem', 'mcp-context7'],
          workflowTemplateId: null,
          inlineDefinitions: false,
        },
        definitions: STARTER_DEFINITIONS.map((d) => ({ ...d, tags: [...d.tags] })),
        mcpServers: cloneStarterMcpServers(),
        stations: [
          {
            id: 'st-discover',
            definitionId: 'station-research-discovery',
            label: 'Source Discovery',
            x: 64,
            y: 44,
            agentIds: [architectId],
            skillIds: [],
          },
          {
            id: 'st-intake-2',
            definitionId: 'station-requirements-intake',
            label: 'Requirements Intake',
            x: 64,
            y: 268,
            agentIds: [architectId],
            skillIds: ['skill-spec-writing'],
          },
          {
            id: 'st-arch-2',
            definitionId: 'station-architecture-design',
            label: 'Architecture Design',
            x: 410,
            y: 156,
            agentIds: [architectId],
            skillIds: [],
          },
          {
            id: 'st-impl-2',
            definitionId: 'station-implementation',
            label: 'Implementation',
            x: 750,
            y: 156,
            agentIds: [engineerId],
            skillIds: implSkills,
          },
          {
            id: 'st-release',
            definitionId: 'station-release-packaging',
            label: 'Release Packaging',
            x: 1090,
            y: 156,
            agentIds: [qaId],
            skillIds: [],
          },
        ],
        edges: [
          {
            id: 'e-p1',
            sourceId: 'st-discover',
            targetId: 'st-arch-2',
            label: 'sources.md',
          },
          {
            id: 'e-p2',
            sourceId: 'st-intake-2',
            targetId: 'st-arch-2',
            label: 'spec.md',
          },
          {
            id: 'e-p3',
            sourceId: 'st-arch-2',
            targetId: 'st-impl-2',
            label: 'contracts ready',
          },
          {
            id: 'e-p4',
            sourceId: 'st-impl-2',
            targetId: 'st-release',
            label: 'verified build',
          },
        ],
      };
    },
  },
];

export function createInitialPipelineState(
  targetHarness: WorkflowHarness = 'opencode',
): PipelineState {
  return PIPELINE_PRESETS[0].build(targetHarness);
}
