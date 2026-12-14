import type {
  ExportFileEntry,
  ExportHarnessPreset,
  McpServerConfig,
  WorkflowNetworkPolicy,
} from '../../types/pipeline.ts';
import {
  collectAllStrings,
  deepMapStrings,
  isPlainObject,
  parseJsonObject,
  prettyJson,
  sanitizeMcpServerKey,
  translateValueForClaude,
} from './mcpHelpers.ts';
import { evaluateMcpServer, normalizeMcpServer, type McpConfigTarget } from './mcpValidation.ts';
import { OPENCODE_AIR_GAP_DENIED_ACTIONS, openCodeAllowedFetchUrls, parseNetworkPolicy } from '../../utils/networkPolicy.ts';

function isSensitiveInputId(id: string): boolean {
  return /token|key|secret|pass|pwd|auth|bearer|cred|url|dsn|conn/i.test(id);
}

function extractCopilotInputs(
  strings: string[],
): { id: string; type: 'promptString'; description: string; password: boolean }[] {
  const seen = new Set<string>();
  const inputs: { id: string; type: 'promptString'; description: string; password: boolean }[] = [];
  const regex = /\$\{input:([A-Za-z0-9_-]+)\}/g;

  for (const str of strings) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null = regex.exec(str);
    while (match) {
      const id = match[1];
      if (!seen.has(id)) {
        seen.add(id);
        inputs.push({
          id,
          type: 'promptString',
          description: `Enter value for ${id}`,
          password: isSensitiveInputId(id),
        });
      }
      match = regex.exec(str);
    }
  }

  return inputs;
}

function uniqueServerKey(rawKey: string, used: Set<string>): string {
  const base = sanitizeMcpServerKey(rawKey) || 'mcp-server';
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let idx = 2;
  while (used.has(`${base}-${idx}`)) {
    idx += 1;
  }
  const unique = `${base}-${idx}`;
  used.add(unique);
  return unique;
}

/**
 * Generates an OpenCode local configuration (`opencode.json`) with `mcp.servers`.
 * Inserts each server's configured `opencodeJson` object verbatim.
 */
export function generateOpenCodeMcpJson(
  servers: McpServerConfig[],
  networkPolicy?: WorkflowNetworkPolicy,
): string {
  const policy = parseNetworkPolicy(networkPolicy);
  const allowedFetchUrls = policy?.enabled ? openCodeAllowedFetchUrls(policy) : [];
  const usedKeys = new Set<string>();
  const mcpServers: Record<string, Record<string, unknown>> = {};

  for (const rawServer of servers) {
    const server = normalizeMcpServer(rawServer);
    const parsed = parseJsonObject(server.opencodeJson);
    if (!parsed.obj) continue;
    const key = uniqueServerKey(server.key || server.name, usedKeys);
    mcpServers[key] = parsed.obj;
  }

  return `${JSON.stringify(
    {
      $schema: 'https://opencode.ai/config.json',
      ...(policy?.enabled ? {
        permissions: [
          ...OPENCODE_AIR_GAP_DENIED_ACTIONS.map((action) => ({
            action, resource: '*', effect: 'deny',
          })),
          ...allowedFetchUrls.map((resource) => ({ action: 'webfetch', resource, effect: 'allow' })),
        ],
        policies: [
          ...OPENCODE_AIR_GAP_DENIED_ACTIONS.map((action) => ({
            action: 'tool.use', resource: `${action}:*`, effect: 'deny',
          })),
          ...allowedFetchUrls.map((resource) => ({
            action: 'tool.use', resource: `webfetch:${resource}`, effect: 'allow',
          })),
        ],
      } : {}),
      mcp: {
        servers: mcpServers,
      },
    },
    null,
    2,
  )}\n`;
}

/**
 * Generates a VS Code / GitHub Copilot workspace-local MCP configuration (`.vscode/mcp.json`).
 * Inserts each server's configured `githubJson` object verbatim and auto-generates `inputs`
 * for any `${input:...}` placeholders referenced inside those objects.
 */
