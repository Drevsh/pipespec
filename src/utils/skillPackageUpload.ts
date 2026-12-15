import JSZip from 'jszip';
import {
  formatBinaryFileSize,
  MAX_BINARY_FILE_BYTES,
  MAX_BINARY_FILE_LABEL,
  sanitizeBinaryFilename,
  validateBinaryFileUpload,
} from './binaryFiles.ts';
import {
  MAX_SKILL_ATTACHED_FILES,
  sanitizeSkillRelativePath,
} from './skillAttachments.ts';

export const MAX_SKILL_PACKAGE_TOTAL_BYTES = 50 * 1024 * 1024; // 50 MB total uncompressed

export interface SkillUploadInputFile {
  name: string;
  size: number;
  type?: string;
  text: () => Promise<string>;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

export interface ExtractedSkillAttachment {
  filename: string;
  relativePath: string;
  mimeType: string;
  sizeBytes: number;
  bytes: Uint8Array;
}

export interface ExtractedSkillMarkdown {
  filename: string;
  content: string;
}

export type SkillUploadParseResult =
  | {
      ok: true;
      mode: 'batch-markdown';
      skillFiles: ExtractedSkillMarkdown[];
    }
  | {
      ok: true;
      mode: 'skill-package';
      source: 'zip' | 'multi-file';
      skillFile: ExtractedSkillMarkdown;
      attachments: ExtractedSkillAttachment[];
    }
  | {
      ok: false;
      error: string;
    };

const EXTENSION_MIME_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.yaml': 'application/yaml',
  '.yml': 'application/yaml',
  '.xml': 'application/xml',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.ts': 'text/typescript',
  '.py': 'text/x-python',
  '.sh': 'application/x-sh',
  '.sql': 'application/sql',
  '.wasm': 'application/wasm',
};

export function inferMimeTypeFromFilename(filename: string, provided?: string): string {
  const cleanProvided = typeof provided === 'string' ? provided.trim() : '';
  if (cleanProvided && cleanProvided !== 'application/octet-stream') {
    return cleanProvided.slice(0, 128);
  }
  const lower = (filename || '').toLowerCase();
  const lastDot = lower.lastIndexOf('.');
  if (lastDot >= 0) {
    const ext = lower.slice(lastDot);
    if (EXTENSION_MIME_TYPES[ext]) {
      return EXTENSION_MIME_TYPES[ext];
    }
  }
  return cleanProvided || 'application/octet-stream';
}

function isZipFilename(name: string): boolean {
  return /\.zip$/i.test((name || '').trim());
}

function isSkillMarkdownFilename(name: string): boolean {
  return /\.(?:md|markdown)$/i.test((name || '').trim());
}

function isIgnoredZipEntryPath(rawPath: string): boolean {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return true;
  if (segments[0] === '__MACOSX') return true;
  const basename = segments[segments.length - 1];
  if (basename === '.DS_Store' || basename === 'Thumbs.db' || basename.startsWith('._')) {
    return true;
  }
  return false;
}

function hasUnsafeRawZipPath(rawPath: string): boolean {
  if (!rawPath || rawPath.includes('\0')) return true;
  if (/^[a-zA-Z]:/.test(rawPath) || /^[/\\]/.test(rawPath)) return true;
  const segments = rawPath.split(/[/\\]+/);
  return segments.some((seg) => seg === '..' || seg === '.');
}

function stripArchiveExtension(filename: string): string {
  return (filename || 'skill').replace(/\.zip$/i, '').trim() || 'skill';
}

