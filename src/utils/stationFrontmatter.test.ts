import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeStationUpload,
  finalizeStationUploadDraft,
  getStationDraftMissingFields,
  isStationDraftReady,
  needsStationFrontmatterReview,
  upsertStationFrontmatter,
} from './stationFrontmatter';
import { parseFrontmatter, parseMarkdownDefinition } from './markdownParser';

test('detects missing frontmatter and auto-suggests name and description from plain markdown', () => {
  const raw = `# Security Audit\n\nInspect dependencies and source files for OWASP Top 10 issues.\n\n## Steps\n- Run static checks\n`;
  const draft = analyzeStationUpload('security-audit.md', raw);

  assert.equal(draft.hadFrontmatter, false);
  assert.equal(draft.name, 'Security Audit');
  assert.equal(
    draft.description,
    'Inspect dependencies and source files for OWASP Top 10 issues.',
  );
  assert.deepEqual(draft.autoSuggestedFields, ['name', 'description']);
  assert.ok(draft.initialMissingFields.includes('frontmatter'));
  assert.ok(draft.initialMissingFields.includes('type'));
  assert.ok(draft.initialMissingFields.includes('tags'));
  assert.ok(draft.initialMissingFields.includes('inputs'));
  assert.ok(draft.initialMissingFields.includes('outputs'));
  assert.equal(needsStationFrontmatterReview([draft]), true);
  assert.deepEqual(getStationDraftMissingFields(draft), ['tags', 'inputs', 'outputs']);
});

test('does not require review when a station already has complete frontmatter', () => {
  const raw = `---
name: Architecture Blueprint
type: station
description: Produce the system architecture specification.
tags: [architecture, planning]
inputs:
  - requirements.md
outputs:
  - architecture.md
---

# Architecture Blueprint

Design clean modules and interfaces.
`;
  const draft = analyzeStationUpload('architecture.md', raw);

  assert.equal(draft.hadFrontmatter, true);
  assert.deepEqual(draft.initialMissingFields, []);
  assert.equal(needsStationFrontmatterReview([draft]), false);
  assert.equal(isStationDraftReady(draft), true);
  assert.deepEqual(draft.tags, ['architecture', 'planning']);
  assert.deepEqual(draft.inputs, ['requirements.md']);
  assert.deepEqual(draft.outputs, ['architecture.md']);
});

test('recognizes explicit empty inputs array for entry stations without flagging inputs missing', () => {
  const raw = `---
name: Product Intake
type: station
description: Capture user goals and constraints.
tags: [intake, discovery]
inputs: []
outputs:
  - brief.md
---

# Product Intake
`;
  const draft = analyzeStationUpload('product-intake.md', raw);

  assert.equal(draft.isEntryStation, true);
  assert.deepEqual(draft.initialMissingFields, []);
  assert.equal(needsStationFrontmatterReview([draft]), false);
  assert.equal(isStationDraftReady(draft), true);
});

test('multi-file batch requires review if any single uploaded station has missing fields', () => {
  const complete = analyzeStationUpload(
    'complete.md',
    `---\nname: Complete Station\ntype: station\ndescription: Already ready.\ntags: [qa]\ninputs:\n  - build.zip\noutputs:\n  - report.md\n---\n\nBody.\n`,
  );
  const partial = analyzeStationUpload(
    'partial.md',
    `---\nname: Partial Station\ntype: station\ndescription: Missing tags and outputs.\ninputs:\n  - spec.md\n---\n\nBody.\n`,
  );

  assert.equal(needsStationFrontmatterReview([complete]), false);
  assert.equal(needsStationFrontmatterReview([complete, partial]), true);
  assert.deepEqual(getStationDraftMissingFields(partial), ['tags', 'outputs']);
});

test('upsertStationFrontmatter preserves custom frontmatter keys, quotes special values, and preserves body', () => {
  const raw = `---
name: Old Name
owner: platform-team
metadata:
  revision: 2
---

# Deployment Checklist

Verify staging migrations before production rollout.
`;

  const updated = upsertStationFrontmatter(raw, {
    name: 'Release: Production Gate',
    description: 'Validate build #1 artifacts and rollout checklist.',
    tags: ['Release', 'ops-gate'],
    inputs: ['staging-report.md', 'release-notes.md'],
    outputs: ['production-signoff.md'],
  });

  const parsed = parseFrontmatter(updated);
  assert.equal(parsed.hasFrontmatter, true);
  assert.equal(parsed.meta.name, 'Release: Production Gate');
  assert.equal(parsed.meta.type, 'station');
  assert.equal(parsed.meta.description, 'Validate build #1 artifacts and rollout checklist.');
  assert.deepEqual(parsed.meta.tags, ['release', 'ops-gate']);
  assert.deepEqual(parsed.meta.inputs, ['staging-report.md', 'release-notes.md']);
  assert.deepEqual(parsed.meta.outputs, ['production-signoff.md']);
  assert.equal(parsed.meta.owner, 'platform-team');
  assert.deepEqual(parsed.meta.metadata, { revision: 2 });
  assert.ok(parsed.body.includes('# Deployment Checklist'));
  assert.ok(parsed.body.includes('Verify staging migrations before production rollout.'));
});

test('finalizeStationUploadDraft produces a complete MarkdownDefinition that re-analyzes with zero missing fields', () => {
  const draft = analyzeStationUpload('qa-verify.md', '# QA Verification\n\nRun regression tests.\n');
  draft.tags = ['qa', 'testing'];
  draft.inputs = ['app-bundle.zip'];
  draft.outputs = ['qa-report.md'];

  assert.equal(isStationDraftReady(draft), true);
  const def = finalizeStationUploadDraft(draft);

  assert.equal(def.kind, 'station');
  assert.equal(def.name, 'QA Verification');
  assert.equal(def.filename, 'qa-verify.md');
  assert.equal(def.description, 'Run regression tests.');
  assert.deepEqual(def.tags, ['qa', 'testing']);
  assert.deepEqual(def.inputs, ['app-bundle.zip']);
  assert.deepEqual(def.outputs, ['qa-report.md']);

  const reparsed = parseMarkdownDefinition(def.filename, def.content, 'station', def.id, 'station');
  assert.deepEqual(reparsed.tags, ['qa', 'testing']);
  assert.deepEqual(reparsed.inputs, ['app-bundle.zip']);
  assert.deepEqual(reparsed.outputs, ['qa-report.md']);

  const reanalyzed = analyzeStationUpload(def.filename, def.content);
  assert.equal(needsStationFrontmatterReview([reanalyzed]), false);
});

test('entry station draft passes validation without inputs and round-trips cleanly', () => {
  const draft = analyzeStationUpload('intake.md', '# Intake\n\nCollect specs.\n');
  draft.tags = ['intake'];
  draft.isEntryStation = true;
  draft.outputs = ['requirements.md'];

  assert.equal(isStationDraftReady(draft), true);
  const def = finalizeStationUploadDraft(draft);
  assert.equal(def.inputs, undefined);
  assert.ok(def.content.includes('inputs: []'));

  const reanalyzed = analyzeStationUpload(def.filename, def.content);
  assert.equal(reanalyzed.isEntryStation, true);
  assert.equal(needsStationFrontmatterReview([reanalyzed]), false);
});
