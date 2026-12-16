import { useCallback, useMemo } from 'react';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { MarkdownDefinition } from '../../types/pipeline';
import type { OpenEditorTab } from './editorTabs';
import { AgentEditorTab } from './AgentEditorTab';
import { SkillEditorTab } from './SkillEditorTab';
import { StationEditorTab } from './StationEditorTab';

interface DefinitionEditorWorkspaceProps {
  onRequestCloseTab: (tab: OpenEditorTab) => void;
}

function TabPanelContainer({
  tab,
  isActive,
  onRequestCloseTab,
}: {
  tab: OpenEditorTab;
  isActive: boolean;
  onRequestCloseTab: (tab: OpenEditorTab) => void;
}) {
  const {
    state,
    dispatchUi,
    activeWorkflowHarness,
    canContribute,
    canEditDefinition,
    canDeleteDefinition,
    handleSaveDefinition,
    handleDeleteDefinition,
    handleUploadFileForSkill,
    updateEditorTab,
    syncSavedEditorTab,
  } = useWorkspace();

  const initialDefinition = useMemo(
    () =>
      tab.definitionId
        ? state.definitions.find((d) => d.id === tab.definitionId) || null
        : null,
    [state.definitions, tab.definitionId],
  );

  const isReadOnly = Boolean(initialDefinition) && !canEditDefinition(initialDefinition!.id);
  const canDelete = Boolean(initialDefinition) && canDeleteDefinition(initialDefinition!.id);
  const readOnlyReason = !canContribute
    ? 'Read-only — sign in to edit your own items.'
    : 'Read-only — only the contributor can edit this item.';

  const handleSave = useCallback(
    async (def: MarkdownDefinition, isNew: boolean): Promise<boolean> => {
      const ok = await handleSaveDefinition(def, isNew, { keepModalOpen: true });
      if (ok) {
        syncSavedEditorTab(tab.tabId, { id: def.id, name: def.name });
      }
      return ok;
    },
    [handleSaveDefinition, syncSavedEditorTab, tab.tabId],
  );

  const handleTabMetaChange = useCallback(
    (patch: { title?: string; isDirty?: boolean }) => {
      if (
        (patch.title !== undefined && patch.title !== tab.title) ||
        (patch.isDirty !== undefined && patch.isDirty !== tab.isDirty)
      ) {
        updateEditorTab(tab.tabId, patch);
      }
    },
    [tab.tabId, tab.title, tab.isDirty, updateEditorTab],
  );

  const handleJumpToCanvasStation = useCallback(
    (stationId: string) => {
      dispatchUi({ type: 'SET_VIEW', view: 'editor' });
      dispatchUi({ type: 'SELECT_STATION', stationId });
      dispatchUi({
        type: 'REQUEST_FOCUS',
        focus: { stationId, nonce: Date.now() },
      });
    },
    [dispatchUi],
  );

  const handleClose = useCallback(() => {
    onRequestCloseTab(tab);
  }, [onRequestCloseTab, tab]);

  const assignedStationsForAgent = useMemo(
    () =>
      initialDefinition && tab.kind === 'agent'
        ? state.stations.filter((st) => st.agentIds.includes(initialDefinition.id))
        : [],
    [state.stations, initialDefinition, tab.kind],
  );

  const assignedStationsForSkill = useMemo(
    () =>
      initialDefinition && tab.kind === 'skill'
        ? state.stations.filter((st) => st.skillIds.includes(initialDefinition.id))
        : [],
    [state.stations, initialDefinition, tab.kind],
  );

  return (
    <div
      role="tabpanel"
      aria-label={`${tab.title} editor`}
      className={isActive ? 'flex-1 min-h-0 flex flex-col overflow-hidden' : 'hidden'}
    >
      {tab.kind === 'station' && (
        <StationEditorTab
          tabId={tab.tabId}
          initialDefinition={initialDefinition}
          initialMarkdownView={tab.initialMarkdownView}
          isActive={isActive}
          isReadOnly={isReadOnly}
          readOnlyReason={readOnlyReason}
          canvasStations={state.stations}
          onSave={handleSave}
          onDelete={canDelete ? handleDeleteDefinition : undefined}
          onClose={handleClose}
          onTabMetaChange={handleTabMetaChange}
          onJumpToCanvasStation={handleJumpToCanvasStation}
        />
      )}

      {tab.kind === 'agent' && (
        <AgentEditorTab
          tabId={tab.tabId}
          initialDefinition={initialDefinition}
          initialMarkdownView={tab.initialMarkdownView}
          workflowHarness={activeWorkflowHarness}
          isActive={isActive}
          isReadOnly={isReadOnly}
          readOnlyReason={readOnlyReason}
          isGloballyAssigned={
            Boolean(initialDefinition) &&
            state.workflow.globalAgentIds.includes(initialDefinition!.id)
          }
          assignedStations={assignedStationsForAgent}
          onSave={handleSave}
          onDelete={canDelete ? handleDeleteDefinition : undefined}
          onClose={handleClose}
          onTabMetaChange={handleTabMetaChange}
          onJumpToCanvasStation={handleJumpToCanvasStation}
        />
      )}

      {tab.kind === 'skill' && (
        <SkillEditorTab
          tabId={tab.tabId}
          initialDefinition={initialDefinition}
          initialMarkdownView={tab.initialMarkdownView}
          workflowHarness={activeWorkflowHarness}
          binaryFiles={state.binaryFiles || []}
          onUploadBinaryFileForSkill={canContribute ? handleUploadFileForSkill : undefined}
          isActive={isActive}
          isReadOnly={isReadOnly}
          readOnlyReason={readOnlyReason}
          isGloballyAssigned={
            Boolean(initialDefinition) &&
            state.workflow.globalSkillIds.includes(initialDefinition!.id)
          }
          assignedStations={assignedStationsForSkill}
          onSave={handleSave}
          onDelete={canDelete ? handleDeleteDefinition : undefined}
          onClose={handleClose}
          onTabMetaChange={handleTabMetaChange}
          onJumpToCanvasStation={handleJumpToCanvasStation}
        />
      )}
    </div>
  );
}

export function DefinitionEditorWorkspace({
  onRequestCloseTab,
}: DefinitionEditorWorkspaceProps) {
  const { ui } = useWorkspace();

  if (ui.openEditorTabs.length === 0) return null;

  return (
    <div
      className={
        ui.activeEditorTabId !== null
          ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
          : 'hidden'
      }
    >
      {ui.openEditorTabs.map((tab) => (
        <TabPanelContainer
          key={tab.tabId}
          tab={tab}
          isActive={ui.activeEditorTabId === tab.tabId}
          onRequestCloseTab={onRequestCloseTab}
        />
      ))}
    </div>
  );
}
