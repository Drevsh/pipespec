import JSZip from 'jszip';
import type {
  CanvasAnnotations,
  CanvasStation,
  DefinitionKind,
  MarkdownDefinition,
  McpServerConfig,
  PipelineEdge,
  PipelineState,
  WorkflowConfig,
  WorkflowHarness,
  WorkflowVariable,
} from '../types/pipeline';
import {
  isMcpConfigFilename,
  mergeMcpServers,
  parseMcpConfigJson,
} from './mcpConfig';
import {
  isDefinitionCompatibleWithHarness,
  validateDefinitionFrontmatter,
} from './frontmatterValidator';
import {
  normalizeFilename,
  parseFrontmatter,
  parseMarkdownDefinition,
  slugify,
} from './markdownParser';
import { autoLayoutStations } from './workflowGenerator';
import { sanitizeVariableKey } from './workflowVariables';
import { parseNetworkPolicy } from './networkPolicy';
import { normalizeCanvasAnnotations } from './canvasAnnotations';
import { applyMandatoryWorkflowPolicies } from './workflowPolicies';
import {
  parseWorkspaceBackup,
  type WorkspaceCollection,
} from './workspaceStore';

export interface ImportedRawFile {
  path: string;
  content: string;
}

export type ImportSourceKind =
  | 'pipespec-bundle'
  | 'harness-repo'
  | 'workspace-backup'
  | 'pipeline-json'
  | 'mcp-config'
  | 'workflow-markdown'
  | 'markdown-files';

export interface ParsedImportBundle {
  sourceKind: ImportSourceKind;
  sourceLabel: string;
  detectedHarness: WorkflowHarness;
  definitions: MarkdownDefinition[];
  mcpServers?: McpServerConfig[];
  workflow?: Partial<WorkflowConfig>;
  stations?: CanvasStation[];
  edges?: PipelineEdge[];
  canvasAnnotations?: CanvasAnnotations;
  workspaceBackup?: WorkspaceCollection;
  warnings: string[];
  filePaths: string[];
}

function normalizePath(rawPath: string): string {
  return rawPath
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/^\.\//, '');
}

/**
 * Strips a common leading top-level directory from zip exports
 * (e.g. GitHub repo zip "my-repo-main/.opencode/agents/foo.md" -> ".opencode/agents/foo.md").
 */
export function stripCommonRootFolder(paths: string[]): string[] {
  const normalized = paths.map(normalizePath);
  if (normalized.length === 0) return [];
  const segmentsList = normalized.map((p) => p.split('/').filter(Boolean));
  if (segmentsList.some((segs) => segs.length < 2)) {
    return normalized;
  }
  const firstRoot = segmentsList[0][0];
  const knownHarnessRoots = new Set([
    '.opencode',
    '.claude',
    '.github',
    '.vscode',
    'stations',
    'agents',
    'skills',
    'workflows',
  ]);
  if (knownHarnessRoots.has(firstRoot.toLowerCase())) {
    return normalized;
  }
  const allShareRoot = segmentsList.every((segs) => segs[0] === firstRoot);
  if (!allShareRoot) {
    return normalized;
  }
  return segmentsList.map((segs) => segs.slice(1).join('/'));
}

function shouldIgnorePath(path: string): boolean {
  const lower = path.toLowerCase();
  if (!lower || lower.endsWith('/')) return true;
  if (lower.startsWith('__macosx/') || lower.includes('/__macosx/')) return true;
  if (lower.endsWith('.ds_store')) return true;
  if (lower.includes('/node_modules/') || lower.startsWith('node_modules/')) return true;
  if (lower.includes('/.git/') || lower.startsWith('.git/')) return true;
  return false;
}

