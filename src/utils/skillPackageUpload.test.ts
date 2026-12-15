import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  parseSkillUploadFiles,
  type SkillUploadInputFile,
} from './skillPackageUpload.ts';
import {
  resolveSkillAttachmentExportPaths,
  resolveStationSkillLinkedFiles,
  resolveGlobalSkillLinkedFiles,
  sanitizeSkillAttachedFiles,
  sanitizeSkillRelativePath,
} from './skillAttachments.ts';
import type { BinaryFileAsset, CanvasStation, MarkdownDefinition } from '../types/pipeline.ts';

function makeTextFile(name: string, content: string, type = 'text/markdown'): SkillUploadInputFile {
  const bytes = new TextEncoder().encode(content);
  return {
    name,
    size: bytes.byteLength,
    type,
    text: async () => content,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  };
}

function makeBinaryFile(name: string, bytes: Uint8Array, type = 'application/octet-stream'): SkillUploadInputFile {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return {
    name,
    size: copy.byteLength,
    type,
    text: async () => new TextDecoder().decode(copy),
    arrayBuffer: async () => copy.buffer,
  };
}

async function makeZipFile(
  zipName: string,
  entries: Record<string, string | Uint8Array>,
): Promise<SkillUploadInputFile> {
  const zip = new JSZip();
  for (const [entryPath, content] of Object.entries(entries)) {
    zip.file(entryPath, content);
  }
  const buf = await zip.generateAsync({ type: 'uint8array' });
  return makeBinaryFile(zipName, buf, 'application/zip');
}

const VALID_SKILL_MD = `---
name: api-testing
description: Run contract checks and validate API payloads.
---

# API Testing Skill
Use scripts/verify.py against assets/schema.json.
`;

test('parseSkillUploadFiles allows batch standalone .md uploads', async () => {
  const result = await parseSkillUploadFiles([
    makeTextFile('one.md', VALID_SKILL_MD),
    makeTextFile('two.md', VALID_SKILL_MD.replace('api-testing', 'lint-check')),
  ]);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.mode, 'batch-markdown');
    assert.equal(result.skillFiles.length, 2);
  }
});

test('parseSkillUploadFiles parses a valid skill .zip with nested subfolders and ignores macOS junk', async () => {
  const zipFile = await makeZipFile('api-testing.zip', {
    'api-testing/SKILL.md': VALID_SKILL_MD,
    'api-testing/scripts/verify.py': 'print("ok")\n',
    'api-testing/assets/schema.json': '{"type":"object"}',
    '__MACOSX/api-testing/._SKILL.md': 'junk',
    'api-testing/.DS_Store': 'junk',
  });

  const result = await parseSkillUploadFiles([zipFile]);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.mode, 'skill-package');
    assert.equal(result.source, 'zip');
    assert.equal(result.skillFile.filename, 'api-testing.md');
    assert.equal(result.attachments.length, 2);
    const paths = result.attachments.map((a) => a.relativePath).sort();
    assert.deepEqual(paths, ['assets/schema.json', 'scripts/verify.py']);
  }
});

test('parseSkillUploadFiles rejects a .zip missing SKILL.md', async () => {
  const zipFile = await makeZipFile('bad.zip', {
    'README.md': '# Not a skill',
    'helper.py': 'print(1)',
  });
  const result = await parseSkillUploadFiles([zipFile]);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.error, /SKILL\.md/i);
  }
});

test('parseSkillUploadFiles rejects a .zip containing multiple SKILL.md files', async () => {
  const zipFile = await makeZipFile('multi.zip', {
    'skill-a/SKILL.md': VALID_SKILL_MD,
    'skill-b/SKILL.md': VALID_SKILL_MD,
  });
  const result = await parseSkillUploadFiles([zipFile]);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.error, /2 SKILL\.md files/i);
  }
});

test('parseSkillUploadFiles rejects a .zip with path traversal entries', async () => {
  // Construct a real ZIP containing a literal "../escape.txt" entry name
  const zip = new JSZip();
  zip.file('SKILL.md', VALID_SKILL_MD);
  zip.file('xx/escape.txt', 'nope');
  const raw = await zip.generateAsync({ type: 'uint8array' });
  const text = new TextDecoder('latin1').decode(raw).replaceAll('xx/escape.txt', '../escape.txt');
  const patched = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) patched[i] = text.charCodeAt(i);

  const zipFile = makeBinaryFile('evil.zip', patched, 'application/zip');
  const result = await parseSkillUploadFiles([zipFile]);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.error, /unsafe file path/i);
  }
});

