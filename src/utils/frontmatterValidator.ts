import type {
  DefinitionKind,
  ExportHarnessPreset,
  MarkdownDefinition,
  WorkflowHarness,
} from '../types/pipeline.ts';
import { parseFrontmatter, slugify, type FrontmatterValue } from './markdownParser.ts';

export type FrontmatterStandard = WorkflowHarness;
export type ValidationSeverity = 'error' | 'warning';

export interface ValidationIssue {
  field: string;
  severity: ValidationSeverity;
  message: string;
}

export interface StandardValidationResult {
  standard: FrontmatterStandard;
  label: string;
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}

export interface DefinitionValidationReport {
  applicable: boolean;
  opencode: StandardValidationResult;
  githubClaude: StandardValidationResult;
  hasErrors: boolean;
  hasWarnings: boolean;
}

const KEBAB_NAME_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const OPENCODE_AGENT_MODES = new Set(['primary', 'subagent', 'all']);
const CLAUDE_PERMISSION_MODES = new Set([
  'default',
  'acceptEdits',
  'dontAsk',
  'bypassPermissions',
  'plan',
]);
const CLAUDE_EFFORT_LEVELS = new Set(['low', 'medium', 'high', 'max']);
const CLAUDE_MEMORY_SCOPES = new Set(['user', 'project', 'local']);

const SKILL_CORE_KEYS = new Set([
  'name',
  'description',
  'license',
  'compatibility',
  'metadata',
  'allowed-tools',
  'tags',
  'type',
]);

const SKILL_CLAUDE_KEYS = new Set([
  'disable-model-invocation',
  'user-invocable',
  'argument-hint',
  'when_to_use',
  'model',
  'context',
  'agent',
  'hooks',
]);

const OPENCODE_AGENT_KEYS = new Set([
  'name',
  'description',
  'mode',
  'model',
  'temperature',
  'top_p',
  'steps',
  'maxsteps',
  'tools',
  'permission',
  'permissions',
  'hidden',
  'disable',
  'color',
  'tags',
  'type',
]);

const GITHUB_CLAUDE_AGENT_KEYS = new Set([
  'name',
  'description',
  'model',
  'tools',
  'disallowedtools',
  'permissionmode',
  'isolation',
  'background',
  'maxturns',
  'mcpservers',
  'skills',
  'memory',
  'effort',
  'hooks',
  'handoffs',
  'target',
  'infer',
  'tags',
  'type',
]);

function isBooleanStringOrBool(val: FrontmatterValue | undefined): boolean {
  if (typeof val === 'string') {
    return val === 'true' || val === 'false';
  }
  return false;
}

