import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchSkillCatalog, normalizeSkillCatalogUrl, partitionCatalogSkills } from './skillCatalog';

test('catalog URLs are normalized and reject credentials, queries and non-HTTP schemes', () => {
  assert.equal(normalizeSkillCatalogUrl(' https://example.com/skills '), 'https://example.com/skills/');
  for (const url of ['file:///tmp/skills', 'https://user:pass@example.com/', 'https://example.com/?token=x', 'https://example.com/#fragment']) {
    assert.throws(() => normalizeSkillCatalogUrl(url), /catalog URL|Catalog URLs/i);
  }
});

test('imports entry Markdown with stable IDs and reports omitted supporting files', async (t) => {
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input);
    requests.push(url);
    assert.equal(options?.credentials, 'omit');
    assert.equal(options?.redirect, 'error');
    if (url.endsWith('/index.json')) {
      return Response.json({ skills: [
        { name: 'review', version: '1', files: ['SKILL.md', 'references/policy.md'] },
        { name: 'release notes', version: '2', files: ['release notes.md', 'reference files/guide.md'] },
      ] });
    }
    return new Response('---\nname: Review\ndescription: Check changes\n---\n\nReview the changes.');
  });
  const result = await fetchSkillCatalog('https://example.com/skills');
  const again = await fetchSkillCatalog('https://example.com/skills/');
  assert.deepEqual(result.definitions.map((skill) => skill.id), again.definitions.map((skill) => skill.id));
  assert.deepEqual(result.definitions.map((skill) => skill.filename), ['review.md', 'release-notes.md']);
  assert.ok(result.definitions.every((skill) => skill.kind === 'skill' && skill.content.includes('Review the changes.')));
  assert.deepEqual(result.omittedFiles, ['review/references/policy.md', 'release notes/reference files/guide.md']);
  assert.deepEqual(requests.slice(0, 3), [
    'https://example.com/skills/index.json',
    'https://example.com/skills/review/SKILL.md',
    'https://example.com/skills/release%20notes/release%20notes.md',
  ]);
});

test('rejects unsafe, duplicate, missing, oversized or inaccessible catalog content', async (t) => {
  let body: unknown = { skills: [{ name: 'review', files: ['SKILL.md'] }] };
  let skillBody = 'ok';
  let skillStatus = 200;
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) =>
    String(input).endsWith('/index.json') ? Response.json(body) : new Response(skillBody, { status: skillStatus }),
  );
  for (const invalid of [
    { skills: [{ name: '../other', files: ['SKILL.md'] }] },
    { skills: [{ name: 'review', files: ['SKILL.md', '../escape'] }] },
    { skills: [{ name: 'review', files: ['references/a.md'] }] },
    { skills: [{ name: 'review', files: ['SKILL.md'] }, { name: 'review', files: ['SKILL.md'] }] },
    { skills: 'not-an-array' },
  ]) {
    body = invalid;
    await assert.rejects(fetchSkillCatalog('https://example.com/'), /invalid|no SKILL|duplicate|skills array/i);
  }
  body = { skills: [{ name: 'review', files: ['SKILL.md'] }] };
  skillBody = 'missing';
  skillStatus = 404;
  await assert.rejects(fetchSkillCatalog('https://example.com/'), /HTTP 404/);
  skillBody = 'x'.repeat(100_001);
  skillStatus = 200;
  await assert.rejects(fetchSkillCatalog('https://example.com/'), /size limit/);
});

test('repeat imports update owned skills and skip other owners and non-skills', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => String(input).endsWith('/index.json')
    ? Response.json({ skills: ['one', 'two', 'three', 'four'].map((name) => ({ name, files: ['SKILL.md'] })) })
    : new Response('# Skill\nContent'));
  const { definitions } = await fetchSkillCatalog('https://example.com/');
  const existing = new Map([
    [definitions[0].id, { ownerId: 'alice', kind: 'skill' }],
    [definitions[1].id, { ownerId: 'bob', kind: 'skill' }],
    [definitions[2].id, { ownerId: 'alice', kind: 'agent' }],
  ]);
  const result = partitionCatalogSkills(definitions, existing, 'alice');
  assert.deepEqual(result.saved.map((item) => item.id), [definitions[0].id, definitions[3].id]);
  assert.deepEqual([...result.existingIds], [definitions[0].id]);
  assert.deepEqual(result.skipped, [definitions[1].name, definitions[2].name]);
});
