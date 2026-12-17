import type {
  CanvasStation,
  PipelineEdge,
  PipelineState,
} from '../types/pipeline';
import {
  buildArtifactDependencyGeometry,
  buildEdgeGeometry,
  DEFAULT_STATION_HEIGHT,
  getStationWidth,
  PORT_OFFSET_Y,
  type EdgeObstacleBox,
} from '../features/canvas/canvasGeometry';
import { findArtifactDependencies } from './artifactContracts';
import {
  formatEdgeSummary,
  generateMermaidFlowchart,
} from './workflowMermaid';

export { generateMermaidFlowchart } from './workflowMermaid';

export type DiagramTheme = 'auto' | 'light' | 'dark' | 'transparent';
export type MermaidDirection = 'LR' | 'TD';

export interface DiagramExportOptions {
  theme: DiagramTheme;
  includeTitle: boolean;
  includeArtifactLinks: boolean;
  mermaidDirection: MermaidDirection;
}

export const DEFAULT_DIAGRAM_EXPORT_OPTIONS: DiagramExportOptions = {
  theme: 'auto',
  includeTitle: true,
  includeArtifactLinks: false,
  mermaidDirection: 'LR',
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function resolveTheme(theme: DiagramTheme, isDark: boolean): Exclude<DiagramTheme, 'auto'> {
  return theme === 'auto' ? (isDark ? 'dark' : 'light') : theme;
}


interface SvgPalette {
  background: string | null;
  surface: string;
  text: string;
  muted: string;
  border: string;
  defaultEdge: string;
  passEdge: string;
  failEdge: string;
  retryEdge: string;
  approval: string;
  artifact: string;
}

function getSvgPalette(theme: Exclude<DiagramTheme, 'auto'>): SvgPalette {
  if (theme === 'dark') {
    return {
      background: '#0F172A',
      surface: '#1E293B',
      text: '#F8FAFC',
      muted: '#CBD5E1',
      border: '#475569',
      defaultEdge: '#64748B',
      passEdge: '#34D399',
      failEdge: '#FB7185',
      retryEdge: '#FBBF24',
      approval: '#A78BFA',
      artifact: '#2DD4BF',
    };
  }
  if (theme === 'transparent') {
    return {
      background: null,
      surface: '#FFFFFF',
      text: '#0F172A',
      muted: '#475569',
      border: '#CBD5E1',
      defaultEdge: '#94A3B8',
      passEdge: '#059669',
      failEdge: '#DC2626',
      retryEdge: '#D97706',
      approval: '#7C3AED',
      artifact: '#0F766E',
    };
  }
  return {
    background: '#FFFFFF',
    surface: '#FFFFFF',
    text: '#0F172A',
    muted: '#475569',
    border: '#CBD5E1',
    defaultEdge: '#94A3B8',
    passEdge: '#059669',
    failEdge: '#DC2626',
    retryEdge: '#D97706',
    approval: '#7C3AED',
    artifact: '#0F766E',
  };
}

function edgePalette(edge: PipelineEdge, palette: SvgPalette): { stroke: string; dash?: string } {
  switch (edge.conditionType) {
    case 'on-pass':
      return { stroke: palette.passEdge };
    case 'on-fail':
      return { stroke: palette.failEdge };
    case 'retry':
      return { stroke: palette.retryEdge, dash: '7 5' };
    default:
      return { stroke: palette.defaultEdge };
  }
}

function stationHeight(station: CanvasStation): number {
  return DEFAULT_STATION_HEIGHT;
}

function shiftSvgPath(path: string, offsetX: number, offsetY: number): string {
  return path.replace(
    /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)?/g,
    (_match, x: string, y?: string) => y === undefined
      ? x
      : `${Number(x) + offsetX} ${Number(y) + offsetY}`,
  );
}

