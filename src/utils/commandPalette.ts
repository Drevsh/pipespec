import type {
  CanvasStation,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowHarness,
} from '../types/pipeline';
import { isDefinitionCompatibleWithHarness } from './frontmatterValidator';
import {
  checkMcpServerHarnessCompatibility,
  evaluateMcpServer,
} from './mcpConfig';
import type { SavedWorkflowRecord } from './workspaceStore';

export type CommandGroup =
  | 'assign'
  | 'place'
  | 'workflows'
  | 'canvas'
  | 'workspace';

export type CommandAction =
  | { type: 'place-station'; definitionId: string }
  | { type: 'toggle-station-def'; stationId: string; definitionId: string; kind: 'agent' | 'skill'; assigned: boolean }
  | { type: 'toggle-workflow-mcp'; serverId: string; assigned: boolean }
  | { type: 'create-mcp-server' }
  | { type: 'switch-workflow'; workflowId: string }
  | { type: 'new-workflow' }
  | { type: 'open-import' }
  | { type: 'open-export' }
  | { type: 'navigate'; view: 'editor' | 'markdown' | 'library' | 'workflows' | 'workspaces' }
  | { type: 'auto-layout' }
  | { type: 'fit-view' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'toggle-left-sidebar' }
  | { type: 'toggle-right-sidebar' }
  | { type: 'toggle-theme' }
  | { type: 'toggle-snap' }
  | { type: 'export-diagram-svg' }
  | { type: 'export-diagram-png' }
  | { type: 'copy-diagram-svg' }
  | { type: 'copy-diagram-mermaid' }
  | { type: 'create-definition'; kind: 'station' | 'agent' | 'skill' };

export interface PaletteCommand {
  id: string;
  group: CommandGroup;
  label: string;
  subtitle?: string;
  keywords: string[];
  shortcut?: string;
  action: CommandAction;
}

export interface BuildCommandsInput {
  definitions: MarkdownDefinition[];
  mcpServers?: McpServerConfig[];
  workflowMcpServerIds?: string[];
  targetHarness: WorkflowHarness;
  selectedStation: CanvasStation | null;
  workflows: SavedWorkflowRecord[];
  activeWorkflowId: string;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  isDark: boolean;
  snapToGridEnabled: boolean;
}

export const COMMAND_GROUP_LABELS: Record<CommandGroup, string> = {
  assign: 'Assign to Selected Station',
  place: 'Place Station on Canvas',
  workflows: 'Switch Workflow',
  canvas: 'Canvas & Layout',
  workspace: 'Workspace & Views',
};

export const COMMAND_GROUP_ORDER: CommandGroup[] = [
  'assign',
  'place',
  'workflows',
  'canvas',
  'workspace',
];

/**
 * Builds the deterministic, harness-aware list of executable commands for the Cmd+K palette.
 */
