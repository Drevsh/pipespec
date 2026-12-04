import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  FileCode2,
  GripVertical,
  Layers,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import type { DefinitionKind, MarkdownDefinition, WorkflowHarness } from '../types/pipeline';
import {
  getWorkflowHarnessLabel,
  isDefinitionCompatibleWithHarness,
  validateDefinitionFrontmatter,
} from '../utils/frontmatterValidator';
import { getTagColors } from '../utils/tagColors';

interface LibrarySidebarProps {
  definitions: MarkdownDefinition[];
  targetHarness: WorkflowHarness;
  globalAgentIds: string[];
  globalSkillIds: string[];
  workflowTemplateId: string | null;
  selectedStationLabel?: string | null;
  onAssignToSelectedStation?: (def: MarkdownDefinition) => void;
  onCloseDrawer?: () => void;
  onUploadFiles: (files: FileList | File[], forcedKind: DefinitionKind) => void;
  onCreateNew: (inferredKind: DefinitionKind) => void;
  onEditDefinition: (def: MarkdownDefinition) => void;
  onAddStationToCanvas: (def: MarkdownDefinition) => void;
  onToggleGlobalAssignment: (def: MarkdownDefinition) => void;
  onDragStartDefinition?: (def: MarkdownDefinition) => void;
  onDragEndDefinition?: () => void;
  onStartTouchDrag?: (def: MarkdownDefinition, clientX: number, clientY: number) => void;
}

type FilterTab = 'all' | 'station' | 'agent' | 'skill';

const FILTER_TABS: { id: FilterTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'station', label: 'Stations' },
  { id: 'agent', label: 'Agents' },
  { id: 'skill', label: 'Skills' },
];

const KIND_LABEL: Record<DefinitionKind, string> = {
  station: 'Station',
  agent: 'AI Agent',
  skill: 'Skill',
  workflow: 'Workflow',
};

