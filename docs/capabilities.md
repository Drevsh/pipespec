# Capabilities, Compilation & Validation Engine

PipeSpec's core engine (`src/utils/*`, `src/features/mcp/*`) transforms visual pipeline graphs and reusable Markdown/MCP/file catalogs into deterministic, repository-ready bundles tailored for major AI coding harnesses. Every compilation, validation, and linting routine is implemented as pure TypeScript shared between the browser SPA and the Express backend.

---

## 1. Target Harness Presets & Export Layouts

PipeSpec distinguishes between:
- **Workflow Authoring Compatibility (`WorkflowHarness`)**: `'opencode'` vs. `'github-claude'` — determines which agents, skills, and MCP server formats are compatible while designing a workflow.
- **Export Bundle Preset (`ExportHarnessPreset`)**: `'opencode'`, `'claude-code'`, `'github-copilot'`, or `'generic'` — determines exact output directory structures, filenames, and MCP configuration files.

### Exported Repository Layout by Harness

| Harness Preset | Agents | Skills & Attached Skill Files | Stations | Workflow Policies | MCP Config File |
| --- | --- | --- | --- | --- | --- |
| **OpenCode** (`opencode`) | `.opencode/agents/<slug>.md` | `.opencode/skills/<slug>/SKILL.md` + `.opencode/skills/<slug>/<relPath>` | `.opencode/stations/<file>.md` | `.opencode/workflows/<file>.md` | `opencode.json` |
| **Claude Code** (`claude-code`) | `.claude/agents/<slug>.md` | `.claude/skills/<slug>/SKILL.md` + `.claude/skills/<slug>/<relPath>` | `.claude/stations/<file>.md` | `.claude/workflows/<file>.md` | `.mcp.json` |
| **GitHub Copilot** (`github-copilot`) | `.github/agents/<slug>.agent.md` | `.github/skills/<slug>/SKILL.md` + `.github/skills/<slug>/<relPath>` | `.github/stations/<file>.md` | `.github/workflows/<file>.md` | `.vscode/mcp.json` |
| **Generic PipeSpec** (`generic`) | `agents/<file>.md` | `skills/<file>.md` *(or `skills/<slug>/SKILL.md` + `skills/<slug>/<relPath>` when attached files exist)* | `stations/<file>.md` | `workflows/<file>.md` | `opencode.json` + `.vscode/mcp.json` |

### Additional Files Included in Every Bundle

- **Single Workflow Export** (`zipExporter.ts` / `GET /api/v1/workflows/:id/bundle`):
  - `WORKFLOW.md` — Compiled declarative pipeline specification (references both direct `files/<filename>` entries and dynamically linked skill files under each skill folder)
  - `.opencode/commands/<workflow-id>.md` and `.claude/commands/<workflow-id>.md` — Harness-specific command prompts that read and run the matching workflow. OpenCode and Claude Code support slash-command discovery and pass through `$ARGUMENTS`.
  - `.github/skills/<workflow-id>/SKILL.md` — GitHub Copilot-discoverable workflow skill that reads and follows the matching workflow specification; Copilot exports do not use `.github/commands/`.
  - `pipeline.json` — Machine-readable graph, visual-only canvas annotations, and metadata snapshot
  - `files/<filename>` — Referenced workflow-wide and station-scoped binary/reference files
  - `<skills-dir>/<slug>/<relativePath>` — Binary/reference files dynamically linked to assigned Skills, preserving relative ZIP subfolders
- **Multi-Workflow / Workspace Export** (`multiWorkflowExporter.ts` / `GET /api/v1/collections/:id/bundle`):
  - Root `WORKFLOW.md` — Master index linking all workflows in the Workspace and listing Workspace-wide agents, skills, MCP servers, and files
  - `workflows/<slug>.md` — Individual compiled spec per member workflow when multiple workflows are exported
  - Workflow launch commands/skills point to the matching workflow and workspace index; duplicate IDs receive numeric suffixes
  - `pipelines.json` — Combined manifest of all workflows and Workspace metadata
  - Deduplicated shared `agents/`, `skills/` (including skill-attached binary files nested inside each skill folder), `stations/`, `files/`, and merged MCP config across all member workflows plus Workspace global resources (`extraAgentIds`, `extraSkillIds`, `extraMcpServerIds`, `fileIds`). Path collisions are resolved automatically via numeric suffixes (e.g. `my-skill-2/SKILL.md`).

---

## 2. Compiled `WORKFLOW.md` & Execution Protocol

`generateWorkflowMarkdown()` (`src/utils/workflowGenerator.ts`) compiles a `PipelineState` into a structured `WORKFLOW.md` containing:

