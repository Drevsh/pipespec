import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CanvasArtifactDependencies, CanvasEdgePaths } from './CanvasEdgeLayer';
import { CanvasToolbar } from './CanvasToolbar';
import { StationNodeCard } from './StationNodeCard';
import { PipelineCanvas } from '../../components/PipelineCanvas';
import { createInitialPipelineState } from '../../data/starterLibrary';
import { lintPipeline } from '../../utils/pipelineLinter';
import { boundsIntersect, buildEdgeGeometry, getStationWidth, selectionBounds, translateStationPositions, zoomAtPoint } from './canvasGeometry';
import type { CanvasStation } from '../../types/pipeline';

test('resized stations move outgoing edge origins and legacy stations retain their width', () => {
  const source: CanvasStation = {
    id: 'a', definitionId: 'a', label: 'A', x: 10, y: 20, width: 400, agentIds: [], skillIds: [],
  };
  const target: CanvasStation = {
    id: 'b', definitionId: 'b', label: 'B', x: 600, y: 20, agentIds: [], skillIds: [],
  };
  assert.equal(getStationWidth(target), 236);
  assert.equal(getStationWidth({ ...target, width: Infinity }), 236);
  const html = renderToStaticMarkup(createElement(CanvasEdgePaths, {
    edges: [{ id: 'edge', sourceId: 'a', targetId: 'b' }],
    stationMap: new Map([['a', source], ['b', target]]),
    selectedEdgeId: null,
    isDark: false,
    wireDrag: null,
    onSelectEdge: () => {},
    onSelectStation: () => {},
  }));
  assert.match(html, /M 410 76 C/);
});

test('moving a station group preserves offsets, including off-grid positions', () => {
  const positions = [{ id: 'a', x: 13, y: 25 }, { id: 'b', x: 320, y: -7 }];
  assert.deepEqual(translateStationPositions(positions, 11, -9), [
    { id: 'a', x: 24, y: 16 },
    { id: 'b', x: 331, y: -16 },
  ]);
  assert.deepEqual(positions, [{ id: 'a', x: 13, y: 25 }, { id: 'b', x: 320, y: -7 }]);
});

test('selection rectangles work in either direction and include intersecting stations', () => {
  const bounds = selectionBounds(150, 100, 50, 20);
  assert.deepEqual(bounds, { left: 50, top: 20, right: 150, bottom: 100 });
  assert.equal(boundsIntersect(bounds, { left: 140, top: 90, right: 200, bottom: 140 }), true);
  assert.equal(boundsIntersect(bounds, { left: 151, top: 90, right: 200, bottom: 140 }), false);
});

test('artifact links are visually distinct and follow station width', () => {
  const source: CanvasStation = {
    id: 'a', definitionId: 'a', label: 'Producer', x: 10, y: 100, width: 400, agentIds: [], skillIds: [],
  };
  const target: CanvasStation = {
    id: 'b', definitionId: 'b', label: 'Consumer', x: 600, y: 100, agentIds: [], skillIds: [],
  };
  const html = renderToStaticMarkup(createElement(CanvasArtifactDependencies, {
    dependencies: [{ sourceId: 'a', targetId: 'b', artifacts: ['spec.md'] }],
    stationMap: new Map([['a', source], ['b', target]]),
    isDark: false,
  }));
  assert.match(html, /Visual-only artifact dependencies/);
  assert.match(html, /M 210 100 C 210 28, 718 28, 718 100/);
  assert.match(html, /stroke-dasharray="5 4"/);
  assert.match(html, /Artifact: spec.md/);
  assert.match(html, /pointer-events-none/);
});

