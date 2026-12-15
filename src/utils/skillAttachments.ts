import type {
  BinaryFileAsset,
  CanvasStation,
  MarkdownDefinition,
  PipelineState,
  SkillAttachedFile,
} from '../types/pipeline.ts';
import { sanitizeBinaryFilename, validateBinaryFileUpload } from './binaryFiles.ts';

export const MAX_SKILL_ATTACHED_FILES = 50;
export const MAX_SKILL_RELATIVE_PATH_LENGTH = 240;

const SAFE_ATTACHMENT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export interface ResolvedSkillFileLink {
  skill: MarkdownDefinition;
  binaryFileId: string;
  file?: BinaryFileAsset;
  relativePath: string;
  missing: boolean;
}

/**
 * Validates and normalizes a relative POSIX path inside a skill folder
 * (e.g. "scripts/check.py" or "assets/template.json").
 * Rejects absolute paths, drive letters, path traversal (".."), hidden dotfiles,
 * null bytes, and collisions with SKILL.md itself.
 */
export function sanitizeSkillRelativePath(rawPath: string | null | undefined): string | null {
  if (typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.includes('\0')) return null;

  // Reject Windows drive letters or absolute leading slashes
  if (/^[a-zA-Z]:/.test(trimmed) || /^[/\\]/.test(trimmed)) {
    return null;
  }

  const rawSegments = trimmed.split(/[/\\]+/);
  if (rawSegments.some((seg) => seg === '..' || seg === '.')) {
    return null;
  }

  const cleanedSegments: string[] = [];
  for (let i = 0; i < rawSegments.length; i += 1) {
    const rawSeg = rawSegments[i].trim();
    if (!rawSeg) continue;
    // Reject hidden segments like .git or .DS_Store
    if (rawSeg.startsWith('.')) return null;
    const isLast = i === rawSegments.length - 1;
    const safeSeg = isLast
      ? sanitizeBinaryFilename(rawSeg)
      : rawSeg
          .replace(/\s+/g, '-')
          .replace(/[^a-zA-Z0-9._-]/g, '-')
          .replace(/-{2,}/g, '-')
          .replace(/^\.+/, '')
          .replace(/^[-.]+|[-.]+$/g, '');
    if (!safeSeg || safeSeg === '.' || safeSeg === '..') return null;
    cleanedSegments.push(safeSeg);
  }

  if (cleanedSegments.length === 0) return null;

  const joined = cleanedSegments.join('/');
  if (joined.length > MAX_SKILL_RELATIVE_PATH_LENGTH) return null;

  // Never allow an attached file to overwrite the skill's own SKILL.md at the skill root
  if (cleanedSegments.length === 1 && joined.toLowerCase() === 'skill.md') {
    return null;
  }

  return joined;
}

/**
 * Resolves a fallback relative path for a skill attachment from either its stored
 * relativePath or the referenced BinaryFileAsset's filename.
 */
export function resolveSkillAttachmentRelativePath(
  attachment: SkillAttachedFile,
  asset?: Pick<BinaryFileAsset, 'id' | 'filename' | 'name'>,
): string {
  const fromStored = sanitizeSkillRelativePath(attachment.relativePath);
  if (fromStored) return fromStored;
  const fromAsset = sanitizeSkillRelativePath(asset?.filename || asset?.name || '');
  if (fromAsset) return fromAsset;
  const fallback = sanitizeBinaryFilename(asset?.filename || asset?.name || attachment.binaryFileId);
  return fallback.toLowerCase() === 'skill.md' ? 'attachment-skill.md' : fallback;
}

/**
 * Sanitizes and deduplicates an untrusted list of SkillAttachedFile entries.
 */
export function sanitizeSkillAttachedFiles(
  raw: unknown,
  maxItems: number = MAX_SKILL_ATTACHED_FILES,
): SkillAttachedFile[] {
  if (!Array.isArray(raw)) return [];
  const result: SkillAttachedFile[] = [];
  const seenIds = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const id = typeof record.binaryFileId === 'string' ? record.binaryFileId.trim() : '';
    if (!id || !SAFE_ATTACHMENT_ID_PATTERN.test(id) || seenIds.has(id)) continue;
    seenIds.add(id);

    const safeRel =
      typeof record.relativePath === 'string'
        ? sanitizeSkillRelativePath(record.relativePath)
        : null;

    result.push(safeRel ? { binaryFileId: id, relativePath: safeRel } : { binaryFileId: id });
    if (result.length >= maxItems) break;
  }

  return result;
}

