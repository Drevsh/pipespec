import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownPreview } from './MarkdownPreview';

test('renders markdown and frontmatter while blocking unsafe HTML and remote images', () => {
  const html = renderToStaticMarkup(createElement(MarkdownPreview, {
    markdown: '---\nname: Example\n---\n\n# Title\n\n**bold**\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n<script>alert(1)</script>\n\n![secret](https://example.com/image.png)\n\n[bad](javascript:alert(1))',
  }));
  assert.match(html, /<summary[^>]*>Frontmatter<\/summary>/);
  assert.match(html, /<h1[^>]*>Title<\/h1>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<table/);
  assert.doesNotMatch(html, /<script|<img|javascript:|example\.com/);
});