export function LibrarySidebar({
  definitions,
  targetHarness,
  globalAgentIds,
  globalSkillIds,
  workflowTemplateId,
  selectedStationLabel,
  onAssignToSelectedStation,
  onCloseDrawer,
  onUploadFiles,
  onCreateNew,
  onEditDefinition,
  onAddStationToCanvas,
  onToggleGlobalAssignment,
  onDragStartDefinition,
  onDragEndDefinition,
  onStartTouchDrag,
}: LibrarySidebarProps) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [isFileDragging, setIsFileDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isSubTab = filter !== 'all';
  const harnessLabel = getWorkflowHarnessLabel(targetHarness);

  // Show only agents and skills conforming to the workflow's selected harness
  const compatibleDefinitions = useMemo(
    () => definitions.filter((def) => isDefinitionCompatibleWithHarness(def, targetHarness)),
    [definitions, targetHarness],
  );

  const hiddenIncompatibleCount = definitions.length - compatibleDefinitions.length;

  const availableTags = useMemo(() => {
    const tagCounts = new Map<string, number>();
    for (const def of compatibleDefinitions) {
      if (filter !== 'all' && def.kind !== filter) continue;
      for (const tag of def.tags || []) {
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
      }
    }
    return Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag]) => tag);
  }, [compatibleDefinitions, filter]);

  const filteredDefs = useMemo(() => {
    const rawQuery = search.trim().toLowerCase();
    const cleanTagQuery = rawQuery.replace(/^#+/, '');

    return compatibleDefinitions.filter((def) => {
      if (filter !== 'all' && def.kind !== filter) {
        return false;
      }
      if (selectedTag && !(def.tags || []).includes(selectedTag)) {
        return false;
      }
      if (!rawQuery) {
        return true;
      }
      const matchesTag = (def.tags || []).some((t) =>
        t.toLowerCase().includes(cleanTagQuery),
      );
      if (rawQuery.startsWith('#')) {
        return matchesTag;
      }
      return (
        def.name.toLowerCase().includes(rawQuery) ||
        def.filename.toLowerCase().includes(rawQuery) ||
        def.description.toLowerCase().includes(rawQuery) ||
        matchesTag
      );
    });
  }, [compatibleDefinitions, filter, search, selectedTag]);

  const counts = useMemo(() => {
    return {
      station: compatibleDefinitions.filter((d) => d.kind === 'station').length,
      agent: compatibleDefinitions.filter((d) => d.kind === 'agent').length,
      skill: compatibleDefinitions.filter((d) => d.kind === 'skill').length,
    };
  }, [compatibleDefinitions]);

  const validationById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof validateDefinitionFrontmatter>>();
    for (const def of compatibleDefinitions) {
      if (def.kind === 'skill' || def.kind === 'agent') {
        map.set(def.id, validateDefinitionFrontmatter(def.kind, def.content));
      }
    }
    return map;
  }, [compatibleDefinitions]);

  const handleDragStart = (e: React.DragEvent, def: MarkdownDefinition) => {
    e.dataTransfer.setData(
      'application/x-pipespec-def',
      JSON.stringify({ id: def.id, kind: def.kind }),
    );
    e.dataTransfer.setData('text/plain', `pipespec:${def.kind}:${def.id}`);
    e.dataTransfer.effectAllowed = 'copy';
    onDragStartDefinition?.(def);
  };

  const handleDragEnd = () => {
    onDragEndDefinition?.();
  };

  const handleFileDrop = (e: React.DragEvent) => {
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      e.preventDefault();
      setIsFileDragging(false);
      if (filter !== 'all') {
        onUploadFiles(e.dataTransfer.files, filter);
      }
    }
  };

  const handleFileDragOver = (e: React.DragEvent) => {
    if (filter !== 'all' && Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      setIsFileDragging(true);
    }
  };

  const handleFileDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsFileDragging(false);
    }
  };

  const isAssignedGlobally = (def: MarkdownDefinition) => {
    if (def.kind === 'agent') return globalAgentIds.includes(def.id);
    if (def.kind === 'skill') return globalSkillIds.includes(def.id);
    if (def.kind === 'workflow') return workflowTemplateId === def.id;
    return false;
  };

  const renderKindIcon = (kind: DefinitionKind) => {
    switch (kind) {
      case 'station':
        return <Layers className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />;
      case 'agent':
        return <Bot className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />;
      case 'skill':
        return <Sparkles className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" aria-hidden="true" />;
      case 'workflow':
        return <FileCode2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />;
    }
  };

  const activeKindLabel = filter === 'all' ? '' : KIND_LABEL[filter];

  return (
    <aside
      aria-label="Markdown Definitions Library"
      onDragOver={handleFileDragOver}
      onDragLeave={handleFileDragLeave}
      onDrop={handleFileDrop}
      className={`w-full xl:w-64 shrink-0 xl:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full transition-colors ${
        isFileDragging ? 'ring-2 ring-inset ring-blue-600 bg-blue-50/40 dark:bg-blue-950/30' : ''
      }`}
    >
      {/* Sidebar Header */}
      <div className="px-3.5 pt-3.5 pb-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              Markdown Library
            </h2>
            <div className="flex items-center gap-1 shrink-0">
              {isSubTab && (
                <>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label={`Upload ${activeKindLabel.toLowerCase()} markdown files`}
                    title={`Upload ${activeKindLabel.toLowerCase()} .md files`}
                    className="inline-flex items-center justify-center w-9 h-9 xl:w-7 xl:h-7 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onCreateNew(filter)}
                    aria-label={`New ${activeKindLabel.toLowerCase()}`}
                    title={`New ${activeKindLabel}`}
                    className="inline-flex items-center justify-center w-9 h-9 xl:w-7 xl:h-7 rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </>
              )}
              {onCloseDrawer && (
                <button
                  type="button"
                  onClick={onCloseDrawer}
                  aria-label="Close library drawer"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors xl:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
            {counts.station} stations · {counts.agent} agents · {counts.skill} skills
          </p>
          <p
            data-testid="sidebar-harness-filter"
            className="mt-0.5 text-[11px] text-blue-700 dark:text-blue-400 font-medium truncate"
          >
            {harnessLabel} compatible
            {hiddenIncompatibleCount > 0 ? ` · ${hiddenIncompatibleCount} hidden` : ''}
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".md,.markdown,.txt"
          multiple
          aria-label="Upload markdown file input"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0 && filter !== 'all') {
              onUploadFiles(e.target.files, filter);
              e.target.value = '';
            }
          }}
        />

        {/* Search by name, filename, description, or tag */}
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or #tag..."
            aria-label="Filter markdown definitions"
            className="w-full pl-8 pr-3 py-2 xl:py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:border-blue-600"
          />
        </div>

        {/* Interactive segmented filter */}
        <div
          role="tablist"
          aria-label="Filter by definition type"
          className="grid grid-cols-4 gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md"
        >
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => {
                  setFilter(tab.id);
                  setSelectedTag(null);
                }}
                className={`py-1.5 xl:py-1 text-xs font-medium rounded transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Colored interactive tag filter bar */}
        {availableTags.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto touch-pan-x pb-0.5">
            <Tag className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
            {availableTags.slice(0, 12).map((tag) => {
              const active = selectedTag === tag;
              const palette = getTagColors(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedTag(active ? null : tag)}
                  className={`px-1.5 py-0.5 text-[10.5px] font-mono rounded border transition-colors whitespace-nowrap shrink-0 ${
                    active ? palette.chipActive : palette.chip
                  }`}
                >
                  #{tag}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Drag guidance */}
      <div className="px-4 py-2 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
        {onCloseDrawer
          ? 'Drag a handle onto a station or tap to place stations and assign agents or skills.'
          : 'Drag stations onto the canvas. Drag skills or agents directly onto any station card or the global scope bar.'}
      </div>

      {/* Scrollable definitions list */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
        {filteredDefs.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">No matching markdown definitions.</p>
            {selectedTag && (
              <button
                type="button"
                onClick={() => setSelectedTag(null)}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline underline-offset-2 block mx-auto"
              >
                Clear #{selectedTag} tag filter
              </button>
            )}
            {isSubTab ? (
              <button
                type="button"
                onClick={() => onCreateNew(filter)}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline underline-offset-2"
              >
                + New {activeKindLabel}
              </button>
            ) : (
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                Select the Stations, Agents, or Skills tab to add new definitions.
              </p>
            )}
          </div>
        ) : (
          filteredDefs.map((def) => {
            const globalActive = isAssignedGlobally(def);
            const canAssignToStation =
              Boolean(selectedStationLabel && onAssignToSelectedStation) &&
              (def.kind === 'agent' || def.kind === 'skill');
            const validation = validationById.get(def.id);
            const validForEither = validation
              ? validation.opencode.valid || validation.githubClaude.valid
              : true;

            const validationTitle = validation
              ? !validForEither
                ? 'Frontmatter validation issues found — click to inspect'
                : validation.opencode.valid && validation.githubClaude.valid
                  ? 'Valid OpenCode & GitHub/Claude frontmatter'
                  : validation.opencode.valid
                    ? 'Valid OpenCode frontmatter'
                    : 'Valid GitHub / Claude frontmatter'
              : '';

            return (
              <div
                key={def.id}
                draggable
                onDragStart={(e) => handleDragStart(e, def)}
                onDragEnd={handleDragEnd}
                data-testid={`library-item-${def.id}`}
                className="group px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-grab active:cursor-grabbing"
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    aria-label={`Drag ${def.name} onto canvas`}
                    onPointerDown={(e) => {
                      if (e.pointerType === 'touch' && onStartTouchDrag) {
                        e.preventDefault();
                        e.stopPropagation();
                        onStartTouchDrag(def, e.clientX, e.clientY);
                      }
                    }}
                    className="p-0.5 -ml-0.5 text-slate-300 dark:text-slate-600 group-hover:text-slate-500 dark:group-hover:text-slate-400 mt-0.5 shrink-0 touch-none cursor-grab active:cursor-grabbing"
                  >
                    <GripVertical className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {renderKindIcon(def.kind)}
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {def.name}
                        </span>
                      </div>
                      {validation && (
                        <button
                          type="button"
                          onClick={() => onEditDefinition(def)}
                          title={validationTitle}
                          aria-label={
                            !validForEither
                              ? `${def.name} has frontmatter validation issues`
                              : `${def.name} passed OpenCode or GitHub/Claude validation`
                          }
                          className={`shrink-0 inline-flex items-center ${
                            !validForEither
                              ? 'text-amber-600 dark:text-amber-400 hover:text-amber-700'
                              : 'text-emerald-600 dark:text-emerald-400 hover:text-emerald-700'
                          }`}
                        >
                          {!validForEither ? (
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="whitespace-nowrap shrink-0">{KIND_LABEL[def.kind]}</span>
                      <span aria-hidden="true" className="shrink-0">·</span>
                      <span className="font-mono truncate">{def.filename}</span>
                    </div>

                    {/* Colored Tags row */}
                    {def.tags && def.tags.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        {def.tags.map((tag) => {
                          const palette = getTagColors(tag);
                          const active = selectedTag === tag;
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedTag((curr) => (curr === tag ? null : tag));
                              }}
                              className={`px-1.5 py-px font-mono text-[10px] rounded border transition-colors ${
                                active ? palette.inlineActive : palette.inline
                              }`}
                            >
                              #{tag}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action row */}
                <div className="mt-2 xl:pl-5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {def.kind === 'station' ? (
                      <button
                        type="button"
                        onClick={() => onAddStationToCanvas(def)}
                        aria-label={`Add station ${def.name} to canvas`}
                        className="py-1 text-xs xl:text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 whitespace-nowrap focus-visible:outline-none focus-visible:underline"
                      >
                        + Place on canvas
                      </button>
                    ) : (
                      <>
                        {canAssignToStation && (
                          <button
                            type="button"
                            onClick={() => onAssignToSelectedStation?.(def)}
                            aria-label={`Assign ${def.name} to ${selectedStationLabel}`}
                            className="py-1 text-xs xl:text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 whitespace-nowrap focus-visible:outline-none focus-visible:underline"
                          >
                            + Add to station
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleGlobalAssignment(def)}
                          aria-label={`${globalActive ? 'Remove' : 'Assign'} ${def.name} ${globalActive ? 'from' : 'to'} whole workflow`}
                          className={`py-1 text-xs xl:text-[11px] font-medium whitespace-nowrap focus-visible:outline-none focus-visible:underline ${
                            globalActive
                              ? 'text-slate-900 dark:text-slate-100 underline underline-offset-2'
                              : 'text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400'
                          }`}
                        >
                          {globalActive ? 'Assigned globally ✓' : '+ Assign to workflow'}
                        </button>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onEditDefinition(def)}
                    aria-label={`Edit markdown for ${def.name}`}
                    className="inline-flex items-center gap-1 py-1 text-xs xl:text-[11px] text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-colors focus-visible:outline-none focus-visible:text-slate-900"
                  >
                    <Pencil className="w-3 h-3" aria-hidden="true" />
                    Edit
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Sub-tab-scoped Add / Upload footer */}
      <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
        {isSubTab ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 py-2 xl:py-1.5 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-700 rounded-md hover:border-blue-600 dark:hover:border-blue-500 hover:text-blue-700 dark:hover:text-blue-400 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Upload {activeKindLabel}
            </button>
            <button
              type="button"
              onClick={() => onCreateNew(filter)}
              className="py-2 xl:py-1.5 px-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors flex items-center justify-center gap-1 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              New
            </button>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center leading-snug">
            Select <strong className="font-medium text-slate-700 dark:text-slate-200">Stations</strong>,{' '}
            <strong className="font-medium text-slate-700 dark:text-slate-200">Agents</strong>, or{' '}
            <strong className="font-medium text-slate-700 dark:text-slate-200">Skills</strong> to add or upload new files.
          </p>
        )}
      </div>
    </aside>
  );
}