test('artifact links are hidden by default and the toolbar indicates when they are enabled', () => {
  const state = createInitialPipelineState();
  const report = lintPipeline(state);
  const canvasProps: ComponentProps<typeof PipelineCanvas> = {
    workflowId: 'test',
    stations: state.stations, edges: state.edges, definitions: state.definitions,
    selectedStationId: null, selectedEdgeId: null,
    onSelectStation: () => {}, onSelectEdge: () => {}, onMoveStation: () => {}, onResizeStation: () => {},
    onDropNewStation: () => {}, onAssignToStation: () => {}, onRemoveFromStation: () => {},
    onConnectStations: () => {}, onDeleteStation: () => {}, onDuplicateStation: () => {}, onEditStationDefinition: () => {}, onDeleteEdge: () => {},
    onOpenLibrary: () => {}, onOpenInspector: () => {}, onAutoLayout: () => {},
    onLoadStarterTemplate: () => {}, lintReport: report, onFocusLintTarget: () => {},
    diagnosticsOpen: false, onToggleDiagnostics: () => {}, shortcutsOpen: false, onToggleShortcuts: () => {},
  };
  const html = renderToStaticMarkup(createElement(PipelineCanvas, canvasProps));
  assert.match(html, /data-testid="canvas-view-menu-toggle"/);
  assert.doesNotMatch(html, /data-testid="canvas-clear-button"/);
  assert.doesNotMatch(html, /data-testid="artifact-dependency-/);
  assert.match(html, /data-testid="edge-/);

  const toolbar = renderToStaticMarkup(createElement(CanvasToolbar, {
    zoom: 1, stationCount: 1, selectedStationId: null, selectedEdgeId: null,
    canUndo: false, canRedo: false, undoLabel: null, redoLabel: null, lintReport: report,
    diagnosticsOpen: false, shortcutsOpen: false, snapToGridEnabled: true, showArtifactDependencies: true,
    defaultViewMenuOpen: true,
    onToggleDiagnostics: () => {}, onToggleShortcuts: () => {}, onZoomOut: () => {}, onZoomIn: () => {},
    onFitView: () => {}, onToggleArtifactDependencies: () => {}, onAutoLayout: () => {},
  }));
  assert.match(toolbar, /data-testid="artifact-links-toggle"[^>]*aria-pressed="true"/);
  assert.doesNotMatch(toolbar, /data-testid="canvas-clear-button"/);
});

test('phase frames and sticky notes render as canvas-only annotations', () => {
  const state = createInitialPipelineState();
  const report = lintPipeline(state);
  const html = renderToStaticMarkup(createElement(PipelineCanvas, {
    workflowId: 'annotation-test',
    pipelineState: state,
    stations: state.stations,
    edges: state.edges,
    canvasAnnotations: {
      phaseFrames: [{
        id: 'phase-build',
        label: 'Build phase',
        stationIds: [state.stations[0].id],
      }],
      stickyNotes: [{ id: 'note-design', text: 'Design-only', x: 400, y: 120 }],
    },
    definitions: state.definitions,
    selectedStationId: null,
    selectedEdgeId: null,
    onSelectStation: () => {},
    onSelectEdge: () => {},
    onMoveStation: () => {},
    onResizeStation: () => {},
    onDropNewStation: () => {},
    onAssignToStation: () => {},
    onRemoveFromStation: () => {},
    onConnectStations: () => {},
    onDeleteStation: () => {},
    onDuplicateStation: () => {},
    onEditStationDefinition: () => {},
    onDeleteEdge: () => {},
    onOpenLibrary: () => {},
    onOpenInspector: () => {},
    onAutoLayout: () => {},
    onLoadStarterTemplate: () => {},
    lintReport: report,
    onFocusLintTarget: () => {},
    diagnosticsOpen: false,
    onToggleDiagnostics: () => {},
    shortcutsOpen: false,
    onToggleShortcuts: () => {},
  }));
  assert.match(html, /data-testid="canvas-phase-frame-phase-build"/);
  assert.match(html, /value="Build phase"/);
  assert.match(html, /data-testid="canvas-sticky-note-note-design"/);
  assert.match(html, /Design-only/);
});

test('canvas warns on missing inputs and clears warnings when an upstream station provides them', () => {
  const state = createInitialPipelineState();
  const consumer = state.stations.find((station) => station.id === 'st-impl')!;
  const producer = state.stations.find((station) => station.id === 'st-intake')!;
  const definitions = state.definitions.map((definition) =>
    definition.id === consumer.definitionId
      ? { ...definition, inputs: [...(definition.inputs || []), 'missing.md'] }
      : definition,
  );
  const renderCanvas = (defs: typeof definitions) => renderToStaticMarkup(createElement(PipelineCanvas, {
    workflowId: 'test',
    stations: state.stations, edges: state.edges, definitions: defs,
    selectedStationId: null, selectedEdgeId: null,
    onSelectStation: () => {}, onSelectEdge: () => {}, onMoveStation: () => {}, onResizeStation: () => {},
    onDropNewStation: () => {}, onAssignToStation: () => {}, onRemoveFromStation: () => {},
    onConnectStations: () => {}, onDeleteStation: () => {}, onDuplicateStation: () => {}, onEditStationDefinition: () => {}, onDeleteEdge: () => {},
    onOpenLibrary: () => {}, onOpenInspector: () => {}, onAutoLayout: () => {},
    onLoadStarterTemplate: () => {}, lintReport: lintPipeline({ ...state, definitions: defs }), onFocusLintTarget: () => {},
    diagnosticsOpen: false, onToggleDiagnostics: () => {}, shortcutsOpen: false, onToggleShortcuts: () => {},
  }));
  const missing = renderCanvas(definitions);
  assert.match(missing, /aria-label="1 missing input"[^>]*group-open:hidden/);
  assert.match(missing, /<li[^>]*bg-amber-50[^>]*><span[^>]*>IN :<\/span><span[^>]*>missing\.md<\/span>/);
  assert.match(missing, />missing\.md<\/span><button[^>]*aria-label="Show missing input diagnostic for missing\.md"/);
  assert.match(missing, /aria-label="Show missing input diagnostic for missing\.md"[^>]*><span[^>]*bg-amber-600/);
  assert.match(missing, /\d+ of \d+ inputs matched/);
  assert.match(missing, /\d+ external inputs?/);
  assert.doesNotMatch(missing, />\s*Missing\s*</);

  const satisfied = renderCanvas(definitions.map((definition) =>
    definition.id === producer.definitionId
      ? { ...definition, outputs: [...(definition.outputs || []), 'missing.md'] }
      : definition,
  ));
  assert.doesNotMatch(satisfied, /aria-label="Show missing input diagnostic for missing\.md"/);
  assert.doesNotMatch(satisfied, /aria-label="1 missing input"/);
  assert.match(satisfied, />missing\.md<\/span><span[^>]*aria-label="Input matched upstream"[^>]*bg-emerald-600/);
  assert.match(satisfied, />missing\.md<\/span><span[^>]*aria-label="Output used downstream"[^>]*bg-emerald-600/);
  assert.doesNotMatch(satisfied, />Raw user brief<\/span><span[^>]*aria-label="Input matched upstream"/);
});

test('station inputs and outputs render collapsed with labels, scrolling, and an empty state', () => {
  const props: ComponentProps<typeof StationNodeCard> = {
    station: { id: 'a', definitionId: 'a', label: 'A', x: 0, y: 0, agentIds: [], skillIds: [] },
    definition: {
      id: 'a', kind: 'station', name: 'A', filename: 'a.md', description: '', tags: [], content: '',
      inputs: [' input-file1.md ', '', 'input-file2.md'],
      outputs: [' result.md ', ''],
    },
    assignedAgents: [], assignedSkills: [], orderNum: 1, isSelected: false, isHighlighted: false,
    isDropTarget: false, isDraggingAssignable: false, isConnectTargetCandidate: false, isWireSourceActive: false,
    isDraggingNode: false, isResizing: false, zoom: 1, draggingDefinition: null,
    onDragEnter: () => {}, onDragOver: () => {}, onDragLeave: () => {}, onDrop: () => {},
    onClickStation: () => {}, onInputPortClick: () => {}, onStartWireFromOutput: () => {},
    onStartNodeDrag: () => {}, onPreviewWidth: () => {}, onResizeStation: () => {},
    onDeleteStation: () => {}, onRemoveFromStation: () => {}, onOpenDiagnostics: () => {},
  };
  const html = renderToStaticMarkup(createElement(StationNodeCard, props));
  assert.match(html, /<details data-station-artifacts="true" class="group">/);
  assert.match(html, /Inputs &amp; outputs \(3\)/);
  assert.match(html, /data-canvas-scroll="true"/);
  assert.match(html, />IN :<\/span><span[^>]*>input-file1\.md<\/span>/);
  assert.match(html, />IN :<\/span><span[^>]*>input-file2\.md<\/span>/);
  assert.match(html, />OUT:<\/span><span[^>]*>result\.md<\/span>/);

  const inputsOnly = renderToStaticMarkup(createElement(StationNodeCard, {
    ...props, definition: { ...props.definition!, outputs: [] },
  }));
  assert.match(inputsOnly, /Inputs &amp; outputs \(2\)/);
  assert.doesNotMatch(inputsOnly, /No declared inputs or outputs/);

  const outputsOnly = renderToStaticMarkup(createElement(StationNodeCard, {
    ...props, definition: { ...props.definition!, inputs: [] },
  }));
  assert.match(outputsOnly, /Inputs &amp; outputs \(1\)/);
  assert.match(outputsOnly, />OUT:<\/span><span[^>]*>result\.md<\/span>/);

  const empty = renderToStaticMarkup(createElement(StationNodeCard, { ...props, definition: undefined }));
  assert.match(empty, /Inputs &amp; outputs \(0\)/);
  assert.match(empty, /No declared inputs or outputs/);
});

test('wheel zoom keeps the canvas point under the pointer stationary', () => {
  const pan = { x: 120, y: -30 };
  const point = { x: 400, y: 200 };
  const result = zoomAtPoint(0.94, pan, point, -120);
  assert.ok(result.zoom > 0.94);
  assert.ok(Math.abs((point.x - result.pan.x) / result.zoom - (point.x - pan.x) / 0.94) < 1e-10);
  assert.ok(Math.abs((point.y - result.pan.y) / result.zoom - (point.y - pan.y) / 0.94) < 1e-10);
});

test('wheel zoom respects both limits without moving the canvas at a limit', () => {
  const pan = { x: 12, y: 34 };
  const point = { x: 300, y: 200 };
  assert.deepEqual(zoomAtPoint(1.5, pan, point, -1000), { zoom: 1.5, pan });
  assert.deepEqual(zoomAtPoint(0.35, pan, point, 1000), { zoom: 0.35, pan });
  assert.equal(zoomAtPoint(1, pan, point, -10000).zoom, 1.5);
  assert.equal(zoomAtPoint(1, pan, point, 10000).zoom, 0.35);
});

test('wrap-around multi-row edge routes through the clear inter-row gutter below upper cards', () => {
  const upperLeft = { id: 'st-1', left: 48, top: 72, right: 284, bottom: 292 };
  const upperRight = { id: 'st-2', left: 392, top: 72, right: 628, bottom: 298 };
  const lowerLeft = { id: 'st-3', left: 48, top: 360, right: 284, bottom: 580 };
  const geom = buildEdgeGeometry(628, 128, 48, 416, {
    sourceBox: upperRight,
    targetBox: lowerLeft,
    obstacles: [upperLeft, upperRight, lowerLeft],
  });

  // Label must sit cleanly in the gutter between upperRight.bottom (298) and lowerLeft.top (360)
  assert.ok(
    geom.labelY >= upperRight.bottom && geom.labelY <= lowerLeft.top,
    `Expected labelY (${geom.labelY}) inside gutter [${upperRight.bottom}, ${lowerLeft.top}]`,
  );
  // Path uses rounded polyline corners rather than S-curve dipping into cards
  assert.match(geom.path, /Q /);
});