export function generateCopilotMcpJson(servers: McpServerConfig[]): string {
  const usedKeys = new Set<string>();
  const copilotServers: Record<string, Record<string, unknown>> = {};
  const placeholderScanStrings: string[] = [];

  for (const rawServer of servers) {
    const server = normalizeMcpServer(rawServer);
    const parsed = parseJsonObject(server.githubJson);
    if (!parsed.obj) continue;
    const key = uniqueServerKey(server.key || server.name, usedKeys);
    copilotServers[key] = parsed.obj;
    collectAllStrings(parsed.obj, placeholderScanStrings);
  }

  const inputs = extractCopilotInputs(placeholderScanStrings);
  const payload: Record<string, unknown> = {
    $schema: 'https://json.schemastore.org/mcp.json',
  };
  if (inputs.length > 0) {
    payload.inputs = inputs;
  }
  payload.servers = copilotServers;

  return `${JSON.stringify(payload, null, 2)}\n`;
}

/**
 * Generates a Claude Code project-local MCP configuration (`.mcp.json`) from
 * servers that provide a GitHub/VS Code JSON definition (translating `${input:...}` / `${env:...}` to `${VAR}`).
 */
export function generateClaudeMcpJson(servers: McpServerConfig[]): string {
  const usedKeys = new Set<string>();
  const mcpServers: Record<string, Record<string, unknown>> = {};

  for (const rawServer of servers) {
    const server = normalizeMcpServer(rawServer);
    const parsed = parseJsonObject(server.githubJson);
    if (!parsed.obj) continue;
    const key = uniqueServerKey(server.key || server.name, usedKeys);
    mcpServers[key] = deepMapStrings(parsed.obj, translateValueForClaude) as Record<string, unknown>;
  }

  return `${JSON.stringify({ mcpServers }, null, 2)}\n`;
}

export interface BuildMcpExportOptions {
  /**
   * When true (default), includes both OpenCode (`opencode.json`) and GitHub Copilot
   * (`.vscode/mcp.json`) local MCP configuration files when compatible servers exist.
   */
  includeBothCopilotAndOpenCode?: boolean;
  openCodeNetworkPolicy?: WorkflowNetworkPolicy;
}

export function getMcpConfigPathsForHarness(
  harness: ExportHarnessPreset,
  includeBothCopilotAndOpenCode = true,
): string[] {
  if (includeBothCopilotAndOpenCode) {
    if (harness === 'claude-code') {
      return ['.mcp.json', 'opencode.json', '.vscode/mcp.json'];
    }
    return ['opencode.json', '.vscode/mcp.json'];
  }
  switch (harness) {
    case 'opencode':
      return ['opencode.json'];
    case 'github-copilot':
      return ['.vscode/mcp.json'];
    case 'claude-code':
      return ['.mcp.json'];
    case 'generic':
    default:
      return ['opencode.json', '.vscode/mcp.json'];
  }
}

export function buildMcpExportFiles(
  servers: McpServerConfig[],
  harness: ExportHarnessPreset,
  options: BuildMcpExportOptions = {},
): ExportFileEntry[] {
  const networkPolicy = parseNetworkPolicy(options.openCodeNetworkPolicy);
  if (servers.length === 0 && !networkPolicy?.enabled) return [];
  const normalized = servers.map(normalizeMcpServer);
  const openCodeCount = normalized.filter((s) => evaluateMcpServer(s).supportsOpenCode).length;
  const githubCount = normalized.filter((s) => evaluateMcpServer(s).supportsGithub).length;

  const includeBoth = options.includeBothCopilotAndOpenCode ?? true;
  const targetPaths = getMcpConfigPathsForHarness(harness, includeBoth);
  const files: ExportFileEntry[] = [];

  for (const path of targetPaths) {
    if (path === 'opencode.json') {
      if (openCodeCount === 0 && !networkPolicy?.enabled) continue;
      const content = generateOpenCodeMcpJson(normalized, networkPolicy);
      files.push({
        path: 'opencode.json',
        content,
        category: 'config',
        sizeBytes: new TextEncoder().encode(content).length,
      });
    } else if (path === '.vscode/mcp.json') {
      if (githubCount === 0) continue;
      const content = generateCopilotMcpJson(normalized);
      files.push({
        path: '.vscode/mcp.json',
        content,
        category: 'config',
        sizeBytes: new TextEncoder().encode(content).length,
      });
    } else if (path === '.mcp.json') {
      if (githubCount === 0) continue;
      const content = generateClaudeMcpJson(normalized);
      files.push({
        path: '.mcp.json',
        content,
        category: 'config',
        sizeBytes: new TextEncoder().encode(content).length,
      });
    }
  }

  return files;
}

