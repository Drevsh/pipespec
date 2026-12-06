import type {
  ExportFileEntry,
  ExportHarnessPreset,
  McpServerConfig,
  WorkflowHarness,
} from '../types/pipeline';

export type McpConfigTarget = 'opencode' | 'github';

export interface McpJsonValidationResult {
  configured: boolean;
  parseError?: string;
  parsedObject?: Record<string, unknown>;
  warnings: string[];
  /** True when configured, valid JSON object, and zero schema warnings. */
  valid: boolean;
}

export interface McpServerEvaluation {
  opencode: McpJsonValidationResult;
  github: McpJsonValidationResult;
  /** Server has a configured, parseable OpenCode JSON object. */
  supportsOpenCode: boolean;
  /** Server has a configured, parseable GitHub Copilot JSON object. */
  supportsGithub: boolean;
}

export interface McpHarnessCompatibility {
  supported: boolean;
  hasSchemaWarnings: boolean;
  missingTargets: McpConfigTarget[];
  warnings: string[];
}

export interface McpExportCompatibilityIssue {
  server: McpServerConfig;
  severity: 'warning' | 'error';
  kind: 'unsupported-harness' | 'schema-warning';
  missingTargets: McpConfigTarget[];
  messages: string[];
}

export interface McpExportCompatibilityReport {
  checkedCount: number;
  unsupportedCount: number;
  warningCount: number;
  issues: McpExportCompatibilityIssue[];
}

function prettyJson(obj: Record<string, unknown>): string {
  return JSON.stringify(obj, null, 2);
}

export const STARTER_MCP_SERVERS: McpServerConfig[] = [
  {
    id: 'mcp-filesystem',
    key: 'filesystem',
    name: 'Filesystem',
    description: 'Read, search, and edit files inside the local repository workspace.',
    opencodeJson: prettyJson({
      type: 'local',
      command: ['npx', '-y', '@modelcontextprotocol/server-filesystem', '.'],
    }),
    githubJson: prettyJson({
      type: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
    }),
    tags: ['local', 'files'],
  },
  {
    id: 'mcp-github',
    key: 'github',
    name: 'GitHub',
    description: 'Inspect issues, pull requests, branches, and repository metadata via GitHub MCP.',
    opencodeJson: prettyJson({
      type: 'remote',
      url: 'https://api.githubcopilot.com/mcp/',
      oauth: false,
      headers: {
        Authorization: 'Bearer {env:GITHUB_TOKEN}',
      },
    }),
    githubJson: prettyJson({
      type: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      headers: {
        Authorization: 'Bearer ${input:githubToken}',
      },
    }),
    tags: ['git', 'remote'],
  },
  {
    id: 'mcp-context7',
    key: 'context7',
    name: 'Context7 Docs',
    description: 'Fetch up-to-date framework and library documentation directly during implementation.',
    opencodeJson: prettyJson({
      type: 'local',
      command: ['npx', '-y', '@upstash/context7-mcp@latest'],
    }),
    githubJson: prettyJson({
      type: 'stdio',
      command: 'npx',
      args: ['-y', '@upstash/context7-mcp@latest'],
    }),
    tags: ['docs', 'reference'],
  },
  {
    id: 'mcp-playwright',
    key: 'playwright',
    name: 'Playwright Browser',
    description: 'Automate browser inspection, screenshots, and end-to-end UI verification.',
    opencodeJson: prettyJson({
      type: 'local',
      command: ['npx', '-y', '@playwright/mcp@latest'],
    }),
    githubJson: prettyJson({
      type: 'stdio',
      command: 'npx',
      args: ['-y', '@playwright/mcp@latest'],
    }),
    tags: ['browser', 'qa'],
  },
];

export interface McpServerTemplate {
  id: string;
  label: string;
  config: Omit<McpServerConfig, 'id'>;
}

