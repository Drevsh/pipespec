import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  FileCode2,
  Globe,
  GripVertical,
  Layers,
  PanelLeftClose,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Server,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  BinaryFileAsset,
  CanvasStation,
  DefinitionKind,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowHarness,
} from '../types/pipeline';
import { formatBinaryFileSize } from '../utils/binaryFiles';
import {
  checkMcpServerHarnessCompatibility,
  evaluateMcpServer,
  summarizeMcpServerTarget,
} from '../utils/mcpConfig';
import {
  getWorkflowHarnessLabel,
  isDefinitionCompatibleWithHarness,
  validateDefinitionFrontmatter,
} from '../utils/frontmatterValidator';
import { getTagColors } from '../utils/tagColors';
import { hasNativeFileDrag } from '../utils/droppedBinaryFiles';

interface LibrarySidebarProps {
  definitions: MarkdownDefinition[];
  mcpServers?: McpServerConfig[];
  binaryFiles?: BinaryFileAsset[];
  workflowMcpServerIds?: string[];
  targetHarness: WorkflowHarness;
  globalAgentIds: string[];
  globalSkillIds: string[];
  globalBinaryFileIds?: string[];
  workflowPolicyIds: string[];
  selectedStation?: CanvasStation | null;
  stationUsageCounts?: Record<string, number>;
  canContribute?: boolean;
  canEditDefinition?: (defId: string) => boolean;
  canEditMcpServer?: (serverId: string) => boolean;
  canEditBinaryFile?: (fileId: string) => boolean;
  onToggleStationAssignment?: (def: MarkdownDefinition) => void;
  onToggleStationBinaryFile?: (fileId: string) => void;
  onClearSelectedStation?: () => void;
  onCollapseSidebar?: () => void;
  onCloseDrawer?: () => void;
  onUploadFiles: (files: FileList | File[], forcedKind: DefinitionKind) => void;
  onCreateNew: (inferredKind: DefinitionKind) => void;
  onEditDefinition: (def: MarkdownDefinition) => void;
  onAddStationToCanvas: (def: MarkdownDefinition) => void;
  onToggleGlobalAssignment: (def: MarkdownDefinition) => void;
  onCreateMcpServer?: () => void;
  onEditMcpServer?: (server: McpServerConfig) => void;
  onToggleWorkflowMcpServer?: (serverId: string) => void;
  onUploadBinaryFile?: (initialFile?: File) => void;
  onDropBinaryFiles?: (files: File[]) => void;
  onEditBinaryFile?: (file: BinaryFileAsset) => void;
  onToggleWorkflowBinaryFile?: (fileId: string) => void;
  onDragStartDefinition?: (def: MarkdownDefinition) => void;
  onDragEndDefinition?: () => void;
  onStartTouchDrag?: (def: MarkdownDefinition, clientX: number, clientY: number) => void;
}

const GROUPS_STORAGE_KEY = 'pipespec_sidebar_groups_v1';

const SECTION_CONFIG: {
  kind: DefinitionKind;
  title: string;
  singular: string;
  emptyHint: string;
}[] = [
  {
    kind: 'station',
    title: 'Stations',
    singular: 'Station',
    emptyHint: 'No stations yet. Click + to author one.',
  },
  {
    kind: 'agent',
    title: 'AI Agents',
    singular: 'AI Agent',
    emptyHint: 'No compatible AI agents.',
  },
  {
    kind: 'skill',
    title: 'Skills',
    singular: 'Skill',
    emptyHint: 'No compatible skills.',
  },
  {
    kind: 'workflow',
    title: 'Policies',
    singular: 'Workflow Policy',
    emptyHint: 'No workflow policies.',
  },
];

type SidebarSectionKey = DefinitionKind | 'mcp' | 'files';

