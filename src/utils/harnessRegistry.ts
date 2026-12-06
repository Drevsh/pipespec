import type {
  ExportFileEntry,
  ExportHarnessPreset,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowHarness,
} from '../types/pipeline';
import {
  HARNESS_PRESETS,
  resolveDefinitionExportPath,
  type HarnessPresetMeta,
} from './harnessPresets';
import {
  validateDefinitionFrontmatter,
  type StandardValidationResult,
} from './frontmatterValidator';
import {
  buildMcpExportFiles,
  checkMcpServerHarnessCompatibility,
  generateClaudeMcpJson,
  generateCopilotMcpJson,
  generateOpenCodeMcpJson,
  validateGithubMcpJson,
  validateOpenCodeMcpJson,
  type McpHarnessCompatibility,
  type McpJsonValidationResult,
} from './mcpConfig';

export interface HarnessAdapter {
  readonly id: ExportHarnessPreset;
  readonly meta: HarnessPresetMeta;
  /** Workflow-level harness selector counterpart (null for portable generic preset). */
  readonly workflowHarness: WorkflowHarness | null;
  /** Primary MCP configuration file emitted for this harness. */
  readonly defaultMcpConfigPath: string;
  /** Resolves the repository-relative path for a Markdown definition under this harness. */
  resolveDefinitionPath: (def: MarkdownDefinition) => string;
  /** Validates agent/skill frontmatter against this harness's standard (null for generic). */
  validateFrontmatter: (def: MarkdownDefinition) => StandardValidationResult | null;
  /** Validates a raw single-server MCP JSON snippet against this harness's native schema. */
  validateMcpJson: (rawJson?: string) => McpJsonValidationResult;
  /** Checks whether an MCP server is compatible with this harness. */
  checkMcpCompatibility: (server: McpServerConfig) => McpHarnessCompatibility;
  /** Serializes assigned MCP servers into this harness's primary local MCP config JSON. */
  serializeMcpConfig: (servers: McpServerConfig[]) => string;
  /** Produces all MCP export files for this harness (respecting dual-export option). */
  buildMcpFiles: (
    servers: McpServerConfig[],
    includeBothCopilotAndOpenCode?: boolean,
  ) => ExportFileEntry[];
}

function findMeta(id: ExportHarnessPreset): HarnessPresetMeta {
  const found = HARNESS_PRESETS.find((preset) => preset.id === id);
  if (!found) {
    throw new Error(`Unknown harness preset: ${id}`);
  }
  return found;
}

const genericAdapter: HarnessAdapter = {
  id: 'generic',
  meta: findMeta('generic'),
  workflowHarness: null,
  defaultMcpConfigPath: 'opencode.json',
  resolveDefinitionPath: (def) => resolveDefinitionExportPath(def, 'generic'),
  validateFrontmatter: () => null,
  validateMcpJson: (rawJson) => {
    const openCode = validateOpenCodeMcpJson(rawJson);
    if (openCode.valid) return openCode;
    const github = validateGithubMcpJson(rawJson);
    if (github.valid) return github;
    return openCode.configured ? openCode : github;
  },
  checkMcpCompatibility: (server) => checkMcpServerHarnessCompatibility(server, 'generic'),
  serializeMcpConfig: (servers) => generateOpenCodeMcpJson(servers),
  buildMcpFiles: (servers, includeBoth = true) =>
    buildMcpExportFiles(servers, 'generic', { includeBothCopilotAndOpenCode: includeBoth }),
};

const opencodeAdapter: HarnessAdapter = {
  id: 'opencode',
  meta: findMeta('opencode'),
  workflowHarness: 'opencode',
  defaultMcpConfigPath: 'opencode.json',
  resolveDefinitionPath: (def) => resolveDefinitionExportPath(def, 'opencode'),
  validateFrontmatter: (def) => {
    if (def.kind !== 'agent' && def.kind !== 'skill') return null;
    return validateDefinitionFrontmatter(def.kind, def.content || '').opencode;
  },
  validateMcpJson: (rawJson) => validateOpenCodeMcpJson(rawJson),
  checkMcpCompatibility: (server) => checkMcpServerHarnessCompatibility(server, 'opencode'),
  serializeMcpConfig: (servers) => generateOpenCodeMcpJson(servers),
  buildMcpFiles: (servers, includeBoth = true) =>
    buildMcpExportFiles(servers, 'opencode', { includeBothCopilotAndOpenCode: includeBoth }),
};

const claudeCodeAdapter: HarnessAdapter = {
  id: 'claude-code',
  meta: findMeta('claude-code'),
  workflowHarness: 'github-claude',
  defaultMcpConfigPath: '.mcp.json',
  resolveDefinitionPath: (def) => resolveDefinitionExportPath(def, 'claude-code'),
  validateFrontmatter: (def) => {
    if (def.kind !== 'agent' && def.kind !== 'skill') return null;
    return validateDefinitionFrontmatter(def.kind, def.content || '').githubClaude;
  },
  validateMcpJson: (rawJson) => validateGithubMcpJson(rawJson),
  checkMcpCompatibility: (server) => checkMcpServerHarnessCompatibility(server, 'claude-code'),
  serializeMcpConfig: (servers) => generateClaudeMcpJson(servers),
  buildMcpFiles: (servers, includeBoth = true) =>
    buildMcpExportFiles(servers, 'claude-code', { includeBothCopilotAndOpenCode: includeBoth }),
};

const githubCopilotAdapter: HarnessAdapter = {
  id: 'github-copilot',
  meta: findMeta('github-copilot'),
  workflowHarness: 'github-claude',
  defaultMcpConfigPath: '.vscode/mcp.json',
  resolveDefinitionPath: (def) => resolveDefinitionExportPath(def, 'github-copilot'),
  validateFrontmatter: (def) => {
    if (def.kind !== 'agent' && def.kind !== 'skill') return null;
    return validateDefinitionFrontmatter(def.kind, def.content || '').githubClaude;
  },
  validateMcpJson: (rawJson) => validateGithubMcpJson(rawJson),
  checkMcpCompatibility: (server) => checkMcpServerHarnessCompatibility(server, 'github-copilot'),
  serializeMcpConfig: (servers) => generateCopilotMcpJson(servers),
  buildMcpFiles: (servers, includeBoth = true) =>
    buildMcpExportFiles(servers, 'github-copilot', { includeBothCopilotAndOpenCode: includeBoth }),
};

export const HARNESS_ADAPTERS: Record<ExportHarnessPreset, HarnessAdapter> = {
  generic: genericAdapter,
  opencode: opencodeAdapter,
  'claude-code': claudeCodeAdapter,
  'github-copilot': githubCopilotAdapter,
};

export function getHarnessAdapter(harness: ExportHarnessPreset): HarnessAdapter {
  return HARNESS_ADAPTERS[harness] || HARNESS_ADAPTERS.generic;
}

export function getHarnessAdapterForWorkflow(workflowHarness: WorkflowHarness): HarnessAdapter {
  return workflowHarness === 'opencode'
    ? HARNESS_ADAPTERS.opencode
    : HARNESS_ADAPTERS['github-copilot'];
}

export function listHarnessAdapters(): HarnessAdapter[] {
  return [
    HARNESS_ADAPTERS.generic,
    HARNESS_ADAPTERS.opencode,
    HARNESS_ADAPTERS['claude-code'],
    HARNESS_ADAPTERS['github-copilot'],
  ];
}
