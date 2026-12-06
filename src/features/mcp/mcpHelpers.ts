export function prettyJson(obj: Record<string, unknown>): string {
  return JSON.stringify(obj, null, 2);
}

export function sanitizeMcpServerKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function toUpperSnakeCase(input: string): string {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
}

export function normalizeRecord(record?: Record<string, string>): Record<string, string> {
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

export function deepMapStrings(value: unknown, mapper: (v: string) => string): unknown {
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

export function collectAllStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectAllStrings(item, out);
  } else if (isPlainObject(value)) {
    for (const v of Object.values(value)) collectAllStrings(v, out);
  }
  return out;
}

export function mapRecordValues(
  record: Record<string, string>,
  mapper: (v: string) => string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(record)) {
    out[k] = mapper(v);
  }
  return out;
}

export function parseJsonObject(rawJson?: string): {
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
