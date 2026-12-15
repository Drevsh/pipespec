import { AlertCircle, AlertTriangle, Lock } from 'lucide-react';
import type { CanvasStation, PipelineEdge } from '../../types/pipeline';
import type { ArtifactDependency } from '../../utils/artifactContracts';
import type { LintDiagnostic } from '../../utils/pipelineLinter';
import {
  buildArtifactDependencyGeometry,
  buildEdgeGeometry,
  DEFAULT_STATION_HEIGHT,
  getStationWidth,
  PORT_OFFSET_Y,
  type EdgeObstacleBox,
  type WireDragState,
} from './canvasGeometry';

export type { WireDragState };

interface EdgeStrokeStyle {
  stroke: string;
  markerEnd: string;
  dash?: string;
}

function getEdgeStrokeStyle(
  edge: PipelineEdge,
  isSelected: boolean,
  isDark: boolean,
  hasError: boolean,
  hasWarning: boolean,
): EdgeStrokeStyle {
  if (isSelected) {
    return {
      stroke: isDark ? '#60A5FA' : '#1D4ED8',
      markerEnd: 'url(#arrow-selected)',
      dash: edge.conditionType === 'retry' ? '6 4' : undefined,
    };
  }
  if (hasError) {
    return {
      stroke: isDark ? '#F87171' : '#DC2626',
      markerEnd: 'url(#arrow-fail)',
      dash: edge.conditionType === 'retry' ? '6 4' : undefined,
    };
  }
  switch (edge.conditionType) {
    case 'on-pass':
      return {
        stroke: isDark ? '#34D399' : '#059669',
        markerEnd: 'url(#arrow-pass)',
      };
    case 'on-fail':
      return {
        stroke: isDark ? '#FB7185' : '#DC2626',
        markerEnd: 'url(#arrow-fail)',
      };
    case 'retry':
      return {
        stroke: isDark ? '#FBBF24' : '#D97706',
        markerEnd: 'url(#arrow-retry)',
        dash: '6 4',
      };
    default:
      if (hasWarning) {
        return {
          stroke: isDark ? '#FBBF24' : '#D97706',
          markerEnd: 'url(#arrow-retry)',
        };
      }
      return {
        stroke: isDark ? '#64748B' : '#94A3B8',
        markerEnd: 'url(#arrow-default)',
      };
  }
}

export function buildObstacleBoxes(
  stationMap: Map<string, CanvasStation>,
  stationHeights?: Record<string, number>,
): { boxes: EdgeObstacleBox[]; byId: Map<string, EdgeObstacleBox> } {
  const boxes: EdgeObstacleBox[] = [];
  const byId = new Map<string, EdgeObstacleBox>();
  for (const st of stationMap.values()) {
    const box: EdgeObstacleBox = {
      id: st.id,
      left: st.x,
      top: st.y,
      right: st.x + getStationWidth(st),
      bottom: st.y + (stationHeights?.[st.id] || DEFAULT_STATION_HEIGHT),
    };
    boxes.push(box);
    byId.set(st.id, box);
  }
  return { boxes, byId };
}

interface CanvasEdgePathsProps {
  edges: PipelineEdge[];
  stationMap: Map<string, CanvasStation>;
  stationHeights?: Record<string, number>;
  selectedEdgeId: string | null;
  edgeDiagnosticsById?: Map<string, LintDiagnostic[]>;
  isDark: boolean;
  wireDrag: WireDragState | null;
  onSelectEdge: (edgeId: string) => void;
  onSelectStation: (stationId: string | null) => void;
}