function classifyPathKind(path: string): {
  kind: DefinitionKind | 'root-workflow' | null;
  harnessHint: WorkflowHarness | null;
  derivedFilename: string;
} {
  const lower = path.toLowerCase();
  const parts = path.split('/').filter(Boolean);
  const basename = parts[parts.length - 1] || path;
  const baseLower = basename.toLowerCase();

  let harnessHint: WorkflowHarness | null = null;
  if (lower.includes('.opencode/')) {
    harnessHint = 'opencode';
  } else if (lower.includes('.claude/') || lower.includes('.github/')) {
    harnessHint = 'github-claude';
  }

  // Root WORKFLOW.md
  if (baseLower === 'workflow.md' && parts.length <= 2 && !lower.includes('workflows/')) {
    return { kind: 'root-workflow', harnessHint, derivedFilename: 'WORKFLOW.md' };
  }

  // Skill folder convention: .../skills/<slug>/SKILL.md
  if (baseLower === 'skill.md' && parts.length >= 2) {
    const parentSlug = parts[parts.length - 2];
    const derivedFilename = normalizeFilename(parentSlug || 'skill');
    return { kind: 'skill', harnessHint, derivedFilename };
  }

  if (lower.includes('/agents/') || lower.startsWith('agents/')) {
    const cleanName = basename.replace(/\.agent\.md$/i, '.md');
    return { kind: 'agent', harnessHint, derivedFilename: normalizeFilename(cleanName) };
  }

  if (lower.includes('/skills/') || lower.startsWith('skills/')) {
    return { kind: 'skill', harnessHint, derivedFilename: normalizeFilename(basename) };
  }

  if (lower.includes('/stations/') || lower.startsWith('stations/')) {
    return { kind: 'station', harnessHint, derivedFilename: normalizeFilename(basename) };
  }

  if (lower.includes('/workflows/') || lower.startsWith('workflows/')) {
    return { kind: 'workflow', harnessHint, derivedFilename: normalizeFilename(basename) };
  }

  if (baseLower.endsWith('.agent.md')) {
    return {
      kind: 'agent',
      harnessHint: harnessHint || 'github-claude',
      derivedFilename: normalizeFilename(basename.replace(/\.agent\.md$/i, '.md')),
    };
  }

  return { kind: null, harnessHint, derivedFilename: normalizeFilename(basename) };
}

function parseWorkflowVariablesFromFrontmatter(raw: unknown): WorkflowVariable[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return [];
  }
  const vars: WorkflowVariable[] = [];
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = sanitizeVariableKey(k);
    if (!key) continue;
    vars.push({
      id: `var-import-${key}`,
      key,
      defaultValue: typeof v === 'string' ? v : String(v ?? ''),
      description: '',
    });
  }
  return vars;
}

