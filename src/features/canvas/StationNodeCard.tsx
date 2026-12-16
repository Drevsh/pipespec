import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  ChevronDown,
  Info,
  Paperclip,
  Sparkles,
  X,
  GripVertical,
} from 'lucide-react';
import type { BinaryFileAsset, CanvasStation, MarkdownDefinition } from '../../types/pipeline';
import type { StationArtifactContract } from '../../utils/artifactContracts';
import type { LintDiagnostic, LintSeverity } from '../../utils/pipelineLinter';
import {
  clampStationWidth,
  getStationWidth,
  MAX_STATION_CARD_WIDTH,
  PORT_OFFSET_Y,
  STATION_CARD_WIDTH,
} from './canvasGeometry';

interface StationNodeCardProps {
  station: CanvasStation;
  definition?: MarkdownDefinition;
  assignedAgents: MarkdownDefinition[];
  assignedSkills: MarkdownDefinition[];
  assignedBinaryFiles?: BinaryFileAsset[];
  orderNum: number;
  isSelected: boolean;
  isHighlighted: boolean;
  isDropTarget: boolean;
  isExternalFileDrop?: boolean;
  isDraggingAssignable: boolean;
  isConnectTargetCandidate: boolean;
  isWireSourceActive: boolean;
  isDraggingNode: boolean;
  isResizing: boolean;
  zoom: number;
  draggingDefinition: MarkdownDefinition | null;
  lintSeverity?: LintSeverity;
  stationDiagnostics?: LintDiagnostic[];
  artifactContract?: StationArtifactContract;
  defaultArtifactsExpanded?: boolean;
  onTraceArtifact?: (stationId: string, kind: 'input' | 'output', name: string) => void;
  onClearArtifactTrace?: () => void;
  onMissingArtifact?: (stationId: string) => void;
  onDragEnter: (e: React.DragEvent, stationId: string) => void;
  onDragOver: (e: React.DragEvent, stationId: string) => void;
  onDragLeave: (e: React.DragEvent, stationId: string) => void;
  onDrop: (e: React.DragEvent, stationId: string) => void;
  onClickStation: (e: React.MouseEvent, stationId: string) => void;
  onInputPortClick: (e: React.MouseEvent, stationId: string) => void;
  onStartWireFromOutput: (e: React.PointerEvent, station: CanvasStation) => void;
  onStartNodeDrag: (e: React.PointerEvent, station: CanvasStation) => void;
  onPreviewWidth: (width: number | null) => void;
  onResizeStation: (stationId: string, width: number) => void;
  onRenameStation?: (stationId: string, label: string) => void;
  onDeleteStation: (stationId: string) => void;
  onRemoveFromStation: (stationId: string, defId: string, kind: 'agent' | 'skill') => void;
  onRemoveBinaryFileFromStation?: (stationId: string, fileId: string) => void;
  onOpenDiagnostics: () => void;
}

