import type { McpServerConfig } from '../../types/pipeline.ts';
import {
  collectAllStrings,
  deepMapStrings,
  isPlainObject,
  mapRecordValues,
  normalizeRecord,
  parseJsonObject,
  prettyJson,
  sanitizeMcpServerKey,
  translateValueForCopilot,
  translateValueForOpenCode,
} from './mcpHelpers.ts';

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