test('parseSkillUploadFiles accepts 1 skill .md + multiple binary files', async () => {
  const result = await parseSkillUploadFiles([
    makeTextFile('SKILL.md', VALID_SKILL_MD),
    makeBinaryFile('schema.json', new TextEncoder().encode('{}'), 'application/json'),
    makeBinaryFile('diagram.png', new Uint8Array([137, 80, 78, 71]), 'image/png'),
  ]);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.mode, 'skill-package');
    assert.equal(result.source, 'multi-file');
    assert.equal(result.attachments.length, 2);
    assert.deepEqual(
      result.attachments.map((a) => a.relativePath),
      ['schema.json', 'diagram.png'],
    );
  }
});

test('parseSkillUploadFiles rejects multiple .md files mixed with binary files', async () => {
  const result = await parseSkillUploadFiles([
    makeTextFile('skill-a.md', VALID_SKILL_MD),
    makeTextFile('skill-b.md', VALID_SKILL_MD),
    makeBinaryFile('diagram.png', new Uint8Array([1, 2, 3]), 'image/png'),
  ]);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.error, /2 skill markdown files together with binary files/i);
  }
});

test('parseSkillUploadFiles rejects binary-only drops without a skill markdown file', async () => {
  const result = await parseSkillUploadFiles([
    makeBinaryFile('diagram.png', new Uint8Array([1, 2, 3]), 'image/png'),
  ]);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.error, /SKILL\.md/i);
  }
});

test('parseSkillUploadFiles rejects mixing a .zip with extra loose files', async () => {
  const zipFile = await makeZipFile('api-testing.zip', { 'SKILL.md': VALID_SKILL_MD });
  const result = await parseSkillUploadFiles([
    zipFile,
    makeBinaryFile('extra.png', new Uint8Array([1, 2]), 'image/png'),
  ]);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.error, /without additional loose files/i);
  }
});

test('sanitizeSkillRelativePath rejects traversal, absolute paths, hidden files, and root SKILL.md', () => {
  assert.equal(sanitizeSkillRelativePath('scripts/verify.py'), 'scripts/verify.py');
  assert.equal(sanitizeSkillRelativePath('../secret.txt'), null);
  assert.equal(sanitizeSkillRelativePath('/etc/passwd'), null);
  assert.equal(sanitizeSkillRelativePath('C:\\Windows\\win.ini'), null);
  assert.equal(sanitizeSkillRelativePath('.env'), null);
  assert.equal(sanitizeSkillRelativePath('SKILL.md'), null);
  assert.equal(sanitizeSkillRelativePath('docs/SKILL.md'), 'docs/SKILL.md');
});

test('dynamic skill attachment resolution tracks station and global skill assignments', () => {
  const fileA: BinaryFileAsset = {
    id: 'file-a',
    name: 'Verify Script',
    filename: 'verify.py',
    description: '',
    mimeType: 'text/x-python',
    sizeBytes: 120,
    storagePath: 'public_files/u1/file-a/verify.py',
    downloadUrl: '/api/binary-files/file-a/content',
    tags: [],
  };
  const skill: MarkdownDefinition = {
    id: 'skill-api',
    kind: 'skill',
    name: 'API Testing',
    filename: 'api-testing.md',
    description: '',
    content: VALID_SKILL_MD,
    tags: [],
    attachedFiles: sanitizeSkillAttachedFiles([
      { binaryFileId: 'file-a', relativePath: 'scripts/verify.py' },
      { binaryFileId: 'file-missing', relativePath: 'assets/missing.pdf' },
    ]),
  };
  const station: CanvasStation = {
    id: 'st-1',
    definitionId: 'def-st-1',
    label: 'QA',
    x: 0,
    y: 0,
    agentIds: [],
    skillIds: ['skill-api'],
  };

  const stationLinks = resolveStationSkillLinkedFiles(station, [skill], [fileA]);
  assert.equal(stationLinks.length, 2);
  assert.equal(stationLinks[0].missing, false);
  assert.equal(stationLinks[0].relativePath, 'scripts/verify.py');
  assert.equal(stationLinks[1].missing, true);

  const globalLinks = resolveGlobalSkillLinkedFiles({
    workflow: {
      title: 'Test',
      slug: 'test',
      description: '',
      executionNotes: '',
      targetHarness: 'opencode',
      globalAgentIds: [],
      globalSkillIds: ['skill-api'],
      workflowTemplateId: null,
      inlineDefinitions: false,
    },
    definitions: [skill],
    binaryFiles: [fileA],
  });
  assert.equal(globalLinks.length, 2);

  const used = new Set<string>(['.opencode/skills/api-testing/SKILL.md']);
  const exportPaths = resolveSkillAttachmentExportPaths(
    '.opencode/skills/api-testing/SKILL.md',
    skill.attachedFiles || [],
    new Map([[fileA.id, fileA]]),
    used,
  );
  assert.equal(exportPaths.length, 1);
  assert.equal(exportPaths[0].exportPath, '.opencode/skills/api-testing/scripts/verify.py');
});
