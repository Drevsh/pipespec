import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseFrontmatter,
  parseMarkdownDefinition,
  normalizeFilename,
  slugify,
  upsertFrontmatterTags,
} from './markdownParser';

test('slugify and normalizeFilename produce clean markdown filenames', () => {
  assert.equal(slugify('Security & QA Audit.md'), 'security-qa-audit');
  assert.equal(normalizeFilename('My Cool Skill!.markdown'), 'my-cool-skill-markdown.md');
  assert.equal(normalizeFilename('agents/Code Reviewer.md'), 'code-reviewer.md');
});

test('parseFrontmatter parses key-value pairs, list arrays, and nested maps', () => {
  const md = `---
name: security-reviewer
description: Checks auth boundaries and input sanitization.
tags: [Security, QA, "Audit Trail"]
tools:
  read: true
  write: false
  bash: false
inputs:
  - diff.patch
  - spec.md
outputs: [report.md, signoff]
---

# Ignored Heading Because Frontmatter Wins

Body paragraph text.
`;

  const parsed = parseFrontmatter(md);
  assert.equal(parsed.hasFrontmatter, true);
  assert.equal(parsed.meta.name, 'security-reviewer');
  assert.deepEqual(parsed.meta.inputs, ['diff.patch', 'spec.md']);
  assert.deepEqual(parsed.meta.outputs, ['report.md', 'signoff']);
  assert.deepEqual(parsed.meta.tools, { read: true, write: false, bash: false });
  assert.ok(parsed.body.startsWith('# Ignored Heading'));
});

test('parseMarkdownDefinition extracts normalized tags and respects forcedKind from sub-tabs', () => {
  const md = `---
name: owasp-checker
description: Audits web apps for OWASP Top 10 flaws.
tags:
  - Security
  - "#OWASP"
  - security
---

# OWASP Checker

Check authentication and sanitization.
`;
  const def = parseMarkdownDefinition('SKILL.md', md, undefined, undefined, 'skill');
  assert.equal(def.kind, 'skill');
  assert.equal(def.name, 'owasp-checker');
  assert.deepEqual(def.tags, ['security', 'owasp']);

  // Even if filename looks like a station, forcedKind from sub-tab wins
  const forcedAgent = parseMarkdownDefinition('intake-station.md', md, undefined, undefined, 'agent');
  assert.equal(forcedAgent.kind, 'agent');
});

test('parseMarkdownDefinition infers kind from filename and extracts heading/summary when no frontmatter exists', () => {
  const md = `# Code Formatting Skill

Ensure every TypeScript module adheres to strict formatting and zero unused imports.

- Rule 1
`;
  const def = parseMarkdownDefinition('code-formatting-skill.md', md);
  assert.equal(def.kind, 'skill');
  assert.equal(def.name, 'Code Formatting Skill');
  assert.equal(def.filename, 'code-formatting-skill.md');
  assert.equal(
    def.description,
    'Ensure every TypeScript module adheres to strict formatting and zero unused imports.',
  );
  assert.deepEqual(def.tags, []);
});

test('upsertFrontmatterTags adds, updates, and removes tags cleanly', () => {
  const base = `---
name: test-skill
description: Runs unit tests.
---

# Test Skill
`;
  const withTags = upsertFrontmatterTags(base, ['Testing', '#TDD']);
  assert.ok(withTags.includes('tags: [testing, tdd]'));
  assert.ok(withTags.includes('name: test-skill'));

  const updated = upsertFrontmatterTags(withTags, ['qa']);
  assert.ok(updated.includes('tags: [qa]'));
  assert.ok(!updated.includes('testing'));

  const cleared = upsertFrontmatterTags(updated, []);
  assert.ok(!cleared.includes('tags:'));
});