function isObjectMap(val: FrontmatterValue | undefined): val is Record<string, string | boolean | number | string[]> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function validateSkill(
  markdown: string,
  standard: FrontmatterStandard,
): StandardValidationResult {
  const label = standard === 'opencode' ? 'OpenCode' : 'GitHub / Claude';
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const parsed = parseFrontmatter(markdown);

  if (parsed.unclosedFrontmatter) {
    errors.push({
      field: 'frontmatter',
      severity: 'error',
      message: 'YAML frontmatter starts with "---" but is missing a closing "---" delimiter.',
    });
    return { standard, label, valid: false, errors, warnings };
  }

  if (!parsed.hasFrontmatter) {
    errors.push({
      field: 'frontmatter',
      severity: 'error',
      message: `${label} skills require YAML frontmatter delimited by "---" with name and description.`,
    });
    return { standard, label, valid: false, errors, warnings };
  }

  const { meta, rawKeys } = parsed;

  // Required: name
  const nameVal = meta.name;
  if (typeof nameVal !== 'string' || !nameVal.trim()) {
    errors.push({
      field: 'name',
      severity: 'error',
      message: 'Missing required "name" field (1–64 chars, lowercase letters, digits, single hyphens).',
    });
  } else {
    const trimmed = nameVal.trim();
    if (trimmed.length > 64) {
      errors.push({
        field: 'name',
        severity: 'error',
        message: `"name" exceeds 64 characters (${trimmed.length}/64).`,
      });
    }
    if (!KEBAB_NAME_REGEX.test(trimmed)) {
      errors.push({
        field: 'name',
        severity: 'error',
        message: `"name" must be lowercase alphanumeric with single hyphens (e.g. "${slugify(trimmed)}").`,
      });
    }
  }

  // Required: description
  const descVal = meta.description;
  if (typeof descVal !== 'string' || !descVal.trim()) {
    errors.push({
      field: 'description',
      severity: 'error',
      message: 'Missing required "description" field explaining what the skill does and when to trigger it.',
    });
  } else if (descVal.trim().length > 1024) {
    errors.push({
      field: 'description',
      severity: 'error',
      message: `"description" exceeds 1024 characters (${descVal.trim().length}/1024).`,
    });
  }

  // Optional: compatibility
  if (typeof meta.compatibility === 'string' && meta.compatibility.length > 500) {
    errors.push({
      field: 'compatibility',
      severity: 'error',
      message: `"compatibility" exceeds 500 characters (${meta.compatibility.length}/500).`,
    });
  }

  // Optional: metadata should be a key-value map
  if (meta.metadata !== undefined && !isObjectMap(meta.metadata)) {
    errors.push({
      field: 'metadata',
      severity: 'error',
      message: '"metadata" must be a key-value YAML mapping (e.g. author, version).',
    });
  }

  if (standard === 'github-claude') {
    if (
      meta['disable-model-invocation'] !== undefined &&
      !isBooleanStringOrBool(meta['disable-model-invocation'])
    ) {
      errors.push({
        field: 'disable-model-invocation',
        severity: 'error',
        message: '"disable-model-invocation" must be true or false.',
      });
    }
    if (
      meta['user-invocable'] !== undefined &&
      !isBooleanStringOrBool(meta['user-invocable'])
    ) {
      errors.push({
        field: 'user-invocable',
        severity: 'error',
        message: '"user-invocable" must be true or false.',
      });
    }
    if (typeof meta.when_to_use === 'string' && typeof descVal === 'string') {
      const combined = descVal.trim().length + meta.when_to_use.trim().length;
      if (combined > 1536) {
        warnings.push({
          field: 'when_to_use',
          severity: 'warning',
          message: `Combined "description" + "when_to_use" is ${combined} chars (Claude Code recommends <= 1536).`,
        });
      }
    }
  }

  // Check unknown / cross-harness keys
  for (const rawKey of rawKeys) {
    const key = rawKey.toLowerCase();
    if (SKILL_CORE_KEYS.has(key)) continue;
    if (SKILL_CLAUDE_KEYS.has(key)) {
      if (standard === 'opencode') {
        warnings.push({
          field: rawKey,
          severity: 'warning',
          message: `"${rawKey}" is a Claude Code extension field and may be ignored by OpenCode.`,
        });
      }
      continue;
    }
    warnings.push({
      field: rawKey,
      severity: 'warning',
      message: `Unrecognized frontmatter key "${rawKey}" for ${label} SKILL.md.`,
    });
  }

  return {
    standard,
    label,
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

function validateAgent(
  markdown: string,
  standard: FrontmatterStandard,
): StandardValidationResult {
  const label = standard === 'opencode' ? 'OpenCode' : 'GitHub / Claude';
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const parsed = parseFrontmatter(markdown);

  if (parsed.unclosedFrontmatter) {
    errors.push({
      field: 'frontmatter',
      severity: 'error',
      message: 'YAML frontmatter starts with "---" but is missing a closing "---" delimiter.',
    });
    return { standard, label, valid: false, errors, warnings };
  }

  if (!parsed.hasFrontmatter) {
    errors.push({
      field: 'frontmatter',
      severity: 'error',
      message: `${label} agents require YAML frontmatter delimited by "---".`,
    });
    return { standard, label, valid: false, errors, warnings };
  }

  const { meta, rawKeys } = parsed;

  // Required for both: description
  const descVal = meta.description;
  if (typeof descVal !== 'string' || !descVal.trim()) {
    errors.push({
      field: 'description',
      severity: 'error',
      message: 'Missing required "description" field describing when to delegate to this agent.',
    });
  }

  if (standard === 'opencode') {
    // mode: primary | subagent | all
    if (meta.mode !== undefined) {
      if (typeof meta.mode !== 'string' || !OPENCODE_AGENT_MODES.has(meta.mode.trim())) {
        errors.push({
          field: 'mode',
          severity: 'error',
          message: 'OpenCode "mode" must be one of: primary, subagent, or all.',
        });
      }
    }

    // temperature: number 0..2
    if (meta.temperature !== undefined) {
      const num = typeof meta.temperature === 'string' ? Number(meta.temperature) : NaN;
      if (!Number.isFinite(num) || num < 0 || num > 2) {
        errors.push({
          field: 'temperature',
          severity: 'error',
          message: 'OpenCode "temperature" must be a number between 0.0 and 2.0.',
        });
      }
    }

    // top_p: number 0..1
    if (meta.top_p !== undefined) {
      const num = typeof meta.top_p === 'string' ? Number(meta.top_p) : NaN;
      if (!Number.isFinite(num) || num < 0 || num > 1) {
        errors.push({
          field: 'top_p',
          severity: 'error',
          message: 'OpenCode "top_p" must be a number between 0.0 and 1.0.',
        });
      }
    }

    // steps / maxSteps: positive integer
    const stepsVal = meta.steps ?? meta.maxsteps;
    if (stepsVal !== undefined) {
      const num = typeof stepsVal === 'string' ? Number(stepsVal) : NaN;
      if (!Number.isInteger(num) || num <= 0) {
        errors.push({
          field: meta.steps !== undefined ? 'steps' : 'maxSteps',
          severity: 'error',
          message: 'Step limit must be a positive integer.',
        });
      }
    }

    // model recommendation: provider/model-id
    if (typeof meta.model === 'string' && meta.model.trim() && !meta.model.includes('/')) {
      warnings.push({
        field: 'model',
        severity: 'warning',
        message: 'OpenCode models typically use "provider/model-id" format (e.g. "anthropic/claude-sonnet-4-5").',
      });
    }

    // tools: OpenCode expects a boolean map { read: true, write: false }
    if (meta.tools !== undefined) {
      if (Array.isArray(meta.tools) || typeof meta.tools === 'string') {
        warnings.push({
          field: 'tools',
          severity: 'warning',
          message: 'OpenCode expects "tools" as a key: boolean map (e.g. read: true, write: false), whereas GitHub/Claude uses a list.',
        });
      } else if (isObjectMap(meta.tools)) {
        for (const [toolKey, toolVal] of Object.entries(meta.tools)) {
          if (typeof toolVal !== 'boolean') {
            errors.push({
              field: `tools.${toolKey}`,
              severity: 'error',
              message: `OpenCode tool "${toolKey}" must be true or false.`,
            });
          }
        }
      }
    }

    // hidden / disable booleans
    if (meta.hidden !== undefined && !isBooleanStringOrBool(meta.hidden)) {
      errors.push({
        field: 'hidden',
        severity: 'error',
        message: '"hidden" must be true or false.',
      });
    }
    if (meta.disable !== undefined && !isBooleanStringOrBool(meta.disable)) {
      errors.push({
        field: 'disable',
        severity: 'error',
        message: '"disable" must be true or false.',
      });
    }

    // Unknown / Claude-only keys
    for (const rawKey of rawKeys) {
      const key = rawKey.toLowerCase();
      if (OPENCODE_AGENT_KEYS.has(key)) continue;
      if (GITHUB_CLAUDE_AGENT_KEYS.has(key)) {
        warnings.push({
          field: rawKey,
          severity: 'warning',
          message: `"${rawKey}" is a GitHub/Claude agent field and may be ignored by OpenCode.`,
        });
      } else {
        warnings.push({
          field: rawKey,
          severity: 'warning',
          message: `Unrecognized OpenCode agent field "${rawKey}".`,
        });
      }
    }
  } else {
    // GitHub Copilot / Claude Code Agent
    const nameVal = meta.name;
    if (typeof nameVal !== 'string' || !nameVal.trim()) {
      errors.push({
        field: 'name',
        severity: 'error',
        message: 'Claude Code subagents require a "name" field (lowercase kebab-case identifier).',
      });
    } else if (!KEBAB_NAME_REGEX.test(nameVal.trim())) {
      warnings.push({
        field: 'name',
        severity: 'warning',
        message: `Use lowercase kebab-case for agent "name" (e.g. "${slugify(nameVal)}").`,
      });
    }

    // tools: expects array or comma-separated string
    if (meta.tools !== undefined && isObjectMap(meta.tools)) {
      warnings.push({
        field: 'tools',
        severity: 'warning',
        message: 'GitHub/Claude expects "tools" as a list of tool names (e.g. [Read, Edit, Bash]), not a boolean map.',
      });
    }

    // permissionMode
    if (meta.permissionmode !== undefined) {
      const modeVal = typeof meta.permissionmode === 'string' ? meta.permissionmode.trim() : '';
      if (!CLAUDE_PERMISSION_MODES.has(modeVal)) {
        errors.push({
          field: 'permissionMode',
          severity: 'error',
          message:
            '"permissionMode" must be one of: default, acceptEdits, dontAsk, bypassPermissions, or plan.',
        });
      }
    }

    // isolation
    if (meta.isolation !== undefined) {
      const isoVal = typeof meta.isolation === 'string' ? meta.isolation.trim() : '';
      if (isoVal !== 'worktree') {
        errors.push({
          field: 'isolation',
          severity: 'error',
          message: '"isolation" only supports "worktree" in Claude Code subagents.',
        });
      }
    }

    // background
    if (meta.background !== undefined && !isBooleanStringOrBool(meta.background)) {
      errors.push({
        field: 'background',
        severity: 'error',
        message: '"background" must be true or false.',
      });
    }

    // maxTurns
    if (meta.maxturns !== undefined) {
      const num = typeof meta.maxturns === 'string' ? Number(meta.maxturns) : NaN;
      if (!Number.isInteger(num) || num <= 0) {
        errors.push({
          field: 'maxTurns',
          severity: 'error',
          message: '"maxTurns" must be a positive integer.',
        });
      }
    }

    // effort
    if (meta.effort !== undefined) {
      const effVal = typeof meta.effort === 'string' ? meta.effort.trim() : '';
      if (!CLAUDE_EFFORT_LEVELS.has(effVal)) {
        errors.push({
          field: 'effort',
          severity: 'error',
          message: '"effort" must be one of: low, medium, high, or max.',
        });
      }
    }

    // memory
    if (meta.memory !== undefined) {
      const memVal = typeof meta.memory === 'string' ? meta.memory.trim() : '';
      if (!CLAUDE_MEMORY_SCOPES.has(memVal)) {
        errors.push({
          field: 'memory',
          severity: 'error',
          message: '"memory" must be one of: user, project, or local.',
        });
      }
    }

    // Unknown / OpenCode-only keys
    for (const rawKey of rawKeys) {
      const key = rawKey.toLowerCase();
      if (GITHUB_CLAUDE_AGENT_KEYS.has(key)) continue;
      if (OPENCODE_AGENT_KEYS.has(key)) {
        warnings.push({
          field: rawKey,
          severity: 'warning',
          message: `"${rawKey}" is an OpenCode agent field and may be ignored by GitHub/Claude.`,
        });
      } else {
        warnings.push({
          field: rawKey,
          severity: 'warning',
          message: `Unrecognized GitHub/Claude agent field "${rawKey}".`,
        });
      }
    }
  }

  return {
    standard,
    label,
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function validateDefinitionFrontmatter(
  kind: DefinitionKind,
  markdown: string,
): DefinitionValidationReport {
  if (kind !== 'skill' && kind !== 'agent') {
    const emptyOpenCode: StandardValidationResult = {
      standard: 'opencode',
      label: 'OpenCode',
      valid: true,
      errors: [],
      warnings: [],
    };
    const emptyClaude: StandardValidationResult = {
      standard: 'github-claude',
      label: 'GitHub / Claude',
      valid: true,
      errors: [],
      warnings: [],
    };
    return {
      applicable: false,
      opencode: emptyOpenCode,
      githubClaude: emptyClaude,
      hasErrors: false,
      hasWarnings: false,
    };
  }

  const opencode =
    kind === 'skill'
      ? validateSkill(markdown, 'opencode')
      : validateAgent(markdown, 'opencode');
  const githubClaude =
    kind === 'skill'
      ? validateSkill(markdown, 'github-claude')
      : validateAgent(markdown, 'github-claude');

  return {
    applicable: true,
    opencode,
    githubClaude,
    hasErrors: !opencode.valid || !githubClaude.valid,
    hasWarnings: opencode.warnings.length > 0 || githubClaude.warnings.length > 0,
  };
}

export function buildStandardFrontmatterTemplate(
  kind: 'skill' | 'agent',
  standard: FrontmatterStandard,
  name: string,
  tags: string[] = [],
): string {
  const slug = slugify(name || (kind === 'skill' ? 'new-skill' : 'new-agent'));
  const title = name.trim() || (kind === 'skill' ? 'New Skill' : 'New Agent');
  const tagLine = tags.length > 0 ? `\ntags: [${tags.join(', ')}]` : '';

  if (kind === 'skill') {
    if (standard === 'opencode') {
      return `---
name: ${slug}
description: Reusable skill procedure describing when OpenCode agents should load and apply this capability.
license: MIT
compatibility: opencode${tagLine}
---

# Skill: ${title}

## When to Use
Describe the triggers and scenarios where this skill should be loaded.

## Checklist
1. Apply this capability consistently to all relevant artifacts.
2. Validate outputs before completing the station.
`;
    }
    return `---
name: ${slug}
description: Reusable skill procedure describing when Claude Code or GitHub Copilot agents should load this capability.
allowed-tools: Read Grep Bash
disable-model-invocation: false${tagLine}
---

# Skill: ${title}

## When to Use
Describe the triggers and scenarios where this skill should be loaded.

## Checklist
1. Apply this capability consistently to all relevant artifacts.
2. Validate outputs before completing the station.
`;
  }

  // kind === 'agent'
  if (standard === 'opencode') {
    return `---
name: ${slug}
description: Specialized OpenCode subagent persona with scoped tool access and clear delegation criteria.
mode: subagent
model: anthropic/claude-sonnet-4-5
temperature: 0.2
tools:
  read: true
  write: true
  bash: false${tagLine}
---

# Agent: ${title}

## Role
Describe the specialized role this AI agent performs.

## Operating Rules
- Stay within the station scope and declared artifacts.
- Document assumptions and handoff outputs clearly.
`;
  }

  return `---
name: ${slug}
description: Specialized Claude Code / GitHub Copilot custom agent with clear delegation criteria and tool allowlist.
model: sonnet
tools:
  - Read
  - Write
  - Edit
  - Grep
  - Bash
permissionMode: acceptEdits${tagLine}
---

# Agent: ${title}

## Role
Describe the specialized role this AI agent performs.

## Operating Rules
- Stay within the station scope and declared artifacts.
- Document assumptions and handoff outputs clearly.
`;
}

export interface HarnessConformanceResult {
  conforms: boolean;
  reasons: string[];
}

export function getWorkflowHarnessLabel(harness: WorkflowHarness): string {
  return harness === 'opencode' ? 'OpenCode' : 'GitHub / Claude';
}

export function getDefaultExportHarness(harness: WorkflowHarness): ExportHarnessPreset {
  return harness === 'opencode' ? 'opencode' : 'claude-code';
}

export function checkDefinitionHarnessConformance(
  def: Pick<MarkdownDefinition, 'kind' | 'content'>,
  harness: WorkflowHarness,
): HarnessConformanceResult {
  if (def.kind !== 'agent' && def.kind !== 'skill') {
    return { conforms: true, reasons: [] };
  }

  const report = validateDefinitionFrontmatter(def.kind, def.content || '');
  const target = harness === 'opencode' ? report.opencode : report.githubClaude;
  const reasons: string[] = [];

  for (const err of target.errors) {
    reasons.push(`${err.field}: ${err.message}`);
  }
  for (const warn of target.warnings) {
    reasons.push(`${warn.field}: ${warn.message}`);
  }

  // Respect explicit skill compatibility declarations when scoped to a single harness
  if (def.kind === 'skill') {
    const parsed = parseFrontmatter(def.content || '');
    const compat = parsed.meta.compatibility;
    if (typeof compat === 'string' && compat.trim()) {
      const lc = compat.toLowerCase();
      const mentionsOpenCode = lc.includes('opencode');
      const mentionsGithubClaude =
        lc.includes('claude') || lc.includes('github') || lc.includes('copilot');

      if (harness === 'github-claude' && mentionsOpenCode && !mentionsGithubClaude) {
        reasons.push(
          'compatibility: Skill declares compatibility exclusively with OpenCode.',
        );
      } else if (harness === 'opencode' && mentionsGithubClaude && !mentionsOpenCode) {
        reasons.push(
          'compatibility: Skill declares compatibility exclusively with GitHub / Claude.',
        );
      }
    }
  }

  return {
    conforms: reasons.length === 0,
    reasons,
  };
}

export function isDefinitionCompatibleWithHarness(
  def: Pick<MarkdownDefinition, 'kind' | 'content'>,
  harness: WorkflowHarness,
): boolean {
  return checkDefinitionHarnessConformance(def, harness).conforms;
}

