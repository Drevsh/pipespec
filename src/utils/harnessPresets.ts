import type { ExportHarnessPreset, MarkdownDefinition } from '../types/pipeline.ts';
import { getExportFolder, normalizeFilename, parseFrontmatter, slugify } from './markdownParser.ts';
import {
  validateDefinitionFrontmatter,
  type FrontmatterStandard,
} from './frontmatterValidator.ts';

export interface HarnessPresetMeta {
  id: ExportHarnessPreset;
  label: string;
  shortLabel: string;
  description: string;
  layoutHint: string;
  zipSuffix: string;
  validationStandard: FrontmatterStandard | null;
}

export const HARNESS_PRESETS: HarnessPresetMeta[] = [
  {
    id: 'generic',
    label: 'Generic PipeSpec',
    shortLabel: 'PipeSpec',
    description: 'Portable folder structure compatible with any custom agent runner.',
    layoutHint: 'agents/ · skills/ · opencode.json · .vscode/mcp.json',
    zipSuffix: 'bundle',
    validationStandard: null,
  },
  {
    id: 'opencode',
    label: 'OpenCode',
    shortLabel: 'OpenCode',
    description: 'Native OpenCode repository layout with SKILL.md skill folders and opencode.json MCP config.',
    layoutHint: '.opencode/agents/ · .opencode/skills/ · .opencode/commands/ · opencode.json',
    zipSuffix: 'opencode',
    validationStandard: 'opencode',
  },
  {
    id: 'claude-code',
    label: 'Claude Code',
    shortLabel: 'Claude Code',
    description: 'Native Claude Code subagents, SKILL.md skill directories, and .mcp.json.',
    layoutHint: '.claude/agents/ · .claude/skills/ · .claude/commands/ · .mcp.json',
    zipSuffix: 'claude-code',
    validationStandard: 'github-claude',
  },
  {
    id: 'github-copilot',
    label: 'GitHub Copilot',
    shortLabel: 'GitHub Copilot',
    description: 'GitHub Copilot custom .agent.md definitions, agent skills, and .vscode/mcp.json.',
    layoutHint: '.github/agents/*.agent.md · .github/skills/ · .github/commands/ · .vscode/mcp.json',
    zipSuffix: 'github-copilot',
    validationStandard: 'github-claude',
  },
];

const KEBAB_NAME_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function getHarnessPresetMeta(harness: ExportHarnessPreset): HarnessPresetMeta {
  return HARNESS_PRESETS.find((p) => p.id === harness) || HARNESS_PRESETS[0];
}

export function isValidHarnessPreset(value: unknown): value is ExportHarnessPreset {
  return (
    value === 'generic' ||
    value === 'opencode' ||
    value === 'claude-code' ||
    value === 'github-copilot'
  );
}

/**
 * Resolves the canonical lowercase kebab-case directory name for a skill.
 * OpenCode, Claude Code, and GitHub Copilot require `<skills-dir>/<name>/SKILL.md`
 * where `<name>` matches the frontmatter `name` field.
 */
export function resolveSkillDirName(def: MarkdownDefinition): string {
  const parsed = parseFrontmatter(def.content || '');
  const fmName = typeof parsed.meta.name === 'string' ? parsed.meta.name.trim() : '';
  if (fmName && KEBAB_NAME_REGEX.test(fmName)) {
    return fmName;
  }
  const baseFilename = (def.filename || def.name || 'skill').replace(/\.agent\.md$/i, '').replace(/\.md$/i, '');
  return slugify(baseFilename || def.name || 'skill');
}

function resolveSlugStem(def: MarkdownDefinition): string {
  const parsed = parseFrontmatter(def.content || '');
  const fmName = typeof parsed.meta.name === 'string' ? parsed.meta.name.trim() : '';
  if (def.kind === 'agent' && fmName && KEBAB_NAME_REGEX.test(fmName)) {
    return fmName;
  }
  const baseFilename = (def.filename || def.name || def.kind)
    .replace(/\.agent\.md$/i, '')
    .replace(/\.md$/i, '');
  return slugify(baseFilename || def.name || def.kind);
}

export function resolveDefinitionExportPath(
  def: MarkdownDefinition,
  harness: ExportHarnessPreset = 'generic',
): string {
  if (harness === 'generic') {
    if (def.kind === 'skill' && Array.isArray(def.attachedFiles) && def.attachedFiles.length > 0) {
      return `skills/${resolveSkillDirName(def)}/SKILL.md`;
    }
    return `${getExportFolder(def.kind)}/${normalizeFilename(def.filename || def.name)}`;
  }

  const root =
    harness === 'opencode'
      ? '.opencode'
      : harness === 'claude-code'
        ? '.claude'
        : '.github';

  if (def.kind === 'skill') {
    return `${root}/skills/${resolveSkillDirName(def)}/SKILL.md`;
  }

  if (def.kind === 'agent') {
    const stem = resolveSlugStem(def);
    if (harness === 'github-copilot') {
      return `${root}/agents/${stem}.agent.md`;
    }
    return `${root}/agents/${stem}.md`;
  }

  const folder = def.kind === 'station' ? 'stations' : 'workflows';
  const filename = normalizeFilename(def.filename || def.name);
  return `${root}/${folder}/${filename}`;
}