export const MCP_SERVER_TEMPLATES: McpServerTemplate[] = [
  {
    id: 'tpl-filesystem',
    label: 'Filesystem',
    config: {
      key: 'filesystem',
      name: 'Filesystem',
      description: 'Read and write files within the local workspace directory.',
      opencodeJson: prettyJson({
        type: 'local',
        command: ['npx', '-y', '@modelcontextprotocol/server-filesystem', '.'],
      }),
      githubJson: prettyJson({
        type: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
      }),
      tags: ['local', 'files'],
    },
  },
  {
    id: 'tpl-github',
    label: 'GitHub Remote',
    config: {
      key: 'github',
      name: 'GitHub',
      description: 'Query repositories, issues, and pull requests via GitHub MCP.',
      opencodeJson: prettyJson({
        type: 'remote',
        url: 'https://api.githubcopilot.com/mcp/',
        oauth: false,
        headers: {
          Authorization: 'Bearer {env:GITHUB_TOKEN}',
        },
      }),
      githubJson: prettyJson({
        type: 'http',
        url: 'https://api.githubcopilot.com/mcp/',
        headers: {
          Authorization: 'Bearer ${input:githubToken}',
        },
      }),
      tags: ['git', 'remote'],
    },
  },
  {
    id: 'tpl-context7',
    label: 'Context7 Docs',
    config: {
      key: 'context7',
      name: 'Context7 Docs',
      description: 'Fetch up-to-date framework and library documentation.',
      opencodeJson: prettyJson({
        type: 'local',
        command: ['npx', '-y', '@upstash/context7-mcp@latest'],
      }),
      githubJson: prettyJson({
        type: 'stdio',
        command: 'npx',
        args: ['-y', '@upstash/context7-mcp@latest'],
      }),
      tags: ['docs', 'reference'],
    },
  },
  {
    id: 'tpl-playwright',
    label: 'Playwright',
    config: {
      key: 'playwright',
      name: 'Playwright Browser',
      description: 'Run headless browser automation and visual verification.',
      opencodeJson: prettyJson({
        type: 'local',
        command: ['npx', '-y', '@playwright/mcp@latest'],
      }),
      githubJson: prettyJson({
        type: 'stdio',
        command: 'npx',
        args: ['-y', '@playwright/mcp@latest'],
      }),
      tags: ['browser', 'qa'],
    },
  },
  {
    id: 'tpl-postgres',
    label: 'PostgreSQL',
    config: {
      key: 'postgres',
      name: 'PostgreSQL',
      description: 'Inspect schemas and run read-only SQL queries against a database.',
      opencodeJson: prettyJson({
        type: 'local',
        command: ['npx', '-y', '@modelcontextprotocol/server-postgres', '{env:POSTGRES_URL}'],
      }),
      githubJson: prettyJson({
        type: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-postgres', '${input:postgresUrl}'],
      }),
      tags: ['database', 'sql'],
    },
  },
];

export function sanitizeMcpServerKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toUpperSnakeCase(input: string): string {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
}

function normalizeRecord(record?: Record<string, string>): Record<string, string> {
  if (!record) return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(record)) {
    const trimmedKey = k.trim();
    if (!trimmedKey) continue;
    result[trimmedKey] = v;
  }
  return result;
}

/**
 * Translates Copilot-style `${env:FOO}` / `${input:fooToken}` placeholders into
 * OpenCode's `{env:FOO}` interpolation syntax.
 */
export function translateValueForOpenCode(value: string): string {
  return value
    .replace(/\$\{env:([A-Za-z0-9_]+)\}/g, '{env:$1}')
    .replace(/\$\{input:([A-Za-z0-9_-]+)\}/g, (_match, id: string) => {
      const envName = toUpperSnakeCase(id) || 'MCP_SECRET';
      return `{env:${envName}}`;
    });
}

/**
 * Translates OpenCode-style `{env:FOO}` placeholders into VS Code / GitHub Copilot's
 * `${env:FOO}` syntax while preserving `${env:FOO}` and `${input:...}` prompts.
 */
export function translateValueForCopilot(value: string): string {
  return value.replace(/(?<!\$)\{env:([A-Za-z0-9_]+)\}/g, '${env:$1}');
}

/**
 * Translates placeholders into Claude Code `.mcp.json` `${VAR}` syntax.
 */
export function translateValueForClaude(value: string): string {
  return value
    .replace(/\$?\{env:([A-Za-z0-9_]+)\}/g, '${$1}')
    .replace(/\$\{input:([A-Za-z0-9_-]+)\}/g, (_match, id: string) => {
      const envName = toUpperSnakeCase(id) || 'MCP_SECRET';
      return `\${${envName}}`;
    });
}

