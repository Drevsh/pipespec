import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { ResizablePanel } from './ResizablePanel';

test('library resize handle exposes the clamped width and accessible bounds', () => {
  const html = renderToStaticMarkup(
    <ResizablePanel side="library" width={900} maxWidth={640} onWidthChange={() => {}}>
      <div>Library</div>
    </ResizablePanel>,
  );
  assert.match(html, /width:640px/);
  assert.match(html, /role="separator"/);
  assert.match(html, /aria-valuemin="240"/);
  assert.match(html, /aria-valuemax="640"/);
  assert.match(html, /aria-valuenow="640"/);
});

test('drawer remains within a viewport narrower than the normal minimum', () => {
  const html = renderToStaticMarkup(
    <ResizablePanel side="library" drawer width={384} maxWidth={180} onWidthChange={() => {}}>
      <div>Library</div>
    </ResizablePanel>,
  );
  assert.match(html, /width:180px/);
  assert.match(html, /aria-valuemin="180"/);
  assert.match(html, /aria-valuemax="180"/);
  assert.match(html, /aria-valuenow="180"/);
});

test('inspector drawer has a left resize handle and respects its width bounds', () => {
  const html = renderToStaticMarkup(
    <ResizablePanel side="inspector" drawer width={500} maxWidth={450} onWidthChange={() => {}}>
      <div>Inspector</div>
    </ResizablePanel>,
  );
  assert.match(html, /width:450px/);
  assert.match(html, /aria-label="Resize inspector"/);
  assert.match(html, /aria-valuenow="450"/);
  assert.match(html, /-left-1\.5/);
  assert.match(html, /ml-auto/);
});