1. **YAML Frontmatter**: `title`, `slug`, `target_harness`, `export_harness`, `optional_station_nodes` (when optional stations exist), and metadata.
2. **Workflow Variables** (`## Workflow Variables`): Declared `{{key}}` placeholders with defaults and descriptions (with optional substitution preview).
3. **Workflow-Wide Assignments** (`## Workflow-Wide Assignments`): Global AI Agents, Global Skills, Attached Binary/Reference Files, Workflow Policies (including mandatory policies), Advisory Network Policy, and MCP Servers.
4. **Pipeline Topology** (`## Pipeline Topology`):
   - **Mermaid Flowchart (`src/utils/workflowMermaid.ts`)**: Generates a `flowchart LR` block where each station node includes its label, optional marker (`optional`), and declared `In:` / `Out:` artifact contract lists, with labeled solid (`-->`) and dashed retry (`-.->`) edges carrying condition types (`On pass`, `On fail`, `Retry (max Nx)`) and `Approval gate` tags.
   - **Execution Stages** (`### Execution Stages`): Kahn-style topological stage grouping (excluding `retry` back-edges) identifying parallelizable stages and annotating `(optional)` stations.
5. **Station Specifications** (`## Station Specifications`): Per-station instructions, assigned agents/skills/files, declared `inputs` / `outputs`, custom runtime notes, and required vs. optional execution status.
6. **Agent Execution Protocol** (`## Agent Execution Protocol`):
   - **Optional Stations & Failure Remediation**: Optional stations may be skipped *only* when genuinely not applicable (recording `skipped` + concrete reason and validating downstream inputs). A failing station must **never** be relabeled as skipped.
   - **Run Checkpoint & Unexpected-Error Recovery**: Instructs harnesses to maintain `.pipespec/runs/<workflow-id>.json` with single-orchestrator serialized atomic writes (temp file + rename in the same directory), recording station statuses (`completed`, `skipped`, `failed`), real output paths, skip reasons/errors, active `current_station_ids`, and `approvals`. Defines deterministic resume rules and human reconciliation if the spec changed or a checkpoint is invalid.
   - **Approval Gates & Branch Policies**: Summarizes all edges requiring human approval (`requiresApproval`, `approvalPrompt`) and conditional branches (`on-pass`, `on-fail`, `retry` with `maxRetries`).
7. **Inlined Definitions (Optional)**: When `inlineDefinitions: true`, embeds full Markdown bodies of referenced agents, skills, stations, and policies directly into `WORKFLOW.md` for single-file portability.

---

## 3. Pipeline Linter (15 Diagnostic Rules)

`lintPipeline()` (`src/utils/pipelineLinter.ts`) continuously inspects the active workflow and produces a `PipelineLintReport` (`errors`, `warnings`, `infos`) with click-to-focus targets in the UI.

| Rule Code | Default Severity | What It Detects |
| --- | --- | --- |
| `empty-pipeline` | `warning` | Workflow has zero stations on the canvas. |
| `isolated-station` | `warning` | A station in a multi-station workflow has no incoming or outgoing edges. |
| `missing-definition` | `error` | A station references a missing station definition or assigned agent or skill. |
| `missing-skill-file` | `warning` | An assigned Skill (station-scoped or workflow-wide) links to a `binaryFileId` that is missing or deleted from the Files catalog. |
| `unassigned-agent` | `warning` | A station has no station-specific or workflow-wide AI agent assigned. |
| `unassigned-skill` | `info` | A station has no station-specific or workflow-wide skill assigned. |
| `duplicate-station-title` | `warning` | Two or more canvas stations share the same display label. |
| `cycle` | `error` | The graph contains a cycle after retry edges are excluded from forward ordering. |
| `unbounded-retry` | `warning` | A retry edge lacks a positive `maxRetries` value. |
| `undefined-variable` | `warning` | A `{{variable}}` placeholder appears in workflow text, station notes, or edge labels/prompts but is not declared in `workflow.variables`. |
| `missing-artifact-input` | `warning` | A non-entry station declares an `input` artifact that no upstream station produces (and no incoming edge label satisfies). |
| `frontmatter-error` | `error` | A referenced agent or skill fails both supported frontmatter standards. |
| `harness-mismatch` | `error` | A referenced agent or skill does not conform to the workflow's `targetHarness`. |
| `mcp-harness-mismatch` | `warning` | An assigned MCP server lacks configuration for the workflow's `targetHarness`. |
| `mcp-schema-warning` | `warning` | An assigned MCP server's configuration has schema warnings for the active harness. |

A blank edge label does not produce a diagnostic. Artifact input and retry checks still apply independently.

---

## 4. Artifact Contract Analyzer