function deepMapStrings(value: unknown, mapper: (v: string) => string): unknown {
  if (typeof value === 'string') return mapper(value);
  if (Array.isArray(value)) return value.map((item) => deepMapStrings(item, mapper));
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = deepMapStrings(v, mapper);
    }
    return out;
  }
  return value;
}

function collectAllStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectAllStrings(item, out);
  } else if (isPlainObject(value)) {
    for (const v of Object.values(value)) collectAllStrings(v, out);
  }
  return out;
}

function mapRecordValues(
  record: Record<string, string>,
  mapper: (v: string) => string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(record)) {
    out[k] = mapper(v);
  }
  return out;
}

/**
 * Migrates any legacy structured `McpServerConfig` (pre-JSON-first model) so that
 * `opencodeJson` and `githubJson` are populated automatically without data loss.
 */
export function normalizeMcpServer(server: McpServerConfig): McpServerConfig {
  const hasOpenCode = typeof server.opencodeJson === 'string';
  const hasGithub = typeof server.githubJson === 'string';
  const hasLegacyFields =
    server.transport !== undefined ||
    server.command !== undefined ||
    server.url !== undefined ||
    (Array.isArray(server.args) && server.args.length > 0);

  if (hasOpenCode || hasGithub || !hasLegacyFields) {
    return {
      ...server,
      opencodeJson: server.opencodeJson?.trim() ? server.opencodeJson : undefined,
      githubJson: server.githubJson?.trim() ? server.githubJson : undefined,
      tags: server.tags ? [...server.tags] : undefined,
    };
  }

  // Legacy migration from transport/command/args/url/headers
  const transport = server.transport || (server.url ? 'http' : 'stdio');
  let opencodeObj: Record<string, unknown>;
  let githubObj: Record<string, unknown>;

  if (transport === 'http') {
    const rawUrl = (server.url || '').trim();
    opencodeObj = {
      type: 'remote',
      url: translateValueForOpenCode(rawUrl),
    };
    if (server.oauth === false) opencodeObj.oauth = false;
    const ocHeaders = mapRecordValues(normalizeRecord(server.headers), translateValueForOpenCode);
    if (Object.keys(ocHeaders).length > 0) opencodeObj.headers = ocHeaders;
    if (server.disabled) opencodeObj.disabled = true;

    githubObj = {
      type: 'http',
      url: translateValueForCopilot(rawUrl),
    };
    const ghHeaders = mapRecordValues(normalizeRecord(server.headers), translateValueForCopilot);
    if (Object.keys(ghHeaders).length > 0) githubObj.headers = ghHeaders;
  } else {
    const cmd = (server.command || '').trim();
    const rawArgs = (server.args || []).filter((a) => a.length > 0);
    const ocArgs = rawArgs.map((a) => translateValueForOpenCode(a));
    opencodeObj = {
      type: 'local',
      command: cmd ? [cmd, ...ocArgs] : ocArgs,
    };
    const ocEnv = mapRecordValues(normalizeRecord(server.env), translateValueForOpenCode);
    if (Object.keys(ocEnv).length > 0) opencodeObj.environment = ocEnv;
    if (server.disabled) opencodeObj.disabled = true;

    const ghArgs = rawArgs.map((a) => translateValueForCopilot(a));
    githubObj = {
      type: 'stdio',
      command: cmd,
    };
    if (ghArgs.length > 0) githubObj.args = ghArgs;
    const ghEnv = mapRecordValues(normalizeRecord(server.env), translateValueForCopilot);
    if (Object.keys(ghEnv).length > 0) githubObj.env = ghEnv;
  }

  return {
    id: server.id,
    key: server.key,
    name: server.name,
    description: server.description,
    opencodeJson: prettyJson(opencodeObj),
    githubJson: server.disabled ? undefined : prettyJson(githubObj),
    tags: server.tags ? [...server.tags] : undefined,
  };
}

function parseJsonObject(rawJson?: string): {
  configured: boolean;
  parseError?: string;
  obj?: Record<string, unknown>;
} {
  const trimmed = (rawJson || '').trim();
  if (!trimmed) {
    return { configured: false };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid JSON syntax';
    return { configured: true, parseError: `Invalid JSON: ${message}` };
  }
  if (!isPlainObject(parsed)) {
    return {
      configured: true,
      parseError: 'MCP server definition must be a JSON object ({ ... }).',
    };
  }
  return { configured: true, obj: parsed };
}