function titleCaseFromKey(key: string): string {
  return key
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * Parses OpenCode (`opencode.json`), GitHub Copilot (`.vscode/mcp.json`), or Claude Code
 * (`.mcp.json`) JSON payloads into JSON-first `McpServerConfig[]`, preserving each entry verbatim
 * in `opencodeJson` or `githubJson`.
 */
export function parseMcpConfigJson(rawJson: string): McpServerConfig[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return [];
  }
  if (!isPlainObject(parsed)) {
    return [];
  }

  let format: McpConfigTarget | null = null;
  let serverMap: Record<string, unknown> | null = null;

  // OpenCode: { mcp: { servers: { ... } } } or { mcp: { <key>: { ... } } }
  if (isPlainObject(parsed.mcp)) {
    format = 'opencode';
    const mcpObj = parsed.mcp;
    if (isPlainObject(mcpObj.servers)) {
      serverMap = mcpObj.servers;
    } else {
      serverMap = mcpObj;
    }
  } else if (isPlainObject(parsed.servers)) {
    format = 'github';
    serverMap = parsed.servers;
  } else if (isPlainObject(parsed.mcpServers)) {
    format = 'github';
    serverMap = parsed.mcpServers;
  }

  if (!format || !serverMap) return [];

  const results: McpServerConfig[] = [];
  for (const [key, entry] of Object.entries(serverMap)) {
    if (!isPlainObject(entry)) continue;
    const cleanKey = sanitizeMcpServerKey(key);
    if (!cleanKey) continue;
    const jsonSnippet = prettyJson(entry);
    results.push({
      id: `mcp-import-${cleanKey}`,
      key: cleanKey,
      name: titleCaseFromKey(cleanKey),
      description:
        format === 'opencode'
          ? 'Imported from OpenCode MCP configuration.'
          : 'Imported from GitHub Copilot / Claude MCP configuration.',
      opencodeJson: format === 'opencode' ? jsonSnippet : undefined,
      githubJson: format === 'github' ? jsonSnippet : undefined,
      tags: ['imported', format === 'opencode' ? 'opencode' : 'github'],
    });
  }
  return results;
}

export function isMcpConfigFilename(path: string): boolean {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  return (
    lower === 'opencode.json' ||
    lower.endsWith('/opencode.json') ||
    lower === '.vscode/mcp.json' ||
    lower.endsWith('/.vscode/mcp.json') ||
    lower === 'mcp.json' ||
    lower.endsWith('/mcp.json') ||
    lower === '.mcp.json' ||
    lower.endsWith('/.mcp.json')
  );
}

/**
 * Merges incoming MCP server configs into an existing list by id or key.
 * When merging two partial configs (e.g. OpenCode from `opencode.json` + GitHub from `.vscode/mcp.json`),
 * preserves whichever JSON snippet already exists if the incoming one is empty.
 */
export function mergeMcpServers(
  existing: McpServerConfig[],
  incoming: McpServerConfig[],
): McpServerConfig[] {
  const result: McpServerConfig[] = existing.map((s) => normalizeMcpServer(s));

  for (const rawInc of incoming) {
    const inc = normalizeMcpServer(rawInc);
    const byId = result.findIndex((s) => s.id === inc.id);
    const byKey =
      byId === -1
        ? result.findIndex((s) => s.key.toLowerCase() === inc.key.toLowerCase())
        : -1;
    const matchIdx = byId !== -1 ? byId : byKey;

    if (matchIdx !== -1) {
      const prev = result[matchIdx];
      const mergedTags = Array.from(new Set([...(prev.tags || []), ...(inc.tags || [])]));
      result[matchIdx] = {
        ...prev,
        ...inc,
        id: prev.id,
        opencodeJson: inc.opencodeJson ?? prev.opencodeJson,
        githubJson: inc.githubJson ?? prev.githubJson,
        tags: mergedTags.length > 0 ? mergedTags : undefined,
      };
      continue;
    }
    result.push({ ...inc });
  }

  return result;
}