export function getSkillAttachedFiles(def: MarkdownDefinition | undefined | null): SkillAttachedFile[] {
  if (!def || def.kind !== 'skill' || !Array.isArray(def.attachedFiles)) return [];
  return sanitizeSkillAttachedFiles(def.attachedFiles);
}

/**
 * Dynamically resolves all binary file links contributed by a list of skill IDs
 * (for a station, global workflow scope, or workspace).
 */
export function resolveSkillLinkedFilesForSkillIds(
  skillIds: readonly string[],
  definitions: readonly MarkdownDefinition[],
  binaryFiles: readonly BinaryFileAsset[],
): ResolvedSkillFileLink[] {
  const defMap = new Map(definitions.map((d) => [d.id, d]));
  const fileMap = new Map(binaryFiles.map((f) => [f.id, f]));
  const links: ResolvedSkillFileLink[] = [];
  const seenSkillIds = new Set<string>();

  for (const skillId of skillIds) {
    if (seenSkillIds.has(skillId)) continue;
    seenSkillIds.add(skillId);
    const skill = defMap.get(skillId);
    if (!skill || skill.kind !== 'skill') continue;

    for (const attachment of getSkillAttachedFiles(skill)) {
      const file = fileMap.get(attachment.binaryFileId);
      links.push({
        skill,
        binaryFileId: attachment.binaryFileId,
        file,
        relativePath: resolveSkillAttachmentRelativePath(attachment, file),
        missing: !file,
      });
    }
  }

  return links;
}

export function resolveStationSkillLinkedFiles(
  station: CanvasStation,
  definitions: readonly MarkdownDefinition[],
  binaryFiles: readonly BinaryFileAsset[],
): ResolvedSkillFileLink[] {
  return resolveSkillLinkedFilesForSkillIds(station.skillIds || [], definitions, binaryFiles);
}

export function resolveGlobalSkillLinkedFiles(
  state: Pick<PipelineState, 'workflow' | 'definitions' | 'binaryFiles'>,
): ResolvedSkillFileLink[] {
  return resolveSkillLinkedFilesForSkillIds(
    state.workflow.globalSkillIds || [],
    state.definitions,
    state.binaryFiles || [],
  );
}

/**
 * Collects all unique binary file assets referenced dynamically by any skill
 * in the provided definitions list.
 */
export function collectBinaryFilesFromSkills(
  skills: readonly MarkdownDefinition[],
  binaryFiles: readonly BinaryFileAsset[],
): BinaryFileAsset[] {
  const fileMap = new Map(binaryFiles.map((f) => [f.id, f]));
  const result: BinaryFileAsset[] = [];
  const seen = new Set<string>();

  for (const skill of skills) {
    if (skill.kind !== 'skill') continue;
    for (const attachment of getSkillAttachedFiles(skill)) {
      if (seen.has(attachment.binaryFileId)) continue;
      const asset = fileMap.get(attachment.binaryFileId);
      if (!asset) continue;
      seen.add(attachment.binaryFileId);
      result.push(asset);
    }
  }

  return result;
}

/**
 * Computes collision-free export paths inside a skill's target directory
 * (e.g. `.opencode/skills/api-testing/scripts/check.py`), ensuring no two
 * attachments in the same skill collide and nothing overwrites `SKILL.md`.
 */
