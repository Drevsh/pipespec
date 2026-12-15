import { useEffect, useMemo, useRef, useState } from 'react';
import { PanelRightClose, X } from 'lucide-react';
import type {
  BinaryFileAsset,
  CanvasStation,
  MarkdownDefinition,
  McpServerConfig,
  PipelineEdge,
  WorkflowConfig,
  WorkflowHarness,
} from '../types/pipeline';
import type { StationArtifactContract } from '../utils/artifactContracts';
import type { BulkStationAction } from '../utils/bulkStations';
import { getWorkflowHarnessLabel, isDefinitionCompatibleWithHarness } from '../utils/frontmatterValidator';
import { WorkflowPreviewPane } from '../features/inspector/WorkflowPreviewPane';
import { StationInspectorView } from '../features/inspector/StationInspectorView';
import { EdgeInspectorView } from '../features/inspector/EdgeInspectorView';
import { WorkflowSettingsView } from '../features/inspector/WorkflowSettingsView';

interface InspectorPanelProps {
  workflow: WorkflowConfig;
  stations: CanvasStation[];
  edges: PipelineEdge[];
  definitions: MarkdownDefinition[];
  mcpServers?: McpServerConfig[];
  binaryFiles?: BinaryFileAsset[];
  selectedStationId: string | null;
  selectedEdgeId: string | null;
  selectedStationIds?: string[];
  onBulkStations?: (stationIds: string[], action: BulkStationAction) => void;
  generatedMarkdown: string;
  resolveVariables: boolean;
  onToggleResolveVariables: (resolve: boolean) => void;
  artifactContracts: Record<string, StationArtifactContract>;
  onUpdateWorkflow: (patch: Partial<WorkflowConfig>) => void;
  onChangeWorkflowHarness: (nextHarness: WorkflowHarness) => void;
  onUpdateStation: (stationId: string, patch: Partial<CanvasStation>) => void;
  onRemoveFromStation: (stationId: string, defId: string, kind: 'agent' | 'skill') => void;
  onRemoveBinaryFileFromStation?: (stationId: string, fileId: string) => void;
  onRemoveGlobal: (defId: string, kind: 'agent' | 'skill') => void;
  onToggleWorkflowBinaryFile?: (fileId: string) => void;
  onUploadBinaryFile?: () => void;
  onEditBinaryFile?: (file: BinaryFileAsset) => void;
  onDuplicateStation?: (stationId: string) => void;
  onDeleteStation: (stationId: string) => void;
  onUpdateEdge: (edgeId: string, patch: Partial<PipelineEdge>) => void;
  onDeleteEdge: (edgeId: string) => void;
  onEditDefinition: (
    def: MarkdownDefinition,
    options?: { initialMarkdownView?: 'source' | 'preview'; previewOnly?: boolean },
  ) => void;
  onToggleWorkflowMcp?: (serverId: string) => void;
  onCreateMcpServer?: () => void;
  onEditMcpServer?: (server: McpServerConfig) => void;
  openWorkflowTabNonce?: number;
  onCollapseSidebar?: () => void;
  onCloseDrawer?: () => void;
}

type PanelTab = 'inspector' | 'workflow' | 'markdown';

function BulkStationInspector({ stationIds, definitions, harness, onAction }: {
  stationIds: string[];
  definitions: MarkdownDefinition[];
  harness: WorkflowHarness;
  onAction: (stationIds: string[], action: BulkStationAction) => void;
}) {
  const [definitionId, setDefinitionId] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const available = definitions.filter((def) =>
    (def.kind === 'agent' || def.kind === 'skill') && isDefinitionCompatibleWithHarness(def, harness),
  );
  const selectedDefinition = available.find((def) => def.id === definitionId);
  const buttonClass = 'rounded border border-slate-200 px-2 py-1.5 text-xs hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800';

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4">
      <h3 className="font-display text-sm font-semibold">{stationIds.length} stations selected</h3>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={buttonClass} onClick={() => onAction(stationIds, { kind: 'duplicate' })}>Duplicate</button>
        <button type="button" className={buttonClass} onClick={() => setConfirmDelete(true)}>Delete</button>
        <button type="button" className={buttonClass} onClick={() => onAction(stationIds, { kind: 'align-x' })}>Align left</button>
        <button type="button" className={buttonClass} onClick={() => onAction(stationIds, { kind: 'align-y' })}>Align top</button>
        <button type="button" className={buttonClass} disabled={stationIds.length < 3} onClick={() => onAction(stationIds, { kind: 'distribute-x' })}>Distribute horizontally</button>
        <button type="button" className={buttonClass} disabled={stationIds.length < 3} onClick={() => onAction(stationIds, { kind: 'distribute-y' })}>Distribute vertically</button>
      </div>
      {confirmDelete && (
        <div role="alert" className="space-y-2 text-xs">
          <p>Delete these stations and their connections?</p>
          <div className="flex gap-2">
            <button type="button" className={buttonClass} onClick={() => onAction(stationIds, { kind: 'delete' })}>Confirm delete</button>
            <button type="button" className={buttonClass} onClick={() => setConfirmDelete(false)}>Cancel</button>
          </div>
        </div>
      )}
      <div className="space-y-2">
        <label htmlFor="bulk-definition" className="block text-xs font-medium">Assign agent or skill</label>
        <select id="bulk-definition" value={definitionId} onChange={(event) => setDefinitionId(event.target.value)} className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900">
          <option value="">Select a compatible definition</option>
          {available.map((def) => <option key={def.id} value={def.id}>{def.kind === 'agent' ? 'Agent' : 'Skill'}: {def.name}</option>)}
        </select>
        <button type="button" className={buttonClass} disabled={!selectedDefinition} onClick={() => {
          if (selectedDefinition && (selectedDefinition.kind === 'agent' || selectedDefinition.kind === 'skill')) {
            onAction(stationIds, { kind: 'assign', definitionId: selectedDefinition.id, definitionKind: selectedDefinition.kind });
          }
        }}>Assign to selected</button>
      </div>
    </div>
  );
}