function parseWorkflowVariablesFromTable(markdown: string): Map<string, { defaultValue: string; description: string }> {
  const result = new Map<string, { defaultValue: string; description: string }>();
  const sectionMatch = markdown.match(/##\s+Workflow Variables\s*\n([\s\S]*?)(?:\n##\s+|$)/i);
  if (!sectionMatch) return result;
  const lines = sectionMatch[1].split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = trimmed
      .split('|')
      .map((c) => c.trim())
      .filter((c) => c.length > 0);
    if (cells.length < 2) continue;
    if (cells[0].toLowerCase() === 'variable' || /^-+$/.test(cells[0])) continue;
    const rawKey = cells[0].replace(/[`{}\s]/g, '');
    const key = sanitizeVariableKey(rawKey);
    if (!key) continue;
    const defaultValue = (cells[1] || '').replace(/^`|`$/g, '').replace(/^_\(empty\)_$/, '');
    const description = (cells[2] || '').replace(/^—$/, '');
    result.set(key, { defaultValue, description });
  }
  return result;
}

interface ParsedWorkflowMd {
  title?: string;
  description?: string;
  harness?: WorkflowHarness;
  variables: WorkflowVariable[];
  policyPaths: string[];
  optionalStationNodes: string[];
  mermaidNodes: { id: string; label: string }[];
  mermaidEdges: {
    sourceId: string;
    targetId: string;
    label?: string;
    isRetry?: boolean;
  }[];
}

function parseWorkflowMarkdownDoc(content: string): ParsedWorkflowMd {
  const { meta, body } = parseFrontmatter(content);
  const titleFromFm = typeof meta.name === 'string' ? meta.name.trim() : '';
  const headingMatch = body.match(/^#\s+(.+)$/m);
  const title = titleFromFm || (headingMatch ? headingMatch[1].trim() : undefined);

  // Extract paragraph right after H1 as description
  let description: string | undefined;
  if (headingMatch) {
    const afterH1 = body.slice((headingMatch.index || 0) + headingMatch[0].length).trimStart();
    const firstPara = afterH1.split(/\n\s*\n/)[0]?.trim();
    if (firstPara && !firstPara.startsWith('#') && !firstPara.startsWith('>') && !firstPara.startsWith('```')) {
      description = firstPara;
    }
  }

  let harness: WorkflowHarness | undefined;
  const rawHarness = typeof meta.target_harness === 'string'
    ? meta.target_harness.toLowerCase().trim()
    : '';
  if (rawHarness === 'opencode') {
    harness = 'opencode';
  } else if (rawHarness === 'claude' || rawHarness === 'copilot' || rawHarness === 'github-claude') {
    harness = 'github-claude';
  }

  // Merge variables from frontmatter + markdown table
  const fmVars = parseWorkflowVariablesFromFrontmatter(meta.variables);
  const tableVars = parseWorkflowVariablesFromTable(body);
  const mergedVars = new Map<string, WorkflowVariable>();
  for (const v of fmVars) {
    mergedVars.set(v.key, v);
  }
  for (const [key, meta] of tableVars.entries()) {
    const existing = mergedVars.get(key);
    if (existing) {
      existing.description = existing.description || meta.description;
      if (!existing.defaultValue && meta.defaultValue) {
        existing.defaultValue = meta.defaultValue;
      }
    } else {
      mergedVars.set(key, {
        id: `var-import-${key}`,
        key,
        defaultValue: meta.defaultValue,
        description: meta.description,
      });
    }
  }

  // Parse Mermaid flowchart block if present
  const mermaidNodes: { id: string; label: string }[] = [];
  const mermaidEdges: {
    sourceId: string;
    targetId: string;
    label?: string;
    isRetry?: boolean;
  }[] = [];
  const mermaidMatch = body.match(/```mermaid\s*\n([\s\S]*?)```/i);
  if (mermaidMatch) {
    const nodeLabelMap = new Map<string, string>();
    const nodeOrder: string[] = [];

    const registerNode = (id: string, label?: string) => {
      if (!nodeLabelMap.has(id)) {
        nodeOrder.push(id);
        nodeLabelMap.set(id, (label || id).trim());
      } else if (label && nodeLabelMap.get(id) === id) {
        nodeLabelMap.set(id, label.trim());
      }
    };

    const parseNodeToken = (token: string): { id: string; label?: string } | null => {
      const trimmed = token.trim();
      const bracketMatch = trimmed.match(
        /^([a-zA-Z0-9_-]+)(?:\s*(?:\["([^"]+)"\]|\[([^\]]+)\]|\("([^"]+)"\)|\(([^)]+)\)))?$/,
      );
      if (!bracketMatch) return null;
      const id = bracketMatch[1];
      const label =
        bracketMatch[2] ||
        bracketMatch[3] ||
        bracketMatch[4] ||
        bracketMatch[5];
      return { id, label: label?.trim() };
    };

    const lines = mermaidMatch[1].split('\n');
    for (const rawLine of lines) {
      const line = rawLine.trim().replace(/;$/, '');
      if (
        !line ||
        line.startsWith('flowchart') ||
        line.startsWith('graph') ||
        line.startsWith('%%') ||
        line.startsWith('subgraph') ||
        line === 'end' ||
        line.startsWith('classDef') ||
        line.startsWith('style ')
      ) {
        continue;
      }

      // Edge syntax: A["Start"] -->|"label"| B["End"], A -->|label| B, A -.-> B
      const edgeMatch = line.match(
        /^(.+?)\s*(-->|-\.->)(?:\|"?([^"|]*)"?\|)?\s*(.+)$/,
      );
      if (edgeMatch) {
        const src = parseNodeToken(edgeMatch[1]);
        const dst = parseNodeToken(edgeMatch[4]);
        if (src && dst) {
          registerNode(src.id, src.label);
          registerNode(dst.id, dst.label);
          mermaidEdges.push({
            sourceId: src.id,
            targetId: dst.id,
            label: edgeMatch[3]?.trim() || undefined,
            isRetry: edgeMatch[2] === '-.->',
          });
        }
        continue;
      }

      // Standalone node syntax: id["Label"], id[Label], id("Label")
      const node = parseNodeToken(line);
      if (node && node.label) {
        registerNode(node.id, node.label);
      }
    }

    for (const id of nodeOrder) {
      mermaidNodes.push({ id, label: nodeLabelMap.get(id) || id });
    }
  }

  return {
    title,
    description,
    harness,
    variables: Array.from(mergedVars.values()),
    policyPaths: Array.isArray(meta.workflow_policies) ? meta.workflow_policies.filter((path): path is string => typeof path === 'string') : [],
    optionalStationNodes: Array.isArray(meta.optional_station_nodes) ? meta.optional_station_nodes.filter((id): id is string => typeof id === 'string') : [],
    mermaidNodes,
    mermaidEdges,
  };
}

function inferHarnessFromDefinitions(
  defs: MarkdownDefinition[],
  hints: WorkflowHarness[],
): WorkflowHarness {
  const opencodeHints = hints.filter((h) => h === 'opencode').length;
  const claudeHints = hints.filter((h) => h === 'github-claude').length;
  if (claudeHints > opencodeHints) return 'github-claude';
  if (opencodeHints > claudeHints) return 'opencode';

  let ocOnly = 0;
  let gcOnly = 0;
  for (const def of defs) {
    if (def.kind !== 'agent' && def.kind !== 'skill') continue;
    const okOc = isDefinitionCompatibleWithHarness(def, 'opencode');
    const okGc = isDefinitionCompatibleWithHarness(def, 'github-claude');
    if (okOc && !okGc) ocOnly += 1;
    if (okGc && !okOc) gcOnly += 1;
  }
  if (gcOnly > ocOnly) return 'github-claude';
  return 'opencode';
}

/**
 * Pure entry point that analyzes an array of normalized raw files (from a .zip,
 * folder upload, or multi-file drop) and produces a previewable import bundle.
 */