/**
 * Validates a single OpenCode MCP server JSON object (inserted under `mcp.servers.<key>` in `opencode.json`).
 */
export function validateOpenCodeMcpJson(rawJson?: string): McpJsonValidationResult {
  const parsed = parseJsonObject(rawJson);
  if (!parsed.configured) {
    return { configured: false, warnings: [], valid: false };
  }
  if (parsed.parseError || !parsed.obj) {
    return {
      configured: true,
      parseError: parsed.parseError,
      warnings: [parsed.parseError || 'Invalid JSON object.'],
      valid: false,
    };
  }

  const obj = parsed.obj;
  const warnings: string[] = [];

  const type = obj.type;
  if (type === undefined) {
    warnings.push('Missing required "type" field. OpenCode expects "local" or "remote".');
  } else if (type !== 'local' && type !== 'remote') {
    if (type === 'stdio' || type === 'http' || type === 'sse') {
      warnings.push(
        `OpenCode uses "type": "${type === 'stdio' ? 'local' : 'remote'}" instead of GitHub Copilot's "${type}".`,
      );
    } else {
      warnings.push(`Unsupported "type": ${JSON.stringify(type)}. OpenCode expects "local" or "remote".`);
    }
  }

  const treatAsRemote =
    type === 'remote' || type === 'http' || type === 'sse' || (type === undefined && typeof obj.url === 'string');

  if (treatAsRemote) {
    if (typeof obj.url !== 'string' || !obj.url.trim()) {
      warnings.push('Remote OpenCode MCP servers require a non-empty "url" string.');
    } else if (!/^https?:\/\/.+/i.test(obj.url.trim())) {
      warnings.push('Remote "url" should start with http:// or https://.');
    }
    if (obj.headers !== undefined) {
      if (!isPlainObject(obj.headers)) {
        warnings.push('"headers" must be an object mapping header names to strings.');
      } else {
        for (const [hk, hv] of Object.entries(obj.headers)) {
          if (typeof hv !== 'string') {
            warnings.push(`Header "${hk}" value should be a string.`);
          }
        }
      }
    }
    if (
      obj.oauth !== undefined &&
      typeof obj.oauth !== 'boolean' &&
      !isPlainObject(obj.oauth)
    ) {
      warnings.push('"oauth" must be false, true, or an OAuth configuration object.');
    }
  } else {
    if (obj.command === undefined) {
      warnings.push('Local OpenCode MCP servers require a "command" array (e.g. ["npx", "-y", "..."]).');
    } else if (typeof obj.command === 'string') {
      warnings.push(
        'OpenCode expects "command" as a string array (e.g. ["npx", "-y", "..."]), not a single string.',
      );
    } else if (
      !Array.isArray(obj.command) ||
      obj.command.length === 0 ||
      obj.command.some((part) => typeof part !== 'string' || !part.trim())
    ) {
      warnings.push('"command" must be a non-empty array of non-empty strings.');
    }

    if (obj.args !== undefined) {
      warnings.push(
        'OpenCode does not use a separate "args" field — include arguments directly inside the "command" array.',
      );
    }

    if (obj.env !== undefined && obj.environment === undefined) {
      warnings.push('OpenCode uses "environment" instead of "env" for environment variables.');
    }

    if (obj.environment !== undefined) {
      if (!isPlainObject(obj.environment)) {
        warnings.push('"environment" must be an object mapping variable names to string values.');
      } else {
        for (const [ek, ev] of Object.entries(obj.environment)) {
          if (typeof ev !== 'string') {
            warnings.push(`Environment variable "${ek}" should be a string.`);
          }
        }
      }
    }
  }

  if (obj.enabled !== undefined && typeof obj.enabled !== 'boolean') {
    warnings.push('"enabled" must be a boolean.');
  }
  if (obj.disabled !== undefined && typeof obj.disabled !== 'boolean') {
    warnings.push('"disabled" must be a boolean.');
  }
  if (
    obj.timeout !== undefined &&
    (typeof obj.timeout !== 'number' || !Number.isFinite(obj.timeout) || obj.timeout <= 0)
  ) {
    warnings.push('"timeout" must be a positive number (milliseconds).');
  }

  // Warn if VS Code / Copilot interpolation syntax appears in OpenCode JSON
  const allStrings = collectAllStrings(obj);
  if (allStrings.some((s) => /\$\{(?:input|env):[^}]+\}/.test(s))) {
    warnings.push(
      'Detected VS Code syntax (${input:...} or ${env:...}). OpenCode uses {env:VAR_NAME} for environment interpolation.',
    );
  }

  return {
    configured: true,
    parsedObject: obj,
    warnings,
    valid: warnings.length === 0,
  };
}