async function parseSkillZipArchive(file: SkillUploadInputFile): Promise<SkillUploadParseResult> {
  if (file.size > MAX_SKILL_PACKAGE_TOTAL_BYTES) {
    return {
      ok: false,
      error: `Skill archive "${file.name}" is ${formatBinaryFileSize(file.size)}, which exceeds the ${formatBinaryFileSize(MAX_SKILL_PACKAGE_TOTAL_BYTES)} archive limit.`,
    };
  }

  let zip: JSZip;
  try {
    const buffer = await file.arrayBuffer();
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return {
      ok: false,
      error: `Could not open "${file.name}" as a valid .zip archive.`,
    };
  }

  const fileEntries: Array<{ rawPath: string; entry: JSZip.JSZipObject }> = [];
  for (const [rawPath, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const originalPath =
      (entry as JSZip.JSZipObject & { unsafeOriginalName?: string }).unsafeOriginalName || rawPath;
    if (isIgnoredZipEntryPath(originalPath)) continue;
    if (hasUnsafeRawZipPath(originalPath)) {
      return {
        ok: false,
        error: `Archive "${file.name}" contains an unsafe file path: "${originalPath}".`,
      };
    }
    fileEntries.push({ rawPath: originalPath.replace(/\\/g, '/'), entry });
  }

  if (fileEntries.length === 0) {
    return {
      ok: false,
      error: `Skill archive "${file.name}" is empty. A skill .zip must contain a SKILL.md file.`,
    };
  }

  const skillMdEntries = fileEntries.filter(({ rawPath }) => {
    const base = rawPath.split('/').pop() || '';
    return base.toLowerCase() === 'skill.md';
  });

  if (skillMdEntries.length === 0) {
    return {
      ok: false,
      error: `Skill archive "${file.name}" must contain a SKILL.md file.`,
    };
  }

  if (skillMdEntries.length > 1) {
    return {
      ok: false,
      error: `Skill archive "${file.name}" contains ${skillMdEntries.length} SKILL.md files. Upload only one skill per .zip archive.`,
    };
  }

  const skillEntry = skillMdEntries[0];
  const skillSegments = skillEntry.rawPath.split('/').filter(Boolean);
  if (skillSegments.length > 2) {
    return {
      ok: false,
      error: `SKILL.md in "${file.name}" must be at the archive root or inside a single top-level folder (found "${skillEntry.rawPath}").`,
    };
  }

  const rootPrefix = skillSegments.length === 2 ? `${skillSegments[0]}/` : '';
  const companionEntries = fileEntries.filter((item) => item.rawPath !== skillEntry.rawPath);

  if (companionEntries.length > MAX_SKILL_ATTACHED_FILES) {
    return {
      ok: false,
      error: `Skill archive "${file.name}" has ${companionEntries.length} attached files, exceeding the limit of ${MAX_SKILL_ATTACHED_FILES}.`,
    };
  }

  const skillContent = await skillEntry.entry.async('string');
  if (!skillContent.trim()) {
    return {
      ok: false,
      error: `SKILL.md inside "${file.name}" is empty.`,
    };
  }

  const attachments: ExtractedSkillAttachment[] = [];
  const seenRelPaths = new Set<string>();
  let totalBytes = new TextEncoder().encode(skillContent).byteLength;

  for (const { rawPath, entry } of companionEntries) {
    if (rootPrefix && !rawPath.startsWith(rootPrefix)) {
      return {
        ok: false,
        error: `All files in "${file.name}" must be inside the "${skillSegments[0]}/" folder alongside SKILL.md (found "${rawPath}").`,
      };
    }

    const relativeRaw = rootPrefix ? rawPath.slice(rootPrefix.length) : rawPath;
    const safeRel = sanitizeSkillRelativePath(relativeRaw);
    if (!safeRel) {
      return {
        ok: false,
        error: `Archive "${file.name}" contains an invalid companion file path: "${relativeRaw}".`,
      };
    }

    const relKey = safeRel.toLowerCase();
    if (seenRelPaths.has(relKey)) {
      return {
        ok: false,
        error: `Archive "${file.name}" contains duplicate file path "${safeRel}".`,
      };
    }
    seenRelPaths.add(relKey);

    const bytes = await entry.async('uint8array');
    if (bytes.byteLength > MAX_BINARY_FILE_BYTES) {
      return {
        ok: false,
        error: `"${safeRel}" inside "${file.name}" is ${formatBinaryFileSize(bytes.byteLength)}, which exceeds the ${MAX_BINARY_FILE_LABEL} per-file limit.`,
      };
    }

    totalBytes += bytes.byteLength;
    if (totalBytes > MAX_SKILL_PACKAGE_TOTAL_BYTES) {
      return {
        ok: false,
        error: `Uncompressed contents of "${file.name}" exceed the ${formatBinaryFileSize(MAX_SKILL_PACKAGE_TOTAL_BYTES)} limit.`,
      };
    }

    const baseFilename = sanitizeBinaryFilename(safeRel.split('/').pop() || safeRel);
    attachments.push({
      filename: baseFilename,
      relativePath: safeRel,
      mimeType: inferMimeTypeFromFilename(baseFilename),
      sizeBytes: bytes.byteLength,
      bytes,
    });
  }

  const skillStem = skillSegments.length === 2 ? skillSegments[0] : stripArchiveExtension(file.name);
  const derivedSkillFilename = `${sanitizeBinaryFilename(skillStem).replace(/\.md$/i, '') || 'skill'}.md`;

  return {
    ok: true,
    mode: 'skill-package',
    source: 'zip',
    skillFile: {
      filename: derivedSkillFilename,
      content: skillContent,
    },
    attachments,
  };
}

/**
 * Classifies and validates a user's skill upload (file picker or drag-and-drop).
 *
 * Supported formats:
 * 1. One or more standalone Markdown files (`.md` / `.markdown`) -> batch skill import.
 * 2. One `.zip` archive containing exactly one `SKILL.md` + optional companion files -> packaged skill.
 * 3. Exactly one `.md` / `.markdown` skill file + one or more companion binary files -> packaged skill.
 *
 * All other combinations (missing SKILL.md, multiple skills mixed with binaries,
 * multiple/mixed ZIPs, binary-only drops, unsafe paths, or oversized files) fail fast
 * with an explicit error before any server writes occur.
 */
export async function parseSkillUploadFiles(
  files: readonly SkillUploadInputFile[],
): Promise<SkillUploadParseResult> {
  if (!files || files.length === 0) {
    return {
      ok: false,
      error: 'Select a SKILL.md file, a skill .zip archive, or a skill file with companion attachments.',
    };
  }

  const zipFiles = files.filter((f) => isZipFilename(f.name));
  if (zipFiles.length > 0) {
    if (files.length > 1) {
      return {
        ok: false,
        error:
          zipFiles.length > 1
            ? 'Upload only one skill .zip archive at a time.'
            : 'Upload a skill .zip archive by itself without additional loose files.',
      };
    }
    return parseSkillZipArchive(zipFiles[0]);
  }

  const markdownFiles = files.filter((f) => isSkillMarkdownFilename(f.name));
  const companionFiles = files.filter((f) => !isSkillMarkdownFilename(f.name));

  if (markdownFiles.length === 0) {
    return {
      ok: false,
      error:
        'A skill Markdown file (SKILL.md or .md) is required when uploading attachments to Skills.',
    };
  }

  if (companionFiles.length === 0) {
    const skillFiles: ExtractedSkillMarkdown[] = [];
    for (const mdFile of markdownFiles) {
      let text: string;
      try {
        text = await mdFile.text();
      } catch {
        return { ok: false, error: `Could not read "${mdFile.name}".` };
      }
      if (!text.trim()) {
        return { ok: false, error: `Skill markdown file "${mdFile.name}" is empty.` };
      }
      skillFiles.push({ filename: mdFile.name, content: text });
    }
    return {
      ok: true,
      mode: 'batch-markdown',
      skillFiles,
    };
  }

  if (markdownFiles.length > 1) {
    return {
      ok: false,
      error: `Cannot upload ${markdownFiles.length} skill markdown files together with binary files. Drop one skill .md file with its attachments at a time.`,
    };
  }

  if (companionFiles.length > MAX_SKILL_ATTACHED_FILES) {
    return {
      ok: false,
      error: `Too many attached files (${companionFiles.length}). A skill can have at most ${MAX_SKILL_ATTACHED_FILES} attached files.`,
    };
  }

  const primarySkillFile = markdownFiles[0];
  let skillContent: string;
  try {
    skillContent = await primarySkillFile.text();
  } catch {
    return { ok: false, error: `Could not read "${primarySkillFile.name}".` };
  }
  if (!skillContent.trim()) {
    return { ok: false, error: `Skill markdown file "${primarySkillFile.name}" is empty.` };
  }

  const attachments: ExtractedSkillAttachment[] = [];
  const usedRelPaths = new Set<string>();
  let totalBytes = new TextEncoder().encode(skillContent).byteLength;

  for (const companion of companionFiles) {
    const check = validateBinaryFileUpload(companion);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }

    const baseRel = sanitizeSkillRelativePath(check.sanitizedFilename);
    if (!baseRel) {
      return {
        ok: false,
        error: `"${companion.name}" cannot be attached because its filename is invalid or reserved.`,
      };
    }

    if (usedRelPaths.has(baseRel.toLowerCase())) {
      return {
        ok: false,
        error: `Duplicate attachment filename "${baseRel}" in upload.`,
      };
    }
    usedRelPaths.add(baseRel.toLowerCase());

    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await companion.arrayBuffer());
    } catch {
      return { ok: false, error: `Could not read attached file "${companion.name}".` };
    }

    if (bytes.byteLength > MAX_BINARY_FILE_BYTES) {
      return {
        ok: false,
        error: `"${companion.name}" is ${formatBinaryFileSize(bytes.byteLength)}, which exceeds the ${MAX_BINARY_FILE_LABEL} limit.`,
      };
    }

    totalBytes += bytes.byteLength;
    if (totalBytes > MAX_SKILL_PACKAGE_TOTAL_BYTES) {
      return {
        ok: false,
        error: `Combined skill upload exceeds the ${formatBinaryFileSize(MAX_SKILL_PACKAGE_TOTAL_BYTES)} limit.`,
      };
    }

    attachments.push({
      filename: check.sanitizedFilename,
      relativePath: baseRel,
      mimeType: inferMimeTypeFromFilename(check.sanitizedFilename, companion.type),
      sizeBytes: bytes.byteLength,
      bytes,
    });
  }

  return {
    ok: true,
    mode: 'skill-package',
    source: 'multi-file',
    skillFile: {
      filename: primarySkillFile.name,
      content: skillContent,
    },
    attachments,
  };
}