export function analyzeImportedFiles(
  rawFiles: ImportedRawFile[],
  sourceLabel = 'Imported Bundle',
): ParsedImportBundle {
  const filtered = rawFiles
    .map((f) => ({ path: normalizePath(f.path), content: f.content }))
    .filter((f) => !shouldIgnorePath(f.path));

  const strippedPaths = stripCommonRootFolder(filtered.map((f) => f.path));
  const files = filtered.map((f, idx) => ({
    path: strippedPaths[idx],
    content: f.content,
  }));

  const warnings: string[] = [];
  const filePaths = files.map((f) => f.path);
  if (files.some((f) => f.path.toLowerCase().split('/').pop() === 'pipelines.json')) {
    throw new Error('Multi-workflow pipelines.json imports are not supported. Import a workspace backup or a single-workflow bundle instead.');
  }
  if (files.some((f) => f.path.toLowerCase().split('/').pop() === 'workflow.md' && /^type:\s*workflow-index\s*$/m.test(f.content))) {
    throw new Error('Multi-workflow bundle imports are not supported. Import a workspace backup or a single-workflow bundle instead.');
  }

  // 1. Check for single JSON file (workspace backup or pipeline.json)
  if (files.length === 1 && files[0].path.toLowerCase().endsWith('.json')) {
    const parsedBackup = parseWorkspaceBackup(files[0].content);
    if ('workspace' in parsedBackup) {
      const firstHarness =
        parsedBackup.workspace.workflows[0]?.state.workflow.targetHarness || 'opencode';
      return {
        sourceKind: 'workspace-backup',
        sourceLabel: files[0].path,
        detectedHarness: firstHarness,
        definitions: [],
        workspaceBackup: parsedBackup.workspace,
        warnings: [],
        filePaths,
      };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(files[0].content);
    } catch {
      // Other import formats are handled below.
    }
    if (parsedJson && typeof parsedJson === 'object' && 'workflows' in parsedJson && 'error' in parsedBackup) {
      throw new Error(parsedBackup.error);
    }
    if (parsedJson && typeof parsedJson === 'object' && 'workflow' in parsedJson && 'stations' in parsedJson && 'edges' in parsedJson) {
      const parsed = parsedJson as {
        workflow: WorkflowConfig;
        stations: CanvasStation[];
        edges: PipelineEdge[];
        canvasAnnotations?: CanvasAnnotations;
        targetHarness?: string;
        mcpServers?: McpServerConfig[];
      };
      if (parsed.workflow && Array.isArray(parsed.stations) && Array.isArray(parsed.edges)) {
        parseNetworkPolicy(parsed.workflow.networkPolicy);
        const detectedHarness: WorkflowHarness =
          parsed.workflow.targetHarness === 'github-claude' ||
          parsed.targetHarness === 'claude' ||
          parsed.targetHarness === 'copilot' ||
          parsed.targetHarness === 'claude-code' ||
          parsed.targetHarness === 'github-copilot'
            ? 'github-claude'
            : 'opencode';
        return {
          sourceKind: 'pipeline-json',
          sourceLabel: files[0].path,
          detectedHarness,
          definitions: [],
          mcpServers: Array.isArray(parsed.mcpServers) ? parsed.mcpServers : undefined,
          workflow: {
            ...parsed.workflow,
            targetHarness: detectedHarness,
          },
          stations: parsed.stations,
          edges: parsed.edges,
          canvasAnnotations: parsed.canvasAnnotations,
          warnings: [],
          filePaths,
        };
      }
    }

    // Standalone opencode.json, .vscode/mcp.json, or .mcp.json
    const standaloneMcp = parseMcpConfigJson(files[0].content);
    if (standaloneMcp.length > 0) {
      const lowerName = files[0].path.toLowerCase();
      const detectedHarness: WorkflowHarness =
        lowerName.includes('opencode') ? 'opencode' : 'github-claude';
      return {
        sourceKind: 'mcp-config',
        sourceLabel: files[0].path,
        detectedHarness,
        definitions: [],
        mcpServers: standaloneMcp,
        warnings: [],
        filePaths,
      };
    }

    throw new Error(
      'JSON file is not a PipeSpec workspace backup, pipeline.json, or MCP server config (opencode.json / mcp.json).',
    );
  }

  // 2. Check for pipeline.json inside a zip/folder bundle
  const pipelineJsonEntry = files.find(
    (f) => f.path.toLowerCase() === 'pipeline.json' || f.path.toLowerCase().endsWith('/pipeline.json'),
  );
  let snapshotJson: {
    targetHarness?: string;
    workflow?: Partial<WorkflowConfig>;
    stations?: CanvasStation[];
    edges?: PipelineEdge[];
    canvasAnnotations?: CanvasAnnotations;
    mcpServers?: McpServerConfig[];
    definitions?: { id: string; kind: DefinitionKind; name: string; filename: string; path: string; mandatory?: boolean }[];
  } | null = null;

  if (pipelineJsonEntry) {
    try {
      const parsed = JSON.parse(pipelineJsonEntry.content);
      if (parsed && parsed.workflow && Array.isArray(parsed.stations) && Array.isArray(parsed.edges)) {
        snapshotJson = parsed;
      }
    } catch {
      warnings.push('Found pipeline.json but could not parse it; falling back to markdown files.');
    }
  }
  if (snapshotJson) parseNetworkPolicy(snapshotJson.workflow?.networkPolicy);

  // Extract MCP servers from opencode.json / .vscode/mcp.json / .mcp.json / pipeline.json
  let importedMcpServers: McpServerConfig[] = Array.isArray(snapshotJson?.mcpServers)
    ? [...snapshotJson.mcpServers]
    : [];
  for (const file of files) {
    if (!isMcpConfigFilename(file.path)) continue;
    const parsedMcp = parseMcpConfigJson(file.content);
    if (parsedMcp.length > 0) {
      importedMcpServers = mergeMcpServers(importedMcpServers, parsedMcp);
    }
  }

  // Map exported paths back to original IDs when pipeline.json is present
  const idByPath = new Map<string, { id: string; kind: DefinitionKind; filename: string; mandatory?: boolean }>();
  if (snapshotJson?.definitions) {
    for (const ref of snapshotJson.definitions) {
      if (ref.path && ref.id) {
        idByPath.set(normalizePath(ref.path).toLowerCase(), {
          id: ref.id,
          kind: ref.kind,
          filename: ref.filename,
          mandatory: ref.mandatory,
        });
      }
    }
  }

  // 3. Parse all markdown files
  const definitions: MarkdownDefinition[] = [];
  const definitionIdsByPath = new Map<string, string>();
  const harnessHints: WorkflowHarness[] = [];
  let rootWorkflowMd: ParsedWorkflowMd | null = null;

  const mdFiles = files.filter((f) => f.path.toLowerCase().endsWith('.md'));

  for (const file of mdFiles) {
    const lowerPath = file.path.toLowerCase();
    const baseLower = (file.path.split('/').pop() || '').toLowerCase();
    if (/(^|\/)\.(?:opencode|claude|github)\/commands\//.test(lowerPath)) continue;
    if (baseLower === 'readme.md' || baseLower === 'license.md' || baseLower === 'changelog.md') {
      continue;
    }

    const mapped = idByPath.get(lowerPath);
    const classified = classifyPathKind(file.path);
    if (classified.harnessHint) {
      harnessHints.push(classified.harnessHint);
    }

    if (classified.kind === 'root-workflow' && !mapped) {
      rootWorkflowMd = parseWorkflowMarkdownDoc(file.content);
      if (rootWorkflowMd.harness) {
        harnessHints.push(rootWorkflowMd.harness);
      }
      continue;
    }

    const forcedKind: DefinitionKind | undefined =
      mapped?.kind ||
      (classified.kind && classified.kind !== 'root-workflow' ? classified.kind : undefined);

    const parsedDef = parseMarkdownDefinition(
      mapped?.filename || classified.derivedFilename,
      file.content,
      forcedKind,
    );

    if (mapped?.id) {
      parsedDef.id = mapped.id;
      if (parsedDef.kind === 'workflow' && typeof mapped.mandatory === 'boolean') {
        parsedDef.mandatory = mapped.mandatory;
      }
    }

    // Check if frontmatter gives validation feedback
    const validation = validateDefinitionFrontmatter(parsedDef.kind, parsedDef.content);
    if (validation.applicable && !validation.opencode.valid && !validation.githubClaude.valid) {
      const firstErr = validation.opencode.errors[0] || validation.githubClaude.errors[0];
      warnings.push(`${file.path}: ${firstErr?.message || 'frontmatter validation issue'}`);
    }

    definitions.push(parsedDef);
    if (parsedDef.kind === 'workflow') definitionIdsByPath.set(normalizePath(file.path).toLowerCase(), parsedDef.id);
  }

  if (
    definitions.length === 0 &&
    !snapshotJson &&
    !rootWorkflowMd &&
    importedMcpServers.length === 0
  ) {
    throw new Error(
      'No supported markdown definitions (.md), pipeline.json, WORKFLOW.md, or MCP config files were found.',
    );
  }

  // 4. Determine target harness
  let detectedHarness: WorkflowHarness;
  if (snapshotJson?.workflow?.targetHarness === 'github-claude' || snapshotJson?.workflow?.targetHarness === 'opencode') {
    detectedHarness = snapshotJson.workflow.targetHarness;
  } else if (
    snapshotJson?.targetHarness === 'claude' ||
    snapshotJson?.targetHarness === 'copilot' ||
    snapshotJson?.targetHarness === 'claude-code' ||
    snapshotJson?.targetHarness === 'github-copilot'
  ) {
    detectedHarness = 'github-claude';
  } else if (snapshotJson?.targetHarness === 'opencode') {
    detectedHarness = 'opencode';
  } else if (rootWorkflowMd?.harness) {
    detectedHarness = rootWorkflowMd.harness;
  } else {
    detectedHarness = inferHarnessFromDefinitions(definitions, harnessHints);
  }

  // 5. Case A: Full PipeSpec bundle (zip/folder with pipeline.json)
  if (snapshotJson) {
    return {
      sourceKind: 'pipespec-bundle',
      sourceLabel,
      detectedHarness,
      definitions,
      mcpServers: importedMcpServers.length > 0 ? importedMcpServers : undefined,
      workflow: {
        ...snapshotJson.workflow,
        targetHarness: detectedHarness,
      },
      stations: snapshotJson.stations,
      edges: snapshotJson.edges,
      canvasAnnotations: snapshotJson.canvasAnnotations,
      warnings,
      filePaths,
    };
  }

  // 6. Case B: WORKFLOW.md + optional definitions (or harness repo folder/zip)
  if (files.some((file) => file.path.toLowerCase().endsWith('workflow.md') && file.content.includes('## Air-gapped network policy'))) {
    warnings.push('The Markdown network policy cannot be restored as editable settings. Import a bundle containing pipeline.json to retain it.');
  }
  const importedStationsDefs = definitions.filter((d) => d.kind === 'station');
  let stations: CanvasStation[] | undefined;
  let edges: PipelineEdge[] | undefined;

  if (rootWorkflowMd && rootWorkflowMd.mermaidNodes.length > 0) {
    const stationIdByMermaidId = new Map<string, string>();
    const rawStations: CanvasStation[] = rootWorkflowMd.mermaidNodes.map((node, idx) => {
      const matchedDef = importedStationsDefs.find(
        (d) =>
          slugify(d.name) === slugify(node.label) ||
          slugify(d.filename.replace(/\.md$/i, '')) === slugify(node.label),
      );
      const def =
        matchedDef ||
        (() => {
          const synthetic = parseMarkdownDefinition(
            `${slugify(node.label) || `station-${idx + 1}`}.md`,
            `---\nname: ${node.label}\ntype: station\n---\n\n# ${node.label}\n\nImported from WORKFLOW.md.\n`,
            'station',
          );
          definitions.push(synthetic);
          return synthetic;
        })();

      const stationId = `st-import-${idx + 1}`;
      stationIdByMermaidId.set(node.id, stationId);
      return {
        id: stationId,
        definitionId: def.id,
        label: node.label,
        optional: rootWorkflowMd.optionalStationNodes.includes(node.id),
        x: 48 + idx * 432,
        y: 72,
        agentIds: [],
        skillIds: [],
        notes: '',
      };
    });

    const rawEdges: PipelineEdge[] = rootWorkflowMd.mermaidEdges
      .map((e, idx) => {
        const sourceId = stationIdByMermaidId.get(e.sourceId);
        const targetId = stationIdByMermaidId.get(e.targetId);
        if (!sourceId || !targetId) return null;
        return {
          id: `edge-import-${idx + 1}`,
          sourceId,
          targetId,
          label: e.label,
          conditionType: e.isRetry ? ('retry' as const) : ('default' as const),
          maxRetries: e.isRetry ? 2 : undefined,
        };
      })
      .filter((e): e is NonNullable<typeof e> => Boolean(e));

    stations = autoLayoutStations(rawStations, rawEdges);
    edges = rawEdges;
  } else if (importedStationsDefs.length > 0) {
    const rawStations: CanvasStation[] = importedStationsDefs.map((def, idx) => ({
      id: `st-import-${idx + 1}`,
      definitionId: def.id,
      label: def.name,
      x: 48 + (idx % 3) * 432,
      y: 72 + Math.floor(idx / 3) * 240,
      agentIds: [],
      skillIds: [],
      notes: '',
    }));
    stations = rawStations;
    edges = [];
  }

  const hasHarnessFolders = files.some((f) =>
    /^(?:\.opencode|\.claude|\.github)\//i.test(f.path),
  );

  const sourceKind: ImportSourceKind = hasHarnessFolders
    ? 'harness-repo'
    : rootWorkflowMd
      ? 'workflow-markdown'
      : 'markdown-files';

  const importedPolicyIds = rootWorkflowMd?.policyPaths.map((path) => {
    const id = definitionIdsByPath.get(normalizePath(path).toLowerCase());
    if (!id) warnings.push(`Workflow policy "${path}" was not found in the import.`);
    return id;
  }).filter((id): id is string => Boolean(id));
  const workflow: Partial<WorkflowConfig> | undefined = rootWorkflowMd
    ? {
        title: rootWorkflowMd.title || sourceLabel.replace(/\.(zip|md)$/i, ''),
        description:
          rootWorkflowMd.description ||
          'Imported workflow configuration from WORKFLOW.md.',
        targetHarness: detectedHarness,
        variables: rootWorkflowMd.variables,
        workflowPolicyIds: importedPolicyIds,
      }
    : hasHarnessFolders
      ? {
          title: sourceLabel.replace(/\.zip$/i, '') || 'Imported Harness Workflow',
          description: `Imported from ${sourceLabel} with ${definitions.length} markdown definition(s).`,
          targetHarness: detectedHarness,
        }
      : undefined;

  return {
    sourceKind:
      definitions.length === 0 && !rootWorkflowMd && importedMcpServers.length > 0
        ? 'mcp-config'
        : sourceKind,
    sourceLabel,
    detectedHarness,
    definitions,
    mcpServers: importedMcpServers.length > 0 ? importedMcpServers : undefined,
    workflow,
    stations,
    edges,
    warnings,
    filePaths,
  };
}

/**
 * Reads a browser FileList or File[] (supporting .zip, .json, .md, and folder uploads
 * via webkitRelativePath) and produces a ParsedImportBundle.
 */
export async function parseUploadedImportFiles(
  files: File[],
): Promise<ParsedImportBundle> {
  if (files.length === 0) {
    throw new Error('Select at least one .zip, .json, .md file, or folder to import.');
  }

  // Single .zip file
  if (files.length === 1 && files[0].name.toLowerCase().endsWith('.zip')) {
    const zipFile = files[0];
    const buffer = await zipFile.arrayBuffer();
    const zip = await JSZip.loadAsync(buffer);
    const rawFiles: ImportedRawFile[] = [];

    const entries = Object.values(zip.files);
    for (const entry of entries) {
      if (entry.dir) continue;
      const lower = entry.name.toLowerCase();
      if (!lower.endsWith('.md') && !lower.endsWith('.json')) continue;
      if (shouldIgnorePath(entry.name)) continue;
      const content = await entry.async('string');
      rawFiles.push({ path: entry.name, content });
    }

    return analyzeImportedFiles(rawFiles, zipFile.name);
  }

  // Folder upload or multiple .md / .json files
  const rawFiles: ImportedRawFile[] = [];
  for (const file of files) {
    const relativePath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const lower = relativePath.toLowerCase();
    if (!lower.endsWith('.md') && !lower.endsWith('.json')) continue;
    if (shouldIgnorePath(relativePath)) continue;
    const content = await file.text();
    rawFiles.push({ path: relativePath, content });
  }

  const label =
    files.length === 1
      ? files[0].name
      : ((files[0] as File & { webkitRelativePath?: string }).webkitRelativePath?.split('/')[0] ||
          `${files.length} files`);

  return analyzeImportedFiles(rawFiles, label);
}

/**
 * Parses raw pasted text (WORKFLOW.md, agent/skill/station .md, pipeline.json, or workspace backup JSON)
 * directly in the browser without requiring a file upload.
 */
export function parsePastedImportContent(
  rawText: string,
  filenameHint?: string,
): ParsedImportBundle {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Paste a WORKFLOW.md, agent/skill .md definition, or pipeline JSON first.');
  }

  // Detect JSON payload
  if (trimmed.startsWith('{')) {
    const jsonName = filenameHint?.trim()
      ? filenameHint.trim().endsWith('.json')
        ? filenameHint.trim()
        : `${filenameHint.trim()}.json`
      : 'pasted-pipeline.json';
    return analyzeImportedFiles([{ path: jsonName, content: trimmed }], jsonName);
  }

  // Detect WORKFLOW.md vs standalone definition markdown
  const { meta } = parseFrontmatter(trimmed);
  const typeVal = typeof meta.type === 'string' ? meta.type.toLowerCase().trim() : '';
  const looksLikeWorkflowMd =
    typeVal === 'workflow' ||
    /```mermaid\s*\n/i.test(trimmed) ||
    typeof meta.station_count !== 'undefined' ||
    typeof meta.global_agents !== 'undefined' ||
    (filenameHint && filenameHint.trim().toLowerCase() === 'workflow.md');

  const path = looksLikeWorkflowMd
    ? 'WORKFLOW.md'
    : normalizeFilename(
        filenameHint?.trim() ||
          (typeof meta.name === 'string' && meta.name.trim()) ||
          'imported-definition.md',
      );

  return analyzeImportedFiles([{ path, content: trimmed }], path);
}

/**
 * Merges imported definitions into an existing definition library (deduplicating by id or kind+filename).
 */
export function mergeImportedDefinitions(
  existing: MarkdownDefinition[],
  incoming: MarkdownDefinition[],
): MarkdownDefinition[] {
  const result = existing.map((d) => ({ ...d, tags: [...d.tags] }));
  const incomingPolicyFilenames = new Map<string, number>();
  for (const def of incoming) {
    if (def.kind === 'workflow') {
      const key = def.filename.toLowerCase();
      incomingPolicyFilenames.set(key, (incomingPolicyFilenames.get(key) || 0) + 1);
    }
  }

  for (const inc of incoming) {
    const byIdIdx = result.findIndex((d) => d.id === inc.id);
    if (byIdIdx !== -1) {
      result[byIdIdx] = { ...inc, tags: [...inc.tags], ...(result[byIdIdx].mandatory ? { mandatory: true } : {}) };
      continue;
    }
    const byKeyIdx = inc.kind === 'workflow' && (incomingPolicyFilenames.get(inc.filename.toLowerCase()) || 0) > 1
      ? -1
      : result.findIndex(
      (d) =>
        d.kind === inc.kind &&
        d.filename.toLowerCase() === inc.filename.toLowerCase(),
      );
    if (byKeyIdx !== -1) {
      result[byKeyIdx] = {
        ...inc,
        id: result[byKeyIdx].id,
        tags: [...inc.tags],
        ...(result[byKeyIdx].mandatory ? { mandatory: true } : {}),
      };
      continue;
    }
    result.unshift({ ...inc, tags: [...inc.tags] });
  }

  return result;
}

/**
 * Builds a complete PipelineState from a ParsedImportBundle while retaining existing library definitions.
 */
export function buildPipelineStateFromImport(
  bundle: ParsedImportBundle,
  baseDefinitions: MarkdownDefinition[],
  targetHarness: WorkflowHarness = bundle.detectedHarness,
  baseMcpServers: McpServerConfig[] = [],
): PipelineState {
  const mergedDefinitions = mergeImportedDefinitions(baseDefinitions, bundle.definitions);
  const remapPolicyId = (id: string): string => {
    const incoming = bundle.definitions.find((def) => def.id === id && def.kind === 'workflow');
    if (!incoming) return id;
    return mergedDefinitions.find((def) => def.id === id)?.id
      ?? mergedDefinitions.find((def) => def.kind === 'workflow' && def.filename.toLowerCase() === incoming.filename.toLowerCase())?.id
      ?? id;
  };
  const incomingMcp = bundle.mcpServers || [];
  const mergedMcpServers = mergeMcpServers(baseMcpServers, incomingMcp);

  const importedMcpIds =
    Array.isArray(bundle.workflow?.mcpServerIds) && bundle.workflow.mcpServerIds.length > 0
      ? bundle.workflow.mcpServerIds
      : incomingMcp
          .map((inc) =>
            mergedMcpServers.find(
              (s) => s.id === inc.id || s.key.toLowerCase() === inc.key.toLowerCase(),
            )?.id,
          )
          .filter((id): id is string => Boolean(id));

  const title =
    bundle.workflow?.title?.trim() ||
    bundle.sourceLabel.replace(/\.(zip|json|md)$/i, '') ||
    'Imported Workflow';

  const workflow: WorkflowConfig = {
    title,
    slug: bundle.workflow?.slug?.trim() || slugify(title),
    description:
      bundle.workflow?.description ??
      `Imported ${targetHarness === 'github-claude' ? 'GitHub / Claude' : 'OpenCode'} workflow.`,
    targetHarness,
    globalAgentIds: Array.isArray(bundle.workflow?.globalAgentIds)
      ? bundle.workflow.globalAgentIds
      : [],
    globalSkillIds: Array.isArray(bundle.workflow?.globalSkillIds)
      ? bundle.workflow.globalSkillIds
      : [],
    mcpServerIds: importedMcpIds,
    workflowTemplateId: bundle.workflow?.workflowTemplateId ? remapPolicyId(bundle.workflow.workflowTemplateId) : null,
    workflowPolicyIds: bundle.workflow?.workflowPolicyIds?.map(remapPolicyId),
    executionNotes: bundle.workflow?.executionNotes ?? '',
    inlineDefinitions: Boolean(bundle.workflow?.inlineDefinitions),
    variables: Array.isArray(bundle.workflow?.variables)
      ? bundle.workflow.variables
      : [],
    networkPolicy: parseNetworkPolicy(bundle.workflow?.networkPolicy),
  };

  const stations = bundle.stations ? bundle.stations.map((station) => ({ ...station })) : [];
  return applyMandatoryWorkflowPolicies({
    workflow,
    definitions: mergedDefinitions,
    mcpServers: mergedMcpServers,
    stations,
    edges: bundle.edges ? bundle.edges.map((e) => ({ ...e })) : [],
    canvasAnnotations: normalizeCanvasAnnotations(bundle.canvasAnnotations, stations),
  });
}
