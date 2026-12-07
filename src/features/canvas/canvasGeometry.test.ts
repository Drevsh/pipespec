import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CanvasEdgePaths } from './CanvasEdgeLayer';
import { getStationWidth, zoomAtPoint } from './canvasGeometry';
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