export const StationNodeCard = React.memo(function StationNodeCard({
  station,
  definition,
  assignedAgents,
  assignedSkills,
  assignedBinaryFiles = [],
  orderNum,
  isSelected,
  isHighlighted,
  isDropTarget,
  isExternalFileDrop = false,
  isDraggingAssignable,
  isConnectTargetCandidate,
  isWireSourceActive,
  isDraggingNode,
  isResizing,
  zoom,
  draggingDefinition,
  lintSeverity,
  stationDiagnostics = [],
  artifactContract,
  defaultArtifactsExpanded = false,
  onTraceArtifact,
  onClearArtifactTrace,
  onMissingArtifact,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  onClickStation,
  onInputPortClick,
  onStartWireFromOutput,
  onStartNodeDrag,
  onPreviewWidth,
  onResizeStation,
  onRenameStation,
  onDeleteStation,
  onRemoveFromStation,
  onRemoveBinaryFileFromStation,
  onOpenDiagnostics,
}: StationNodeCardProps) {
  const width = getStationWidth(station);
  const inputs = (definition?.inputs || []).map((input) => input.trim()).filter(Boolean);
  const outputs = (definition?.outputs || []).map((output) => output.trim()).filter(Boolean);
  const missingInputs = artifactContract?.missingInputs || [];
  const resizeRef = useRef<{ pointerId: number; x: number; width: number; current: number; zoom: number } | null>(null);
  const [isEditingLabel, setIsEditingLabel] = useState(false);
  const [draftLabel, setDraftLabel] = useState(station.label);
  const labelInputRef = useRef<HTMLInputElement>(null);
  const artifactsDetailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (defaultArtifactsExpanded && artifactsDetailsRef.current) {
      artifactsDetailsRef.current.open = true;
    }
  }, [defaultArtifactsExpanded]);

  useEffect(() => {
    if (isEditingLabel) {
      labelInputRef.current?.focus();
      labelInputRef.current?.select();
    }
  }, [isEditingLabel]);

  const commitInlineLabel = () => {
    const trimmed = draftLabel.trim();
    setIsEditingLabel(false);
    if (trimmed && trimmed !== station.label) {
      onRenameStation?.(station.id, trimmed);
    } else {
      setDraftLabel(station.label);
    }
  };

  const diagSummary =
    stationDiagnostics.length > 0
      ? stationDiagnostics.map((d) => `[${d.severity}] ${d.title}: ${d.detail}`).join('\n')
      : null;

  const endResize = (event: React.PointerEvent, commit: boolean) => {
    event.stopPropagation();
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;
    resizeRef.current = null;
    onPreviewWidth(null);
    if (commit && resize.current !== resize.width) {
      onResizeStation(station.id, resize.current);
    }
  };

  return (
    <div
      data-station-id={station.id}
      data-testid={`station-node-${station.id}`}
      style={{
        transform: `translate(${station.x}px, ${station.y}px)`,
        width: `${width}px`,
      }}
      onDragEnter={(e) => onDragEnter(e, station.id)}
      onDragOver={(e) => onDragOver(e, station.id)}
      onDragLeave={(e) => onDragLeave(e, station.id)}
      onDrop={(e) => onDrop(e, station.id)}
      onClick={(e) => onClickStation(e, station.id)}
      className={`group/card absolute top-0 left-0 rounded-lg border ${
        isDraggingNode || isResizing ? 'transition-none z-10' : 'transition-[transform,border-color,box-shadow,background-color]'
      } ${
        isDropTarget
          ? 'bg-blue-50/70 dark:bg-blue-950/80 border-blue-600 dark:border-blue-400 ring-2 ring-blue-500/40 shadow-md'
          : isHighlighted
            ? 'bg-white dark:bg-slate-900 border-amber-500 dark:border-amber-400 ring-4 ring-amber-500/35 shadow-md'
            : isDraggingAssignable
              ? 'bg-white dark:bg-slate-900 border-dashed border-blue-400 dark:border-blue-500 shadow-xs'
              : isSelected
                ? 'bg-white dark:bg-slate-900 border-blue-700 dark:border-blue-500 ring-2 ring-blue-700/20 dark:ring-blue-500/30 shadow-sm'
                : isConnectTargetCandidate
                  ? 'bg-white dark:bg-slate-900 border-blue-400 dark:border-blue-500 hover:border-blue-600 shadow-xs'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 shadow-xs'
      }`}
    >
      {/* Input Port (Left — 44px touch hitbox with 20px visual ring) */}
      <button
        type="button"
        aria-label={`Input port for ${station.label}`}
        title="Connect incoming edge here"
        onClick={(e) => onInputPortClick(e, station.id)}
        style={{ top: `${PORT_OFFSET_Y - 22}px` }}
        className="group/port absolute -left-[22px] w-11 h-11 flex items-center justify-center touch-none focus-visible:outline-none"
      >
        <span
          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-transform group-focus-visible/port:ring-2 group-focus-visible/port:ring-blue-600 ${
            isConnectTargetCandidate
              ? 'bg-blue-700 dark:bg-blue-500 border-white dark:border-slate-900 scale-110'
              : 'bg-white dark:bg-slate-900 border-slate-400 dark:border-slate-500 group-hover/port:border-blue-700 dark:group-hover/port:border-blue-400 group-hover/port:scale-110'
          }`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-current text-slate-400 dark:text-slate-400" />
        </span>
      </button>

      {/* Output Port (Right — 44px touch hitbox with 20px visual ring) */}
      <button
        type="button"
        data-tour="station-output"
        aria-label={`Output port for ${station.label}`}
        title="Drag to another station or tap to connect"
        onPointerDown={(e) => onStartWireFromOutput(e, station)}
        onClick={(e) => e.stopPropagation()}
        style={{ top: `${PORT_OFFSET_Y - 22}px` }}
        className="group/port absolute -right-[22px] w-11 h-11 flex items-center justify-center cursor-crosshair touch-none focus-visible:outline-none"
      >
        <span
          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-transform group-focus-visible/port:ring-2 group-focus-visible/port:ring-blue-600 ${
            isWireSourceActive
              ? 'bg-blue-700 dark:bg-blue-500 border-white dark:border-slate-900 scale-110'
              : 'bg-white dark:bg-slate-900 border-blue-700 dark:border-blue-400 group-hover/port:bg-blue-700 dark:group-hover/port:bg-blue-500 group-hover/port:scale-110'
          }`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-blue-700 dark:bg-blue-400 group-hover/port:bg-white" />
        </span>
      </button>

      {/* Draggable Station Header */}
      <div
        onPointerDown={(e) => onStartNodeDrag(e, station)}
        title={definition ? `stations/${definition.filename}` : 'Custom station'}
        className="px-3.5 pt-3 pb-2.5 cursor-move touch-none"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-1.5 min-w-0">
              <span className="font-mono tabular-nums text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {String(orderNum).padStart(2, '0')}
              </span>
              {isEditingLabel ? (
                <input
                  ref={labelInputRef}
                  type="text"
                  value={draftLabel}
                  data-testid={`station-inline-title-input-${station.id}`}
                  aria-label="Rename station"
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) => setDraftLabel(e.target.value)}
                  onBlur={commitInlineLabel}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitInlineLabel();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setDraftLabel(station.label);
                      setIsEditingLabel(false);
                    }
                  }}
                  className="min-w-0 flex-1 px-1.5 py-0.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950 border border-blue-600 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              ) : (
                <h3
                  onDoubleClick={(e) => {
                    if (!onRenameStation) return;
                    e.stopPropagation();
                    setDraftLabel(station.label);
                    setIsEditingLabel(true);
                  }}
                  title={
                    onRenameStation
                      ? `${station.label} (Double-click to rename)`
                      : station.label
                  }
                  className="min-w-0 font-display text-sm font-semibold text-slate-900 dark:text-slate-100 [overflow-wrap:anywhere] cursor-text"
                >
                  {station.label}
                </h3>
              )}
              {station.optional === true && (
                <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  opt
                </span>
              )}
              {lintSeverity === 'error' && (
                <button
                  type="button"
                  data-testid={`station-lint-badge-${station.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenDiagnostics();
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  title={diagSummary || 'Pipeline error on this station — click to open diagnostics'}
                  aria-label={
                    stationDiagnostics.length > 0
                      ? `${stationDiagnostics.length} diagnostic ${stationDiagnostics.length === 1 ? 'issue' : 'issues'} on ${station.label}`
                      : `Pipeline error on ${station.label}`
                  }
                  className="shrink-0 inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950"
                >
                  <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  {stationDiagnostics.length > 1 && (
                    <span className="font-mono tabular-nums text-[10px] font-semibold leading-none">
                      {stationDiagnostics.length}
                    </span>
                  )}
                </button>
              )}
              {lintSeverity === 'warning' && (
                <button
                  type="button"
                  data-testid={`station-lint-badge-${station.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenDiagnostics();
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  title={diagSummary || 'Pipeline warning on this station — click to open diagnostics'}
                  aria-label={
                    stationDiagnostics.length > 0
                      ? `${stationDiagnostics.length} diagnostic ${stationDiagnostics.length === 1 ? 'issue' : 'issues'} on ${station.label}`
                      : `Pipeline warning on ${station.label}`
                  }
                  className="shrink-0 inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-950"
                >
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                  {stationDiagnostics.length > 1 && (
                    <span className="font-mono tabular-nums text-[10px] font-semibold leading-none">
                      {stationDiagnostics.length}
                    </span>
                  )}
                </button>
              )}
              {lintSeverity === 'info' && (
                <button
                  type="button"
                  data-testid={`station-lint-badge-${station.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenDiagnostics();
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  title={diagSummary || 'Info notice on this station — click to open diagnostics'}
                  aria-label={
                    stationDiagnostics.length > 0
                      ? `${stationDiagnostics.length} diagnostic ${stationDiagnostics.length === 1 ? 'issue' : 'issues'} on ${station.label}`
                      : `Info notice on ${station.label}`
                  }
                  className="shrink-0 inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400 hover:bg-sky-100 dark:hover:bg-sky-950"
                >
                  <Info className="w-3.5 h-3.5" aria-hidden="true" />
                  {stationDiagnostics.length > 1 && (
                    <span className="font-mono tabular-nums text-[10px] font-semibold leading-none">
                      {stationDiagnostics.length}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            aria-label={`Remove station ${station.label}`}
            onClick={(e) => {
              e.stopPropagation();
              onDeleteStation(station.id);
            }}
            className={`p-1 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              isSelected ? 'opacity-100' : 'opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100'
            }`}
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
        <div
          role="separator"
          aria-label={`Resize station ${station.label}`}
          aria-orientation="vertical"
          aria-valuemin={STATION_CARD_WIDTH}
          aria-valuemax={MAX_STATION_CARD_WIDTH}
          aria-valuenow={width}
          aria-valuetext={`${width} pixels`}
          title="Drag or use arrow keys to resize station width"
          tabIndex={0}
          data-testid={`station-resize-${station.id}`}
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => {
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            resizeRef.current = { pointerId: event.pointerId, x: event.clientX, width, current: width, zoom };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const resize = resizeRef.current;
            if (!resize || resize.pointerId !== event.pointerId) return;
            event.stopPropagation();
            resize.current = clampStationWidth(resize.width + (event.clientX - resize.x) / resize.zoom);
            onPreviewWidth(resize.current);
          }}
          onPointerUp={(event) => endResize(event, true)}
          onPointerCancel={(event) => endResize(event, false)}
          onLostPointerCapture={(event) => endResize(event, false)}
          onKeyDown={(event) => {
            let next: number;
            if (event.key === 'ArrowLeft') next = width - 16;
            else if (event.key === 'ArrowRight') next = width + 16;
            else if (event.key === 'Home') next = STATION_CARD_WIDTH;
            else if (event.key === 'End') next = MAX_STATION_CARD_WIDTH;
            else return;
            event.preventDefault();
            event.stopPropagation();
            next = clampStationWidth(next);
            if (next !== width) onResizeStation(station.id, next);
          }}
          className={`absolute -right-2 bottom-1 z-10 flex h-8 w-5 items-center justify-center cursor-col-resize touch-none rounded text-slate-400 hover:text-blue-600 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
            isSelected || isResizing
              ? 'opacity-100'
              : 'opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100'
          }`}
        >
          <GripVertical className="h-4 w-4" aria-hidden="true" />
        </div>
      </div>

      {/* Station Assignments Body */}
      <div className="px-3.5 py-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
        <details
          ref={artifactsDetailsRef}
          data-station-artifacts="true"
          className="group"
          onClick={(event) => event.stopPropagation()}
        >
          <summary
            data-testid={`station-artifacts-toggle-${station.id}`}
            className="flex items-center justify-between gap-2 cursor-pointer list-none text-[11px] font-medium text-slate-600 dark:text-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
          >
            <span>
              Inputs &amp; outputs ({inputs.length + outputs.length})
              {inputs.length > 0 && artifactContract && (
                <span className="block font-normal text-slate-500 dark:text-slate-400 group-open:hidden">
                  {artifactContract.isEntryStation
                    ? `${inputs.length} external ${inputs.length === 1 ? 'input' : 'inputs'}`
                    : `${inputs.length - missingInputs.length} of ${inputs.length} inputs matched`}
                </span>
              )}
            </span>
            <span className="inline-flex items-center gap-1 shrink-0">
              {missingInputs.length > 0 && (
                <span
                  role="img"
                  aria-label={`${missingInputs.length} missing ${missingInputs.length === 1 ? 'input' : 'inputs'}`}
                  title={`${missingInputs.length} missing ${missingInputs.length === 1 ? 'input' : 'inputs'}`}
                  className="h-1.5 w-1.5 rounded-full bg-amber-600 dark:bg-amber-400 group-open:hidden"
                />
              )}
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </summary>
          {inputs.length + outputs.length > 0 ? (
            <ul data-canvas-scroll="true" className="mt-1 max-h-28 overflow-y-auto overscroll-contain touch-pan-y space-y-1">
              {inputs.map((input, index) => {
                const isMissing = missingInputs.includes(input);
                const isSatisfied = !artifactContract?.isEntryStation && artifactContract?.satisfiedInputs.includes(input);
                return (
                  <li
                    key={`input-${input}-${index}`}
                    tabIndex={0}
                    onMouseEnter={() => onTraceArtifact?.(station.id, 'input', input)}
                    onMouseLeave={onClearArtifactTrace}
                    onFocus={() => onTraceArtifact?.(station.id, 'input', input)}
                    onBlur={onClearArtifactTrace}
                    className={`flex items-start rounded px-1 font-mono text-[11px] text-slate-700 dark:text-slate-200 ${
                      isMissing ? 'bg-amber-50 dark:bg-amber-950/60' : ''
                    }`}
                  >
                    <span className="w-10 shrink-0">IN :</span>
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{input}</span>
                    {isMissing ? (
                      <button
                        type="button"
                        aria-label={`Show missing input diagnostic for ${input}`}
                        title="Show missing input diagnostic"
                        onClick={(event) => {
                          event.stopPropagation();
                          onMissingArtifact?.(station.id);
                        }}
                        className="ml-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <span className="h-2 w-2 rounded-full bg-amber-600 dark:bg-amber-400" />
                      </button>
                    ) : isSatisfied && (
                      <span
                        role="img"
                        title="Matched upstream output or incoming edge label; availability is not verified"
                        aria-label="Input matched upstream"
                        className="ml-1 mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400"
                      />
                    )}
                  </li>
                );
              })}
              {outputs.map((output, index) => (
                <li key={`output-${output}-${index}`} tabIndex={0}
                  onMouseEnter={() => onTraceArtifact?.(station.id, 'output', output)}
                  onMouseLeave={onClearArtifactTrace}
                  onFocus={() => onTraceArtifact?.(station.id, 'output', output)}
                  onBlur={onClearArtifactTrace}
                  className="flex items-start rounded px-1 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                  <span className="w-10 shrink-0">OUT:</span>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{output}</span>
                  {artifactContract?.usedOutputs.includes(output) && (
                    <span
                      role="img"
                      title="Declared as an input by a downstream station; availability is not verified"
                      aria-label="Output used downstream"
                      className="ml-1 mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400"
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500 italic">No declared inputs or outputs</p>
          )}
        </details>

        {/* Assigned Agents */}
        {(assignedAgents.length > 0 || isDraggingAssignable || isDropTarget) && (
          <div>
            <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mb-1">
              AI Agents
            </div>
            {assignedAgents.length === 0 ? (
              <p className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                Drop an AI agent here to assign
              </p>
            ) : (
              <ul className="space-y-1">
                {assignedAgents.map((agent) => (
                  <li
                    key={agent.id}
                    className="flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Bot className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
                      <span className="truncate font-medium">{agent.name}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove agent ${agent.name} from ${station.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveFromStation(station.id, agent.id, 'agent');
                      }}
                      className={`text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-opacity shrink-0 ${
                        isSelected ? 'opacity-100' : 'opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100'
                      }`}
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Assigned Skills */}
        {(assignedSkills.length > 0 || isDraggingAssignable || isDropTarget) && (
          <div className={assignedAgents.length > 0 || isDraggingAssignable || isDropTarget ? 'pt-1 border-t border-slate-100 dark:border-slate-800' : ''}>
            <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mb-1">
              Skills
            </div>
            {assignedSkills.length === 0 ? (
              <p className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                Drop skills here to assign
              </p>
            ) : (
              <ul className="space-y-1">
                {assignedSkills.map((skill) => (
                  <li
                    key={skill.id}
                    className="flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Sparkles className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                      <span className="truncate font-medium">{skill.name}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove skill ${skill.name} from ${station.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveFromStation(station.id, skill.id, 'skill');
                      }}
                      className={`text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-opacity shrink-0 ${
                        isSelected ? 'opacity-100' : 'opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100'
                      }`}
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Attached Files (shown when present) */}
        {assignedBinaryFiles.length > 0 && (
          <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
            <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mb-1">
              Files
            </div>
            <ul className="space-y-1">
              {assignedBinaryFiles.map((asset) => (
                <li
                  key={asset.id}
                  className="flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200"
                >
                  <span
                    title={asset.description ? `${asset.filename} — ${asset.description}` : asset.filename}
                    className="inline-flex items-center gap-1.5 min-w-0"
                  >
                    <Paperclip
                      className="w-3 h-3 text-emerald-700 dark:text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium">{asset.name}</span>
                  </span>
                  {onRemoveBinaryFileFromStation && (
                    <button
                      type="button"
                      aria-label={`Remove file ${asset.name} from ${station.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveBinaryFileFromStation(station.id, asset.id);
                      }}
                      className={`text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-opacity shrink-0 ${
                        isSelected ? 'opacity-100' : 'opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100'
                      }`}
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {isDropTarget && (
          <div className="pt-1.5 border-t border-blue-200 dark:border-blue-800 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
            {isExternalFileDrop
              ? `Drop to attach to ${station.label} and upload publicly`
              : `Release to assign ${draggingDefinition ? draggingDefinition.name : 'definition'} to ${station.label}`}
          </div>
        )}
      </div>
    </div>
  );
});