`analyzeArtifactContracts()` (`src/utils/artifactContracts.ts`) validates dataflow lineage across the pipeline:

- Collects declared `inputs` and `outputs` on every station's `MarkdownDefinition` (normalized case-insensitively with collapsed whitespace).
- Walks transitive upstream stations via BFS while **excluding `retry` back-edges** so QA → Implementation retry loops never create false circular upstream outputs.
- Marks entry stations (zero non-retry incoming edges) as consuming external repo/user inputs.
- Matches downstream inputs against transitive upstream outputs or direct incoming edge labels, reporting `satisfiedInputs`, `missingInputs`, and `usedOutputs`.
- Powers both the `missing-artifact-input` lint rule and the canvas **Artifact Dependency Overlay** (`findArtifactDependencies`), highlighting indirect data dependencies between non-adjacent stations.

---

## 5. Frontmatter Validation & Station Upload Review

### Agent & Skill Frontmatter (`src/utils/frontmatterValidator.ts`)

Every `agent` and `skill` definition is validated simultaneously against two standards:

- **OpenCode (`opencode`)**:
  - Skills require YAML frontmatter with `name` (1–64 chars, lowercase kebab-case matching `^[a-z0-9]+(?:-[a-z0-9]+)*$`) and `description`.
  - Agents support `name`, `description`, `mode` (`primary | subagent | all`), `model`, `temperature`, `top_p`, `steps`/`maxsteps`, `tools`, `permission`/`permissions`, `hidden`, `disable`, `color`.
- **GitHub Copilot / Claude Code (`github-claude`)**:
  - Skills support core keys (`name`, `description`, `license`, `compatibility`, `metadata`, `allowed-tools`) plus Claude extensions (`disable-model-invocation`, `user-invocable`, `argument-hint`, `when_to_use`, `model`, `context`, `agent`, `hooks`).
  - Agents support `name`, `description`, `model`, `tools`, `disallowedtools`, `permissionmode` (`default | acceptEdits | dontAsk | bypassPermissions | plan`), `isolation`, `background`, `maxturns`, `mcpservers`, `skills`, `memory` (`user | project | local`), `effort` (`low | medium | high | max`), `hooks`, `handoffs`, `target`, `infer`.

### Station Upload Review (`src/utils/stationFrontmatter.ts`)

When uploading `.md` station files, `analyzeStationUpload()` inspects whether the file is missing recommended station YAML frontmatter (`name`, `description`, `inputs`, `outputs`, `tags`). If fields are missing, PipeSpec opens the **Station Upload Review Modal** so authors can review, edit, and standardize frontmatter before persisting to the shared database.

### Packaged Skill Uploads & Dynamic Binary Attachments (`src/utils/skillPackageUpload.ts`, `src/utils/skillAttachments.ts`)

Skills support attaching up to **50** shared binary/reference files (`SkillAttachedFile[]`) while keeping attachments dynamically linked whenever a Skill is assigned to a station, workflow, or Workspace:

- **Upload Parsing Modes (`parseSkillUploadSelection`)**:
  1. **Single `.zip` skill package**: Must contain exactly one `SKILL.md` (allowing an optional single top-level wrapper folder) plus optional binary files; enforces max 50 attachments, 10 MB per file, and 50 MB total uncompressed bytes while stripping OS metadata (`__MACOSX/`, `.DS_Store`) and preserving safe relative subfolders.
  2. **Multi-file skill drop (`1 .md` + binaries)**: Creates one Skill from the Markdown file and uploads + links all accompanying binary files.
  3. **Batch standalone `.md` files**: Allowed when *only* `.md` files are uploaded; rejected with an explicit validation error if mixed with binaries or `.zip` archives, or if multiple `.zip` archives are dropped at once.
- **Skill Editor Drag-and-Drop (`uploadSkillAttachmentsBatch`)**: Dragging desktop files or Library Files into the Skill editor validates sizes and counts, preserves `webkitRelativePath` where available, deduplicates by `binaryFileId`, and retains successfully uploaded attachments even if a later file fails.
- **Path Sanitization (`sanitizeSkillRelativePath`)**: Rejects absolute paths, Windows drive letters, `..` traversal, hidden dotfile segments, null bytes, paths > 240 characters, and collisions with `SKILL.md`.

---

## 6. Workflow Policies, Variables, MCP & Network Policies

### Workflow Policies & Mandatory Enforcement (`src/utils/workflowPolicies.ts`)
- Multiple `'workflow'`-kind policy definitions can be attached to any workflow (`workflowPolicyIds`).
- Any policy marked `mandatory: true` is automatically included in workflow policy assignments by `getWorkflowPolicyIds` / `applyMandatoryWorkflowPolicies`; the pipeline linter does not emit a missing-policy rule.