/**
 * Validates a single GitHub Copilot / VS Code MCP server JSON object (inserted under `servers.<key>` in `.vscode/mcp.json`).
 */
export function validateGithubMcpJson(rawJson?: string): McpJsonValidationResult {
  const parsed = parseJsonObject(rawJson);
  if (!parsed.configured) {
    return { configured: false, warnings: [], valid: false };
  }
  if (parsed.parseError || !parsed.obj) {
    return {
      configured: true,
      parseError: parsed.parseError,
      warnings: [parsed.parseError || 'Invalid JSON object.'],
      valid: false,
    };
  }

  const obj = parsed.obj;
  const warnings: string[] = [];

  const type = obj.type;
  if (type !== undefined && type !== 'stdio' && type !== 'http' && type !== 'sse') {
    if (type === 'local' || type === 'remote') {
      warnings.push(
        `GitHub Copilot (.vscode/mcp.json) uses "type": "${type === 'local' ? 'stdio' : 'http'}" instead of OpenCode's "${type}".`,
      );
    } else {
      warnings.push(
        `Unsupported "type": ${JSON.stringify(type)}. GitHub Copilot expects "stdio", "http", or "sse".`,
      );
    }
  }

  const isRemote =
    type === 'http' ||
    type === 'sse' ||
    type === 'remote' ||
    (type === undefined && obj.url !== undefined && obj.command === undefined);
  const isStdio =
    type === 'stdio' ||
    type === 'local' ||
    (type === undefined && obj.command !== undefined);

  if (!isRemote && !isStdio) {
    warnings.push(
      'GitHub Copilot MCP servers require either "command" (for stdio) or "url" (for http/sse).',
    );
  } else if (isRemote) {
    if (typeof obj.url !== 'string' || !obj.url.trim()) {
      warnings.push('Remote GitHub Copilot MCP servers require a non-empty "url" string.');
    } else if (!/^https?:\/\/.+/i.test(obj.url.trim())) {
      warnings.push('Remote "url" should start with http:// or https://.');
    }
    if (obj.headers !== undefined) {
      if (!isPlainObject(obj.headers)) {
        warnings.push('"headers" must be an object mapping header names to strings.');
      } else {
        for (const [hk, hv] of Object.entries(obj.headers)) {
          if (typeof hv !== 'string') {
            warnings.push(`Header "${hk}" value should be a string.`);
          }
        }
      }
    }
  } else {
    if (Array.isArray(obj.command)) {
      warnings.push(
        'GitHub Copilot expects "command" as a string (e.g. "npx") with a separate "args" string array, not an array.',
      );
    } else if (typeof obj.command !== 'string' || !obj.command.trim()) {
      warnings.push('Local stdio MCP servers require a non-empty "command" string.');
    }

    if (obj.args !== undefined) {
      if (!Array.isArray(obj.args) || obj.args.some((a) => typeof a !== 'string')) {
        warnings.push('"args" must be an array of strings.');
      }
    }

    if (obj.environment !== undefined && obj.env === undefined) {
      warnings.push('GitHub Copilot uses "env" instead of OpenCode\'s "environment".');
    }

    if (obj.env !== undefined) {
      if (!isPlainObject(obj.env)) {
        warnings.push('"env" must be an object mapping variable names to values.');
      } else {
        for (const [ek, ev] of Object.entries(obj.env)) {
          if (
            ev !== null &&
            typeof ev !== 'string' &&
            typeof ev !== 'number' &&
            typeof ev !== 'boolean'
          ) {
            warnings.push(`Environment variable "${ek}" must be a string, number, boolean, or null.`);
          }
        }
      }
    }

    if (obj.envFile !== undefined && typeof obj.envFile !== 'string') {
      warnings.push('"envFile" must be a path string (e.g. "${workspaceFolder}/.env").');
    }
    if (obj.cwd !== undefined && typeof obj.cwd !== 'string') {
      warnings.push('"cwd" must be a directory path string.');
    }
  }

  if (obj.oauth !== undefined) {
    warnings.push('"oauth" is an OpenCode-specific field and is not part of .vscode/mcp.json.');
  }

  const allStrings = collectAllStrings(obj);
  if (allStrings.some((s) => /(?<!\$)\{env:[A-Za-z0-9_]+\}/.test(s))) {
    warnings.push(
      'Detected OpenCode syntax ({env:VAR}). GitHub Copilot uses ${env:VAR} or ${input:varName}.',
    );
  }

  return {
    configured: true,
    parsedObject: obj,
    warnings,
    valid: warnings.length === 0,
  };
}

