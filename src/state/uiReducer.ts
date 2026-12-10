import type { WorkspaceView } from '../components/TopBar';
import type {
  BinaryFileAsset,
  DefinitionKind,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowCollection,
  WorkflowHarness,
} from '../types/pipeline';
import type { McpConfigTarget } from '../utils/mcpConfig';
import type { StationUploadDraft } from '../utils/stationFrontmatter';

export type ActiveModal =
  | null
  | {
      type: 'definition';
      definition: MarkdownDefinition | null;
      defaultKind: DefinitionKind;
      initialMarkdownView?: 'source' | 'preview';
      previewOnly?: boolean;
    }
  | {
      type: 'mcp';
      server: McpServerConfig | null;
      initialTab?: McpConfigTarget;
    }
  | {
      type: 'binary-file';
      file: BinaryFileAsset | null;
      initialSelectedFile?: File | null;
      defaultAssignToWorkflow?: boolean;
      defaultAssignToSelectedStation?: boolean;
    }
  | {
      type: 'new-workflow';
      initialHarness: WorkflowHarness;
      initialPresetId: string | 'blank';
      initialSourceWorkflowId?: string;
      workspaceId?: string;
    }
  | {
      type: 'station-upload-review';
      drafts: StationUploadDraft[];
    }
  | { type: 'export' }
  | { type: 'import' }
  | { type: 'command-palette' };

export type ActivePopover = null | 'diagnostics' | 'shortcuts';

export interface FocusRequest {
  stationId?: string;
  edgeId?: string;
  nonce: number;
}

export interface ZoomCommand {
  kind: 'in' | 'out' | 'fit';
  nonce: number;
}

export interface EditorUiState {
  activeView: WorkspaceView;
  workspacePage: WorkspacePage;
  panelLayout: { left: boolean; right: boolean };
  selectedStationId: string | null;
  selectedEdgeId: string | null;
  activeDrawer: 'library' | 'inspector' | null;
  activeModal: ActiveModal;
  activePopover: ActivePopover;
  snapToGridEnabled: boolean;
  resolveVariables: boolean;
  highlightedStationId: string | null;
  focusRequest: FocusRequest | null;
  zoomCommand: ZoomCommand | null;
  notice: string | null;
}

export type WorkspacePage =
  | { kind: 'list' }
  | { kind: 'detail'; workspaceId: string }
  | { kind: 'create'; initialWorkflowIds?: string[]; duplicateFrom?: WorkflowCollection };

export type EditorUiAction =
  | { type: 'SET_VIEW'; view: WorkspaceView }
  | { type: 'SET_WORKSPACE_PAGE'; page: WorkspacePage }
  | { type: 'SELECT_STATION'; stationId: string | null }
  | { type: 'SELECT_EDGE'; edgeId: string | null }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'SET_DRAWER'; drawer: 'library' | 'inspector' | null }
  | { type: 'SET_PANEL_LAYOUT'; patch: Partial<{ left: boolean; right: boolean }> }
  | { type: 'TOGGLE_LEFT_SIDEBAR' }
  | { type: 'TOGGLE_RIGHT_SIDEBAR' }
  | { type: 'OPEN_MODAL'; modal: Exclude<ActiveModal, null> }
  | { type: 'CLOSE_MODAL' }
  | { type: 'TOGGLE_COMMAND_PALETTE' }
  | { type: 'SET_POPOVER'; popover: ActivePopover }
  | { type: 'TOGGLE_POPOVER'; popover: Exclude<ActivePopover, null> }
  | { type: 'SET_SNAP_TO_GRID'; enabled: boolean }
  | { type: 'TOGGLE_SNAP_TO_GRID' }
  | { type: 'SET_RESOLVE_VARIABLES'; resolve: boolean }
  | { type: 'SET_HIGHLIGHTED_STATION'; stationId: string | null }
  | { type: 'REQUEST_FOCUS'; focus: FocusRequest }
  | { type: 'REQUEST_ZOOM'; command: ZoomCommand }
  | { type: 'SET_NOTICE'; notice: string | null }
  | { type: 'CLEAR_NOTICE_IF_MATCH'; notice: string };

