import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { EditorTour, getTourTarget, readTourSeen, saveTourSeen } from './EditorTour';

test('tour targets the relevant dialog and avoids highlighting behind other dialogs', () => {
  const newWorkflow = { type: 'new-workflow', initialHarness: 'opencode', initialPresetId: 'blank' } as const;
  assert.deepEqual(getTourTarget(0, 'editor', newWorkflow, null).selectors, ['[data-tour="new-workflow-title"]']);
  assert.equal(getTourTarget(2, 'editor', newWorkflow, null).selectors, null);
  assert.deepEqual(getTourTarget(9, 'editor', { type: 'export' }, null).selectors, ['[data-tour="export-title"]']);
  assert.equal(getTourTarget(2, 'library', null, null).selectors, null);
});

test('tour directs users to close a drawer only when it obstructs the step', () => {
  assert.deepEqual(getTourTarget(3, 'editor', null, 'library'), {
    selectors: ['[data-tour="close-library-drawer"]'],
    drawerInWay: true,
  });
  assert.equal(getTourTarget(2, 'editor', null, 'library').drawerInWay, false);
  assert.deepEqual(getTourTarget(2, 'editor', null, 'library').selectors, ['[data-testid="toggle-section-station"]']);
  assert.equal(getTourTarget(7, 'editor', null, 'inspector').drawerInWay, false);
  assert.deepEqual(getTourTarget(7, 'editor', null, 'library').selectors, ['[data-tour="close-library-drawer"]']);
});

test('tour completion is saved for the replay entry point', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
  });
  try {
    assert.equal(readTourSeen(), false);
    saveTourSeen();
    assert.equal(readTourSeen(), true);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('tour starts with workflow creation and offers skip and navigation controls', () => {
  const html = renderToStaticMarkup(
    <EditorTour activeView="editor" activeModal={null} activeDrawer={null} onClose={() => {}} />,
  );
  assert.match(html, /Create a workflow/);
  assert.match(html, /Editor tour · 1 of 10/);
  assert.match(html, /Skip tour/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>.*? Back<\/button>/);
});
