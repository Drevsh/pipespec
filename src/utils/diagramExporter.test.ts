import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState } from '../data/starterLibrary';
import {
  DEFAULT_DIAGRAM_EXPORT_OPTIONS,
  generateDiagramSvg,
  generateMermaidFlowchart,
  slugifyDiagramName,
} from './diagramExporter';

test('SVG export escapes labels and supports empty-canvas guard', () => {
  const state = createInitialPipelineState();
  assert.throws(
    () => generateDiagramSvg({ ...state, stations: [] }, DEFAULT_DIAGRAM_EXPORT_OPTIONS),
    /Add at least one station/,
  );

  state.workflow.title = 'R&D <Pipeline>';
  if (state.stations[0]) {
    state.stations[0].label = 'Build <&> "Ship"';
  }
  const svg = generateDiagramSvg(state, DEFAULT_DIAGRAM_EXPORT_OPTIONS, false);
  assert.match(svg, /^<svg /);
  assert.match(svg, /R&amp;D &lt;Pipeline&gt;/);
  assert.match(svg, /Build &lt;&amp;&gt; &quot;Ship&quot;/);
  assert.match(svg, /viewBox=/);
});

test('SVG palettes and Mermaid directions are deterministic', () => {
  const state = createInitialPipelineState();
  const light = generateDiagramSvg(state, { ...DEFAULT_DIAGRAM_EXPORT_OPTIONS, theme: 'light' });
  const dark = generateDiagramSvg(state, { ...DEFAULT_DIAGRAM_EXPORT_OPTIONS, theme: 'dark' });
  const transparent = generateDiagramSvg(state, { ...DEFAULT_DIAGRAM_EXPORT_OPTIONS, theme: 'transparent' });
  assert.match(light, /fill="#FFFFFF"/);
  assert.match(dark, /fill="#0F172A"/);
  assert.doesNotMatch(transparent, /<rect width="[^"]+" height="[^"]+" fill="#FFFFFF"/);
  assert.match(generateMermaidFlowchart(state, 'LR'), /^flowchart LR/);
  assert.match(generateMermaidFlowchart(state, 'TD'), /^flowchart TD/);
  assert.match(generateMermaidFlowchart(state, 'LR'), /In:/);
  assert.match(generateMermaidFlowchart(state, 'LR'), /Out:/);
  assert.equal(slugifyDiagramName('Release & Deploy'), 'release-deploy');
});
