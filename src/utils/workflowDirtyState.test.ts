import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState } from '../data/starterLibrary';
import {
  computeWorkflowContentFingerprint,
  hasWorkflowUnpublishedChanges,
} from './workflowDirtyState';

test('ignores catalog definitions changes when computing workflow dirty state', () => {
  const base = createInitialPipelineState();
  const withExtraCatalogDef = {
    ...base,
    definitions: [
      ...base.definitions,
      {
        id: 'extra-def',
        kind: 'skill' as const,
        name: 'Extra',
        filename: 'extra.md',
        description: '',
        tags: [],
        content: '',
      },
    ],
  };

  assert.equal(
    computeWorkflowContentFingerprint(base),
    computeWorkflowContentFingerprint(withExtraCatalogDef),
  );
  assert.equal(hasWorkflowUnpublishedChanges(withExtraCatalogDef, base), false);
});

test('detects local station, edge, and workflow edits compared to published snapshot', () => {
  const published = createInitialPipelineState();
  assert.equal(hasWorkflowUnpublishedChanges(published, null), false);

  const renamedStation = {
    ...published,
    stations: published.stations.map((s, idx) =>
      idx === 0 ? { ...s, label: 'Renamed Intake' } : s,
    ),
  };
  assert.equal(hasWorkflowUnpublishedChanges(renamedStation, published), true);

  const updatedWorkflow = {
    ...published,
    workflow: { ...published.workflow, description: 'Updated description' },
  };
  assert.equal(hasWorkflowUnpublishedChanges(updatedWorkflow, published), true);

  const updatedAnnotation = {
    ...published,
    canvasAnnotations: {
      phaseFrames: [],
      stickyNotes: [{ id: 'note', text: 'Design note', x: 10, y: 20 }],
    },
  };
  assert.equal(hasWorkflowUnpublishedChanges(updatedAnnotation, published), true);
});
