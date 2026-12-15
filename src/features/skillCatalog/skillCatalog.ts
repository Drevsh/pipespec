import type { MarkdownDefinition } from '../../types/pipeline.ts';
import { parseMarkdownDefinition } from '../../utils/markdownParser.ts';
import { MAX_BINARY_FILE_BYTES } from '../../utils/binaryFiles.ts';
import { MAX_SKILL_ATTACHED_FILES, sanitizeSkillRelativePath } from '../../utils/skillAttachments.ts';
import {
  isSafeSkillFilePath, MAX_CATALOG_FILES, MAX_CATALOG_IMPORT_BYTES, type CatalogFileUpload,
} from './skillFiles.ts';

const MAX_INDEX_BYTES = 500_000;
const MAX_SKILL_BYTES = 100_000;
const MAX_SKILLS = 200;

export function normalizeSkillCatalogUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error('Enter a valid HTTP or HTTPS catalog URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Catalog URLs must use HTTP or HTTPS and must not contain credentials, a query, or a fragment.');
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  if (url.href.length > 2048) throw new Error('The catalog URL is too long.');
  return url.href;
}

export async function catalogId(value: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function fetchBytes(url: URL, maxBytes: number) {
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'omit', redirect: 'error' });
  } catch {
    throw new Error(`Could not fetch ${url.href}. Check the URL, HTTPS/mixed-content restrictions, and the catalog's CORS settings.`);
  }
  if (!response.ok) throw new Error(`Could not fetch ${url.href}: HTTP ${response.status}.`);
  const length = response.headers.get('content-length');
  if (length && Number(length) > maxBytes) throw new Error(`${url.href} exceeds the size limit.`);
  if (!response.body) throw new Error(`Could not read ${url.href}.`);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error(`${url.href} exceeds the size limit.`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes, mimeType: response.headers.get('content-type')?.split(';')[0] || 'application/octet-stream' };
}

async function fetchText(url: URL, maxBytes: number): Promise<string> {
  const { bytes } = await fetchBytes(url, maxBytes);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

export interface SkillCatalogImport {
  definitions: MarkdownDefinition[];
  files: CatalogFileUpload[];
}

export function partitionCatalogSkills(
  definitions: MarkdownDefinition[],
  existing: Map<string, { ownerId: unknown; kind: unknown }>,
  uid: string,
): { saved: MarkdownDefinition[]; skipped: string[]; existingIds: Set<string> } {
  const saved: MarkdownDefinition[] = [];
  const skipped: string[] = [];
  const existingIds = new Set<string>();
  for (const definition of definitions) {
    const data = existing.get(definition.id);
    if (data) {
      if (data.ownerId !== uid || data.kind !== 'skill') {
        skipped.push(definition.name);
        continue;
      }
      existingIds.add(definition.id);
    }
    saved.push(definition);
  }
  return { saved, skipped, existingIds };
}

export async function fetchSkillCatalog(rawUrl: string): Promise<SkillCatalogImport> {
  const base = new URL(normalizeSkillCatalogUrl(rawUrl));
  const indexText = await fetchText(new URL('index.json', base), MAX_INDEX_BYTES);
  let index: unknown;
  try {
    index = JSON.parse(indexText);
  } catch {
    throw new Error(`Invalid JSON in ${base.href}index.json.`);
  }
  if (typeof index !== 'object' || index === null || !('skills' in index) || !Array.isArray(index.skills) || index.skills.length > MAX_SKILLS) {
    throw new Error(`Catalog index must contain a skills array with at most ${MAX_SKILLS} entries.`);
  }

  const definitions: MarkdownDefinition[] = [];
  const files: CatalogFileUpload[] = [];
  let totalBytes = 0;
  const names = new Set<string>();
  for (const item of index.skills) {
    if (typeof item !== 'object' || item === null || !('name' in item) || typeof item.name !== 'string' ||
      item.name.length > 128 || item.name.includes('/') || !isSafeSkillFilePath(item.name) ||
      !('files' in item) || !Array.isArray(item.files) || item.files.length > 200 ||
      !item.files.every((path: unknown) => typeof path === 'string' && isSafeSkillFilePath(path))) {
      throw new Error('Catalog contains an invalid skill name or file path.');
    }
    if (names.has(item.name)) throw new Error(`Catalog contains duplicate skill "${item.name}".`);
    names.add(item.name);
    const entryFile = item.files.includes('SKILL.md') ? 'SKILL.md' : `${item.name}.md`;
    if (!item.files.includes(entryFile)) throw new Error(`Skill "${item.name}" has no SKILL.md or ${item.name}.md.`);
    const listedPaths = new Set(item.files.map((path: string) => path.toLowerCase()));
    if (listedPaths.size !== item.files.length) throw new Error(`Skill "${item.name}" contains duplicate file paths.`);
    const supportingPaths: string[] = item.files.filter((path: string) => path !== entryFile);
    if (supportingPaths.some((path) => path.toLowerCase() === 'skill.md')) {
      throw new Error(`Skill "${item.name}" has a supporting file that conflicts with SKILL.md.`);
    }
    if (supportingPaths.length > MAX_SKILL_ATTACHED_FILES ||
      supportingPaths.some((path) => sanitizeSkillRelativePath(path) !== path)) {
      throw new Error(`Invalid supporting files for "${item.name}": use portable relative paths and at most ${MAX_SKILL_ATTACHED_FILES} files.`);
    }
    if (files.length + supportingPaths.length > MAX_CATALOG_FILES) {
      throw new Error(`Catalog imports are limited to ${MAX_CATALOG_FILES} supporting files.`);
    }
    const skillUrl = new URL(`${encodeURIComponent(item.name)}/${encodeURIComponent(entryFile)}`, base);
    const text = await fetchText(skillUrl, MAX_SKILL_BYTES);
    totalBytes += new TextEncoder().encode(text).byteLength;
    if (!text.trim()) throw new Error(`Skill "${item.name}" is empty.`);
    const id = `catalog-skill-${await catalogId(`${base.href}\n${item.name}`)}`;
    const definition = parseMarkdownDefinition(`${item.name}.md`, text, 'skill', id, 'skill');
    if (definition.content.length > MAX_SKILL_BYTES) throw new Error(`Skill "${item.name}" exceeds the database content limit.`);
    if (definition.name.length > 200 || definition.description.length > 2000 ||
      definition.tags.length > 30 || definition.tags.some((tag) => tag.length > 200) ||
      (definition.inputs?.length ?? 0) > 50 || (definition.outputs?.length ?? 0) > 50 ||
      [...(definition.inputs ?? []), ...(definition.outputs ?? [])].some((value) => value.length > 200)) {
      throw new Error(`Skill "${item.name}" exceeds a database metadata limit.`);
    }
    for (const path of supportingPaths) {
      const fileUrl = new URL(`${encodeURIComponent(item.name)}/${path.split('/').map(encodeURIComponent).join('/')}`, base);
      const { bytes, mimeType } = await fetchBytes(fileUrl, Math.min(MAX_BINARY_FILE_BYTES, MAX_CATALOG_IMPORT_BYTES - totalBytes));
      totalBytes += bytes.byteLength;
      const fileId = `catalog-file-${await catalogId(`${id}\n${path}`)}`;
      files.push({ id: fileId, skillId: id, path, mimeType, contentBase64: toBase64(bytes) });
      (definition.attachedFiles ??= []).push({ binaryFileId: fileId, relativePath: path });
    }
    if (totalBytes > MAX_CATALOG_IMPORT_BYTES) throw new Error('Catalog import exceeds the 20 MB total size limit.');
    definitions.push(definition);
  }
  return { definitions, files };
}