function loadInitialCollapsedGroups(): Record<SidebarSectionKey, boolean> {
  try {
    const raw = localStorage.getItem(GROUPS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<SidebarSectionKey, boolean>>;
      return {
        station: Boolean(parsed.station),
        agent: Boolean(parsed.agent),
        skill: Boolean(parsed.skill),
        mcp: Boolean(parsed.mcp),
        files: Boolean(parsed.files),
        workflow: typeof parsed.workflow === 'boolean' ? parsed.workflow : true,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    station: false,
    agent: false,
    skill: false,
    mcp: false,
    files: false,
    workflow: true,
  };
}

export function LibrarySidebar({
  definitions,
  mcpServers = [],
  binaryFiles = [],
  workflowMcpServerIds = [],
  targetHarness,
  globalAgentIds,
  globalSkillIds,
  globalBinaryFileIds = [],
  workflowPolicyIds,
  selectedStation = null,
  stationUsageCounts = {},
  canContribute = true,
  canEditDefinition,
  canEditMcpServer,
  canEditBinaryFile,
  onToggleStationAssignment,
  onToggleStationBinaryFile,
  onClearSelectedStation,
  onCollapseSidebar,
  onCloseDrawer,
  onUploadFiles,
  onCreateNew,
  onEditDefinition,
  onAddStationToCanvas,
  onToggleGlobalAssignment,
  onCreateMcpServer,
  onEditMcpServer,
  onToggleWorkflowMcpServer,
  onUploadBinaryFile,
  onDropBinaryFiles,
  onEditBinaryFile,
  onToggleWorkflowBinaryFile,
  onDragStartDefinition,
  onDragEndDefinition,
  onStartTouchDrag,
}: LibrarySidebarProps) {
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<SidebarSectionKey, boolean>>(
    loadInitialCollapsedGroups,
  );
  const [collapsedFilteredGroups, setCollapsedFilteredGroups] = useState<Partial<Record<SidebarSectionKey, boolean>>>({});
  const [uploadKind, setUploadKind] = useState<DefinitionKind>('station');
  const [dropSectionKind, setDropSectionKind] = useState<DefinitionKind | 'files' | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(collapsedGroups));
    } catch {
      // ignore storage quota errors
    }
  }, [collapsedGroups]);

  const harnessLabel = getWorkflowHarnessLabel(targetHarness);

  // Show only definitions conforming to the workflow's selected harness
  const compatibleDefinitions = useMemo(
    () => definitions.filter((def) => isDefinitionCompatibleWithHarness(def, targetHarness)),
    [definitions, targetHarness],
  );

  const hiddenIncompatibleCount = definitions.length - compatibleDefinitions.length;

  const isFiltering = Boolean(search.trim() || selectedTag);

  useEffect(() => {
    if (!isFiltering) setCollapsedFilteredGroups({});
  }, [isFiltering]);

  const filteredDefs = useMemo(() => {
    const rawQuery = search.trim().toLowerCase();
    const cleanTagQuery = rawQuery.replace(/^#+/, '');

    return compatibleDefinitions.filter((def) => {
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
  }, [compatibleDefinitions, search, selectedTag]);

  const filteredMcpServers = useMemo(() => {
    const rawQuery = search.trim().toLowerCase();
    const cleanTagQuery = rawQuery.replace(/^#+/, '');

    return mcpServers.filter((srv) => {
      if (selectedTag && !(srv.tags || []).includes(selectedTag)) {
        return false;
      }
      if (!rawQuery) return true;
      const matchesTag = (srv.tags || []).some((t) =>
        t.toLowerCase().includes(cleanTagQuery),
      );
      if (rawQuery.startsWith('#')) return matchesTag;
      return (
        srv.name.toLowerCase().includes(rawQuery) ||
        srv.key.toLowerCase().includes(rawQuery) ||
        srv.description.toLowerCase().includes(rawQuery) ||
        summarizeMcpServerTarget(srv).toLowerCase().includes(rawQuery) ||
        matchesTag
      );
    });
  }, [mcpServers, search, selectedTag]);

  const filteredBinaryFiles = useMemo(() => {
    const rawQuery = search.trim().toLowerCase();
    const cleanTagQuery = rawQuery.replace(/^#+/, '');

    return binaryFiles.filter((file) => {
      if (selectedTag && !(file.tags || []).includes(selectedTag)) {
        return false;
      }
      if (!rawQuery) return true;
      const matchesTag = (file.tags || []).some((t) =>
        t.toLowerCase().includes(cleanTagQuery),
      );
      if (rawQuery.startsWith('#')) return matchesTag;
      return (
        file.name.toLowerCase().includes(rawQuery) ||
        file.filename.toLowerCase().includes(rawQuery) ||
        (file.description || '').toLowerCase().includes(rawQuery) ||
        (file.mimeType || '').toLowerCase().includes(rawQuery) ||
        matchesTag
      );
    });
  }, [binaryFiles, search, selectedTag]);

  const groupedDefs = useMemo(() => {
    const groups: Record<DefinitionKind, MarkdownDefinition[]> = {
      station: [],
      agent: [],
      skill: [],
      workflow: [],
    };
    for (const def of filteredDefs) {
      groups[def.kind].push(def);
    }
    return groups;
  }, [filteredDefs]);

  const validationById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof validateDefinitionFrontmatter>>();
    for (const def of compatibleDefinitions) {
      if (def.kind === 'skill' || def.kind === 'agent') {
        map.set(def.id, validateDefinitionFrontmatter(def.kind, def.content));
      }
    }
    return map;
  }, [compatibleDefinitions]);

  const triggerUploadForKind = (kind: DefinitionKind) => {
    if (!canContribute) {
      onUploadFiles([], kind);
      return;
    }
    setUploadKind(kind);
    window.setTimeout(() => {
      fileInputRef.current?.click();
    }, 0);
  };

  const toggleGroup = (sectionKey: SidebarSectionKey) => {
    if (isFiltering) {
      setCollapsedFilteredGroups((prev) => ({ ...prev, [sectionKey]: !prev[sectionKey] }));
    } else {
      setCollapsedGroups((prev) => ({ ...prev, [sectionKey]: !prev[sectionKey] }));
    }
  };

  const isGroupExpanded = (sectionKey: SidebarSectionKey) =>
    isFiltering ? !collapsedFilteredGroups[sectionKey] : !collapsedGroups[sectionKey];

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

  const isAssignedGlobally = (def: MarkdownDefinition) => {
    if (def.kind === 'agent') return globalAgentIds.includes(def.id);
    if (def.kind === 'skill') return globalSkillIds.includes(def.id);
    if (def.kind === 'workflow') return workflowPolicyIds.includes(def.id);
    return false;
  };

  const isAssignedToSelectedStation = (def: MarkdownDefinition) => {
    if (!selectedStation) return false;
    if (def.kind === 'agent') return selectedStation.agentIds.includes(def.id);
    if (def.kind === 'skill') return selectedStation.skillIds.includes(def.id);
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

  return (
    <aside
      aria-label="Markdown Definitions Library"
      data-testid="library-sidebar"
      className="w-full min-w-0 shrink-0 xl:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full"
    >
      {/* Streamlined Compact Header */}
      <div className="px-3 pt-2.5 pb-2.5 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5 min-w-0">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                Library
              </h2>
              <span
                data-testid="sidebar-harness-filter"
                className="text-[11px] text-slate-500 dark:text-slate-400 truncate"
                title={
                  hiddenIncompatibleCount > 0
                    ? `${harnessLabel} compatible (${hiddenIncompatibleCount} incompatible hidden)`
                    : `${harnessLabel} compatible`
                }
              >
                {harnessLabel}
                {hiddenIncompatibleCount > 0 ? ` · ${hiddenIncompatibleCount} hidden` : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {onCollapseSidebar && (
              <button
                type="button"
                data-testid="collapse-left-sidebar"
                onClick={onCollapseSidebar}
                aria-label="Collapse library sidebar"
                title="Collapse library sidebar ([)"
                className="hidden xl:inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <PanelLeftClose className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            {onCloseDrawer && (
              <button
                type="button"
                data-tour="close-library-drawer"
                onClick={onCloseDrawer}
                aria-label="Close library drawer"
                className="inline-flex items-center justify-center w-9 h-9 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors xl:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Search input */}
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
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:border-blue-600"
          />
        </div>

        {/* Active Tag Filter Indicator (shown only after clicking a tag on an entry) */}
        {selectedTag && (
          <div
            data-testid="sidebar-active-tag-filter"
            className="flex items-center justify-between gap-2 pt-0.5"
          >
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] font-mono rounded border whitespace-nowrap ${getTagColors(selectedTag).chipActive}`}
            >
              #{selectedTag}
            </span>
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              aria-label={`Clear tag filter ${selectedTag}`}
              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              <X className="w-3 h-3" aria-hidden="true" />
              Clear
            </button>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept=".md,.markdown,.txt"
          multiple
          aria-label="Upload markdown file input"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onUploadFiles(e.target.files, uploadKind);
              e.target.value = '';
            }
          }}
        />
      </div>

      {/* Contextual Target Station Strip (for desktop & mobile one-click assign) */}
      {selectedStation && onToggleStationAssignment && (
        <div
          data-testid="sidebar-target-station-strip"
          className="px-3 py-1.5 bg-blue-50/70 dark:bg-blue-950/40 border-b border-blue-200/70 dark:border-blue-900/60 flex items-center justify-between gap-2 shrink-0"
        >
          <div className="min-w-0 flex items-center gap-1.5 text-[11px]">
            <span className="text-blue-700/80 dark:text-blue-300/80 shrink-0">Target:</span>
            <span className="font-semibold text-blue-900 dark:text-blue-200 truncate">
              {selectedStation.label}
            </span>
          </div>
          {onClearSelectedStation && (
            <button
              type="button"
              onClick={onClearSelectedStation}
              aria-label="Deselect target station"
              title="Deselect target station"
              className="text-blue-700/70 dark:text-blue-300/70 hover:text-blue-900 dark:hover:text-blue-100 p-0.5 rounded shrink-0"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Collapsible Grouped Sections */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {isFiltering &&
        filteredDefs.length === 0 &&
        filteredMcpServers.length === 0 &&
        filteredBinaryFiles.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No matching definitions, MCP servers, or files found.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSelectedTag(null);
              }}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline underline-offset-2"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
            {SECTION_CONFIG.map((section) => {
              const items = groupedDefs[section.kind];
              if (isFiltering && items.length === 0) {
                return null;
              }
              const isExpanded = isGroupExpanded(section.kind);
              const isDropTarget = dropSectionKind === section.kind;

              return (
                <section
                  key={section.kind}
                  data-testid={`library-section-${section.kind}`}
                  onDragOver={(e) => {
                    if (canContribute && Array.from(e.dataTransfer.types).includes('Files')) {
                      e.preventDefault();
                      setDropSectionKind(section.kind);
                    }
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDropSectionKind((curr) => (curr === section.kind ? null : curr));
                    }
                  }}
                  onDrop={(e) => {
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                      e.preventDefault();
                      setDropSectionKind(null);
                      onUploadFiles(e.dataTransfer.files, section.kind);
                    }
                  }}
                  className={
                    isDropTarget
                      ? 'bg-blue-50/50 dark:bg-blue-950/30 ring-1 ring-inset ring-blue-500'
                      : ''
                  }
                >
                  {/* Section Accordion Header */}
                  <div className="sticky top-0 z-10 h-8 px-2.5 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-1">
                    <button
                      type="button"
                      data-testid={`toggle-section-${section.kind}`}
                      aria-expanded={isExpanded}
                      onClick={() => toggleGroup(section.kind)}
                      className="flex items-center gap-1.5 min-w-0 flex-1 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                    >
                      {isExpanded ? (
                        <ChevronDown
                          className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronRight
                          className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span className="font-display text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {section.title}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                        {items.length}
                      </span>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => triggerUploadForKind(section.kind)}
                        aria-label={`Upload ${section.singular.toLowerCase()} markdown files`}
                        title={
                          canContribute
                            ? `Upload ${section.singular} .md`
                            : `Sign in with Google to upload ${section.singular} .md`
                        }
                        className={`inline-flex items-center justify-center w-6 h-6 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          canContribute
                            ? 'text-slate-400 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                            : 'text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400'
                        }`}
                      >
                        <Upload className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onCreateNew(section.kind)}
                        aria-label={`New ${section.singular.toLowerCase()}`}
                        title={
                          canContribute
                            ? `New ${section.singular}`
                            : `Sign in with Google to add a new ${section.singular}`
                        }
                        className={`inline-flex items-center justify-center w-6 h-6 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          canContribute
                            ? 'text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60'
                            : 'text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Section Compact Rows */}
                  {isExpanded && (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                      {items.length === 0 ? (
                        <div className="px-3.5 py-3 text-[11px] text-slate-400 dark:text-slate-500">
                          {section.emptyHint}
                        </div>
                      ) : (
                        items.map((def) => {
                          const globalActive = isAssignedGlobally(def);
                          const stationAssigned = isAssignedToSelectedStation(def);
                          const canQuickAssignStation =
                            Boolean(selectedStation && onToggleStationAssignment) &&
                            (def.kind === 'agent' || def.kind === 'skill');
                          const onCanvasCount =
                            def.kind === 'station' ? stationUsageCounts[def.id] || 0 : 0;

                          const validation = validationById.get(def.id);
                          const validForEither = validation
                            ? validation.opencode.valid || validation.githubClaude.valid
                            : true;

                          return (
                            <div
                              key={def.id}
                              draggable
                              onDragStart={(e) => handleDragStart(e, def)}
                              onDragEnd={handleDragEnd}
                              data-testid={`library-item-${def.id}`}
                              className="group px-2.5 py-2 hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors cursor-grab active:cursor-grabbing"
                            >
                              <div className="flex items-start gap-1.5">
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
                                  className="p-0.5 text-slate-300 dark:text-slate-600 group-hover:text-slate-500 dark:group-hover:text-slate-400 mt-0.5 shrink-0 touch-none cursor-grab active:cursor-grabbing"
                                >
                                  <GripVertical className="w-3 h-3" aria-hidden="true" />
                                </button>

                                <div className="min-w-0 flex-1">
                                  {/* Row 1: Icon + Name + Validation/Count */}
                                  <div className="flex items-center justify-between gap-1.5">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      {renderKindIcon(def.kind)}
                                      <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                        {def.name}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {onCanvasCount > 0 && (
                                        <span
                                          title={`Placed ${onCanvasCount} time${onCanvasCount === 1 ? '' : 's'} on canvas`}
                                          className="font-mono tabular-nums text-[10.5px] text-slate-400 dark:text-slate-500"
                                        >
                                          ×{onCanvasCount}
                                        </span>
                                      )}
                                      {validation && (
                                        <button
                                          type="button"
                                          onClick={() => onEditDefinition(def)}
                                          title={
                                            !validForEither
                                              ? 'Frontmatter validation issues — click to inspect'
                                              : 'Valid harness frontmatter'
                                          }
                                          aria-label={
                                            !validForEither
                                              ? `${def.name} has frontmatter validation issues`
                                              : `${def.name} passed frontmatter validation`
                                          }
                                          className={`inline-flex items-center ${
                                            !validForEither
                                              ? 'text-amber-600 dark:text-amber-400'
                                              : 'text-emerald-600/80 dark:text-emerald-400/80'
                                          }`}
                                        >
                                          {!validForEither ? (
                                            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                          ) : (
                                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                          )}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => onEditDefinition(def)}
                                        aria-label={
                                          !canEditDefinition || canEditDefinition(def.id)
                                            ? `Edit markdown for ${def.name}`
                                            : `View markdown for ${def.name}`
                                        }
                                        title={
                                          !canEditDefinition || canEditDefinition(def.id)
                                            ? `Edit ${def.filename}`
                                            : `Inspect ${def.filename}`
                                        }
                                        className="p-0.5 text-slate-400 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 rounded transition-colors opacity-70 xl:opacity-0 xl:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                                      >
                                        {!canEditDefinition || canEditDefinition(def.id) ? (
                                          <Pencil className="w-3 h-3" aria-hidden="true" />
                                        ) : (
                                          <Eye className="w-3 h-3" aria-hidden="true" />
                                        )}
                                      </button>
                                    </div>
                                  </div>

                                  {/* Row 2: Unboxed filename + compact actions */}
                                  {def.kind === 'station' ? (
                                    <div className="mt-1 flex items-center justify-between gap-2">
                                      <span className="min-w-0 font-mono text-[10.5px] text-slate-400 dark:text-slate-500 truncate">
                                        {def.filename}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => onAddStationToCanvas(def)}
                                        aria-label={`Add station ${def.name} to canvas`}
                                        className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:underline"
                                      >
                                        + Place
                                      </button>
                                    </div>
                                  ) : (
                                    <>
                                      <div className="mt-0.5 font-mono text-[10.5px] text-slate-400 dark:text-slate-500 truncate">
                                        {def.filename}
                                      </div>
                                      <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                                        {canQuickAssignStation && (
                                          <button
                                            type="button"
                                            data-testid={`quick-assign-${def.id}`}
                                            aria-pressed={stationAssigned}
                                            onClick={() => onToggleStationAssignment?.(def)}
                                            aria-label={
                                              stationAssigned
                                                ? `Remove ${def.name} from ${selectedStation?.label}`
                                                : `Assign ${def.name} to ${selectedStation?.label}`
                                            }
                                            className={`inline-flex items-center gap-0.5 text-[11px] font-medium whitespace-nowrap rounded px-1.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                                              stationAssigned
                                                ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
                                                : 'text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                                            }`}
                                          >
                                            {stationAssigned ? (
                                              <>
                                                <Check className="w-3 h-3" aria-hidden="true" />
                                                <span>Assigned</span>
                                              </>
                                            ) : (
                                              <span>+ Station</span>
                                            )}
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          disabled={def.kind === 'workflow' && def.mandatory}
                                          onClick={() => onToggleGlobalAssignment(def)}
                                          aria-pressed={globalActive}
                                          title={
                                            def.kind === 'workflow' && def.mandatory
                                              ? 'Mandatory policy'
                                              : globalActive
                                              ? `Assigned globally — click to remove`
                                              : `Assign to entire workflow`
                                          }
                                          aria-label={def.kind === 'workflow' && def.mandatory ? `${def.name} is mandatory` : `${globalActive ? 'Remove' : 'Assign'} ${def.name} ${globalActive ? 'from' : 'to'} whole workflow`}
                                          className={`inline-flex items-center gap-0.5 text-[11px] font-medium whitespace-nowrap rounded px-1.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                                            globalActive
                                              ? 'text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800'
                                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
                                          }`}
                                        >
                                          <Globe className="w-3 h-3" aria-hidden="true" />
                                          <span>{globalActive ? 'Global ✓' : 'Global'}</span>
                                        </button>
                                      </div>
                                    </>
                                  )}

                                  {/* Clickable per-entry tags to filter library by tag */}
                                  {def.tags && def.tags.length > 0 && (
                                    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                      {def.tags.map((tag) => {
                                        const isActive = selectedTag === tag;
                                        return (
                                          <button
                                            key={tag}
                                            type="button"
                                            data-testid={`entry-tag-${def.id}-${tag}`}
                                            aria-pressed={isActive}
                                            title={
                                              isActive
                                                ? `Clear #${tag} filter`
                                                : `Filter library by #${tag}`
                                            }
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setSelectedTag((curr) =>
                                                curr === tag ? null : tag,
                                              );
                                            }}
                                            className={`font-mono text-[10px] transition-colors focus-visible:outline-none focus-visible:underline ${
                                              isActive
                                                ? 'font-semibold text-blue-700 dark:text-blue-300 underline underline-offset-2'
                                                : 'text-slate-400 dark:text-slate-500 hover:text-blue-700 dark:hover:text-blue-400'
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
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </section>
              );
            })}

            {/* MCP Servers Section */}
            {(!isFiltering || filteredMcpServers.length > 0) && (
              <section data-testid="library-section-mcp">
                <div className="sticky top-0 z-10 h-8 px-2.5 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-1">
                  <button
                    type="button"
                    data-testid="toggle-section-mcp"
                    aria-expanded={isGroupExpanded('mcp')}
                    onClick={() => toggleGroup('mcp')}
                    className="flex items-center gap-1.5 min-w-0 flex-1 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                  >
                    {isGroupExpanded('mcp') ? (
                      <ChevronDown
                        className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span className="font-display text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      MCP Servers
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                      {filteredMcpServers.length}
                    </span>
                  </button>

                  {onCreateMcpServer && (
                    <button
                      type="button"
                      data-testid="add-mcp-server-button"
                      onClick={onCreateMcpServer}
                      aria-label="Add MCP server"
                      title={
                        canContribute
                          ? 'Add MCP server'
                          : 'Sign in with Google to add an MCP server'
                      }
                      className={`inline-flex items-center justify-center w-6 h-6 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0 ${
                        canContribute
                          ? 'text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60'
                          : 'text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {isGroupExpanded('mcp') && (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {filteredMcpServers.length === 0 ? (
                      <div className="px-3.5 py-3 text-[11px] text-slate-400 dark:text-slate-500">
                        No MCP servers configured. Click + to add one.
                      </div>
                    ) : (
                      filteredMcpServers.map((server) => {
                        const assigned = workflowMcpServerIds.includes(server.id);
                        const evalRes = evaluateMcpServer(server);
                        const compat = checkMcpServerHarnessCompatibility(server, targetHarness);
                        const unsupportedAssigned = assigned && !compat.supported;
                        const unsupportedUnassigned = !assigned && !compat.supported;
                        const targetSummary =
                          evalRes.supportsOpenCode && evalRes.supportsGithub
                            ? 'OC · GH'
                            : evalRes.supportsOpenCode
                              ? 'OC only'
                              : evalRes.supportsGithub
                                ? 'GH only'
                                : 'no cfg';
                        const hasAnyWarning = unsupportedAssigned || compat.hasSchemaWarnings;

                        return (
                          <div
                            key={server.id}
                            data-testid={`library-mcp-${server.id}`}
                            className={`group px-2.5 py-2 transition-colors ${
                              unsupportedAssigned
                                ? 'bg-amber-50/70 dark:bg-amber-950/25 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/50'
                            }`}
                          >
                            <div className="flex items-start gap-1.5">
                              <Server
                                className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                                  unsupportedAssigned
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : assigned
                                      ? 'text-blue-700 dark:text-blue-400'
                                      : 'text-slate-400 dark:text-slate-500'
                                }`}
                                aria-hidden="true"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1.5">
                                  <div className="flex items-center gap-1 min-w-0">
                                    <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                      {server.name}
                                    </span>
                                    {hasAnyWarning && (
                                      <button
                                        type="button"
                                        data-testid={`mcp-warning-icon-${server.id}`}
                                        onClick={() => onEditMcpServer?.(server)}
                                        title={compat.warnings[0] || `MCP warning for ${harnessLabel}`}
                                        aria-label={`MCP warning for ${server.name}: ${compat.warnings[0] || 'Check JSON schema'}`}
                                        className="text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 shrink-0"
                                      >
                                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                      </button>
                                    )}
                                  </div>
                                  {onEditMcpServer && (
                                    <button
                                      type="button"
                                      onClick={() => onEditMcpServer(server)}
                                      aria-label={
                                        !canEditMcpServer || canEditMcpServer(server.id)
                                          ? `Edit MCP server ${server.name}`
                                          : `View MCP server ${server.name}`
                                      }
                                      title={
                                        !canEditMcpServer || canEditMcpServer(server.id)
                                          ? `Edit ${server.key}`
                                          : `Inspect ${server.key}`
                                      }
                                      className="p-0.5 text-slate-400 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 rounded transition-colors opacity-70 xl:opacity-0 xl:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
                                    >
                                      {!canEditMcpServer || canEditMcpServer(server.id) ? (
                                        <Pencil className="w-3 h-3" aria-hidden="true" />
                                      ) : (
                                        <Eye className="w-3 h-3" aria-hidden="true" />
                                      )}
                                    </button>
                                  )}
                                </div>

                                <div className="mt-1 flex items-center justify-between gap-2">
                                  <span
                                    title={`${server.key} · ${summarizeMcpServerTarget(server)}`}
                                    className="min-w-0 font-mono text-[10.5px] text-slate-400 dark:text-slate-500 truncate"
                                  >
                                    {targetSummary} · {server.key}
                                  </span>

                                  {onToggleWorkflowMcpServer && (
                                    <button
                                      type="button"
                                      data-testid={`toggle-workflow-mcp-${server.id}`}
                                      aria-pressed={assigned}
                                      disabled={unsupportedUnassigned}
                                      onClick={() => onToggleWorkflowMcpServer(server.id)}
                                      title={
                                        unsupportedUnassigned
                                          ? `Missing ${harnessLabel} JSON configuration — click edit to add one`
                                          : unsupportedAssigned
                                            ? `Assigned but missing ${harnessLabel} JSON configuration — click to remove`
                                            : undefined
                                      }
                                      aria-label={
                                        assigned
                                          ? `Remove MCP server ${server.name} from workflow`
                                          : unsupportedUnassigned
                                            ? `${server.name} does not support ${harnessLabel}`
                                            : `Assign MCP server ${server.name} to workflow`
                                      }
                                      className={`inline-flex items-center gap-0.5 text-[11px] font-medium whitespace-nowrap rounded px-1.5 py-0.5 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                                        unsupportedAssigned
                                          ? 'text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-900/50 hover:bg-amber-200/70 dark:hover:bg-amber-900/70'
                                          : unsupportedUnassigned
                                            ? 'text-slate-400 dark:text-slate-600 cursor-not-allowed'
                                            : assigned
                                              ? 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/70'
                                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                                      }`}
                                    >
                                      {unsupportedAssigned ? (
                                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                      ) : (
                                        <Globe className="w-3 h-3" aria-hidden="true" />
                                      )}
                                      <span>
                                        {unsupportedAssigned
                                          ? 'Unsupported'
                                          : unsupportedUnassigned
                                            ? `No ${targetHarness === 'opencode' ? 'OC' : 'GH'} cfg`
                                            : assigned
                                              ? 'Workflow ✓'
                                              : '+ Workflow'}
                                      </span>
                                    </button>
                                  )}
                                </div>

                                {server.tags && server.tags.length > 0 && (
                                  <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                    {server.tags.map((tag) => {
                                      const isActive = selectedTag === tag;
                                      return (
                                        <button
                                          key={tag}
                                          type="button"
                                          aria-pressed={isActive}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedTag((curr) =>
                                              curr === tag ? null : tag,
                                            );
                                          }}
                                          className={`font-mono text-[10px] transition-colors focus-visible:outline-none focus-visible:underline ${
                                            isActive
                                              ? 'font-semibold text-blue-700 dark:text-blue-300 underline underline-offset-2'
                                              : 'text-slate-400 dark:text-slate-500 hover:text-blue-700 dark:hover:text-blue-400'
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
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </section>
            )}

            {/* Binary / Attached Files Section */}
            {(!isFiltering || filteredBinaryFiles.length > 0) && (
              <section
                data-testid="library-section-files"
                onDragOver={(e) => {
                  if (hasNativeFileDrag(e.dataTransfer)) {
                    e.preventDefault();
                    setDropSectionKind('files');
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setDropSectionKind((curr) => (curr === 'files' ? null : curr));
                  }
                }}
                onDrop={(e) => {
                  if (hasNativeFileDrag(e.dataTransfer)) {
                    e.preventDefault();
                    setDropSectionKind(null);
                    onDropBinaryFiles?.(Array.from(e.dataTransfer.files));
                  }
                }}
                className={
                  dropSectionKind === 'files'
                    ? 'bg-blue-50/50 dark:bg-blue-950/30 ring-1 ring-inset ring-blue-500'
                    : ''
                }
              >
                <div className="sticky top-0 z-10 h-8 px-2.5 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-1">
                  <button
                    type="button"
                    data-testid="toggle-section-files"
                    aria-expanded={isGroupExpanded('files')}
                    onClick={() => toggleGroup('files')}
                    className="flex items-center gap-1.5 min-w-0 flex-1 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                  >
                    {isGroupExpanded('files') ? (
                      <ChevronDown
                        className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span className="font-display text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      Files
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                      {filteredBinaryFiles.length}
                    </span>
                  </button>

                  {onUploadBinaryFile && (
                    <button
                      type="button"
                      data-testid="upload-binary-file-button"
                      onClick={() => onUploadBinaryFile()}
                      aria-label="Upload file (up to 10 MB)"
                      title={
                        canContribute
                          ? 'Upload any file (up to 10 MB)'
                          : 'Sign in with Google to upload files'
                      }
                      className={`inline-flex items-center justify-center w-6 h-6 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0 ${
                        canContribute
                          ? 'text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60'
                          : 'text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400'
                      }`}
                    >
                      <Upload className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {isGroupExpanded('files') && (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {filteredBinaryFiles.length === 0 ? (
                      <div className="px-3.5 py-3 text-[11px] text-slate-400 dark:text-slate-500">
                        No files uploaded yet. Drop any file here or click Upload (max 10 MB).
                      </div>
                    ) : (
                      filteredBinaryFiles.map((file) => {
                        const globalActive = globalBinaryFileIds.includes(file.id);
                        const stationAssigned = Boolean(
                          selectedStation &&
                            (selectedStation.binaryFileIds || []).includes(file.id),
                        );
                        const canQuickAssignStation = Boolean(
                          selectedStation && onToggleStationBinaryFile,
                        );

                        return (
                          <div
                            key={file.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData(
                                'application/x-pipespec-file',
                                JSON.stringify({ id: file.id }),
                              );
                              e.dataTransfer.setData('text/plain', `pipespec:file:${file.id}`);
                              e.dataTransfer.effectAllowed = 'copy';
                            }}
                            data-testid={`library-file-${file.id}`}
                            className="group px-2.5 py-2 hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors cursor-grab active:cursor-grabbing"
                          >
                            <div className="flex items-start gap-1.5">
                              <GripVertical
                                className="w-3 h-3 text-slate-300 dark:text-slate-600 group-hover:text-slate-500 dark:group-hover:text-slate-400 mt-0.5 shrink-0"
                                aria-hidden="true"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1.5">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <Paperclip
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        globalActive || stationAssigned
                                          ? 'text-blue-700 dark:text-blue-400'
                                          : 'text-slate-500 dark:text-slate-400'
                                      }`}
                                      aria-hidden="true"
                                    />
                                    <span
                                      className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate"
                                      title={file.description || file.filename}
                                    >
                                      {file.name}
                                    </span>
                                  </div>

                                  {onEditBinaryFile && (
                                    <button
                                      type="button"
                                      onClick={() => onEditBinaryFile(file)}
                                      aria-label={
                                        !canEditBinaryFile || canEditBinaryFile(file.id)
                                          ? `Edit file ${file.name}`
                                          : `Inspect file ${file.name}`
                                      }
                                      title={
                                        !canEditBinaryFile || canEditBinaryFile(file.id)
                                          ? `Edit ${file.filename}`
                                          : `Inspect ${file.filename}`
                                      }
                                      className="p-0.5 text-slate-400 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 rounded transition-colors opacity-70 xl:opacity-0 xl:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
                                    >
                                      {!canEditBinaryFile || canEditBinaryFile(file.id) ? (
                                        <Pencil className="w-3 h-3" aria-hidden="true" />
                                      ) : (
                                        <Eye className="w-3 h-3" aria-hidden="true" />
                                      )}
                                    </button>
                                  )}
                                </div>

                                <div className="mt-0.5 font-mono text-[10.5px] text-slate-400 dark:text-slate-500 truncate">
                                  {file.filename} · {formatBinaryFileSize(file.sizeBytes)}
                                </div>

                                {file.description && (
                                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                                    {file.description}
                                  </p>
                                )}

                                <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                                  {canQuickAssignStation && (
                                    <button
                                      type="button"
                                      data-testid={`quick-assign-file-${file.id}`}
                                      aria-pressed={stationAssigned}
                                      onClick={() => onToggleStationBinaryFile?.(file.id)}
                                      aria-label={
                                        stationAssigned
                                          ? `Detach ${file.name} from ${selectedStation?.label}`
                                          : `Attach ${file.name} to ${selectedStation?.label}`
                                      }
                                      className={`inline-flex items-center gap-0.5 text-[11px] font-medium whitespace-nowrap rounded px-1.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                                        stationAssigned
                                          ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
                                          : 'text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                                      }`}
                                    >
                                      {stationAssigned ? (
                                        <>
                                          <Check className="w-3 h-3" aria-hidden="true" />
                                          <span>Assigned</span>
                                        </>
                                      ) : (
                                        <span>+ Station</span>
                                      )}
                                    </button>
                                  )}
                                  {onToggleWorkflowBinaryFile && (
                                    <button
                                      type="button"
                                      data-testid={`toggle-workflow-file-${file.id}`}
                                      onClick={() => onToggleWorkflowBinaryFile(file.id)}
                                      aria-pressed={globalActive}
                                      title={
                                        globalActive
                                          ? 'Attached globally to workflow — click to detach'
                                          : 'Attach to entire workflow'
                                      }
                                      aria-label={`${globalActive ? 'Detach' : 'Attach'} ${file.name} ${globalActive ? 'from' : 'to'} whole workflow`}
                                      className={`inline-flex items-center gap-0.5 text-[11px] font-medium whitespace-nowrap rounded px-1.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                                        globalActive
                                          ? 'text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800'
                                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
                                      }`}
                                    >
                                      <Globe className="w-3 h-3" aria-hidden="true" />
                                      <span>{globalActive ? 'Global ✓' : 'Global'}</span>
                                    </button>
                                  )}
                                </div>

                                {file.tags && file.tags.length > 0 && (
                                  <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                    {file.tags.map((tag) => {
                                      const isActive = selectedTag === tag;
                                      return (
                                        <button
                                          key={tag}
                                          type="button"
                                          aria-pressed={isActive}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedTag((curr) =>
                                              curr === tag ? null : tag,
                                            );
                                          }}
                                          className={`font-mono text-[10px] transition-colors focus-visible:outline-none focus-visible:underline ${
                                            isActive
                                              ? 'font-semibold text-blue-700 dark:text-blue-300 underline underline-offset-2'
                                              : 'text-slate-400 dark:text-slate-500 hover:text-blue-700 dark:hover:text-blue-400'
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
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