export function evaluateMcpServer(server: McpServerConfig): McpServerEvaluation {
  const normalized = normalizeMcpServer(server);
  const opencode = validateOpenCodeMcpJson(normalized.opencodeJson);
  const github = validateGithubMcpJson(normalized.githubJson);
  return {
    opencode,
    github,
    supportsOpenCode: opencode.configured && !opencode.parseError,
    supportsGithub: github.configured && !github.parseError,
  };
}

/**
 * Checks whether an MCP server supports a given workflow or export harness.
 */
export function checkMcpServerHarnessCompatibility(
  server: McpServerConfig,
  harness: WorkflowHarness | ExportHarnessPreset,
): McpHarnessCompatibility {
  const evalResult = evaluateMcpServer(server);

  if (harness === 'opencode') {
    const supported = evalResult.supportsOpenCode;
    return {
      supported,
      hasSchemaWarnings: supported && evalResult.opencode.warnings.length > 0,
      missingTargets: supported ? [] : ['opencode'],
      warnings: supported
        ? evalResult.opencode.warnings
        : [
            evalResult.opencode.parseError ||
              `"${server.name}" has no OpenCode (opencode.json) configuration.`,
          ],
    };
  }

  if (
    harness === 'github-claude' ||
    harness === 'github-copilot' ||
    harness === 'claude-code'
  ) {
    const supported = evalResult.supportsGithub;
    return {
      supported,
      hasSchemaWarnings: supported && evalResult.github.warnings.length > 0,
      missingTargets: supported ? [] : ['github'],
      warnings: supported
        ? evalResult.github.warnings
        : [
            evalResult.github.parseError ||
              `"${server.name}" has no GitHub Copilot (.vscode/mcp.json) configuration.`,
          ],
    };
  }

  // Generic preset: compatible if at least one config exists, warn if either is missing
  const missingTargets: McpConfigTarget[] = [];
  if (!evalResult.supportsOpenCode) missingTargets.push('opencode');
  if (!evalResult.supportsGithub) missingTargets.push('github');
  const supported = evalResult.supportsOpenCode || evalResult.supportsGithub;
  const warnings = [...evalResult.opencode.warnings, ...evalResult.github.warnings];
  return {
    supported,
    hasSchemaWarnings: warnings.length > 0,
    missingTargets,
    warnings,
  };
}

/**
 * Evaluates all MCP servers slated for export against the chosen export harness
 * and dual-export setting, surfacing unsupported servers and schema warnings.
 */
