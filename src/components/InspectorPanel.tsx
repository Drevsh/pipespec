import { useMemo, useState } from 'react';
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
import { getWorkflowHarnessLabel } from '../utils/frontmatterValidator';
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
  onConnectStations: (sourceId: string, targetId: string) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onUpdateEdge: (edgeId: string, patch: Partial<PipelineEdge>) => void;
  onDeleteEdge: (edgeId: string) => void;
  onEditDefinition: (def: MarkdownDefinition) => void;
  onToggleWorkflowMcp?: (serverId: string) => void;
  onCreateMcpServer?: () => void;
  onEditMcpServer?: (server: McpServerConfig) => void;
  onCollapseSidebar?: () => void;
  onCloseDrawer?: () => void;
}

type PanelTab = 'inspector' | 'markdown';

export function InspectorPanel({
  workflow,
  stations,
  edges,
  definitions,
  mcpServers = [],
  binaryFiles = [],
  selectedStationId,
  selectedEdgeId,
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
  onConnectStations,
  onSelectEdge,
  onUpdateEdge,
  onDeleteEdge,
  onEditDefinition,
  onToggleWorkflowMcp,
  onCreateMcpServer,
  onEditMcpServer,
  onCollapseSidebar,
  onCloseDrawer,
}: InspectorPanelProps) {
  const [tab, setTab] = useState<PanelTab>('inspector');

  const defMap = useMemo(() => new Map(definitions.map((d) => [d.id, d])), [definitions]);
  const binaryFileMap = useMemo(
    () => new Map(binaryFiles.map((f) => [f.id, f])),
    [binaryFiles],
  );
  const stationMap = useMemo(() => new Map(stations.map((s) => [s.id, s])), [stations]);

  const selectedStation = selectedStationId ? stationMap.get(selectedStationId) : undefined;
  const selectedEdge = selectedEdgeId ? edges.find((e) => e.id === selectedEdgeId) : undefined;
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
          className="grid grid-cols-2 gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md flex-1"
        >
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'inspector'}
            onClick={() => setTab('inspector')}
            className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tab === 'inspector'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {selectedStation
              ? 'Station Inspector'
              : selectedEdge
                ? 'Edge Inspector'
                : 'Workflow Settings'}
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'markdown'}
            onClick={() => setTab('markdown')}
            className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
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
      ) : selectedStation ? (
        <StationInspectorView
          station={selectedStation}
          stations={stations}
          edges={edges}
          stationMap={stationMap}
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
          onConnectStations={onConnectStations}
          onSelectEdge={onSelectEdge}
          onDeleteEdge={onDeleteEdge}
          onEditDefinition={onEditDefinition}
        />
      ) : selectedEdge ? (
        <EdgeInspectorView
          edge={selectedEdge}
          stationMap={stationMap}
          onUpdateEdge={onUpdateEdge}
          onDeleteEdge={onDeleteEdge}
        />
      ) : (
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
          onToggleWorkflowMcp={onToggleWorkflowMcp}
          onCreateMcpServer={onCreateMcpServer}
          onEditMcpServer={onEditMcpServer}
        />
      )}
    </aside>
  );
}
