import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  Info,
  Sparkles,
  X,
} from 'lucide-react';
import type { CanvasStation, MarkdownDefinition } from '../../types/pipeline';
import type { LintSeverity } from '../../utils/pipelineLinter';
import { PORT_OFFSET_Y, STATION_CARD_WIDTH } from './canvasGeometry';

interface StationNodeCardProps {
  station: CanvasStation;
  definition?: MarkdownDefinition;
  assignedAgents: MarkdownDefinition[];
  assignedSkills: MarkdownDefinition[];
  orderNum: number;
  isSelected: boolean;
  isHighlighted: boolean;
  isDropTarget: boolean;
  isDraggingAssignable: boolean;
  isConnectTargetCandidate: boolean;
  isWireSourceActive: boolean;
  isDraggingNode: boolean;
  draggingDefinition: MarkdownDefinition | null;
  lintSeverity?: LintSeverity;
  onDragEnter: (e: React.DragEvent, stationId: string) => void;
  onDragOver: (e: React.DragEvent, stationId: string) => void;
  onDragLeave: (e: React.DragEvent, stationId: string) => void;
  onDrop: (e: React.DragEvent, stationId: string) => void;
  onClickStation: (e: React.MouseEvent, stationId: string) => void;
  onInputPortClick: (e: React.MouseEvent, stationId: string) => void;
  onStartWireFromOutput: (e: React.PointerEvent, station: CanvasStation) => void;
  onStartNodeDrag: (e: React.PointerEvent, station: CanvasStation) => void;
  onDeleteStation: (stationId: string) => void;
  onRemoveFromStation: (stationId: string, defId: string, kind: 'agent' | 'skill') => void;
  onOpenDiagnostics: () => void;
}

export const StationNodeCard = React.memo(function StationNodeCard({
  station,
  definition,
  assignedAgents,
  assignedSkills,
  orderNum,
  isSelected,
  isHighlighted,
  isDropTarget,
  isDraggingAssignable,
  isConnectTargetCandidate,
  isWireSourceActive,
  isDraggingNode,
  draggingDefinition,
  lintSeverity,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  onClickStation,
  onInputPortClick,
  onStartWireFromOutput,
  onStartNodeDrag,
  onDeleteStation,
  onRemoveFromStation,
  onOpenDiagnostics,
}: StationNodeCardProps) {
  return (
    <div
      data-station-id={station.id}
      data-testid={`station-node-${station.id}`}
      style={{
        transform: `translate(${station.x}px, ${station.y}px)`,
        width: `${STATION_CARD_WIDTH}px`,
      }}
      onDragEnter={(e) => onDragEnter(e, station.id)}
      onDragOver={(e) => onDragOver(e, station.id)}
      onDragLeave={(e) => onDragLeave(e, station.id)}
      onDrop={(e) => onDrop(e, station.id)}
      onClick={(e) => onClickStation(e, station.id)}
      className={`absolute top-0 left-0 rounded-lg border ${
        isDraggingNode ? 'transition-none z-10' : 'transition-all'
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
        className="px-3.5 pt-3 pb-2.5 cursor-move touch-none"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-mono tabular-nums text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {String(orderNum).padStart(2, '0')}
              </span>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {station.label}
              </h3>
              {lintSeverity === 'error' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenDiagnostics();
                  }}
                  title="Pipeline error on this station — click to open diagnostics"
                  aria-label={`Pipeline error on ${station.label}`}
                  className="shrink-0 text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300"
                >
                  <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              {lintSeverity === 'warning' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenDiagnostics();
                  }}
                  title="Pipeline warning on this station — click to open diagnostics"
                  aria-label={`Pipeline warning on ${station.label}`}
                  className="shrink-0 text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300"
                >
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              {lintSeverity === 'info' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenDiagnostics();
                  }}
                  title="Info notice on this station — click to open diagnostics"
                  aria-label={`Info notice on ${station.label}`}
                  className="shrink-0 text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300"
                >
                  <Info className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {definition ? `stations/${definition.filename}` : 'Custom station'}
            </p>
          </div>

          <button
            type="button"
            aria-label={`Remove station ${station.label}`}
            onClick={(e) => {
              e.stopPropagation();
              onDeleteStation(station.id);
            }}
            className="p-1 text-slate-300 dark:text-slate-600 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Station Assignments Body */}
      <div className="px-3.5 py-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
        {/* Assigned Agents */}
        <div>
          <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mb-1">
            AI Agents
          </div>
          {assignedAgents.length === 0 ? (
            <p className="text-[11px] text-slate-400 dark:text-slate-500 italic">
              Inherits workflow agents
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
                    className="text-slate-300 dark:text-slate-600 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Assigned Skills */}
        <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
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
                    className="text-slate-300 dark:text-slate-600 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {isDropTarget && (
          <div className="pt-1.5 border-t border-blue-200 dark:border-blue-800 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
            Release to assign{' '}
            {draggingDefinition ? draggingDefinition.name : 'definition'} to{' '}
            {station.label}
          </div>
        )}
      </div>
    </div>
  );
});