export function resolveSkillAttachmentExportPaths(
  skillExportPath: string,
  attachments: readonly SkillAttachedFile[],
  binaryFileMap: ReadonlyMap<string, BinaryFileAsset>,
  usedPaths: Set<string>,
): Array<{ attachment: SkillAttachedFile; asset: BinaryFileAsset; exportPath: string; relativePath: string }> {
  const lastSlash = skillExportPath.lastIndexOf('/');
  const skillDir = lastSlash >= 0 ? skillExportPath.slice(0, lastSlash) : '';
  const resolved: Array<{
    attachment: SkillAttachedFile;
    asset: BinaryFileAsset;
    exportPath: string;
    relativePath: string;
  }> = [];

  for (const attachment of attachments) {
    const asset = binaryFileMap.get(attachment.binaryFileId);
    if (!asset) continue;

    const baseRel = resolveSkillAttachmentRelativePath(attachment, asset);
    const segments = baseRel.split('/');
    const fileSegment = segments.pop() || 'attachment.bin';
    const dirPrefix = segments.length > 0 ? `${segments.join('/')}/` : '';
    const lastDot = fileSegment.lastIndexOf('.');
    const stem = lastDot > 0 ? fileSegment.slice(0, lastDot) : fileSegment;
    const ext = lastDot > 0 ? fileSegment.slice(lastDot) : '';

    let candidateRel = `${dirPrefix}${fileSegment}`;
    let candidateFull = skillDir ? `${skillDir}/${candidateRel}` : candidateRel;
    let counter = 2;

    while (
      usedPaths.has(candidateFull) ||
      usedPaths.has(candidateFull.toLowerCase()) ||
      candidateRel.toLowerCase() === 'skill.md'
    ) {
      candidateRel = `${dirPrefix}${stem}-${counter}${ext}`;
      candidateFull = skillDir ? `${skillDir}/${candidateRel}` : candidateRel;
      counter += 1;
    }

    usedPaths.add(candidateFull);
    resolved.push({
      attachment,
      asset,
      exportPath: candidateFull,
      relativePath: candidateRel,
    });
  }

  return resolved;
}

export interface UploadSkillAttachmentsBatchResult {
  added: SkillAttachedFile[];
  nextAttachments: SkillAttachedFile[];
  error: string | null;
}

/**
 * Validates and uploads one or more binary files to attach to a skill
 * (via file picker or drag-and-drop), returning deduplicated attachment entries
 * while preserving safe relative paths (including folder drop webkitRelativePath).
 */
export async function uploadSkillAttachmentsBatch(options: {
  files: readonly File[];
  existingAttachments: readonly SkillAttachedFile[];
  uploadFile: (file: File) => Promise<BinaryFileAsset | null>;
  maxFiles?: number;
}): Promise<UploadSkillAttachmentsBatchResult> {
  const { files, existingAttachments, uploadFile, maxFiles = MAX_SKILL_ATTACHED_FILES } = options;
  if (files.length === 0) {
    return { added: [], nextAttachments: [...existingAttachments], error: null };
  }

  if (existingAttachments.length + files.length > maxFiles) {
    return {
      added: [],
      nextAttachments: [...existingAttachments],
      error: `A skill can have at most ${maxFiles} attached files.`,
    };
  }

  for (const file of files) {
    const check = validateBinaryFileUpload({
      name: file.name,
      size: file.size,
      type: file.type,
    });
    if (!check.valid) {
      return {
        added: [],
        nextAttachments: [...existingAttachments],
        error: check.error,
      };
    }
  }

  const existingIds = new Set(existingAttachments.map((entry) => entry.binaryFileId));
  const added: SkillAttachedFile[] = [];
  let error: string | null = null;

  for (const file of files) {
    const created = await uploadFile(file);
    if (!created) {
      error = `Could not upload "${file.name}".`;
      break;
    }
    if (existingIds.has(created.id)) continue;
    existingIds.add(created.id);

    const webkitPath =
      typeof (file as File & { webkitRelativePath?: unknown }).webkitRelativePath === 'string'
        ? (file as File & { webkitRelativePath: string }).webkitRelativePath
        : '';
    const safeRel =
      (webkitPath ? sanitizeSkillRelativePath(webkitPath) : null) ??
      sanitizeSkillRelativePath(created.filename) ??
      undefined;

    added.push({
      binaryFileId: created.id,
      ...(safeRel ? { relativePath: safeRel } : {}),
    });
  }

  return {
    added,
    nextAttachments: [...existingAttachments, ...added],
    error,
  };
}