export function createInitialEditorUiState(options: {
  initialStationId: string | null;
  initialPanelLayout: { left: boolean; right: boolean };
}): EditorUiState {
  return {
    activeView: 'editor',
    workspacePage: { kind: 'list' },
    panelLayout: options.initialPanelLayout,
    selectedStationId: options.initialStationId,
    selectedEdgeId: null,
    activeDrawer: null,
    activeModal: null,
    activePopover: null,
    snapToGridEnabled: true,
    resolveVariables: false,
    highlightedStationId: null,
    focusRequest: null,
    zoomCommand: null,
    notice: null,
  };
}

export function editorUiReducer(
  state: EditorUiState,
  action: EditorUiAction,
): EditorUiState {
  switch (action.type) {
    case 'SET_WORKSPACE_PAGE':
      return {
        ...state,
        activeView: 'workspaces',
        workspacePage: action.page,
        activeDrawer: null,
        activePopover: null,
      };
    case 'SET_VIEW':
      return {
        ...state,
        activeView: action.view,
        activeDrawer: null,
        activePopover: null,
      };
    case 'SELECT_STATION':
      return {
        ...state,
        selectedStationId: action.stationId,
        selectedEdgeId: action.stationId ? null : state.selectedEdgeId,
      };
    case 'SELECT_EDGE':
      return {
        ...state,
        selectedEdgeId: action.edgeId,
        selectedStationId: action.edgeId ? null : state.selectedStationId,
      };
    case 'CLEAR_SELECTION':
      return {
        ...state,
        selectedStationId: null,
        selectedEdgeId: null,
      };
    case 'SET_DRAWER':
      return {
        ...state,
        activeDrawer: action.drawer,
      };
    case 'SET_PANEL_LAYOUT':
      return {
        ...state,
        panelLayout: {
          ...state.panelLayout,
          ...action.patch,
        },
      };
    case 'TOGGLE_LEFT_SIDEBAR':
      return {
        ...state,
        panelLayout: {
          ...state.panelLayout,
          left: !state.panelLayout.left,
        },
      };
    case 'TOGGLE_RIGHT_SIDEBAR':
      return {
        ...state,
        panelLayout: {
          ...state.panelLayout,
          right: !state.panelLayout.right,
        },
      };
    case 'OPEN_MODAL':
      return {
        ...state,
        activeModal: action.modal,
        activePopover: null,
        activeDrawer: null,
      };
    case 'CLOSE_MODAL':
      return {
        ...state,
        activeModal: null,
      };
    case 'TOGGLE_COMMAND_PALETTE':
      if (state.activeModal?.type === 'command-palette') {
        return { ...state, activeModal: null };
      }
      if (state.activeModal !== null) {
        return state;
      }
      return {
        ...state,
        activeModal: { type: 'command-palette' },
        activePopover: null,
      };
    case 'SET_POPOVER':
      return {
        ...state,
        activePopover: action.popover,
      };
    case 'TOGGLE_POPOVER':
      return {
        ...state,
        activePopover:
          state.activePopover === action.popover ? null : action.popover,
      };
    case 'SET_SNAP_TO_GRID':
      return {
        ...state,
        snapToGridEnabled: action.enabled,
      };
    case 'TOGGLE_SNAP_TO_GRID':
      return {
        ...state,
        snapToGridEnabled: !state.snapToGridEnabled,
      };
    case 'SET_RESOLVE_VARIABLES':
      return {
        ...state,
        resolveVariables: action.resolve,
      };
    case 'SET_HIGHLIGHTED_STATION':
      return {
        ...state,
        highlightedStationId: action.stationId,
      };
    case 'REQUEST_FOCUS':
      return {
        ...state,
        focusRequest: action.focus,
      };
    case 'REQUEST_ZOOM':
      return {
        ...state,
        zoomCommand: action.command,
      };
    case 'SET_NOTICE':
      return {
        ...state,
        notice: action.notice,
      };
    case 'CLEAR_NOTICE_IF_MATCH':
      return state.notice === action.notice ? { ...state, notice: null } : state;
    default:
      return state;
  }
}