export function buildPaletteCommands(input: BuildCommandsInput): PaletteCommand[] {
  const {
    definitions,
    mcpServers = [],
    workflowMcpServerIds = [],
    targetHarness,
    selectedStation,
    workflows,
    activeWorkflowId,
    canUndo,
    canRedo,
    undoLabel,
    redoLabel,
    leftSidebarOpen,
    rightSidebarOpen,
    isDark,
    snapToGridEnabled,
  } = input;

  const commands: PaletteCommand[] = [];

  const compatibleDefs = definitions.filter((d) =>
    isDefinitionCompatibleWithHarness(d, targetHarness),
  );

  // 1. Contextual assign/unassign commands for currently selected station
  if (selectedStation) {
    const assignable = compatibleDefs.filter(
      (d) => d.kind === 'agent' || d.kind === 'skill',
    );
    for (const def of assignable) {
      const assigned =
        def.kind === 'agent'
          ? selectedStation.agentIds.includes(def.id)
          : selectedStation.skillIds.includes(def.id);
      commands.push({
        id: `assign-${selectedStation.id}-${def.id}`,
        group: 'assign',
        label: assigned
          ? `Remove ${def.name} from ${selectedStation.label}`
          : `Assign ${def.name} to ${selectedStation.label}`,
        subtitle: `${def.kind === 'agent' ? 'AI Agent' : 'Skill'} · ${def.filename}`,
        keywords: [
          def.name,
          def.filename,
          def.kind,
          selectedStation.label,
          assigned ? 'remove unassign' : 'assign add attach',
          ...(def.tags || []),
        ],
        action: {
          type: 'toggle-station-def',
          stationId: selectedStation.id,
          definitionId: def.id,
          kind: def.kind as 'agent' | 'skill',
          assigned,
        },
      });
    }
  }

  // 2. Place any station definition onto canvas
  for (const def of compatibleDefs.filter((d) => d.kind === 'station')) {
    commands.push({
      id: `place-${def.id}`,
      group: 'place',
      label: `Place station: ${def.name}`,
      subtitle: def.filename,
      keywords: ['place', 'add', 'station', def.name, def.filename, ...(def.tags || [])],
      action: { type: 'place-station', definitionId: def.id },
    });
  }

  // 3. Switch between saved local workflows
  for (const wf of workflows) {
    if (wf.id === activeWorkflowId) continue;
    const title = wf.state.workflow.title || 'Untitled AI Pipeline';
    commands.push({
      id: `switch-wf-${wf.id}`,
      group: 'workflows',
      label: `Switch to: ${title}`,
      subtitle: `${wf.state.stations.length} stations · ${wf.state.workflow.targetHarness === 'github-claude' ? 'GitHub / Claude' : 'OpenCode'}`,
      keywords: ['workflow', 'switch', 'open', title, wf.state.workflow.targetHarness || 'opencode'],
      action: { type: 'switch-workflow', workflowId: wf.id },
    });
  }

  // 4. Canvas & Layout actions
  commands.push(
    {
      id: 'canvas-auto-layout',
      group: 'canvas',
      label: 'Auto-layout stations',
      subtitle: 'Arrange pipeline stages cleanly left to right',
      keywords: ['layout', 'arrange', 'tidy', 'align', 'graph'],
      action: { type: 'auto-layout' },
    },
    {
      id: 'canvas-fit-view',
      group: 'canvas',
      label: 'Fit pipeline to view',
      subtitle: 'Center and scale all stations in viewport',
      keywords: ['fit', 'zoom', 'center', 'reset view'],
      shortcut: '0',
      action: { type: 'fit-view' },
    },
    {
      id: 'canvas-toggle-left',
      group: 'canvas',
      label: leftSidebarOpen ? 'Collapse Left Library sidebar' : 'Expand Left Library sidebar',
      subtitle: 'Give the pipeline canvas more horizontal room',
      keywords: ['sidebar', 'library', 'drawer', 'left', 'collapse', 'expand', 'hide', 'show'],
      shortcut: '[',
      action: { type: 'toggle-left-sidebar' },
    },
    {
      id: 'canvas-toggle-right',
      group: 'canvas',
      label: rightSidebarOpen ? 'Collapse Right Inspector sidebar' : 'Expand Right Inspector sidebar',
      subtitle: 'Hide or show station & WORKFLOW.md inspector',
      keywords: ['sidebar', 'inspector', 'right', 'collapse', 'expand', 'hide', 'show'],
      shortcut: ']',
      action: { type: 'toggle-right-sidebar' },
    },
    {
      id: 'canvas-toggle-snap',
      group: 'canvas',
      label: snapToGridEnabled ? 'Disable snap to 24px grid' : 'Enable snap to 24px grid',
      subtitle: 'Toggle grid alignment while dragging stations',
      keywords: ['snap', 'grid', 'align'],
      shortcut: 'G',
      action: { type: 'toggle-snap' },
    },
    {
      id: 'canvas-export-diagram-svg',
      group: 'canvas',
      label: 'Export diagram as SVG',
      subtitle: 'Download a standalone SVG vector',
      keywords: ['export', 'diagram', 'svg', 'vector', 'download'],
      action: { type: 'export-diagram-svg' },
    },
    {
      id: 'canvas-export-diagram-png',
      group: 'canvas',
      label: 'Export diagram as PNG (2×)',
      subtitle: 'Download a high-resolution PNG image',
      keywords: ['export', 'diagram', 'png', 'image', '2x', 'retina'],
      action: { type: 'export-diagram-png' },
    },
    {
      id: 'canvas-copy-diagram-svg',
      group: 'canvas',
      label: 'Copy diagram as SVG',
      subtitle: 'Copy standalone SVG markup',
      keywords: ['copy', 'diagram', 'svg', 'vector'],
      action: { type: 'copy-diagram-svg' },
    },
    {
      id: 'canvas-copy-diagram-mermaid',
      group: 'canvas',
      label: 'Copy diagram as Mermaid',
      subtitle: 'Copy flowchart syntax for Markdown',
      keywords: ['copy', 'diagram', 'mermaid', 'flowchart', 'markdown'],
      action: { type: 'copy-diagram-mermaid' },
    },
  );

  if (canUndo) {
    commands.push({
      id: 'canvas-undo',
      group: 'canvas',
      label: undoLabel ? `Undo: ${undoLabel}` : 'Undo last change',
      keywords: ['undo', 'revert', 'back'],
      shortcut: '⌘Z',
      action: { type: 'undo' },
    });
  }

  if (canRedo) {
    commands.push({
      id: 'canvas-redo',
      group: 'canvas',
      label: redoLabel ? `Redo: ${redoLabel}` : 'Redo last change',
      keywords: ['redo', 'forward'],
      shortcut: '⇧⌘Z',
      action: { type: 'redo' },
    });
  }

  // 5. Workspace & View actions
  commands.push(
    {
      id: 'ws-new-workflow',
      group: 'workspace',
      label: 'Create new workflow...',
      subtitle: 'Start a blank or template workflow for OpenCode or GitHub / Claude',
      keywords: ['new', 'create', 'workflow', 'pipeline'],
      action: { type: 'new-workflow' },
    },
    {
      id: 'ws-import',
      group: 'workspace',
      label: 'Import bundle, folder, or WORKFLOW.md...',
      subtitle: 'Load .zip, .opencode/.claude/.github folders, or paste markdown',
      keywords: ['import', 'upload', 'zip', 'paste', 'restore'],
      action: { type: 'open-import' },
    },
    {
      id: 'ws-export',
      group: 'workspace',
      label: 'Export runnable bundle (.zip)...',
      subtitle: 'Package WORKFLOW.md, stations, agents, and skills',
      keywords: ['export', 'download', 'zip', 'bundle'],
      action: { type: 'open-export' },
    },
    {
      id: 'ws-create-station',
      group: 'workspace',
      label: 'New station definition (.md)',
      keywords: ['create', 'new', 'station', 'markdown'],
      action: { type: 'create-definition', kind: 'station' },
    },
    {
      id: 'ws-create-agent',
      group: 'workspace',
      label: 'New AI agent definition (.md)',
      keywords: ['create', 'new', 'agent', 'markdown'],
      action: { type: 'create-definition', kind: 'agent' },
    },
    {
      id: 'ws-create-skill',
      group: 'workspace',
      label: 'New skill definition (.md)',
      keywords: ['create', 'new', 'skill', 'markdown'],
      action: { type: 'create-definition', kind: 'skill' },
    },
    {
      id: 'ws-create-mcp',
      group: 'workspace',
      label: 'Add MCP server JSON configuration...',
      subtitle: 'Add raw OpenCode and/or GitHub Copilot MCP server JSON',
      keywords: ['mcp', 'server', 'add', 'create', 'json', 'opencode', 'copilot', 'github'],
      action: { type: 'create-mcp-server' },
    },
    ...mcpServers
      .filter((server) => {
        const assigned = workflowMcpServerIds.includes(server.id);
        const compat = checkMcpServerHarnessCompatibility(server, targetHarness);
        // Allow removing an already-assigned server even if incompatible, or assigning compatible ones
        return assigned || compat.supported;
      })
      .map((server) => {
        const assigned = workflowMcpServerIds.includes(server.id);
        const evalRes = evaluateMcpServer(server);
        const compat = checkMcpServerHarnessCompatibility(server, targetHarness);
        const targets = [
          evalRes.supportsOpenCode ? 'OpenCode' : null,
          evalRes.supportsGithub ? 'GitHub' : null,
        ]
          .filter(Boolean)
          .join(' & ');
        return {
          id: `ws-mcp-toggle-${server.id}`,
          group: 'workspace' as const,
          label: assigned
            ? `Remove MCP server from workflow: ${server.name}`
            : `Assign MCP server to workflow: ${server.name}`,
          subtitle: !compat.supported
            ? `Warning: missing ${targetHarness === 'opencode' ? 'OpenCode' : 'GitHub'} config · ${server.key}`
            : `MCP (${targets || 'JSON'}) · ${server.key}`,
          keywords: [
            'mcp',
            'server',
            server.name,
            server.key,
            targets,
            assigned ? 'remove detach' : 'assign attach add',
            ...(server.tags || []),
          ],
          action: {
            type: 'toggle-workflow-mcp' as const,
            serverId: server.id,
            assigned,
          },
        };
      }),
    {
      id: 'ws-view-editor',
      group: 'workspace',
      label: 'Go to Editor view',
      keywords: ['view', 'editor', 'canvas'],
      action: { type: 'navigate', view: 'editor' },
    },
    {
      id: 'ws-view-markdown',
      group: 'workspace',
      label: 'Go to Workflow.md view',
      keywords: ['view', 'markdown', 'workflow.md', 'preview'],
      action: { type: 'navigate', view: 'markdown' },
    },
    {
      id: 'ws-view-library',
      group: 'workspace',
      label: 'Go to Library manager',
      keywords: ['view', 'library', 'files', 'definitions'],
      action: { type: 'navigate', view: 'library' },
    },
    {
      id: 'ws-view-workflows',
      group: 'workspace',
      label: 'Go to Workflows',
      keywords: ['view', 'workflow', 'workflows', 'templates', 'presets', 'merge', 'download'],
      action: { type: 'navigate', view: 'workflows' },
    },
    {
      id: 'ws-view-workspaces',
      group: 'workspace',
      label: 'Go to Workspaces',
      keywords: ['view', 'workspaces', 'collections', 'resources', 'bundles'],
      action: { type: 'navigate', view: 'workspaces' },
    },
    {
      id: 'ws-toggle-theme',
      group: 'workspace',
      label: isDark ? 'Switch to light mode' : 'Switch to dark mode',
      keywords: ['theme', 'dark', 'light', 'appearance'],
      action: { type: 'toggle-theme' },
    },
  );

  return commands;
}