export function deduplicateExportPath(
  candidatePath: string,
  usedPaths: Set<string>,
): string {
  if (!usedPaths.has(candidatePath)) {
    return candidatePath;
  }

  // Handle .../skills/<dir>/SKILL.md collisions by suffixing the skill directory
  if (candidatePath.endsWith('/SKILL.md')) {
    const prefix = candidatePath.slice(0, -'/SKILL.md'.length);
    let suffix = 2;
    while (usedPaths.has(`${prefix}-${suffix}/SKILL.md`)) {
      suffix += 1;
    }
    return `${prefix}-${suffix}/SKILL.md`;
  }

  // Handle .agent.md collisions
  if (candidatePath.endsWith('.agent.md')) {
    const base = candidatePath.slice(0, -'.agent.md'.length);
    let suffix = 2;
    while (usedPaths.has(`${base}-${suffix}.agent.md`)) {
      suffix += 1;
    }
    return `${base}-${suffix}.agent.md`;
  }

  // Standard .md collision
  const base = candidatePath.replace(/\.md$/i, '');
  let suffix = 2;
  while (usedPaths.has(`${base}-${suffix}.md`)) {
    suffix += 1;
  }
  return `${base}-${suffix}.md`;
}

export interface HarnessCompatibilityItem {
  definitionId: string;
  name: string;
  kind: 'agent' | 'skill';
  severity: 'error' | 'warning';
  issueCount: number;
  summary: string;
}

export interface HarnessCompatibilityReport {
  harness: ExportHarnessPreset;
  checkedCount: number;
  errorCount: number;
  warningCount: number;
  items: HarnessCompatibilityItem[];
}

export function evaluateHarnessCompatibility(
  definitions: MarkdownDefinition[],
  harness: ExportHarnessPreset,
): HarnessCompatibilityReport {
  const preset = getHarnessPresetMeta(harness);
  const checkable = definitions.filter(
    (d): d is MarkdownDefinition & { kind: 'agent' | 'skill' } =>
      d.kind === 'agent' || d.kind === 'skill',
  );

  const items: HarnessCompatibilityItem[] = [];
  let errorCount = 0;
  let warningCount = 0;

  for (const def of checkable) {
    const report = validateDefinitionFrontmatter(def.kind, def.content || '');
    if (preset.validationStandard === 'opencode') {
      const target = report.opencode;
      if (target.errors.length > 0) {
        errorCount += target.errors.length;
        items.push({
          definitionId: def.id,
          name: def.name,
          kind: def.kind,
          severity: 'error',
          issueCount: target.errors.length,
          summary: target.errors[0].message,
        });
      } else if (target.warnings.length > 0) {
        warningCount += target.warnings.length;
        items.push({
          definitionId: def.id,
          name: def.name,
          kind: def.kind,
          severity: 'warning',
          issueCount: target.warnings.length,
          summary: target.warnings[0].message,
        });
      }
    } else if (preset.validationStandard === 'github-claude') {
      const target = report.githubClaude;
      if (target.errors.length > 0) {
        errorCount += target.errors.length;
        items.push({
          definitionId: def.id,
          name: def.name,
          kind: def.kind,
          severity: 'error',
          issueCount: target.errors.length,
          summary: target.errors[0].message,
        });
      } else if (target.warnings.length > 0) {
        warningCount += target.warnings.length;
        items.push({
          definitionId: def.id,
          name: def.name,
          kind: def.kind,
          severity: 'warning',
          issueCount: target.warnings.length,
          summary: target.warnings[0].message,
        });
      }
    } else {
      // Generic: flag error only if invalid under BOTH OpenCode and GitHub/Claude
      if (!report.opencode.valid && !report.githubClaude.valid) {
        const firstErr = report.opencode.errors[0] || report.githubClaude.errors[0];
        errorCount += 1;
        items.push({
          definitionId: def.id,
          name: def.name,
          kind: def.kind,
          severity: 'error',
          issueCount: Math.max(report.opencode.errors.length, report.githubClaude.errors.length),
          summary: firstErr?.message || 'Invalid frontmatter in both OpenCode and GitHub/Claude.',
        });
      }
    }
  }

  // Errors first, then warnings
  items.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'error' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return {
    harness,
    checkedCount: checkable.length,
    errorCount,
    warningCount,
    items,
  };
}