### Workflow Variables (`src/utils/workflowVariables.ts`)
- Scans workflow descriptions, execution notes, station custom notes, and edge prompts for `{{var_name}}` tokens.
- Supports toggling live variable resolution in the `WORKFLOW.md` preview pane and during compilation.

### MCP Server Dual-Format Validation & Conversion (`src/features/mcp/*`, `src/utils/mcpConfig.ts`)
- Validates JSON syntax and required transport fields (`local`/`command`, `remote`/`url`, `stdio`/`http`/`sse`) for both OpenCode (`opencodeJson`) and GitHub Copilot / VS Code / Claude Code (`githubJson`).
- Automatically checks harness compatibility before assigning an MCP server to a workflow and converts configs cleanly into `opencode.json`, `.vscode/mcp.json`, or `.mcp.json` on export.

### Advisory Air-Gapped Network Policy (`src/utils/networkPolicy.ts`)
- Stored browser-locally (`pipespec_shared_network_policy_v1`), defaulting to `enabled: true` with an empty destination allowlist (**deny-by-default air-gap posture**).
- Supports up to **50** explicit allowlist entries (`protocol`: `http | https | tcp | udp`, `host`, optional `port`, exact `path` for HTTP/HTTPS, and `operations`).
- When disabled (`enabled: false`), **Settings → Security** (`NetworkPolicySettings.tsx`) disables both the **Allowed destinations** (`Remove`) controls and the **Add allowed destination** form while preserving saved entries for re-enabling, since destinations are only exported when the policy is enabled.
- Emits advisory policy instructions in `WORKFLOW.md` and synthesizes OpenCode V2 permission rules in `opencode.json` (denying `webfetch`, `websearch`, `browser`, `execute` by default and allowing only explicit `GET` HTTP(S) destinations via `openCodeAllowedFetchUrls`).
- **Important:** This policy is **advisory** inside exported specs and configs; true network enforcement must be configured in the host/container/harness runtime.

---

## 7. Bundle & Markdown Importer (`src/utils/bundleImporter.ts`)

PipeSpec can import existing repositories, ZIP archives, JSON files, or Markdown definitions:

| Detected Source Kind | Recognized Inputs |
| --- | --- |
| `pipespec-bundle` | PipeSpec ZIP exports containing `pipeline.json`, `WORKFLOW.md`, and definition folders |
| `harness-repo` | Native `.opencode/`, `.claude/`, or `.github/` repository ZIPs (automatically strips top-level GitHub archive wrapper folders like `my-repo-main/`) |
| `workspace-backup` | Full PipeSpec workspace backup `.json` files |
| `pipeline-json` | Standalone `pipeline.json` graph snapshots |
| `mcp-config` | `opencode.json`, `.vscode/mcp.json`, or `.mcp.json` files |
| `workflow-markdown` | Standalone `WORKFLOW.md` specifications |
| `markdown-files` | One or more individual `.md` / `SKILL.md` / `.agent.md` files |

Imports automatically detect the likely `WorkflowHarness`, extract MCP servers, validate frontmatter, auto-layout imported stations when coordinates are absent, and let the user choose between replacing the active canvas or merging into the library.

---

## 8. Canvas Annotations & Multi-Select Bulk Operations

- **Visual-Only Canvas Annotations (`src/utils/canvasAnnotations.ts`, `src/features/canvas/CanvasAnnotationsLayer.tsx`)**:
  - **Phase Frames** group one or more canvas stations inside a dashed visual container whose bounding box tracks member station positions automatically; deleting stations prunes empty phase frames cleanly.
  - **Sticky Notes** provide free-positioned, draggable design notes persisted in `workflows.canvas_annotations` and editable `pipeline.json` / workspace backups without altering generated `WORKFLOW.md` execution instructions.
  - Strict normalization enforces bounded coordinates (`±1,000,000`), max 100 phase frames (up to 200 member stations, 200-char labels), and max 100 sticky notes (1,000-char text).
- **Bulk Station Actions (`src/utils/bulkStations.ts`)**:
  - Selecting 2 or more stations (`Shift+Click` or `Shift+Drag` marquee) enables atomic undoable batch operations via the Inspector's **`Stations`** tab: **Duplicate** (preserving internal edges), **Delete** (pruning affected edges and phase frames), **Align left** / **Align top**, **Distribute horizontally** / **Distribute vertically** (3+ stations), and **Assign agent or skill** (filtered by workflow harness compatibility).

---

## Navigation

- Previous: [REST API, Authentication & Synchronizer Protocol](./api-reference.md)
- Next: [PipeSpec Feature Handbook (User Guide)](./handbook.md)
- [Documentation Plan](./PLAN.md)