export function evaluateMcpExportCompatibility(
  servers: McpServerConfig[],
  harness: ExportHarnessPreset,
  includeBothCopilotAndOpenCode = true,
): McpExportCompatibilityReport {
  const issues: McpExportCompatibilityIssue[] = [];
  let unsupportedCount = 0;
  let warningCount = 0;

  for (const server of servers) {
    const evalResult = evaluateMcpServer(server);
    const primaryCheck = checkMcpServerHarnessCompatibility(server, harness);

    if (!primaryCheck.supported) {
      unsupportedCount += 1;
      const targetName =
        harness === 'opencode'
          ? 'OpenCode (opencode.json)'
          : harness === 'github-copilot'
            ? 'GitHub Copilot (.vscode/mcp.json)'
            : harness === 'claude-code'
              ? 'Claude Code (.mcp.json / GitHub config)'
              : 'any harness';
      issues.push({
        server,
        severity: 'error',
        kind: 'unsupported-harness',
        missingTargets: primaryCheck.missingTargets,
        messages: [
          `"${server.name}" (${server.key}) has no configuration for ${targetName} and will be omitted from this export.`,
        ],
      });
      continue;
    }

    const messages: string[] = [];
    const missingTargets: McpConfigTarget[] = [];

    if (includeBothCopilotAndOpenCode) {
      if (!evalResult.supportsOpenCode) {
        missingTargets.push('opencode');
        messages.push(`Missing OpenCode (opencode.json) definition — omitted from opencode.json.`);
      }
      if (!evalResult.supportsGithub) {
        missingTargets.push('github');
        messages.push(`Missing GitHub Copilot (.vscode/mcp.json) definition — omitted from .vscode/mcp.json.`);
      }
    }

    if (evalResult.supportsOpenCode && (includeBothCopilotAndOpenCode || harness === 'opencode' || harness === 'generic')) {
      for (const w of evalResult.opencode.warnings) {
        messages.push(`OpenCode: ${w}`);
      }
    }
    if (evalResult.supportsGithub && (includeBothCopilotAndOpenCode || harness === 'github-copilot' || harness === 'claude-code' || harness === 'generic')) {
      for (const w of evalResult.github.warnings) {
        messages.push(`GitHub Copilot: ${w}`);
      }
    }

    if (messages.length > 0) {
      warningCount += 1;
      issues.push({
        server,
        severity: 'warning',
        kind: missingTargets.length > 0 ? 'unsupported-harness' : 'schema-warning',
        missingTargets,
        messages,
      });
    }
  }

  return {
    checkedCount: servers.length,
    unsupportedCount,
    warningCount,
    issues,
  };
}

/**
 * Validates whether an MCP server form draft is ready to save.
 * Blocks save only on missing name/key, duplicate key, completely empty configs, or syntax-broken JSON.
 * Schema warnings are allowed so power users can keep custom/experimental fields without rigidity.
 */
export function validateMcpServer(
  server: McpServerConfig,
  existingKeys: string[] = [],
): string[] {
  const errors: string[] = [];
  const key = sanitizeMcpServerKey(server.key || '');
  if (!server.name.trim()) {
    errors.push('Server name is required.');
  }
  if (!key) {
    errors.push('Server key must contain letters or numbers (e.g. "github" or "filesystem").');
  } else if (existingKeys.some((k) => k.toLowerCase() === key.toLowerCase())) {
    errors.push(`Server key "${key}" is already used by another MCP server.`);
  }

  const evalResult = evaluateMcpServer(server);
  if (!evalResult.opencode.configured && !evalResult.github.configured) {
    errors.push('Add a JSON configuration for at least OpenCode or GitHub Copilot.');
  }
  if (evalResult.opencode.parseError) {
    errors.push(`OpenCode tab: ${evalResult.opencode.parseError}`);
  }
  if (evalResult.github.parseError) {
    errors.push(`GitHub Copilot tab: ${evalResult.github.parseError}`);
  }

  return errors;
}

