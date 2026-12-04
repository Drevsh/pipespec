import React, { useState } from 'react';
import { Bot, FileCode2, FilePlus2, Plus, Sparkles, Terminal, X } from 'lucide-react';
import type { DefinitionKind, MarkdownDefinition, WorkflowHarness } from '../types/pipeline';
import {
  getWorkflowHarnessLabel,
  isDefinitionCompatibleWithHarness,
} from '../utils/frontmatterValidator';

interface GlobalScopeBarProps {
  workflowTitle: string;
  targetHarness: WorkflowHarness;
  definitions: MarkdownDefinition[];
  globalAgentIds: string[];
  globalSkillIds: string[];
  workflowTemplateId: string | null;
  draggingDefinition?: MarkdownDefinition | null;
  isTouchDropTarget?: boolean;
  onDragEndDefinition?: () => void;
  onAssignGlobal: (defId: string, kind: DefinitionKind) => void;
  onRemoveGlobal: (defId: string, kind: DefinitionKind) => void;
  onSelectWorkflowSettings: () => void;
  onOpenNewWorkflow: () => void;
}

export function GlobalScopeBar({
  workflowTitle,
  targetHarness,
  definitions,
  globalAgentIds,
  globalSkillIds,
  workflowTemplateId,
  draggingDefinition = null,
  isTouchDropTarget = false,
  onDragEndDefinition,
  onAssignGlobal,
  onRemoveGlobal,
  onSelectWorkflowSettings,
  onOpenNewWorkflow,
}: GlobalScopeBarProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const defMap = new Map(definitions.map((d) => [d.id, d]));
  const globalAgents = globalAgentIds
    .map((id) => defMap.get(id))
    .filter((d): d is MarkdownDefinition => Boolean(d));
  const globalSkills = globalSkillIds
    .map((id) => defMap.get(id))
    .filter((d): d is MarkdownDefinition => Boolean(d));
  const workflowTemplate = workflowTemplateId ? defMap.get(workflowTemplateId) : undefined;

  const harnessLabel = getWorkflowHarnessLabel(targetHarness);

  const availableToAdd = definitions.filter((d) => {
    if (!isDefinitionCompatibleWithHarness(d, targetHarness)) return false;
    if (d.kind === 'agent') return !globalAgentIds.includes(d.id);
    if (d.kind === 'skill') return !globalSkillIds.includes(d.id);
    if (d.kind === 'workflow') return workflowTemplateId !== d.id;
    return false;
  });

  const canAcceptDrag = (e: React.DragEvent) => {
    if (draggingDefinition) {
      if (
        (draggingDefinition.kind === 'agent' ||
          draggingDefinition.kind === 'skill' ||
          draggingDefinition.kind === 'workflow') &&
        isDefinitionCompatibleWithHarness(draggingDefinition, targetHarness)
      ) {
        return true;
      }
      return false;
    }
    const types = Array.from(e.dataTransfer.types || []);
    return types.includes('application/x-pipespec-def') || types.includes('text/plain');
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (canAcceptDrag(e)) {
      e.preventDefault();
      setIsDragOver(true);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (canAcceptDrag(e)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    onDragEndDefinition?.();

    let payload: { id: string; kind: DefinitionKind } | null = null;
    const raw = e.dataTransfer.getData('application/x-pipespec-def');
    if (raw) {
      try {
        payload = JSON.parse(raw) as { id: string; kind: DefinitionKind };
      } catch {
        // fallback below
      }
    }
    if (!payload) {
      const plain = e.dataTransfer.getData('text/plain');
      if (plain && plain.startsWith('pipespec:')) {
        const [, kind, ...rest] = plain.split(':');
        const id = rest.join(':');
        if (id && (kind === 'agent' || kind === 'skill' || kind === 'workflow')) {
          payload = { id, kind };
        }
      }
    }
    if (!payload && draggingDefinition) {
      payload = { id: draggingDefinition.id, kind: draggingDefinition.kind };
    }

    if (
      payload &&
      (payload.kind === 'agent' || payload.kind === 'skill' || payload.kind === 'workflow')
    ) {
      onAssignGlobal(payload.id, payload.kind);
    }
  };

  const hasAnyGlobal = globalAgents.length > 0 || globalSkills.length > 0 || Boolean(workflowTemplate);
  const activeDropHighlight = isDragOver || isTouchDropTarget;

  return (
    <div
      data-testid="global-workflow-scope"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`shrink-0 border-b border-slate-200 dark:border-slate-800 px-4 py-2 transition-colors ${
        activeDropHighlight
          ? 'bg-blue-50 dark:bg-blue-950/40 ring-1 ring-inset ring-blue-600'
          : 'bg-white dark:bg-slate-900'
      }`}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0 overflow-x-auto touch-pan-x py-0.5">
          {/* Workflow title button */}
          <button
            type="button"
            onClick={onSelectWorkflowSettings}
            className="text-left group shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
            title="Click to edit workflow metadata and target harness"
          >
            <span className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors whitespace-nowrap">
              {workflowTitle || 'Untitled AI Pipeline'}
            </span>
          </button>

          {/* Active harness indicator */}
          <button
            type="button"
            data-testid="active-workflow-harness-badge"
            onClick={onSelectWorkflowSettings}
            title={`Target harness: ${harnessLabel}. Click to edit workflow settings.`}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-medium rounded border border-blue-200 dark:border-blue-800/80 bg-blue-50/80 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-950/80 transition-colors whitespace-nowrap shrink-0"
          >
            <Terminal className="w-3 h-3 shrink-0" aria-hidden="true" />
            {harnessLabel}
          </button>

          <span className="text-slate-300 dark:text-slate-700 select-none shrink-0" aria-hidden="true">
            /
          </span>

          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            Global Scope:
          </span>

          {!hasAnyGlobal && !activeDropHighlight && (
            <span className="text-xs text-slate-400 dark:text-slate-500">
              Drop skills or agents here to apply across every station
            </span>
          )}

          {activeDropHighlight && (
            <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
              Release to assign to entire workflow
            </span>
          )}

          {/* Assigned global agents */}
          {globalAgents.map((agent) => (
            <div
              key={agent.id}
              data-testid={`global-agent-${agent.id}`}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 shrink-0"
            >
              <Bot className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
              <span className="font-medium whitespace-nowrap">{agent.name}</span>
              <button
                type="button"
                onClick={() => onRemoveGlobal(agent.id, 'agent')}
                aria-label={`Remove global agent ${agent.name}`}
                className="text-slate-400 hover:text-slate-800 dark:hover:text-white transition-colors focus-visible:outline-none"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          ))}

          {/* Assigned global skills */}
          {globalSkills.map((skill) => (
            <div
              key={skill.id}
              data-testid={`global-skill-${skill.id}`}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 shrink-0"
            >
              <Sparkles className="w-3 h-3 text-slate-600 dark:text-slate-400 shrink-0" aria-hidden="true" />
              <span className="font-medium whitespace-nowrap">{skill.name}</span>
              <button
                type="button"
                onClick={() => onRemoveGlobal(skill.id, 'skill')}
                aria-label={`Remove global skill ${skill.name}`}
                className="text-slate-400 hover:text-slate-800 dark:hover:text-white transition-colors focus-visible:outline-none"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          ))}

          {/* Attached workflow policy */}
          {workflowTemplate && (
            <div
              data-testid={`global-workflow-${workflowTemplate.id}`}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 shrink-0"
            >
              <FileCode2 className="w-3 h-3 text-slate-600 dark:text-slate-400 shrink-0" aria-hidden="true" />
              <span className="font-medium whitespace-nowrap">{workflowTemplate.name}</span>
              <button
                type="button"
                onClick={() => onRemoveGlobal(workflowTemplate.id, 'workflow')}
                aria-label={`Detach workflow policy ${workflowTemplate.name}`}
                className="text-slate-400 hover:text-slate-800 dark:hover:text-white transition-colors focus-visible:outline-none"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Right actions: New Workflow + Assign Global */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="new-workflow-button"
            onClick={onOpenNewWorkflow}
            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">New Workflow</span>
            <span className="sm:hidden">New</span>
          </button>

          <div className="relative">
            <button
              type="button"
              data-testid="assign-global-button"
              onClick={() => setPickerOpen((prev) => !prev)}
              aria-expanded={pickerOpen}
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span className="hidden sm:inline">Assign Global</span>
              <span className="sm:hidden">Global</span>
            </button>

            {pickerOpen && (
              <div className="absolute right-0 mt-1.5 w-64 max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg z-30 py-1.5">
                <div className="px-3 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                  Assign {harnessLabel} items globally
                </div>
                {availableToAdd.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-slate-400 dark:text-slate-500">
                    All {harnessLabel}-compatible agents and skills are already assigned globally.
                  </div>
                ) : (
                <div className="max-h-56 overflow-y-auto py-1">
                  {availableToAdd.map((def) => (
                    <button
                      key={def.id}
                      type="button"
                      onClick={() => {
                        onAssignGlobal(def.id, def.kind);
                        setPickerOpen(false);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{def.name}</span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 capitalize shrink-0">
                        {def.kind}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