export function CanvasEdgePaths({
  edges,
  stationMap,
  stationHeights,
  selectedEdgeId,
  edgeDiagnosticsById,
  isDark,
  wireDrag,
  onSelectEdge,
  onSelectStation,
}: CanvasEdgePathsProps) {
  const { boxes, byId } = buildObstacleBoxes(stationMap, stationHeights);

  return (
    <svg
      className="absolute inset-0 overflow-visible pointer-events-none"
      width="1"
      height="1"
      aria-hidden="true"
    >
      <defs>
        <marker
          id="arrow-default"
          markerWidth="9"
          markerHeight="9"
          refX="8"
          refY="4.5"
          orient="auto"
        >
          <path d="M 0 1 L 8 4.5 L 0 8 z" fill={isDark ? '#64748B' : '#94A3B8'} />
        </marker>
        <marker
          id="arrow-selected"
          markerWidth="9"
          markerHeight="9"
          refX="8"
          refY="4.5"
          orient="auto"
        >
          <path d="M 0 1 L 8 4.5 L 0 8 z" fill={isDark ? '#60A5FA' : '#1D4ED8'} />
        </marker>
        <marker
          id="arrow-pass"
          markerWidth="9"
          markerHeight="9"
          refX="8"
          refY="4.5"
          orient="auto"
        >
          <path d="M 0 1 L 8 4.5 L 0 8 z" fill={isDark ? '#34D399' : '#059669'} />
        </marker>
        <marker
          id="arrow-fail"
          markerWidth="9"
          markerHeight="9"
          refX="8"
          refY="4.5"
          orient="auto"
        >
          <path d="M 0 1 L 8 4.5 L 0 8 z" fill={isDark ? '#FB7185' : '#DC2626'} />
        </marker>
        <marker
          id="arrow-retry"
          markerWidth="9"
          markerHeight="9"
          refX="8"
          refY="4.5"
          orient="auto"
        >
          <path d="M 0 1 L 8 4.5 L 0 8 z" fill={isDark ? '#FBBF24' : '#D97706'} />
        </marker>
      </defs>

      {edges.map((edge) => {
        const src = stationMap.get(edge.sourceId);
        const tgt = stationMap.get(edge.targetId);
        if (!src || !tgt) return null;
        const x1 = src.x + getStationWidth(src);
        const y1 = src.y + PORT_OFFSET_Y;
        const x2 = tgt.x;
        const y2 = tgt.y + PORT_OFFSET_Y;
        const { path } = buildEdgeGeometry(x1, y1, x2, y2, {
          sourceBox: byId.get(src.id),
          targetBox: byId.get(tgt.id),
          obstacles: boxes,
        });
        const isSelected = selectedEdgeId === edge.id;
        const diags = edgeDiagnosticsById?.get(edge.id) || [];
        const hasError = diags.some((d) => d.severity === 'error');
        const hasWarning = diags.some((d) => d.severity === 'warning');
        const style = getEdgeStrokeStyle(edge, isSelected, isDark, hasError, hasWarning);

        return (
          <g key={edge.id} data-testid={`edge-${edge.id}`}>
            <path
              d={path}
              fill="none"
              stroke="transparent"
              strokeWidth="16"
              className="pointer-events-auto cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                onSelectEdge(edge.id);
                onSelectStation(null);
              }}
            />
            <path
              d={path}
              fill="none"
              stroke={style.stroke}
              strokeWidth={isSelected ? 2.5 : 1.75}
              strokeDasharray={style.dash}
              markerEnd={style.markerEnd}
              className="transition-colors pointer-events-none"
            />
          </g>
        );
      })}

      {/* Live drag-to-connect wire preview */}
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
          strokeWidth="2"
          strokeDasharray="6 4"
          markerEnd="url(#arrow-selected)"
        />
      )}
    </svg>
  );
}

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
  const stroke = isDark ? '#2DD4BF' : '#0F766E';
  return (
    <svg
      className="absolute inset-0 overflow-visible pointer-events-none"
      width="1"
      height="1"
      aria-label="Visual-only artifact dependencies"
    >
      <defs>
        <marker
          id="arrow-artifact-dependency"
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="4"
          orient="auto"
        >
          <path d="M 0 1 L 7 4 L 0 7 z" fill={stroke} />
        </marker>
      </defs>
      {dependencies.map((dependency) => {
        const src = stationMap.get(dependency.sourceId);
        const tgt = stationMap.get(dependency.targetId);
        if (!src || !tgt) return null;
        const { path, labelX, labelY } = buildArtifactDependencyGeometry(src, tgt);
        const label =
          dependency.artifacts.length === 1
            ? dependency.artifacts[0]
            : `${dependency.artifacts[0]} +${dependency.artifacts.length - 1}`;
        return (
          <g
            key={`${dependency.sourceId}-${dependency.targetId}`}
            data-testid={`artifact-dependency-${dependency.sourceId}-${dependency.targetId}`}
          >
            <path
              d={path}
              fill="none"
              stroke={stroke}
              strokeWidth="1.5"
              strokeDasharray="5 4"
              strokeOpacity="0.85"
              markerEnd="url(#arrow-artifact-dependency)"
            />
            <text
              x={labelX}
              y={labelY}
              textAnchor="middle"
              fill={stroke}
              fontSize="10"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              fontWeight="600"
            >
              Artifact: {label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

interface CanvasEdgeLabelsProps {
  edges: PipelineEdge[];
  stationMap: Map<string, CanvasStation>;
  stationHeights?: Record<string, number>;
  selectedEdgeId: string | null;
  edgeDiagnosticsById?: Map<string, LintDiagnostic[]>;
  onSelectEdge: (edgeId: string) => void;
  onSelectStation: (stationId: string | null) => void;
  onOpenDiagnostics?: () => void;
}

export function CanvasEdgeLabels({
  edges,
  stationMap,
  stationHeights,
  selectedEdgeId,
  edgeDiagnosticsById,
  onSelectEdge,
  onSelectStation,
  onOpenDiagnostics,
}: CanvasEdgeLabelsProps) {
  const { boxes, byId } = buildObstacleBoxes(stationMap, stationHeights);

  return (
    <>
      {edges.map((edge) => {
        const src = stationMap.get(edge.sourceId);
        const tgt = stationMap.get(edge.targetId);
        if (!src || !tgt) return null;
        const x1 = src.x + getStationWidth(src);
        const y1 = src.y + PORT_OFFSET_Y;
        const x2 = tgt.x;
        const y2 = tgt.y + PORT_OFFSET_Y;
        const { labelX, labelY } = buildEdgeGeometry(x1, y1, x2, y2, {
          sourceBox: byId.get(src.id),
          targetBox: byId.get(tgt.id),
          obstacles: boxes,
        });
        const isSelected = selectedEdgeId === edge.id;
        const isTyped = Boolean(edge.conditionType && edge.conditionType !== 'default');
        const hasApproval = Boolean(edge.requiresApproval);
        const diags = edgeDiagnosticsById?.get(edge.id) || [];
        const hasError = diags.some((d) => d.severity === 'error');
        const hasWarning = diags.some((d) => d.severity === 'warning');
        const hasDiags = hasError || hasWarning;

        if (!edge.label && !isSelected && !isTyped && !hasApproval && !hasDiags) return null;

        const prefix =
          edge.conditionType === 'on-pass'
            ? 'On Pass'
            : edge.conditionType === 'on-fail'
              ? 'On Fail'
              : edge.conditionType === 'retry'
                ? `Retry ×${edge.maxRetries ?? 2}`
                : null;

        const labelText = edge.label
          ? prefix
            ? `${prefix} · ${edge.label}`
            : edge.label
          : prefix || (hasApproval ? 'Approval gate' : hasDiags ? (hasError ? 'Error' : 'Warning') : 'Transition');

        const diagTooltip = hasDiags
          ? diags.map((d) => `[${d.severity}] ${d.title}: ${d.detail}`).join('\n')
          : undefined;

        const pillTone = isSelected
          ? 'bg-blue-700 text-white border-blue-700 shadow-sm'
          : hasError
            ? 'bg-red-50 dark:bg-red-950/90 text-red-700 dark:text-red-300 border-red-300 dark:border-red-700 hover:border-red-500'
            : hasWarning
              ? 'bg-amber-50 dark:bg-amber-950/90 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-700 hover:border-amber-500'
              : edge.conditionType === 'on-pass'
                ? 'bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:border-emerald-400'
                : edge.conditionType === 'on-fail'
                  ? 'bg-rose-50 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:border-rose-400'
                  : edge.conditionType === 'retry'
                    ? 'bg-amber-50 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:border-amber-400'
                    : hasApproval
                      ? 'bg-violet-50 dark:bg-violet-950/80 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800 hover:border-violet-400'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500';

        return (
          <div
            key={`lbl-${edge.id}`}
            style={{
              left: `${labelX}px`,
              top: `${labelY}px`,
              transform: 'translate(-50%, -50%)',
            }}
            className="absolute inline-flex items-center gap-1"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectEdge(edge.id);
                onSelectStation(null);
              }}
              title={diagTooltip}
              className={`px-2 py-0.5 text-[10.5px] font-medium rounded border transition-colors whitespace-nowrap inline-flex items-center gap-1 ${pillTone}`}
            >
              {hasError ? (
                <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : hasWarning ? (
                <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : null}
              {hasApproval && (
                <Lock className="w-2.5 h-2.5 shrink-0" aria-label="Requires human approval" />
              )}
              <span>{labelText}</span>
            </button>
            {hasDiags && onOpenDiagnostics && (
              <button
                type="button"
                data-testid={`edge-lint-badge-${edge.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectEdge(edge.id);
                  onOpenDiagnostics();
                }}
                title={diagTooltip}
                aria-label={`${diags.length} diagnostic ${diags.length === 1 ? 'issue' : 'issues'} on transition`}
                className={`w-5 h-5 inline-flex items-center justify-center rounded border text-[10px] font-mono font-semibold shadow-xs ${
                  hasError
                    ? 'bg-red-600 text-white border-red-700 hover:bg-red-700'
                    : 'bg-amber-500 text-slate-950 border-amber-600 hover:bg-amber-600'
                }`}
              >
                {diags.length}
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}
