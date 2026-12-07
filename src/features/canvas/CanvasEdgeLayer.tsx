import { RotateCcw, ShieldCheck } from 'lucide-react';
import type { CanvasStation, PipelineEdge } from '../../types/pipeline';
import type { ArtifactDependency } from '../../utils/artifactContracts';
import { formatEdgeSummary } from '../../utils/workflowGenerator';
import {
  PORT_OFFSET_Y,
  getStationWidth,
  buildEdgeGeometry,
  type WireDragState,
} from './canvasGeometry';

interface CanvasArtifactDependenciesProps {
  dependencies: ArtifactDependency[];
  stationMap: Map<string, CanvasStation>;
  isDark: boolean;
}

export function CanvasArtifactDependencies({
  dependencies,
  stationMap,
  isDark,
}: CanvasArtifactDependenciesProps) {
  if (dependencies.length === 0) return null;
  const color = isDark ? '#2DD4BF' : '#0F766E';
  return (
    <svg
      role="img"
      aria-label="Visual-only artifact dependencies"
      className="absolute overflow-visible pointer-events-none"
      style={{ left: 0, top: 0, width: 1, height: 1 }}
    >
      <defs>
        <marker id="artifact-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
          <path d="M 0 0.5 L 7.5 4 L 0 7.5 z" fill={color} />
        </marker>
      </defs>
      {dependencies.map((dependency) => {
        const source = stationMap.get(dependency.sourceId);
        const target = stationMap.get(dependency.targetId);
        if (!source || !target) return null;
        const x1 = source.x + getStationWidth(source) / 2;
        const x2 = target.x + getStationWidth(target) / 2;
        const y1 = source.y;
        const y2 = target.y;
        const label = dependency.artifacts.join(', ');
        const shortLabel = label.length > 50 ? `${label.slice(0, 47)}...` : label;
        return (
          <g key={JSON.stringify([source.id, target.id])} data-testid={`artifact-dependency-${source.id}-${target.id}`}>
            <title>{`${source.label} provides ${label} to ${target.label} (visual only)`}</title>
            <path
              d={`M ${x1} ${y1} C ${x1} ${y1 - 72}, ${x2} ${y2 - 72}, ${x2} ${y2}`}
              fill="none"
              stroke={color}
              strokeWidth="1.75"
              strokeDasharray="5 4"
              markerEnd="url(#artifact-arrow)"
            />
            <text
              x={(x1 + x2) / 2}
              y={(y1 + y2) / 2 - 60}
              textAnchor="middle"
              fill={color}
              stroke={isDark ? '#020617' : '#f8fafc'}
              strokeWidth="4"
              paintOrder="stroke"
              fontSize="11"
              fontFamily="monospace"
            >
              {`Artifact: ${shortLabel}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

interface CanvasEdgePathsProps {
  edges: PipelineEdge[];
  stationMap: Map<string, CanvasStation>;
  selectedEdgeId: string | null;
  isDark: boolean;
  wireDrag: WireDragState | null;
  onSelectEdge: (edgeId: string | null) => void;
  onSelectStation: (stationId: string | null) => void;
}

export function CanvasEdgePaths({
  edges,
  stationMap,
  selectedEdgeId,
  isDark,
  wireDrag,
  onSelectEdge,
  onSelectStation,
}: CanvasEdgePathsProps) {
  return (
    <svg
      className="absolute overflow-visible pointer-events-none"
      style={{ left: 0, top: 0, width: 1, height: 1 }}
    >
      <defs>
        <marker
          id="edge-arrow"
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="4"
          orient="auto"
        >
          <path d="M 0 0.5 L 7.5 4 L 0 7.5 z" fill={isDark ? '#94A3B8' : '#64748B'} />
        </marker>
        <marker
          id="edge-arrow-selected"
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="4"
          orient="auto"
        >
          <path d="M 0 0.5 L 7.5 4 L 0 7.5 z" fill={isDark ? '#60A5FA' : '#1D4ED8'} />
        </marker>
        <marker
          id="edge-arrow-pass"
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="4"
          orient="auto"
        >
          <path d="M 0 0.5 L 7.5 4 L 0 7.5 z" fill={isDark ? '#34D399' : '#16A34A'} />
        </marker>
        <marker
          id="edge-arrow-fail"
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="4"
          orient="auto"
        >
          <path d="M 0 0.5 L 7.5 4 L 0 7.5 z" fill={isDark ? '#F87171' : '#DC2626'} />
        </marker>
        <marker
          id="edge-arrow-retry"
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="4"
          orient="auto"
        >
          <path d="M 0 0.5 L 7.5 4 L 0 7.5 z" fill={isDark ? '#FBBF24' : '#D97706'} />
        </marker>
      </defs>

      {edges.map((edge) => {
        const source = stationMap.get(edge.sourceId);
        const target = stationMap.get(edge.targetId);
        if (!source || !target) return null;

        const x1 = source.x + getStationWidth(source);
        const y1 = source.y + PORT_OFFSET_Y;
        const x2 = target.x;
        const y2 = target.y + PORT_OFFSET_Y;
        const { path: pathD } = buildEdgeGeometry(x1, y1, x2, y2);
        const isSelected = selectedEdgeId === edge.id;
        const cond = edge.conditionType || 'default';

        let strokeColor = isDark ? '#94A3B8' : '#64748B';
        let markerUrl = 'url(#edge-arrow)';
        if (isSelected) {
          strokeColor = isDark ? '#60A5FA' : '#1D4ED8';
          markerUrl = 'url(#edge-arrow-selected)';
        } else if (cond === 'on-pass') {
          strokeColor = isDark ? '#34D399' : '#16A34A';
          markerUrl = 'url(#edge-arrow-pass)';
        } else if (cond === 'on-fail') {
          strokeColor = isDark ? '#F87171' : '#DC2626';
          markerUrl = 'url(#edge-arrow-fail)';
        } else if (cond === 'retry') {
          strokeColor = isDark ? '#FBBF24' : '#D97706';
          markerUrl = 'url(#edge-arrow-retry)';
        }

        return (
          <g key={edge.id} data-testid={`edge-${edge.id}`}>
            {/* Invisible thick hit target */}
            <path
              data-edge-id={edge.id}
              d={pathD}
              fill="none"
              stroke="transparent"
              strokeWidth={18}
              className="pointer-events-auto cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                onSelectEdge(edge.id);
                onSelectStation(null);
              }}
            />
            {/* Visible Bezier edge */}
            <path
              d={pathD}
              fill="none"
              stroke={strokeColor}
              strokeWidth={isSelected ? 2.5 : 1.85}
              strokeDasharray={cond === 'retry' ? '6 4' : undefined}
              markerEnd={markerUrl}
              className="pointer-events-none transition-colors"
            />
          </g>
        );
      })}

      {/* Live in-progress connection wire */}
      {wireDrag && (
        <path
          d={
            buildEdgeGeometry(
              wireDrag.startX,
              wireDrag.startY,
              wireDrag.currentX,
              wireDrag.currentY,
            ).path
          }
          fill="none"
          stroke={isDark ? '#60A5FA' : '#1D4ED8'}
          strokeWidth={2}
          strokeDasharray="6 4"
          markerEnd="url(#edge-arrow-selected)"
        />
      )}
    </svg>
  );
}

interface CanvasEdgeLabelsProps {
  edges: PipelineEdge[];
  stationMap: Map<string, CanvasStation>;
  selectedEdgeId: string | null;
  onSelectEdge: (edgeId: string | null) => void;
  onSelectStation: (stationId: string | null) => void;
}

export function CanvasEdgeLabels({
  edges,
  stationMap,
  selectedEdgeId,
  onSelectEdge,
  onSelectStation,
}: CanvasEdgeLabelsProps) {
  return (
    <>
      {edges.map((edge) => {
        const summary = formatEdgeSummary(edge);
        if (!summary) return null;
        const source = stationMap.get(edge.sourceId);
        const target = stationMap.get(edge.targetId);
        if (!source || !target) return null;

        const x1 = source.x + getStationWidth(source);
        const y1 = source.y + PORT_OFFSET_Y;
        const x2 = target.x;
        const y2 = target.y + PORT_OFFSET_Y;
        const { labelX, labelY } = buildEdgeGeometry(x1, y1, x2, y2);
        const isSelected = selectedEdgeId === edge.id;
        const cond = edge.conditionType || 'default';

        let badgeClasses =
          'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500';
        if (isSelected) {
          badgeClasses =
            'bg-blue-50 dark:bg-blue-950 border-blue-600 dark:border-blue-400 text-blue-800 dark:text-blue-200 font-medium';
        } else if (cond === 'on-pass') {
          badgeClasses =
            'bg-emerald-50 dark:bg-emerald-950/90 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200';
        } else if (cond === 'on-fail') {
          badgeClasses =
            'bg-red-50 dark:bg-red-950/90 border-red-300 dark:border-red-700 text-red-800 dark:text-red-200';
        } else if (cond === 'retry') {
          badgeClasses =
            'bg-amber-50 dark:bg-amber-950/90 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200';
        } else if (edge.requiresApproval) {
          badgeClasses =
            'bg-blue-50/90 dark:bg-blue-950/80 border-blue-300 dark:border-blue-700 text-blue-800 dark:text-blue-200';
        }

        return (
          <button
            key={`label-${edge.id}`}
            type="button"
            data-edge-id={edge.id}
            data-testid={`edge-label-${edge.id}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelectEdge(edge.id);
              onSelectStation(null);
            }}
            style={{
              transform: `translate(${labelX}px, ${labelY}px) translate(-50%, -50%)`,
            }}
            className={`absolute top-0 left-0 inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono text-[10.5px] whitespace-nowrap transition-colors shadow-2xs ${badgeClasses}`}
          >
            {cond === 'retry' && (
              <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
            )}
            {edge.requiresApproval && (
              <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
            )}
            <span>{summary}</span>
          </button>
        );
      })}
    </>
  );
}