export function InspectorPanel({
  workflow,
  stations,
  edges,
  definitions,
  mcpServers = [],
  binaryFiles = [],
  selectedStationId,
  selectedEdgeId,
  selectedStationIds = [],
  onBulkStations,
  generatedMarkdown,
  resolveVariables,
  onToggleResolveVariables,
  artifactContracts,
  onUpdateWorkflow,
  onChangeWorkflowHarness,
  onUpdateStation,
  onRemoveFromStation,
  onRemoveBinaryFileFromStation,
  onRemoveGlobal,
  onToggleWorkflowBinaryFile,
  onUploadBinaryFile,
  onEditBinaryFile,
  onDuplicateStation,
  onDeleteStation,
  onUpdateEdge,
  onDeleteEdge,
  onEditDefinition,
  onToggleWorkflowMcp,
  onCreateMcpServer,
  onEditMcpServer,
  openWorkflowTabNonce,
  onCollapseSidebar,
  onCloseDrawer,
}: InspectorPanelProps) {
  const [tab, setTab] = useState<PanelTab>('inspector');
  const prevSelectionKeyRef = useRef<string | null>(null);
  const prevWorkflowNonceRef = useRef<number | undefined>(openWorkflowTabNonce);

  const defMap = useMemo(() => new Map(definitions.map((d) => [d.id, d])), [definitions]);
  const binaryFileMap = useMemo(
    () => new Map(binaryFiles.map((f) => [f.id, f])),
    [binaryFiles],
  );
  const stationMap = useMemo(() => new Map(stations.map((s) => [s.id, s])), [stations]);

  const selectedStation = selectedStationId ? stationMap.get(selectedStationId) : undefined;
  const selectedStations = selectedStationId && selectedStationIds.includes(selectedStationId)
    ? selectedStationIds.filter((id) => stationMap.has(id))
    : [];
  const showBulk = selectedStations.length > 1 && Boolean(onBulkStations);
  const selectedEdge = selectedEdgeId ? edges.find((e) => e.id === selectedEdgeId) : undefined;
  const hasSelection = Boolean(showBulk || selectedStation || selectedEdge);
  const selectionKey = showBulk
    ? `bulk:${selectedStations.join(',')}`
    : selectedStation
      ? `station:${selectedStation.id}`
      : selectedEdge
        ? `edge:${selectedEdge.id}`
        : 'none';

  useEffect(() => {
    if (prevSelectionKeyRef.current !== null && prevSelectionKeyRef.current !== selectionKey) {
      if (selectionKey !== 'none' && tab === 'workflow') {
        setTab('inspector');
      } else if (selectionKey === 'none' && tab === 'workflow') {
        setTab('inspector');
      }
    }
    prevSelectionKeyRef.current = selectionKey;
  }, [selectionKey, tab]);

  useEffect(() => {
    if (
      openWorkflowTabNonce !== undefined &&
      openWorkflowTabNonce !== prevWorkflowNonceRef.current
    ) {
      prevWorkflowNonceRef.current = openWorkflowTabNonce;
      setTab(hasSelection ? 'workflow' : 'inspector');
    }
  }, [openWorkflowTabNonce, hasSelection]);

  const selectedStationContract = selectedStation
    ? artifactContracts[selectedStation.id]
    : undefined;
  const workflowVariables = workflow.variables || [];

  const targetHarness: WorkflowHarness = workflow.targetHarness || 'opencode';
  const harnessLabel = getWorkflowHarnessLabel(targetHarness);

  const allWorkflows = useMemo(
    () => definitions.filter((d) => d.kind === 'workflow'),
    [definitions],
  );

  return (
    <aside
      aria-label="Pipeline Inspector and Generated Markdown"
      className="w-full min-w-0 shrink-0 xl:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full"
    >
      {/* Tab Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Inspector mode"
          className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md flex-1 min-w-0"
        >
          <button
            role="tab"
            type="button"
            data-tour="inspector-tab"
            aria-selected={tab === 'inspector'}
            onClick={() => setTab('inspector')}
            className={`flex-auto py-1.5 px-2 ${hasSelection ? 'text-[11.5px]' : 'text-xs'} font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'inspector'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {showBulk
              ? 'Stations'
              : selectedStation
                ? 'Station'
                : selectedEdge
                  ? 'Edge'
                  : 'Workflow Settings'}
          </button>
          {hasSelection && (
            <button
              role="tab"
              type="button"
              data-testid="inspector-workflow-tab"
              aria-selected={tab === 'workflow'}
              onClick={() => setTab('workflow')}
              title="Edit workflow settings without clearing canvas selection"
              className={`flex-auto py-1.5 px-2 text-[11.5px] font-medium rounded transition-colors whitespace-nowrap ${
                tab === 'workflow'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Workflow
            </button>
          )}
          <button
            role="tab"
            type="button"
            data-tour="workflow-preview-tab"
            aria-selected={tab === 'markdown'}
            onClick={() => setTab('markdown')}
            className={`flex-auto py-1.5 px-2 ${hasSelection ? 'text-[11.5px]' : 'text-xs'} font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'markdown'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            WORKFLOW.md
          </button>
        </div>
        {onCollapseSidebar && (
          <button
            type="button"
            data-testid="collapse-right-sidebar"
            onClick={onCollapseSidebar}
            aria-label="Collapse inspector sidebar"
            title="Collapse inspector sidebar (])"
            className="hidden xl:inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
        {onCloseDrawer && (
          <button
            type="button"
            data-tour="close-inspector-drawer"
            onClick={onCloseDrawer}
            aria-label="Close inspector drawer"
            className="xl:hidden inline-flex items-center justify-center w-9 h-9 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Tab Content */}
      {tab === 'markdown' ? (
        <WorkflowPreviewPane
          generatedMarkdown={generatedMarkdown}
          workflowVariables={workflowVariables}
          resolveVariables={resolveVariables}
          onToggleResolveVariables={onToggleResolveVariables}
        />
      ) : tab === 'workflow' || !hasSelection ? (
        <WorkflowSettingsView
          workflow={workflow}
          targetHarness={targetHarness}
          harnessLabel={harnessLabel}
          defMap={defMap}
          binaryFileMap={binaryFileMap}
          allWorkflows={allWorkflows}
          mcpServers={mcpServers}
          onUpdateWorkflow={onUpdateWorkflow}
          onRemoveGlobal={onRemoveGlobal}
          onToggleWorkflowBinaryFile={onToggleWorkflowBinaryFile}
          onUploadBinaryFile={onUploadBinaryFile}
          onEditBinaryFile={onEditBinaryFile}
          onChangeWorkflowHarness={onChangeWorkflowHarness}
          onEditDefinition={onEditDefinition}
          onToggleWorkflowMcp={onToggleWorkflowMcp}
          onCreateMcpServer={onCreateMcpServer}
          onEditMcpServer={onEditMcpServer}
        />
      ) : showBulk && onBulkStations ? (
        <BulkStationInspector
          key={selectedStations.join('\0')}
          stationIds={selectedStations}
          definitions={definitions}
          harness={targetHarness}
          onAction={onBulkStations}
        />
      ) : selectedStation ? (
        <StationInspectorView
          station={selectedStation}
          defMap={defMap}
          binaryFileMap={binaryFileMap}
          harnessLabel={harnessLabel}
          workflowVariables={workflowVariables}
          contract={selectedStationContract}
          onUpdateStation={onUpdateStation}
          onRemoveFromStation={onRemoveFromStation}
          onRemoveBinaryFileFromStation={onRemoveBinaryFileFromStation}
          onEditBinaryFile={onEditBinaryFile}
          onDuplicateStation={onDuplicateStation}
          onDeleteStation={onDeleteStation}
          onEditDefinition={onEditDefinition}
        />
      ) : (
        <EdgeInspectorView
          edge={selectedEdge!}
          stationMap={stationMap}
          onUpdateEdge={onUpdateEdge}
          onDeleteEdge={onDeleteEdge}
        />
      )}
    </aside>
  );
}