export function formatMcpJsonString(rawJson: string): { formatted?: string; error?: string } {
  const trimmed = rawJson.trim();
  if (!trimmed) return { formatted: '' };
  try {
    const parsed = JSON.parse(trimmed);
    return { formatted: JSON.stringify(parsed, null, 2) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Invalid JSON' };
  }
}

/**
 * Best-effort convenience converter: OpenCode entry JSON -> GitHub Copilot entry JSON.
 */
export function convertOpenCodeJsonToGithubJson(rawJson: string): string | null {
  const parsed = parseJsonObject(rawJson);
  if (!parsed.obj) return null;
  const obj = parsed.obj;
  const rawType = typeof obj.type === 'string' ? obj.type.toLowerCase() : '';
  const isRemote = rawType === 'remote' || rawType === 'http' || rawType === 'sse' || Boolean(obj.url);

  if (isRemote) {
    const out: Record<string, unknown> = {
      type: rawType === 'sse' ? 'sse' : 'http',
      url: translateValueForCopilot(typeof obj.url === 'string' ? obj.url : ''),
    };
    if (isPlainObject(obj.headers)) {
      out.headers = deepMapStrings(obj.headers, translateValueForCopilot);
    }
    return prettyJson(out);
  }

  const out: Record<string, unknown> = { type: 'stdio' };
  if (Array.isArray(obj.command) && obj.command.length > 0) {
    const parts = obj.command.map((p) => translateValueForCopilot(String(p)));
    out.command = parts[0];
    if (parts.length > 1) out.args = parts.slice(1);
  } else if (typeof obj.command === 'string') {
    out.command = translateValueForCopilot(obj.command);
    if (Array.isArray(obj.args)) {
      out.args = obj.args.map((a) => translateValueForCopilot(String(a)));
    }
  }
  const envSrc = obj.environment ?? obj.env;
  if (isPlainObject(envSrc)) {
    out.env = deepMapStrings(envSrc, translateValueForCopilot);
  }
  return prettyJson(out);
}

/**
 * Best-effort convenience converter: GitHub Copilot entry JSON -> OpenCode entry JSON.
 */
export function convertGithubJsonToOpenCodeJson(rawJson: string): string | null {
  const parsed = parseJsonObject(rawJson);
  if (!parsed.obj) return null;
  const obj = parsed.obj;
  const rawType = typeof obj.type === 'string' ? obj.type.toLowerCase() : '';
  const isRemote = rawType === 'http' || rawType === 'sse' || rawType === 'remote' || Boolean(obj.url);

  if (isRemote) {
    const out: Record<string, unknown> = {
      type: 'remote',
      url: translateValueForOpenCode(typeof obj.url === 'string' ? obj.url : ''),
    };
    if (isPlainObject(obj.headers)) {
      out.oauth = false;
      out.headers = deepMapStrings(obj.headers, translateValueForOpenCode);
    }
    return prettyJson(out);
  }

  const cmdParts: string[] = [];
  if (typeof obj.command === 'string' && obj.command.trim()) {
    cmdParts.push(translateValueForOpenCode(obj.command.trim()));
  } else if (Array.isArray(obj.command)) {
    cmdParts.push(...obj.command.map((p) => translateValueForOpenCode(String(p))));
  }
  if (Array.isArray(obj.args)) {
    cmdParts.push(...obj.args.map((a) => translateValueForOpenCode(String(a))));
  }
  const out: Record<string, unknown> = {
    type: 'local',
    command: cmdParts,
  };
  const envSrc = obj.env ?? obj.environment;
  if (isPlainObject(envSrc)) {
    out.environment = deepMapStrings(envSrc, translateValueForOpenCode);
  }
  return prettyJson(out);
}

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
export function generateOpenCodeMcpJson(servers: McpServerConfig[]): string {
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
  if (servers.length === 0) return [];
  const normalized = servers.map(normalizeMcpServer);
  const openCodeCount = normalized.filter((s) => evaluateMcpServer(s).supportsOpenCode).length;
  const githubCount = normalized.filter((s) => evaluateMcpServer(s).supportsGithub).length;

  const includeBoth = options.includeBothCopilotAndOpenCode ?? true;
  const targetPaths = getMcpConfigPathsForHarness(harness, includeBoth);
  const files: ExportFileEntry[] = [];

  for (const path of targetPaths) {
    if (path === 'opencode.json') {
      if (openCodeCount === 0) continue;
      const content = generateOpenCodeMcpJson(normalized);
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

export function summarizeMcpServerTarget(server: McpServerConfig): string {
  const normalized = normalizeMcpServer(server);
  const candidates = [normalized.opencodeJson, normalized.githubJson];
  for (const raw of candidates) {
    const parsed = parseJsonObject(raw);
    if (!parsed.obj) continue;
    const obj = parsed.obj;
    if (typeof obj.url === 'string' && obj.url.trim()) {
      return obj.url.trim();
    }
    if (Array.isArray(obj.command) && obj.command.length > 0) {
      return obj.command.map((p) => String(p)).join(' ');
    }
    if (typeof obj.command === 'string' && obj.command.trim()) {
      const args = Array.isArray(obj.args) ? obj.args.map((a) => String(a)) : [];
      return [obj.command.trim(), ...args].join(' ');
    }
  }
  return 'Custom JSON config';
}
