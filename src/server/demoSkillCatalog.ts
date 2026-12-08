import { Router } from 'express';

const skills = [
  {
    name: 'code-review',
    content: `---
name: code-review
description: Review a change for correctness and missing tests.
---

# Code review

1. Read the change and its surrounding code.
2. Identify concrete correctness issues and missing tests.
3. Summarize findings with relevant file locations.
`,
  },
  {
    name: 'test-planning',
    content: `---
name: test-planning
description: Plan focused tests for a software change.
---

# Test planning

1. Identify the behavior that changed.
2. List representative cases and relevant edge cases.
3. Recommend the smallest useful test suite.
`,
  },
];

export function createDemoSkillCatalogRouter() {
  const router = Router();

  router.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    next();
  });

  router.get('/index.json', (_req, res) => {
    res.json({
      skills: skills.map(({ name }) => ({ name, version: '1', files: ['SKILL.md'] })),
    });
  });

  router.get('/:name/SKILL.md', (req, res, next) => {
    const skill = skills.find((item) => item.name === req.params.name);
    if (!skill) {
      next();
      return;
    }
    res.type('text/markdown').send(skill.content);
  });

  return router;
}
