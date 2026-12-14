import type { DefinitionKind, MarkdownDefinition } from '../types/pipeline.ts';

export function slugify(value: string): string {
  const cleaned = value
    .toLowerCase()
    .trim()
    .replace(/\.mdx?$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'untitled';
}

export function normalizeFilename(nameOrFilename: string): string {
  const base = nameOrFilename.split(/[\\/]/).pop() || nameOrFilename;
  const slug = slugify(base);
  return `${slug}.md`;
}

export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '');
}

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const clean = normalizeTag(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

export function getExportFolder(kind: DefinitionKind): string {
  switch (kind) {
    case 'station':
      return 'stations';
    case 'agent':
      return 'agents';
    case 'skill':
      return 'skills';
    case 'workflow':
      return 'workflows';
  }
}

export type FrontmatterValue =
  | string
  | string[]
  | Record<string, string | boolean | number | string[]>;

export interface ParsedFrontmatter {
  hasFrontmatter: boolean;
  unclosedFrontmatter: boolean;
  rawYaml: string;
  rawKeys: string[];
  meta: Record<string, FrontmatterValue>;
  body: string;
}

function stripQuotes(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function parseScalarOrTyped(raw: string): string | boolean | number {
  const unquoted = stripQuotes(raw.trim());
  const wasQuoted =
    (raw.trim().startsWith('"') && raw.trim().endsWith('"')) ||
    (raw.trim().startsWith("'") && raw.trim().endsWith("'"));
  if (!wasQuoted) {
    if (unquoted === 'true') return true;
    if (unquoted === 'false') return false;
    if (/^-?\d+(?:\.\d+)?$/.test(unquoted)) {
      return Number(unquoted);
    }
  }
  return unquoted;
}

export function parseFrontmatter(markdown: string): ParsedFrontmatter {
  const normalized = markdown.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n') && normalized !== '---') {
    return {
      hasFrontmatter: false,
      unclosedFrontmatter: false,
      rawYaml: '',
      rawKeys: [],
      meta: {},
      body: normalized,
    };
  }

  const closingMatch = normalized.slice(4).match(/(?:^|\n)---(?:\n|$)/);
  if (!closingMatch || closingMatch.index === undefined) {
    return {
      hasFrontmatter: false,
      unclosedFrontmatter: true,
      rawYaml: normalized.slice(4),
      rawKeys: [],
      meta: {},
      body: normalized,
    };
  }

  const endOffset = closingMatch.index + (closingMatch[0].startsWith('\n') ? 1 : 0);
  const rawYaml = normalized.slice(4, 4 + endOffset);
  const afterClosing = normalized.slice(4 + closingMatch.index + closingMatch[0].length).replace(/^\n+/, '');

  const meta: Record<string, FrontmatterValue> = {};
  const rawKeys: string[] = [];

  let currentBlockKey: string | null = null;
  let currentBlockMode: 'unknown' | 'array' | 'object' | 'multiline' = 'unknown';

  for (const rawLine of rawYaml.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const indent = rawLine.length - rawLine.trimStart().length;

    // Nested lines belonging to an active top-level key
    if (indent > 0 && currentBlockKey) {
      if (currentBlockMode === 'multiline') {
        const prev = typeof meta[currentBlockKey] === 'string' ? (meta[currentBlockKey] as string) : '';
        meta[currentBlockKey] = prev ? `${prev} ${trimmed}` : trimmed;
        continue;
      }

      if (trimmed.startsWith('- ')) {
        currentBlockMode = 'array';
        const item = stripQuotes(trimmed.slice(2).trim());
        const existing = meta[currentBlockKey];
        if (Array.isArray(existing)) {
          existing.push(item);
        } else {
          meta[currentBlockKey] = [item];
        }
        continue;
      }

      const nestedColon = trimmed.indexOf(':');
      if (nestedColon !== -1 && currentBlockMode !== 'array') {
        currentBlockMode = 'object';
        const subKey = trimmed.slice(0, nestedColon).trim();
        const subRaw = trimmed.slice(nestedColon + 1).trim();
        const existing = meta[currentBlockKey];
        const mapObj: Record<string, string | boolean | number | string[]> =
          existing && typeof existing === 'object' && !Array.isArray(existing)
            ? existing
            : {};
        if (subRaw.startsWith('[') && subRaw.endsWith(']')) {
          const inner = subRaw.slice(1, -1).trim();
          mapObj[subKey] = inner
            ? inner.split(',').map((entry) => stripQuotes(entry.trim())).filter(Boolean)
            : [];
        } else {
          mapObj[subKey] = parseScalarOrTyped(subRaw);
        }
        meta[currentBlockKey] = mapObj;
        continue;
      }

      if (currentBlockMode === 'array' && Array.isArray(meta[currentBlockKey])) {
        const arr = meta[currentBlockKey] as string[];
        if (arr.length > 0) {
          arr[arr.length - 1] = `${arr[arr.length - 1]} ${trimmed}`;
        }
      }
      continue;
    }

    // Top-level list item without indent right after a key
    if (indent === 0 && currentBlockKey && trimmed.startsWith('- ')) {
      currentBlockMode = 'array';
      const item = stripQuotes(trimmed.slice(2).trim());
      const existing = meta[currentBlockKey];
      if (Array.isArray(existing)) {
        existing.push(item);
      } else {
        meta[currentBlockKey] = [item];
      }
      continue;
    }

    currentBlockKey = null;
    currentBlockMode = 'unknown';

    const colonIdx = rawLine.indexOf(':');
    if (colonIdx === -1) {
      continue;
    }

    const originalKey = rawLine.slice(0, colonIdx).trim();
    const key = originalKey.toLowerCase();
    const rawValue = rawLine.slice(colonIdx + 1).trim();

    if (!rawKeys.includes(originalKey)) {
      rawKeys.push(originalKey);
    }

    if (!rawValue) {
      meta[key] = [];
      currentBlockKey = key;
      currentBlockMode = 'unknown';
      continue;
    }

    if (rawValue === '>' || rawValue === '|-' || rawValue === '|') {
      meta[key] = '';
      currentBlockKey = key;
      currentBlockMode = 'multiline';
      continue;
    }

    if (rawValue.startsWith('[') && rawValue.endsWith(']')) {
      const inner = rawValue.slice(1, -1).trim();
      meta[key] = inner
        ? inner.split(',').map((entry) => stripQuotes(entry.trim())).filter(Boolean)
        : [];
      continue;
    }

    if (rawValue.startsWith('{') && rawValue.endsWith('}')) {
      const inner = rawValue.slice(1, -1).trim();
      const mapObj: Record<string, string | boolean | number | string[]> = {};
      if (inner) {
        for (const pair of inner.split(',')) {
          const pColon = pair.indexOf(':');
          if (pColon !== -1) {
            const k = stripQuotes(pair.slice(0, pColon).trim());
            const v = pair.slice(pColon + 1).trim();
            if (k) {
              mapObj[k] = parseScalarOrTyped(v);
            }
          }
        }
      }
      meta[key] = mapObj;
      continue;
    }

    meta[key] = stripQuotes(rawValue);
  }

  return {
    hasFrontmatter: true,
    unclosedFrontmatter: false,
    rawYaml,
    rawKeys,
    meta,
    body: afterClosing,
  };
}

function getStringMeta(meta: Record<string, FrontmatterValue>, keys: string[]): string | undefined {
  for (const key of keys) {
    const val = meta[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return undefined;
}

function getArrayMeta(meta: Record<string, FrontmatterValue>, keys: string[]): string[] | undefined {
  for (const key of keys) {
    const val = meta[key];
    if (Array.isArray(val) && val.length > 0) {
      return val;
    }
    if (typeof val === 'string' && val.trim()) {
      return val
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }
  return undefined;
}

export function extractTagsFromMeta(meta: Record<string, FrontmatterValue>): string[] {
  const direct = getArrayMeta(meta, ['tags', 'tag']) || [];
  let nested: string[] = [];
  const metadataObj = meta.metadata;
  if (metadataObj && typeof metadataObj === 'object' && !Array.isArray(metadataObj)) {
    const metaTags = metadataObj.tags;
    if (Array.isArray(metaTags)) {
      nested = metaTags;
    } else if (typeof metaTags === 'string') {
      nested = metaTags.split(',').map((t) => t.trim()).filter(Boolean);
    }
  }
  return normalizeTags([...direct, ...nested]);
}

export function upsertFrontmatterTags(markdown: string, tags: string[]): string {
  const cleanTags = normalizeTags(tags);
  const normalized = markdown.replace(/\r\n/g, '\n');
  const parsed = parseFrontmatter(normalized);

  const tagLine = cleanTags.length > 0 ? `tags: [${cleanTags.join(', ')}]` : null;

  if (!parsed.hasFrontmatter) {
    if (!tagLine) return normalized;
    return `---\n${tagLine}\n---\n\n${normalized.trimStart()}`;
  }

  const lines = parsed.rawYaml.replace(/\n+$/, '').split('\n');
  const outputLines: string[] = [];
  let replaced = false;
  let skippingTagArray = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    const indent = line.length - line.trimStart().length;

    if (skippingTagArray) {
      if ((indent > 0 && trimmed) || trimmed.startsWith('- ')) {
        continue;
      }
      skippingTagArray = false;
    }

    if (indent === 0 && /^tags?\s*:/i.test(trimmed)) {
      replaced = true;
      const afterColon = trimmed.slice(trimmed.indexOf(':') + 1).trim();
      if (!afterColon) {
        skippingTagArray = true;
      }
      if (tagLine) {
        outputLines.push(tagLine);
      }
      continue;
    }

    outputLines.push(line);
  }

  if (!replaced && tagLine) {
    outputLines.push(tagLine);
  }

  const nextYaml = outputLines.join('\n').replace(/\n+$/, '');
  const bodyPart = parsed.body.trim() ? `\n\n${parsed.body.trimStart()}` : '\n';
  return `---\n${nextYaml}\n---${bodyPart}`;
}

export function inferDefinitionKind(
  filename: string,
  meta: Record<string, FrontmatterValue>,
  body: string,
  fallbackKind?: DefinitionKind,
): DefinitionKind {
  const declared = getStringMeta(meta, ['type', 'kind', 'category', 'role'])?.toLowerCase();
  if (declared) {
    if (declared.includes('station') || declared.includes('stage') || declared.includes('step') || declared.includes('node')) {
      return 'station';
    }
    if (declared.includes('agent') || declared.includes('persona') || declared.includes('worker')) {
      return 'agent';
    }
    if (declared.includes('skill') || declared.includes('tool') || declared.includes('capability')) {
      return 'skill';
    }
    if (declared.includes('workflow') || declared.includes('pipeline')) {
      return 'workflow';
    }
  }

  const lowerFile = filename.toLowerCase();
  if (lowerFile.includes('workflow') || lowerFile.includes('pipeline')) {
    return 'workflow';
  }
  if (lowerFile.includes('agent') || lowerFile.includes('persona')) {
    return 'agent';
  }
  if (lowerFile.includes('skill') || lowerFile.includes('tool')) {
    return 'skill';
  }
  if (lowerFile.includes('station') || lowerFile.includes('stage')) {
    return 'station';
  }

  if (fallbackKind) {
    return fallbackKind;
  }

  const firstLines = body.slice(0, 400).toLowerCase();
  if (/\bagent\b|\bpersona\b|\bsystem prompt\b/.test(firstLines)) {
    return 'agent';
  }
  if (/\bskill\b|\bprocedure\b|\bchecklist\b/.test(firstLines)) {
    return 'skill';
  }
  if (/\bworkflow\b|\bpipeline\b/.test(firstLines)) {
    return 'workflow';
  }

  return 'station';
}

function extractFirstHeading(body: string): string | undefined {
  for (const line of body.split('\n')) {
    const match = line.match(/^#\s+(.+)$/);
    if (match) {
      return match[1].trim();
    }
  }
  return undefined;
}

function extractSummary(body: string): string {
  const lines = body.split('\n');
  const paragraphLines: string[] = [];
  let inCodeBlock = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) {
      continue;
    }
    if (!line) {
      if (paragraphLines.length > 0) {
        break;
      }
      continue;
    }
    if (line.startsWith('#') || line.startsWith('- ') || line.startsWith('* ') || line.startsWith('>')) {
      if (paragraphLines.length > 0) {
        break;
      }
      continue;
    }
    paragraphLines.push(line);
  }

  const combined = paragraphLines.join(' ').trim();
  if (!combined) {
    return 'Markdown definition ready for agent execution.';
  }
  return combined.length > 180 ? `${combined.slice(0, 177).trimEnd()}...` : combined;
}

function humanizeFilename(filename: string): string {
  const base = (filename.split(/[\\/]/).pop() || filename).replace(/\.mdx?$/i, '');
  return base
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim() || 'Untitled Definition';
}

export function parseMarkdownDefinition(
  filename: string,
  content: string,
  fallbackKind?: DefinitionKind,
  id?: string,
  forcedKind?: DefinitionKind,
): MarkdownDefinition {
  const { meta, body } = parseFrontmatter(content);
  const kind = forcedKind || inferDefinitionKind(filename, meta, body, fallbackKind);
  const name =
    getStringMeta(meta, ['name', 'title']) ||
    extractFirstHeading(body) ||
    humanizeFilename(filename);
  const description =
    getStringMeta(meta, ['description', 'summary']) ||
    extractSummary(body);
  const normalizedFile = normalizeFilename(filename || name);
  const inputs = getArrayMeta(meta, ['inputs', 'input']);
  const outputs = getArrayMeta(meta, ['outputs', 'output']);
  const tags = extractTagsFromMeta(meta);

  return {
    id: id || `${kind}-${slugify(name)}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    name,
    filename: normalizedFile,
    description,
    content: content.replace(/\r\n/g, '\n').trim() + '\n',
    tags,
    inputs,
    outputs,
    ...(kind === 'workflow' && meta.mandatory === 'true' ? { mandatory: true } : {}),
  };
}