export function generateDiagramSvg(
  state: PipelineState,
  options: DiagramExportOptions,
  isDark = false,
): string {
  if (state.stations.length === 0) {
    throw new Error('Add at least one station to the canvas to export a diagram');
  }

  const theme = resolveTheme(options.theme, isDark);
  const palette = getSvgPalette(theme);
  const stationMap = new Map(state.stations.map((station) => [station.id, station]));
  const defMap = new Map(state.definitions.map((definition) => [definition.id, definition]));
  const boxes: EdgeObstacleBox[] = state.stations.map((station) => ({
    id: station.id,
    left: station.x,
    top: station.y,
    right: station.x + getStationWidth(station),
    bottom: station.y + stationHeight(station),
  }));
  const boxById = new Map(boxes.map((box) => [box.id, box]));

  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const station of state.stations) {
    left = Math.min(left, station.x);
    top = Math.min(top, station.y);
    right = Math.max(right, station.x + getStationWidth(station));
    bottom = Math.max(bottom, station.y + stationHeight(station));
  }

  const title = state.workflow.title.trim() || 'Untitled AI Pipeline';
  const titleHeight = options.includeTitle ? 62 : 0;
  top -= titleHeight;
  left -= 40;
  right += 40;
  bottom += 54;

  const artifactDependencies = options.includeArtifactLinks
    ? findArtifactDependencies(state.stations, state.edges, state.definitions)
    : [];
  for (const dependency of artifactDependencies) {
    const source = stationMap.get(dependency.sourceId);
    const target = stationMap.get(dependency.targetId);
    if (!source || !target) continue;
    const geometry = buildArtifactDependencyGeometry(source, target);
    top = Math.min(top, geometry.labelY - 24, source.y - 90);
  }

  const width = Math.ceil(right - left);
  const height = Math.ceil(bottom - top);
  const offsetX = -left;
  const offsetY = -top;
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}">`);
  parts.push('<defs>');
  parts.push('<marker id="arrow" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto"><path d="M 0 1 L 8 4.5 L 0 8 z" fill="context-stroke"/></marker>');
  parts.push('</defs>');
  if (palette.background) {
    parts.push(`<rect width="${width}" height="${height}" fill="${palette.background}"/>`);
  }

  if (options.includeTitle) {
    parts.push(`<text x="${16}" y="${Math.max(24, offsetY - 32)}" fill="${palette.text}" font-family="Plus Jakarta Sans, DM Sans, system-ui, sans-serif" font-size="20" font-weight="700">${escapeXml(title)}</text>`);
  }

  for (const edge of state.edges) {
    const source = stationMap.get(edge.sourceId);
    const target = stationMap.get(edge.targetId);
    if (!source || !target) continue;
    const x1 = source.x + getStationWidth(source);
    const y1 = source.y + PORT_OFFSET_Y;
    const x2 = target.x;
    const y2 = target.y + PORT_OFFSET_Y;
    const geometry = buildEdgeGeometry(x1, y1, x2, y2, {
      sourceBox: boxById.get(source.id),
      targetBox: boxById.get(target.id),
      obstacles: boxes,
    });
    const style = edgePalette(edge, palette);
    const shiftedPath = shiftSvgPath(geometry.path, offsetX, offsetY);
    parts.push(`<path d="${shiftedPath}" fill="none" stroke="${style.stroke}" stroke-width="2"${style.dash ? ` stroke-dasharray="${style.dash}"` : ''} marker-end="url(#arrow)" style="color:${style.stroke}"/>`);

    const summary = formatEdgeSummary(edge);
    if (summary) {
      const labelX = geometry.labelX + offsetX;
      const labelY = geometry.labelY + offsetY - 4;
      parts.push(`<rect x="${labelX - 4}" y="${labelY - 12}" width="${Math.min(220, escapeXml(summary).length * 7 + 8)}" height="18" rx="3" fill="${palette.surface}" stroke="${palette.border}"/>`);
      parts.push(`<text x="${labelX}" y="${labelY}" fill="${palette.muted}" font-family="DM Sans, system-ui, sans-serif" font-size="10">${escapeXml(summary)}</text>`);
    }
  }

  for (const dependency of artifactDependencies) {
    const source = stationMap.get(dependency.sourceId);
    const target = stationMap.get(dependency.targetId);
    if (!source || !target) continue;
    const geometry = buildArtifactDependencyGeometry(source, target);
    const shifted = shiftSvgPath(geometry.path, offsetX, offsetY);
    parts.push(`<path d="${shifted}" fill="none" stroke="${palette.artifact}" stroke-width="1.5" stroke-dasharray="6 5"/>`);
  }

  for (const [index, station] of state.stations.entries()) {
    const widthPx = getStationWidth(station);
    const heightPx = stationHeight(station);
    const x = station.x + offsetX;
    const y = station.y + offsetY;
    const def = defMap.get(station.definitionId);
    const agents = station.agentIds.map((id) => defMap.get(id)?.name).filter(Boolean) as string[];
    const skills = station.skillIds.map((id) => defMap.get(id)?.name).filter(Boolean) as string[];
    parts.push(`<g>`);
    parts.push(`<rect x="${x}" y="${y}" width="${widthPx}" height="${heightPx}" rx="10" fill="${palette.surface}" stroke="${palette.border}" stroke-width="1.5"/>`);
    parts.push(`<rect x="${x + 12}" y="${y + 12}" width="34" height="22" rx="4" fill="${palette.text}" opacity="0.08"/>`);
    parts.push(`<text x="${x + 29}" y="${y + 27}" fill="${palette.text}" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700" text-anchor="middle">${index + 1}</text>`);
    const label = station.optional ? `${station.label} (optional)` : station.label;
    parts.push(`<text x="${x + 58}" y="${y + 29}" fill="${palette.text}" font-family="Plus Jakarta Sans, DM Sans, system-ui, sans-serif" font-size="14" font-weight="700">${escapeXml(label)}</text>`);
    const badges: string[] = [...agents.map((name) => `Agent: ${name}`), ...skills.map((name) => `Skill: ${name}`)];
    let badgeY = y + 58;
    if (def?.description) {
      parts.push(`<text x="${x + 16}" y="${badgeY}" fill="${palette.muted}" font-family="DM Sans, system-ui, sans-serif" font-size="10">${escapeXml(def.description.slice(0, 70))}</text>`);
      badgeY += 22;
    }
    for (const badge of badges.slice(0, 4)) {
      const badgeWidth = Math.min(widthPx - 32, escapeXml(badge).length * 6 + 16);
      parts.push(`<rect x="${x + 16}" y="${badgeY - 12}" width="${badgeWidth}" height="18" rx="3" fill="${palette.surface}" stroke="${palette.border}"/>`);
      parts.push(`<text x="${x + 24}" y="${badgeY}" fill="${palette.muted}" font-family="DM Sans, system-ui, sans-serif" font-size="9">${escapeXml(badge)}</text>`);
      badgeY += 22;
    }
    parts.push('</g>');
  }

  // Legend strip
  const legendY = height - 28;
  const legendItems = [
    ['Standard', palette.defaultEdge],
    ['On Pass', palette.passEdge],
    ['On Fail', palette.failEdge],
    ['Retry', palette.retryEdge],
  ] as const;
  let legendX = 16;
  for (const [label, color] of legendItems) {
    parts.push(`<line x1="${legendX}" y1="${legendY}" x2="${legendX + 18}" y2="${legendY}" stroke="${color}" stroke-width="3"/>`);
    parts.push(`<text x="${legendX + 24}" y="${legendY + 4}" fill="${palette.muted}" font-family="DM Sans, system-ui, sans-serif" font-size="9">${label}</text>`);
    legendX += label === 'Standard' ? 92 : 82;
  }

  parts.push('</svg>');
  return parts.join('');
}

export function slugifyDiagramName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return slug || 'pipeline-diagram';
}

export async function copyText(value: string): Promise<void> {
  if (!navigator.clipboard?.writeText) {
    throw new Error('Clipboard access is not available in this browser');
  }
  await navigator.clipboard.writeText(value);
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadDiagramPng(svg: string, filename: string): Promise<void> {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Could not rasterize the SVG'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth * 2;
    canvas.height = image.naturalHeight * 2;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas rasterization is not available');
    context.scale(2, 2);
    context.drawImage(image, 0, 0);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error('Could not create the PNG')), 'image/png');
    });
    const pngUrl = URL.createObjectURL(pngBlob);
    const anchor = document.createElement('a');
    anchor.href = pngUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
  } finally {
    URL.revokeObjectURL(url);
  }
}
