import type { MarkdownDefinition } from '../types/pipeline';
import {
  extractTagsFromMeta,
  normalizeFilename,
  normalizeTags,
  parseFrontmatter,
  parseMarkdownDefinition,
  slugify,
  type FrontmatterValue,
} from './markdownParser';

export type StationFrontmatterIssue =
  | 'frontmatter'
  | 'type'
  | 'name'
  | 'description'
  | 'tags'
  | 'inputs'
  | 'outputs';

export type StationEditableField = 'name' | 'description' | 'tags' | 'inputs' | 'outputs';

export interface StationFrontmatterFields {
  name: string;
  description: string;
  tags: string[];
  inputs: string[];
  outputs: string[];
  isEntryStation?: boolean;
}

export interface StationUploadDraft {
  id: string;
  originalFilename: string;
  rawContent: string;
  name: string;
  filename: string;
  description: string;
  tags: string[];
  inputs: string[];
  outputs: string[];
  isEntryStation: boolean;
  hadFrontmatter: boolean;
  unclosedFrontmatter: boolean;
  initialMissingFields: StationFrontmatterIssue[];
  autoSuggestedFields: ('name' | 'description')[];
}

export const STATION_FIELD_LABELS: Record<StationFrontmatterIssue, string> = {
  frontmatter: 'YAML frontmatter',
  type: 'type: station',
  name: 'name',
  description: 'description',
  tags: 'tags',
  inputs: 'inputs',
  outputs: 'outputs',
};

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
    if (!Object.prototype.hasOwnProperty.call(meta, key)) continue;
    const val = meta[key];
    if (Array.isArray(val)) {
      return val.map((item) => item.trim()).filter(Boolean);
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

function hasExplicitEmptyInputs(meta: Record<string, FrontmatterValue>, rawYaml: string): boolean {
  const hasKey =
    Object.prototype.hasOwnProperty.call(meta, 'inputs') ||
    Object.prototype.hasOwnProperty.call(meta, 'input');
  if (!hasKey) return false;
  const val = meta.inputs ?? meta.input;
  if (!Array.isArray(val) || val.length > 0) return false;
  return /^inputs?\s*:\s*\[\s*\]/im.test(rawYaml);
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

function extractFirstParagraph(body: string): string | undefined {
  const lines = body.split('\n');
  const paragraphLines: string[] = [];
  let inCodeBlock = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;
    if (!line) {
      if (paragraphLines.length > 0) break;
      continue;
    }
    if (
      line.startsWith('#') ||
      line.startsWith('- ') ||
      line.startsWith('* ') ||
      line.startsWith('>')
    ) {
      if (paragraphLines.length > 0) break;
      continue;
    }
    paragraphLines.push(line);
  }

  const combined = paragraphLines.join(' ').trim();
  if (!combined) return undefined;
  return combined.length > 180 ? `${combined.slice(0, 177).trimEnd()}...` : combined;
}

function humanizeFilename(filename: string): string {
  const base = (filename.split(/[\\/]/).pop() || filename).replace(/\.mdx?$/i, '');
  return (
    base
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
      .trim() || ''
  );
}

export function normalizeArtifactList(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of items) {
    const clean = raw.trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

export function formatYamlScalar(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '""';
  const needsQuotes =
    /^[-?:,[\]{}#&*!|>'"%@`]/.test(trimmed) ||
    /[:#]/.test(trimmed) ||
    /[\n\r\t]/.test(trimmed) ||
    /^(true|false|null|yes|no|on|off|~|-?\d+(?:\.\d+)?)$/i.test(trimmed);

  if (!needsQuotes) {
    return trimmed;
  }
  const escaped = trimmed.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');
  return `"${escaped}"`;
}

export function analyzeStationUpload(
  filename: string,
  rawContent: string,
  draftId?: string,
): StationUploadDraft {
  const normalizedContent = rawContent.replace(/\r\n/g, '\n');
  const parsed = parseFrontmatter(normalizedContent);

  const rawName = getStringMeta(parsed.meta, ['name', 'title']);
  const rawType = getStringMeta(parsed.meta, ['type', 'kind']);
  const rawDescription = getStringMeta(parsed.meta, ['description', 'summary']);
  const rawTags = extractTagsFromMeta(parsed.meta);
  const rawInputs = normalizeArtifactList(getArrayMeta(parsed.meta, ['inputs', 'input']) || []);
  const rawOutputs = normalizeArtifactList(getArrayMeta(parsed.meta, ['outputs', 'output']) || []);
  const explicitEmptyInputs =
    parsed.hasFrontmatter && hasExplicitEmptyInputs(parsed.meta, parsed.rawYaml);

  const initialMissingFields: StationFrontmatterIssue[] = [];
  if (!parsed.hasFrontmatter) {
    initialMissingFields.push('frontmatter');
  }
  if (!rawType || !rawType.toLowerCase().includes('station')) {
    initialMissingFields.push('type');
  }
  if (!rawName) {
    initialMissingFields.push('name');
  }
  if (!rawDescription) {
    initialMissingFields.push('description');
  }
  if (rawTags.length === 0) {
    initialMissingFields.push('tags');
  }
  if (rawInputs.length === 0 && !explicitEmptyInputs) {
    initialMissingFields.push('inputs');
  }
  if (rawOutputs.length === 0) {
    initialMissingFields.push('outputs');
  }

  const autoSuggestedFields: ('name' | 'description')[] = [];
  const suggestedName = rawName || extractFirstHeading(parsed.body) || humanizeFilename(filename);
  if (!rawName && suggestedName) {
    autoSuggestedFields.push('name');
  }

  const suggestedDescription = rawDescription || extractFirstParagraph(parsed.body) || '';
  if (!rawDescription && suggestedDescription) {
    autoSuggestedFields.push('description');
  }

  const cleanFilename = normalizeFilename(filename || suggestedName || 'station');

  return {
    id:
      draftId ||
      `upload-station-${slugify(filename || suggestedName || 'station')}-${Math.random().toString(36).slice(2, 7)}`,
    originalFilename: filename || cleanFilename,
    rawContent: normalizedContent,
    name: suggestedName,
    filename: cleanFilename,
    description: suggestedDescription,
    tags: rawTags,
    inputs: rawInputs,
    outputs: rawOutputs,
    isEntryStation: explicitEmptyInputs,
    hadFrontmatter: parsed.hasFrontmatter,
    unclosedFrontmatter: parsed.unclosedFrontmatter,
    initialMissingFields,
    autoSuggestedFields,
  };
}

export function needsStationFrontmatterReview(drafts: StationUploadDraft[]): boolean {
  return drafts.some((draft) => draft.initialMissingFields.length > 0);
}

export function getStationDraftMissingFields(draft: StationUploadDraft): StationEditableField[] {
  const missing: StationEditableField[] = [];
  if (!draft.name.trim()) {
    missing.push('name');
  }
  if (!draft.description.trim()) {
    missing.push('description');
  }
  if (normalizeTags(draft.tags).length === 0) {
    missing.push('tags');
  }
  if (!draft.isEntryStation && normalizeArtifactList(draft.inputs).length === 0) {
    missing.push('inputs');
  }
  if (normalizeArtifactList(draft.outputs).length === 0) {
    missing.push('outputs');
  }
  return missing;
}

export function isStationDraftReady(draft: StationUploadDraft): boolean {
  return getStationDraftMissingFields(draft).length === 0;
}

const MANAGED_STATION_KEYS = new Set([
  'name',
  'title',
  'type',
  'kind',
  'description',
  'summary',
  'tags',
  'tag',
  'inputs',
  'input',
  'outputs',
  'output',
]);

function extractPreservedCustomYamlLines(rawYaml: string): string[] {
  const lines = rawYaml.replace(/\n+$/, '').split('\n');
  const preserved: string[] = [];
  let skippingManagedBlock = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const indent = line.length - line.trimStart().length;

    if (skippingManagedBlock) {
      if (!trimmed) {
        continue;
      }
      if (indent > 0 || trimmed.startsWith('- ')) {
        continue;
      }
      skippingManagedBlock = false;
    }

    if (indent === 0 && trimmed && !trimmed.startsWith('#')) {
      const colonIdx = trimmed.indexOf(':');
      if (colonIdx !== -1) {
        const key = trimmed.slice(0, colonIdx).trim().toLowerCase();
        if (MANAGED_STATION_KEYS.has(key)) {
          const afterColon = trimmed.slice(colonIdx + 1).trim();
          if (!afterColon || afterColon === '>' || afterColon === '|' || afterColon === '|-') {
            skippingManagedBlock = true;
          }
          continue;
        }
      }
    }

    preserved.push(line);
  }

  while (preserved.length > 0 && !preserved[0].trim()) {
    preserved.shift();
  }
  while (preserved.length > 0 && !preserved[preserved.length - 1].trim()) {
    preserved.pop();
  }

  return preserved;
}

export function upsertStationFrontmatter(
  rawMarkdown: string,
  fields: StationFrontmatterFields,
): string {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n');
  const parsed = parseFrontmatter(normalized);

  const cleanName = fields.name.trim();
  const cleanDescription = fields.description.trim();
  const cleanTags = normalizeTags(fields.tags);
  const cleanInputs = fields.isEntryStation ? [] : normalizeArtifactList(fields.inputs);
  const cleanOutputs = normalizeArtifactList(fields.outputs);

  const headerLines: string[] = [
    `name: ${formatYamlScalar(cleanName)}`,
    'type: station',
    `description: ${formatYamlScalar(cleanDescription)}`,
    `tags: [${cleanTags.join(', ')}]`,
  ];

  if (cleanInputs.length > 0) {
    headerLines.push('inputs:');
    for (const item of cleanInputs) {
      headerLines.push(`  - ${formatYamlScalar(item)}`);
    }
  } else {
    headerLines.push('inputs: []');
  }

  if (cleanOutputs.length > 0) {
    headerLines.push('outputs:');
    for (const item of cleanOutputs) {
      headerLines.push(`  - ${formatYamlScalar(item)}`);
    }
  } else {
    headerLines.push('outputs: []');
  }

  const preservedLines = parsed.hasFrontmatter
    ? extractPreservedCustomYamlLines(parsed.rawYaml)
    : [];

  const allYamlLines = [...headerLines, ...preservedLines];
  const bodySource = parsed.hasFrontmatter
    ? parsed.body
    : parsed.unclosedFrontmatter
      ? normalized.replace(/^---\n?/, '')
      : normalized;

  const trimmedBody = bodySource.trim();
  const bodyBlock = trimmedBody ? `\n\n${trimmedBody}\n` : '\n';
  return `---\n${allYamlLines.join('\n')}\n---${bodyBlock}`;
}

export function finalizeStationUploadDraft(draft: StationUploadDraft): MarkdownDefinition {
  const cleanFilename = normalizeFilename(draft.filename.trim() || draft.name.trim() || draft.originalFilename);
  const updatedMarkdown = upsertStationFrontmatter(draft.rawContent, {
    name: draft.name,
    description: draft.description,
    tags: draft.tags,
    inputs: draft.inputs,
    outputs: draft.outputs,
    isEntryStation: draft.isEntryStation,
  });

  const parsed = parseMarkdownDefinition(
    cleanFilename,
    updatedMarkdown,
    'station',
    undefined,
    'station',
  );

  const finalInputs = draft.isEntryStation ? [] : normalizeArtifactList(draft.inputs);
  const finalOutputs = normalizeArtifactList(draft.outputs);

  return {
    ...parsed,
    kind: 'station',
    name: draft.name.trim() || parsed.name,
    filename: cleanFilename,
    description: draft.description.trim() || parsed.description,
    tags: normalizeTags(draft.tags),
    inputs: finalInputs.length > 0 ? finalInputs : undefined,
    outputs: finalOutputs.length > 0 ? finalOutputs : undefined,
    content: updatedMarkdown,
  };
}