/**
 * Scores a command against a user search query (exact prefix > word boundary > substring > fuzzy subsequence).
 * Returns null if the query does not match.
 */
export function scoreCommandMatch(command: PaletteCommand, rawQuery: string): number | null {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return 1;

  const label = command.label.toLowerCase();
  const subtitle = (command.subtitle || '').toLowerCase();
  const haystack = `${label} ${subtitle} ${command.keywords.join(' ').toLowerCase()}`;

  const tokens = query.split(/\s+/).filter(Boolean);
  let totalScore = 0;

  for (const token of tokens) {
    if (label.startsWith(token)) {
      totalScore += 120;
    } else if (label.includes(` ${token}`) || label.includes(`:${token}`) || label.includes(`: ${token}`)) {
      totalScore += 95;
    } else if (label.includes(token)) {
      totalScore += 75;
    } else if (subtitle.includes(token)) {
      totalScore += 50;
    } else if (haystack.includes(token)) {
      totalScore += 40;
    } else {
      // Ordered fuzzy character match on label
      let qi = 0;
      for (let i = 0; i < label.length && qi < token.length; i += 1) {
        if (label[i] === token[qi]) qi += 1;
      }
      if (qi === token.length) {
        totalScore += 20;
      } else {
        return null;
      }
    }
  }

  return totalScore;
}

/**
 * Filters and ranks palette commands by query match score while preserving natural group order on ties.
 */
export function filterPaletteCommands(
  commands: PaletteCommand[],
  query: string,
): PaletteCommand[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return commands;
  }

  const scored: { command: PaletteCommand; score: number; index: number }[] = [];
  commands.forEach((command, index) => {
    const score = scoreCommandMatch(command, trimmed);
    if (score !== null) {
      scored.push({ command, score, index });
    }
  });

  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.map((entry) => entry.command);
}
