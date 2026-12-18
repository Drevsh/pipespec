# PipeSpec Feature Handbook (User Guide)

Welcome to the **PipeSpec Feature Handbook**. This guide walks through every concept, screen, control, and end-to-end workflow in PipeSpec—from laying out your first multi-agent pipeline on the canvas to enforcing artifact contracts, packaging multi-workflow Workspaces, importing remote skill catalogs, and automating continuous synchronization into your Git repositories.

---

## Table of Contents

1. [Mental Model & Getting Started](#1-mental-model--getting-started)
2. [The Visual Pipeline Editor](#2-the-visual-pipeline-editor)
3. [Stations, Optional Stages & Artifact Contracts](#3-stations-optional-stages--artifact-contracts)
4. [Connections, Branching, Retries & Human Approval Gates](#4-connections-branching-retries--human-approval-gates)
5. [Workflow Settings, Variables, Policies & Live `WORKFLOW.md` Preview](#5-workflow-settings-variables-policies--live-workflowmd-preview)
6. [Command Palette, Live Diagnostics & Keyboard Shortcuts](#6-command-palette-live-diagnostics--keyboard-shortcuts)
7. [Managing the Shared Library](#7-managing-the-shared-library)
8. [Organizing Workflows & Workspaces](#8-organizing-workflows--workspaces)
9. [Exporting & Importing Agent-Ready Bundles](#9-exporting--importing-agent-ready-bundles)
10. [Settings: General, Security, Skills Catalog & API Sync](#10-settings-general-security-skills-catalog--api-sync)
11. [End-to-End Walkthrough & Troubleshooting FAQ](#11-end-to-end-walkthrough--troubleshooting-faq)

---

## 1. Mental Model & Getting Started

### What PipeSpec Does (and Does Not Do)

PipeSpec is a **visual authoring studio and compiler** for declarative AI agentic pipelines. Instead of hand-editing scattered Markdown files, YAML frontmatter, and MCP JSON configurations across `.opencode/`, `.claude/`, or `.github/` directories, you design workflows visually on a graph canvas and compile them into deterministic, portable, agent-ready bundles.

- **PipeSpec compiles instructions and configurations** (`WORKFLOW.md`, agent definitions, `SKILL.md` capabilities, station playbooks, workflow policies, MCP server configs, and attached binary files).
- **Your AI coding harness executes the bundle** (OpenCode, Claude Code, GitHub Copilot, or any runner capable of following `WORKFLOW.md`). PipeSpec does not run LLM calls itself and never requires LLM API keys.

### Core Building Blocks

Every pipeline in PipeSpec is composed from six reusable resource types stored in the **Library**:

| Building Block | Purpose | Where It Attaches |
| --- | --- | --- |
| **Stations** | Discrete pipeline stages (e.g., *Requirements Intake*, *Architecture Design*, *Implementation*, *Verification & QA*). Each station declares `inputs` and `outputs` artifact contracts and step-by-step instructions. | Placed as nodes on the **Pipeline Canvas** (the same station template can even be placed multiple times with different labels and instructions). |
| **AI Agents** | Role-specific persona definitions with harness-validated YAML frontmatter (tools, permissions, model, mode). | Assigned to **individual Stations**, **Workflow-Wide (Global)**, or **Workspace-Wide**. |
| **Skills** | Reusable procedural capabilities (`SKILL.md`) such as *Acceptance Spec Writing*, *Git & Diff Hygiene*, or *Unit Test Verification*, optionally bundled with up to **50 attached binary/reference files** (scripts, templates, assets). | Assigned to **individual Stations**, **Workflow-Wide (Global)**, or **Workspace-Wide**. Attached files stay dynamically linked to the skill and export inside the skill's folder. |
| **Workflow Policies** | Cross-cutting governance rules (coding standards, security checklists, review gates). Policies marked **Mandatory** are automatically attached to every workflow and cannot be unchecked. | Attached at the **Workflow** level. |
| **MCP Servers** | Model Context Protocol server definitions supporting dual JSON formats: **OpenCode** (`opencode.json`) and **GitHub Copilot / VS Code / Claude** (`.vscode/mcp.json` / `.mcp.json`). | Attached at the **Workflow** (via the Editor) or **Workspace** level. |
| **Binary Files** | Reference files up to **10 MB** each (PDFs, architecture diagrams, OpenAPI specs, CSVs, sample payloads, or helper scripts attached to Skills). | Attached to **individual Stations**, **Workflow-Wide (Global)** (via the Editor), **Skills** (via the Skill editor or packaged skill upload), or **Workspace-Wide**; bundled into `files/` (or inside the skill folder when linked to a Skill) on export. |

### Top Navigation Bar

PipeSpec is organized around five primary views in the top navigation bar, plus global utility controls on the right:

| Control | Purpose |
| --- | --- |
| **Editor** | Visual pipeline canvas, collapsible left Library drawer, and right Inspector + live `WORKFLOW.md` preview. |
| **Library** | Full-page catalog manager for authoring, validating, uploading, and organizing all 6 resource types. |
| **Workflows** | Browse, filter, search, duplicate, switch, publish, or organize saved workflows (both local drafts and published shared workflows). |
| **Workspaces** | Bundle multiple workflows together with Workspace-wide Agents, Skills, MCP Servers, and Files into a single repository export with shareable links. |
| **Settings** | Configure **General** (appearance, default target harness, canvas defaults, local preferences & tour reset), **Security** (air-gapped network policy), **Skills catalog** (external HTTP skill repositories), and **API & Sync** (personal API keys & `curl` sync templates). |
| **Tour (`?`)** | Re-open the 10-step Interactive Editor Tour at any time. |
| **Theme Toggle (Sun / Moon)** | Quick-toggle between Light Mode and Dark Mode (synchronized with **Settings → General → Appearance**, which also supports automatic **System** mode). |
| **Import** | Load `.zip` bundles, native `.opencode/` / `.claude/` / `.github/` folders, `pipeline.json`, MCP configs, or Markdown files. |
| **Sign-In / Account Menu** | Sign in as `admin` with the provisioned password to publish workflows, contribute library items, create Workspaces, and mint API keys. No registration is available. |
| **Export Bundle** | Preview the exact generated directory tree and download a compiled `.zip` bundle or standalone `WORKFLOW.md`. |

### Anonymous Browsing vs. Signed-In Contributing

PipeSpec supports a zero-friction local workflow right out of the box, paired with a shared PostgreSQL catalog when signed in:

| Action | Anonymous (No Sign-In) | Signed In (Admin) |
| --- | --- | --- |
| Browse shared Stations, Agents, Skills, Policies, MCP Servers, Workflows, and Workspaces | Yes | Yes |
| Design, edit, import, and test pipelines on the visual canvas (saved automatically in browser `localStorage`) | Yes | Yes |
| Export compiled `.zip` bundles and standalone `WORKFLOW.md` | Yes | Yes |
| Publish workflows to the shared catalog (`Publish`) | No | Yes (owner can update/delete) |
| Create, edit, upload, or delete Library items (Stations, Agents, Skills, Policies, MCP Servers, Binary Files) | No | Yes (owner-scoped edits/deletes) |
| Create or edit Workspaces and register external HTTP Skill Catalogs | No | Yes |
| Mint and revoke personal `ps_live_*` API keys for external synchronizers | No | Yes |

### Interactive 10-Step Editor Tour

First-time visitors are guided through an interactive 10-step spotlight tour (stored in `localStorage` under `pipespec_editor_tour_v1`) that highlights each part of the Editor while keeping the workspace interactive:

![PipeSpec 10-step Interactive Editor Tour highlighting the New Workflow button](./images/editor-tour.png)

The tour walks through:
1. **Create a workflow** (`New` button)
2. **Explore the editor** (Library, Canvas, Inspector, and Global Scope bar)
3. **Add stations** (`Stations` library section and `+ Place`)
4. **Connect stations** (dragging from output ports to input ports)
5. **Assign skills** (`+ Station` vs. `Global`)
6. **Assign agents** (`+ Station` vs. `Global`)
7. **Inspect your workflow** (Station Inspector, Edge Inspector, and Workflow Settings)
8. **Preview generated Markdown** (`WORKFLOW.md` tab and read-only agent previews)
9. **Review diagnostics** (live Pipeline Linter badge and toolbar controls)
10. **Export your bundle** (`Export Bundle` modal)

You can minimize, step backward/forward, skip, or relaunch the tour at any time by clicking the **`?`** button in the top bar.

---

## 2. The Visual Pipeline Editor

The **Editor** is PipeSpec's primary authoring environment, combining three resizable panes—**Library Sidebar** (left), **Pipeline Canvas** (center), and **Inspector Panel** (right)—separated by draggable resize handles. Press **`[`** to collapse/expand the Library sidebar and **`]`** to collapse/expand the Inspector panel.

![PipeSpec Visual Pipeline Editor showing the streamlined Library sidebar with category tabs, decluttered workflow sub-header, clean station cards, bottom View menu, and Station Inspector](./images/editor-canvas-defaults.png)

### Workflow Sub-Header Bar (Above the Canvas)

Directly above the canvas sits the workflow context strip:

- **Workflow Switcher Dropdown** (e.g., `Feature Delivery Pipeline ▾`): Opens the **Saved Workflows** popover to switch between your local draft and shared workflows, start a **`New Workflow`** (pre-selected with your **Default Target Harness** from **Settings → General**), **`Reload`** the active workflow and shared catalog, or **`Backup`** / **`Restore`** JSON snapshots.
- **Target Harness Badge** (e.g., `>_ OpenCode`): Shows the active compatibility target (`OpenCode` or `GitHub / Claude`). Clicking it jumps straight to the Inspector's **`Workflow`** tab so you can change the target harness without losing your canvas selection.
- **Sync Status & Unpublished Changes Indicator**: Displays `Local draft` (with `Sign in to publish` when signed out, or a one-click **Publish / Update DB** control when signed in). When a published workflow has local edits that differ from its last saved PostgreSQL snapshot, an explicit **`Unpublished changes`** indicator appears right beside **`Update DB`**.
- **Conditional `Discard` Button**: Appears inline in amber **only when unsaved local edits exist** (either unpublished edits to a shared workflow or session edits on a local draft). Clicking it opens a confirmation dialog before discarding your changes and reloading the latest saved version from PostgreSQL (or reverting a local draft to its initial state). When clean, use **`Reload`** inside the Workflow Switcher popover.

![Discard changes and reload workflow confirmation dialog triggered from the Editor sub-header bar](./images/editor-discard-reload.png)

- **`Ctrl+K` Button**: Opens the global Command Palette.
- **Workspaces Button** (layers icon): Shows the workspace name directly when the active workflow belongs to a single Workspace (or `Workspaces` / `Workspaces (N)` otherwise) and opens the **Add to Workspace** popover.
- **`Global (N)` Button**: Shows the total count of workflow-wide resources (hovering reveals a compact per-category breakdown tooltip for Global Agents, Global Skills, Workflow Policies, MCP Servers, and Global Files). Clicking **`Global (N)`** switches the right-hand Inspector directly to **Workflow → Global Attachments** so you manage all global resources in one place. To **add** new global items, use the **Library sidebar** (`Global` / `+ Workflow` controls) or drag items from the Library / files from your computer directly onto the `Global (N)` button.

### Left Pane: The Library Sidebar

The Library sidebar gives you rapid access to every catalog item without leaving the canvas:

- **Harness Compatibility Filter Badge**: At the top of the sidebar (e.g., `OpenCode · 5 hidden`), PipeSpec automatically filters Agents, Skills, and MCP Servers to those compatible with your workflow's target harness so you cannot accidentally mix incompatible frontmatter formats into an export.
- **Instant Search & Category Quick-Filter Tabs**: Type in `Search name or #tag...` to filter across all sections simultaneously, or use the compact **`All | Stations | Agents | Skills | More`** segmented bar right below search to focus on a single category without scrolling.
- **Active Target Station Indicator**: When a station is selected on the canvas, the sidebar displays a `Target: <Station Name>` bar (with an `×` button to clear the selection). Clicking **`+ Station`** on any Agent, Skill, or File immediately assigns it to that target station; clicking **`Assigned`** toggles it off.
- **Collapsible Sections** (expanded/collapsed state persisted automatically in `pipespec_sidebar_groups_v2`, starting with **Stations** expanded and secondary groups collapsed for a calm initial layout):
  - **Stations**: Shows live canvas placement counts (`×1`, `×2`, etc.), a drag handle to drag directly onto the canvas, a hover-revealed **`+ Place`** quick-add button, and an edit or view icon to open the definition (full filename and description appear in hover tooltips).
  - **AI Agents & Skills**: Highlights a warning indicator only when YAML frontmatter has validation issues (keeping valid rows visually quiet), plus an edit or view icon, **`+ Station` / `Assigned`** for the target station, and **`Global` / `Global ✓`** for workflow-wide assignment.
  - **Policies**: View, create, or upload workflow governance policies.
  - **MCP Servers**: Shows concise compatibility labels (`OC · GH`, full server key and target in tooltip), view/edit icon, and **`+ Workflow` / `Workflow ✓`** toggle.
  - **Files**: Drag and drop any file from your operating system (up to **10 MB**) directly onto the Files dropzone (or click the upload icon) to upload and attach it.

### Center Pane: The Interactive Pipeline Canvas

The canvas renders your stations and directed edges on a smooth, pannable, zoomable dot-grid workspace:

- **Station Cards**: Each card displays its topological sequence badge (`01`, `02`, `03`, ...), display name (hovering the header reveals the source path `stations/<file>.md`), an expandable **`Inputs & outputs`** drawer showing contract match status (`2 external inputs`, `1 of 1 inputs matched`, etc.), and lists of assigned **AI Agents**, **Skills**, and **Files**. Station delete (`×`), per-assignment remove (`×`), and right-edge resize controls stay hidden at rest and appear on hover, keyboard focus, or when the station is selected. Empty agent/skill drop placeholders also stay hidden at rest and appear only while dragging an assignable item.
- **Inline Double-Click Title Rename**: Double-click any station card's title directly on the canvas to rename that station instance inline (`Enter` to save, `Esc` to cancel) without opening the Inspector.
- **Drag-and-Drop Assignment**: Drag an Agent, Skill, or File from the Library sidebar—or drag a file straight from your desktop—and drop it directly onto any station card to attach it.
- **Connecting Ports & Quick-Add Station Popover**: Each station has an **Input port** (left circle) and **Output port** (right circle). Drag from an output port to another station's input port—or click an output port and then click the destination input port—to create a transition edge. Dropping an output-port wire onto **empty canvas space** opens a searchable **Quick-Add Station** popover (`↑` / `↓`, `Enter`, `Esc`) that places the chosen station right at the drop point and wires the connecting edge in a single undoable transaction.
- **Smart Obstacle-Aware Edge Routing & On-Canvas Lint Badges**: Multi-row and wrap-around connectors automatically route cleanly through inter-row gutters around intermediate station cards, keeping handoff labels readable. Both station cards and affected edges display clickable on-canvas diagnostic badges with issue counts and detailed hover tooltips whenever the Pipeline Linter detects an error or warning.
- **Magnetic Alignment Guides**: Dragging a station automatically displays subtle alignment guide lines and snaps gently when its edges or center align with neighboring stations.
- **Resizing Cards**: Drag the vertical resize handle on the right edge of a hovered or selected station card to adjust its width; cards stay neatly readable even with long file paths or artifact names.
- **Artifact Dependency Links Overlay**: Enable **Artifact links** inside the bottom toolbar's **`View`** menu to overlay dashed teal dependency arcs tracing where each station's required input artifact is produced upstream—even across intermediate stations.
- **Phase Frames & Sticky Notes**: Right-click a selected station or empty canvas space and choose **Group selected stations in a phase frame** to wrap selected stations in a visual-only dashed frame whose bounds follow those stations automatically. Edit its label in place (`Enter` to save, `Esc` to cancel); right-click the frame to **Add selected stations to this phase**, **Remove selected stations from this phase**, or **Delete phase frame**. Choose **Add sticky note here** from the empty-canvas context menu to place a draggable note, edit its text directly, and right-click the note to delete it. Both annotations persist with the workflow and editable `pipeline.json` exports without affecting execution or generated `WORKFLOW.md`.

![Pipeline canvas showing a labeled Discovery & Design phase frame grouping two stations and a free-position sticky note](./images/editor-canvas-annotations.png)

### Canvas Bottom Toolbar & Collapsible Minimap

The unified floating toolbar along the bottom of the canvas groups high-frequency navigation controls up front and tucks display toggles into a clean **`View`** popover:

| Control | Behavior |
| --- | --- |
| **Undo / Redo** | Steps backward and forward through up to 60 canvas transactions (drag moves, connections, quick-add placements, pastes, assignments, edits, layout changes) with descriptive tooltips (`Ctrl+Z` / `Ctrl+Shift+Z`). |
| **Diagnostics Badge** (`0 issues` or counts) | Opens the live Pipeline Linter popover showing all errors, warnings, and info hints; clicking any item jumps directly to the affected node or edge. |
| **Zoom `-` / `%` / `+`** | Adjusts zoom level smoothly (also supports mouse-wheel zoom centered at the cursor). Click the **`%` readout** to reset zoom cleanly to **`100%`** around the current viewport center. |
| **`Fit`** | Centers and scales the viewport so every station and edge fits comfortably in view (`0` or `F`). |
| **`Auto-layout`** | Recomputes clean topological left-to-right stage positioning automatically using topological rank sorting. |
| **`View` Popover** | Houses canvas display toggles—**Snap to grid** (24px grid, `G`), **Artifact links** (dashed upstream provenance overlay), **Expand all I/O** (toggle every station's `Inputs & outputs` drawer at once), and **Show minimap** (collapsible corner overview minimap)—and shows an active count indicator when overlays are enabled. |
| **Keyboard Icon (`?`)** | Opens the quick Keyboard Shortcuts cheat sheet popover. |

### Multi-Select, Copy/Paste Subgraphs, Bulk Operations & Context Menu

- **Multi-Select**: Hold **`Shift` + Click** stations to toggle them in your selection, or **`Shift` + Drag** on empty canvas space to draw a selection marquee box.
- **Copy & Paste Subgraphs (`Ctrl/Cmd+C` / `Ctrl/Cmd+V`)**: Copy one or more selected stations and paste them onto the canvas in a single undoable transaction, preserving all internal connecting edges and generating unique labels.
- **Bulk Station Inspector (`Stations` Tab)**: When 2 or more stations are selected, you can drag them together on the canvas and the right-hand Inspector automatically switches to the **`Stations`** tab (`N stations selected`), offering one-click bulk actions in a single undoable transaction: **Duplicate** (preserving internal edges), **Delete** (with inline confirmation), **Align left**, **Align top**, **Distribute horizontally** / **Distribute vertically** (when 3 or more stations are selected), and **Assign agent or skill** to attach a harness-compatible definition to all selected stations at once.

![Multi-selected stations on the canvas with the right-hand Stations bulk inspector showing duplicate, delete, align, distribute, and batch-assign controls](./images/editor-bulk-selection.png)

- **Right-Click Context Menu**: Right-click a station card to inspect it, use **Edit station** to open its Markdown definition in an editor tab, duplicate it, start a connection, view diagnostics, group the selection in a phase frame, or delete it. **Edit station** is disabled if the station definition is unavailable. Right-click empty canvas space for layout and library actions, phase frames, or sticky notes; right-click an existing phase frame or sticky note to manage or delete it.

---

## 3. Stations, Optional Stages & Artifact Contracts

Selecting a station card displays its configuration in the **Station Inspector**. Open the Inspector drawer if it is closed.

### Station Configuration

- The **eye icon** previews the underlying station definition as read-only Markdown. The **edit icon** opens it in an editor tab, subject to your edit permissions.
- **Station Label**: Customize the display name for *this instance* on the canvas without renaming the shared Library template. This lets you reuse a generic template (like *Verification & QA*) twice in the same pipeline with distinct labels (e.g., *Unit QA* and *Release QA*).
- **Optional Checkbox**: Marks the station as an **optional stage**.
  - **How Optional Stations Execute**: During export, PipeSpec instructs the AI runner to evaluate whether the optional station applies to the current task. If the station's preconditions are genuinely not applicable (for example, a *Database Migration* stage on a pure CSS change), the runner records it as `skipped` in `.pipespec/runs/<workflow-id>.json` with a reason and advances to downstream stages.
  - **Important Safety Guarantee**: An optional station that *does* apply and **fails** is **never** treated as skipped—it must follow `On Fail` / `Retry Loop` transitions or halt.
- **Station Run Instructions (optional)**: Add per-instance runtime instructions or overrides specific to this workflow. Below the textarea, clickable **`Insert variable:`** chips (such as `{{target_branch}}`, `{{test_cmd}}`) insert workflow variables at the cursor without typos.

### Artifact Contracts (`N in · M out`)

Stations declare expected `inputs` and produced `outputs` in their YAML frontmatter. PipeSpec evaluates these contracts continuously across your graph:

- **Entry Stations** (stations with no incoming standard/pass/fail edges) show **`Required Inputs (pipeline entry)`**—their inputs are treated as external user inputs supplied at workflow start and marked **`Satisfied`**.
- **Downstream Stations** trace upstream across non-retry incoming paths (via breadth-first search) for declared `outputs`, and check directly incoming edge labels:
  - Green **`Satisfied`** badge when an upstream output or direct incoming handoff label matches the artifact.
  - Amber **`Missing upstream`** badge (plus a live Diagnostics warning) when neither matches.
- **Declared Outputs**: Lists every artifact this station is responsible for producing (e.g., `spec.md · Acceptance checklist`).

### Assigned AI Agents, Skills & Files — Read-Only Preview from the Inspector

In the Station Inspector, assigned **AI Agents**, **Skills**, and **Attached Files** appear as compact summary cards. Station, agent, and skill tags are not shown in the Inspector; use the Library's tag filters to find definitions.

- **Click any assigned Agent or Skill card in the Inspector** to open a **read-only rendered Markdown preview modal**. This lets you review the exact prompt instructions, tool permissions, YAML frontmatter, and (for Skills) any **Attached Files** while inspecting your pipeline—without risking accidental edits to shared catalog items.
- The modal renders the Markdown body and lists skill-attached files with their relative paths. Its **Open in Editor Tab** button opens the definition in the editor.
- **Dynamically Linked Skill Files**: Whenever a Skill with attached binary files is assigned to a Station or Workflow-Wide (Global), its attached files are automatically linked and surfaced under **Attached Files** with a **`via <Skill Name>`** badge. Updating the Skill's attachments in the Library immediately propagates to every station, workflow, and Workspace using that Skill.

> **Want to edit an Agent or Skill?** Use its edit button in the Inspector, or open it in the editor from its preview. Editing remains subject to your permissions.

- **Unavailable Resource Recovery**: If a workflow references an Agent, Skill, or File ID that is no longer present in the catalog, the Inspector displays an unavailable placeholder card with a **`×`** button so you can cleanly detach the stale reference.
- **Duplicate / Remove Station**: At the bottom of the Station Inspector, click **`Duplicate Station`** to clone the station (including its label, instructions, and assignments) or **`Remove Station from Canvas`** to remove it and its connected edges.

---

## 4. Connections, Branching, Retries & Human Approval Gates

Click any edge label or connector line on the canvas to open the **Edge Inspector** in the right-hand pane.

![Edge Inspector showing Transition Type options, Handoff Condition label, and Human Approval Gate configuration](./images/editor-edge-inspector.png)

### Transition Types

PipeSpec supports four directed edge semantics that compile directly into the branching and loop rules in `WORKFLOW.md`:

| Transition Type | Visual Style | Execution Semantics |
| --- | --- | --- |
| **Standard** | Neutral slate connector | Default sequential handoff once the source station completes its declared outputs. |
| **On Pass** | Emerald green connector | Taken only when the source station's verification/checks succeed (e.g., `tests passing`). |
| **On Fail** | Rose/red connector | Taken when verification or quality gates fail—useful for routing to a triage, rollback, or remediation station. |
| **Retry Loop** | Amber dashed loop connector | Cycles back to an earlier station to fix defects or refine artifacts. |

### Bounded Retry Loops (`Max Retries`)

When you set an edge's Transition Type to **Retry Loop**, a **Max Retries** numeric control appears (range **1–10**, default **2**).

- **Why Max Retries Matters**: Unbounded cycles can cause an AI runner to loop infinitely. The linter reports cycles remaining after retry edges are excluded (`cycle` error) and retry edges missing a positive `maxRetries` value (`unbounded-retry` warning).
- During execution, the agent tracks attempts in `.pipespec/runs/<workflow-id>.json` and halts for human intervention if the retry budget is exhausted.

### Handoff Condition / Artifact Label

Enter a concise **Handoff Condition or Artifact Label** (for example, `spec.md approved`, `architecture.md`, or `tests passing`).

- Labels appear directly on the canvas connector pill so teammates can read the workflow at a glance.
- Edge labels also participate in **Artifact Contract matching**—mentioning an artifact filename in a handoff label helps document and satisfy downstream expectations.
- A blank handoff label is allowed; the handoff can instead be described in the station.

### Human Approval Gates

Check **Require Human Approval Before Proceeding** to insert a mandatory human-in-the-loop checkpoint before the downstream station starts:

- The canvas connector displays an explicit **`Approval gate · ...`** lock badge.
- Use the optional **Approval Prompt / Review Checklist** field to specify exactly what the reviewer must sign off on (for example: *"Review architecture.md, interface boundaries, and threat model before writing code."*).
- In the compiled `WORKFLOW.md`, PipeSpec generates a strict pause instruction requiring explicit operator confirmation before proceeding.

---

## 5. Workflow Settings, Variables, Policies & Live `WORKFLOW.md` Preview

You can edit **Workflow Settings** at any time—even while a station or edge remains selected—by clicking the persistent **`Workflow`** tab in the Inspector header (or clicking the **Target Harness Badge** or **`Global (N)`** button above the canvas). Clicking empty canvas space (or pressing **`Esc`**) also opens Workflow Settings directly.

Workflow Settings is organized into four collapsible sections—**Workflow Metadata**, **Global Attachments**, **Workflow Variables**, and **Global Execution Instructions**—so empty sections stay collapsed until needed while populated sections open automatically.

![Workflow Settings panel showing collapsible Workflow Metadata, Global Attachments, Workflow Variables, and Global Execution Instructions](./images/editor-workflow-settings.png)

### Core Workflow Metadata & Policies

- **Target AI Harness**: Choose between **`OpenCode`** and **`GitHub / Claude`**.
  - Changing the target harness updates Library filtering and frontmatter validation immediately.
  - If existing assignments on the canvas are incompatible with the new target harness, PipeSpec notifies you and automatically prunes incompatible items so your workflow remains valid.
- **Workflow Name & Workflow ID (slug)**: Editing the Workflow Name automatically keeps the kebab-case Workflow ID slug synchronized (used for multi-workflow paths like `workflows/<slug>.md`, command file names, and run state `.pipespec/runs/<slug>.json`). You can also override the slug manually.
- **Overview Description**: Summarizes the workflow's goal at the top of the generated `WORKFLOW.md`.
- **Workflow Policies (`.md`)**: Toggle reusable governance policies on or off for this workflow. Policies flagged **Mandatory** in the Library appear checked and locked (disabled) so required organizational rules are never accidentally dropped.
- **Inline Definitions in `WORKFLOW.md`**: Check **`Inline agent, skill, and station definitions`** if you want to distribute a **single self-contained `WORKFLOW.md`** file instead of a multi-file ZIP bundle. When enabled, PipeSpec embeds the full text of every referenced station, agent, skill, and policy directly inside `WORKFLOW.md`.

### Global Attachments (Workflow-Wide Resources & MCP Servers)

Clicking **`Global (N)`** in the Editor sub-header jumps directly to this section inside the Inspector:
- **Workflow-Wide AI Agents, Skills & Attached Files**: Review, preview (click card), open in an editor tab (edit icon), or detach (`×` button) any workflow-wide agent, skill, or file in one place.
- **Workflow MCP Servers**: Checklist of catalog MCP servers with `OC · GH` harness badges. If a server lacks configuration for the currently selected harness, PipeSpec highlights a compatibility warning right next to the checkbox.

### Workflow Variables (`{{key}}`) & Global Execution Instructions

- **Workflow Variables**: Define reusable parameterized variables (`key`, `defaultValue`, optional `description`) referenced anywhere in Global Execution Instructions or Station Run Instructions via `{{key}}`. PipeSpec's linter warns on undefined variables.
- **Global Execution Instructions**: Workflow-wide rules injected into the execution protocol (for example, branching rules, testing expectations, or environment constraints), with clickable **`Insert variable:`** chips for every declared variable.

### Live `WORKFLOW.md` Preview Tab

Switch the Inspector tab from **Station Inspector / Workflow Settings** to **`WORKFLOW.md`** to watch your pipeline compile live as you edit:

![Live WORKFLOW.md preview tab showing Source/Preview and Template/Resolved toggles alongside the generated Pipeline Topology Mermaid flowchart with station inputs and outputs](./images/editor-workflow-markdown.png)

- **Metadata Header**: Shows live line count and byte size of the compiled file.
- **`Copy` & `.md` Download**: Copy the entire `WORKFLOW.md` to your clipboard or download it directly as a standalone `.md` file.
- **`Template | Resolved` Toggle**:
  - **`Template`** keeps `{{variable}}` placeholders intact so you can inspect the parameterized spec.
  - **`Resolved`** substitutes every `{{variable}}` with its configured default value so you can verify the exact final text an AI runner will read.
- **`Source | Preview` Toggle**:
  - **`Source`** displays raw YAML frontmatter and Markdown syntax, including the generated `flowchart LR` Mermaid topology block with each station's optional marker, `In:` / `Out:` artifact summaries, and labeled conditional/approval/retry transitions.
  - **`Preview`** renders formatted headings, tables, checklists, and code blocks.

---

## 6. Command Palette, Live Diagnostics & Keyboard Shortcuts

### Command Palette (`Ctrl+K` / `⌘K`)

Press **`Ctrl+K`** (macOS: **`⌘K`**) from anywhere in PipeSpec—or click the **`Ctrl+K`** button above the canvas—to open the fuzzy-search Command Palette:

![Command Palette showing quick actions to assign agents/skills and place stations on the canvas](./images/command-palette.png)

From the Command Palette you can:
- **Assign Agents & Skills** directly to the currently selected station (`Assign to Selected Station`).
- **Place any Library Station** onto the canvas (`Place Station on Canvas`).
- **Switch Views** (`Editor`, `Library`, `Workflows`, `Workspaces`, `Settings`).
- **Run Canvas Actions** (Auto-Layout, Fit to View, Toggle Snap, Toggle Dark Mode, Open Import/Export, Create New Workflow, Start Editor Tour).
- **Switch Active Workflows** in two keystrokes.

Use **`↑` / `↓`** to navigate, **`Enter`** to execute, and **`Esc`** to close.

### Live Diagnostics Popover (15-Rule Pipeline Linter)

Click the **Diagnostics badge** (`0 issues` or error/warning count) in the bottom-left canvas toolbar to inspect every rule checked continuously by PipeSpec's Pipeline Linter:

- **Errors** (red): Missing station, assigned agent, or assigned skill definitions; cycles in the non-retry graph; and invalid or incompatible agent/skill frontmatter.
- **Warnings** (amber): Empty workflows, isolated stations, missing agents, duplicate station labels, unbounded retry edges, missing upstream artifacts or skill-attached files, undefined variables, and MCP configuration or compatibility issues.
- **Info** (blue): Stations without locally or globally assigned skills.

Clicking a diagnostic navigates to its target: a station or edge on the canvas, a definition editor, an MCP configuration, or Workflow Settings.

### Complete Keyboard Shortcuts Reference

| Action | Shortcut |
| --- | --- |
| Open Command Palette | `Ctrl+K` / `⌘K` |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Shift+Z` (or `Ctrl+Y`) |
| Multi-select stations | `Shift + Click` or `Shift + Drag` |
| Rename station inline | `Double-click` station title |
| Copy selected station(s) & internal edges | `Ctrl+C` / `⌘C` |
| Paste copied station(s) | `Ctrl+V` / `⌘V` |
| Duplicate selected station(s) | `Ctrl+D` / `⌘D` |
| Delete selected station(s) or edge | `Delete` / `Backspace` |
| Fine nudge selected station (8px) | `Arrow Keys` |
| Coarse nudge selected station (24px) | `Shift + Arrow Keys` |
| Collapse / expand left Library sidebar | `[` |
| Collapse / expand right Inspector panel | `]` |
| Toggle Snap to 24px Grid | `G` |
| Zoom In / Zoom Out | `=` (or `+`) / `-` |
| Fit pipeline to view | `0` or `F` |
| Zoom toward cursor | `Mouse Wheel` |
| Pan canvas | `Click + Drag` empty canvas (or `Space + Drag`) |
| Context Menu | `Right Click` |
| Deselect / cancel connection / close any modal | `Esc` |
| Show Shortcuts Reference popover | `?` |

---

## 7. Managing the Shared Library

Click **Library** in the top navigation bar to open the full-page **Markdown Library** manager.

![Full-page Markdown Library view defaulting to Stations with tailored columns and focused category tabs](./images/library-manager.png)

### Filtering, Searching & Inspecting Spec Compliance

- **Category Tabs**: Defaults to **`Stations`** and lets you switch cleanly between **`Stations`**, **`Agents`**, **`Skills`**, **`Policies`**, **`MCP (N)`**, **`Files (N)`**, and **`All Markdown`**.
- **Context-Aware Harness Filter**: The `All Harnesses` / `OpenCode` / `GitHub / Claude` dropdown appears only on tabs where harness compatibility applies (**`Agents`**, **`Skills`**, and **`All Markdown`**).
- **Type-Tailored Table Columns**: Each tab shows only the columns relevant to that asset type—**`Stations`** omits redundant `Type` and `Frontmatter Spec` columns, **`Agents`** and **`Skills`** display live dual-standard **Frontmatter Spec** validation badges (`✓ OpenCode`, `⚠ GH/Claude`), **`Policies`** shows **`Requirement`** (`Mandatory` / `Optional`), and **`All Markdown`** summarizes `Type` and `Details`.
- **Search & Clickable `#tag` Chips**: Search across names, descriptions, file paths, and tags, or click any `#tag` on a row to filter immediately.

### Authoring & Uploading Each Resource Type

> **Permissions Reminder:** Anyone can view and preview every shared library item. Creating, uploading, editing, or deleting shared items requires signing in as admin. Existing shared data belongs to admin after migration.

Station, AI Agent, Skill, and Workflow Policy definitions open in dedicated full-page **Editor Tabs** listed in the **Open Editor Tabs Bar** directly below the top navigation bar (alongside a visually distinct workspace anchor tab such as **`Pipeline Editor`** or **`Library`**), letting you work on multiple definitions without losing your place:

- **View Modes**: Switch seamlessly between **`Source`** (default), **`Split`** (side-by-side Markdown + live rendered preview), and **`Preview`**.
- **Specialized Side Panels**: Station tabs provide structured **Artifact Contracts (`inputs` / `outputs`)** editors; Agent tabs include structured **Frontmatter & Tool/Permission** controls with live dual-harness validation; Skill tabs include **Skill Identity**, **Attached Files (`N / 50`)**, and **Harness Spec Validation**; Policy tabs include identity, tags, and the mandatory setting.
- **Bulk Tab Actions & Unsaved-Changes Protection**: Whenever 2 or more definition tabs are open, a right-pinned **`N tabs ▾`** menu provides **`Close other tabs`** and **`Close all tabs`** actions. Closing any dirty tab—individually or in bulk—prompts for confirmation before discarding unsaved edits, and definitions can be deep-linked via `?edit=<definitionId>`.

![Dedicated definition editor tab showing the distinct workspace anchor tab, multiple open tabs, and the bulk tab actions menu](./images/definition-editor-tab.png)

1. **Stations (`.md`)**:
   - Click **`+ New`** to author a station in a dedicated Station editor tab with Markdown instructions, tags, and YAML frontmatter `inputs` / `outputs` artifact contracts.
   - Click **`Upload .md`** to batch-upload existing station Markdown files. If any uploaded file is missing required station frontmatter (`name`, `inputs`, `outputs`), PipeSpec automatically opens the **Station Upload Review Modal** so you can standardize metadata cleanly before saving to the shared catalog.
2. **AI Agents (`.md`)**:
   - Edit the display name in the editor header, and edit prompts and YAML frontmatter in the Agent editor tab. Harness badges identify OpenCode-specific temperature and mode fields and the Claude Code permission mode field.
   - Frontmatter is validated against both **OpenCode** (`mode`, `description`, `model`, `tools`, `permission`) and **GitHub Copilot / Claude Code** (`name`, `description`, `tools`, `model`) specifications.
3. **Skills (`SKILL.md`, `.zip` Packages & Attached Binary Files)**:
   - Author procedural skills in a dedicated Skill editor tab with validated kebab-case `name` and concise `description` frontmatter.
   - **Packaged Skill Uploads** (available on the **Skills** tab dropzone and the **Upload** button):
     - **Single `.zip` package**: Upload a `.zip` archive containing **exactly one `SKILL.md`** plus optional binary/reference files (up to **50 files**, **10 MB per file**, **50 MB uncompressed total**). Subfolders inside the ZIP (e.g., `scripts/check.py`, `templates/report.json`) are preserved as each attachment's relative path inside the skill folder.
     - **One `.md` + binary files (multi-file drag-and-drop)**: Drag or select **one** skill Markdown file together with one or more binary/reference files to create a new Skill with those files automatically uploaded to the Files library and attached to the Skill.
     - **Batch `.md` uploads**: Uploading multiple standalone `.md` files (with no binaries or `.zip` archives) creates one Skill per Markdown file.
     - **Strict format validation**: PipeSpec displays a clear inline error and blocks the upload if a `.zip` is missing `SKILL.md`, contains multiple `SKILL.md` files, mixes `.zip` archives with other files, mixes multiple `.md` files with binary attachments, contains unsafe/traversal paths (`..` or dotfiles), or exceeds size/count limits.

   ![Library Skills tab showing packaged .zip or .md + binary upload dropzone and attached file badges](./images/library-skills.png)

   - **Managing Attached Files in the Skill Editor Tab**:
     - Open an editable Skill in its editor tab to manage **Attached Files** (`N / 50`) alongside the Markdown editor.
     - **Drag and drop** files from your desktop—or existing files from the Library—onto the editor or its **Attached Files** dropzone.
     - Click **`Upload file`** to choose files from disk, or use the existing-file selector to link shared files without re-uploading. Edit attachment paths (e.g., `scripts/lint.sh`) or detach files individually.
     - All files uploaded with a Skill also appear in the general **Files** library so they can be reused across skills, stations, workflows, and Workspaces.

   - You can also import community or internal skills directly from external HTTPS catalogs via **Settings → Skills catalog** (see [Chapter 10](#10-settings-general-security-skills-catalog--api-sync)).
4. **Workflow Policies (`.md`)**:
   - Define cross-cutting engineering standards (e.g., *Security Review*, *Zero-PII Logging*, *Air-Gapped Execution*) in a dedicated policy editor tab.
   - Toggle the **Mandatory** flag when creating or editing a policy to enforce automatic attachment on every workflow.
5. **MCP Servers (`MCP` tab)**:
   - Configure servers using a **dual-tab JSON editor**:
     - **OpenCode (`opencode.json`) tab**: Supports `local` (`command` array + `environment`) and `remote` (`url` + `headers`) entries.
     - **GitHub / VS Code / Claude (`.vscode/mcp.json` / `.mcp.json`) tab**: Supports `stdio` (`command`, `args`, `env`) and `http` / `sse` (`url`, `headers`) entries.
   - Built-in starter templates and live schema validation prevent malformed JSON configs from ever entering your exports.
   - The MCP modal saves catalog configuration without changing active workflow assignments. To assign MCP servers to a workflow, use the **Editor** (Library sidebar or Workflow Settings) or attach them Workspace-wide in **Workspaces**.

   ![Library MCP tab displaying clean catalog table without workflow assignment column](./images/library-mcp.png)

6. **Binary Files (`Files` tab)**:
   - Upload any file up to **10 MB** (PDFs, architecture PNGs/SVGs, JSON schemas, sample fixtures, helper scripts, spreadsheets).
   - **Replace Files In Place**: Open **Edit Attached File** on any file you own and drag a new file onto the modal (or click the **Replace** dropzone) to stage a replacement file up to **10 MB**, review the preview or click **Keep current** to cancel, and click **Save & Replace File** to update the stored bytes and filename in place without breaking existing Workflow, Station, Skill, or Workspace attachments.
   - Files are stored in PostgreSQL and automatically downloaded and packaged into `files/` (or inside the skill's folder when linked to a Skill) whenever you export a workflow or Workspace `.zip` bundle.
   - Like MCP Servers, the Library **Files** tab focuses on managing shared catalog assets. Assign files to stations or globally to a workflow from the **Editor**, attach them to a Skill in its **Skill editor tab**, or attach them Workspace-wide in **Workspaces**.

   ![Library Files tab displaying clean catalog table for uploading, downloading, editing, and deleting shared binary assets](./images/library-files.png)

---

## 8. Organizing Workflows & Workspaces

### Workflows View

Click **Workflows** in the top navigation bar to manage **individual AI pipelines** designed on the canvas across your local browser draft and the shared catalog:

![Workflows view with orienting subtitle, search, scope/status/harness filters, metadata summary, and Open Editor action](./images/workflows-view.png)

- **Create & Import**: Click **`+ New Workflow`** to start from a blank canvas or preset template, or **`Import...`** to load an existing bundle or JSON file.
- **Search & Multi-Facet Filters**: Filter workflows by text query, **Scope** (`All Workflows`, `Shared / Published`, `Local Draft`, `My Workflows`), **Status**, **Target Harness** (`All Harnesses`, `OpenCode`, `GitHub / Claude`), and **Sort Order** (`Recently Updated`, `Name A–Z`, `Most Stations`).
- **Workflow Cards**: Each row shows its name, description, `Local` / `Published` status badge, target harness, station/edge/MCP counts, and quick actions: **`Open Editor`**, **Duplicate**, **Add to Workspace**, **Publish / Sign in to Save**, and **Delete** (for workflows you own).
- **Bulk Selection**: Check multiple workflows to batch-add them to a Workspace or perform bulk actions.

### Workspaces View

Click **Workspaces** in the top navigation bar to manage **reusable bundles** that package workflows together with shared Agents, Skills, MCP Servers, and Files into a cohesive repository export:

![Workspaces view showing orienting subtitle, workspace list, and CLI Workspace Downloader panel](./images/workspaces-view.png)

#### When to Use a Workspace

Use a **Workspace** whenever a team or repository needs:
- **Multiple pipelines** in one repo (e.g., *Feature Delivery*, *Bug Triage*, and *Release Cut* together).
- **Workspace-wide Agents, Skills, MCP Servers, or Files** that should always be exported into `.opencode/` / `.claude/` / `.github/` even if not tied to a single station.
- A **resource-only starter pack** (Workspaces can contain **zero workflows** and still bundle Agents, Skills, MCP Servers, and Files cleanly).
- A **single stable sync target** for an external synchronizer daemon polling `/api/v1/collections/<slug>/bundle?format=zip`.

#### Creating a Workspace (3-Step Wizard)

Click **`+ New Workspace`** (signed in) to walk through the 3-step creation wizard:
1. **Details**: Enter the Workspace **Name** (automatically generates a shareable URL slug), **Description**, and **Preferred Export Harness** (`Auto`, `OpenCode`, `Claude Code`, `GitHub Copilot`, or `Generic`).
2. **Resources**: Select zero or more member **Workflows** plus optional Workspace-wide **Agents**, **MCP Servers**, **Files**, and **Skills**.
3. **Review**: Verify resource counts and harness compatibility, then save to PostgreSQL.

#### Editing a Workspace (6-Tab Full-Page Detail Editor)

Click any Workspace to open its full-page **Workspace Detail Editor**, organized into six focused tabs:

| Tab | What You Manage |
| --- | --- |
| **Workflows** | Add or remove member workflows, filter by name/harness, or click straight into the visual Editor for any member workflow. |
| **Agents** | Attach Workspace-wide AI Agents (clearly badged separately from agents inherited via individual member workflows). |
| **MCP servers** | Attach Workspace-wide MCP server definitions merged into the exported `opencode.json` / `.mcp.json` / `.vscode/mcp.json`. |
| **Files** | Attach Workspace-wide reference files or upload new binary files inline (up to 10 MB each). |
| **Skills** | Attach Workspace-wide Skills (`SKILL.md`). |
| **Settings** | Update Workspace Name, Description, Preferred Export Harness, copy the shareable `?collection=<slug>` link, export the unified Workspace `.zip`, or delete the Workspace. |

> **Unsaved-Changes Protection:** If you edit a Workspace and attempt to switch tabs or leave the page before saving, PipeSpec prompts for confirmation so changes are never silently discarded.

#### Shareable Workspace URLs

Every Workspace is directly addressable via `?collection=<slug>`—for example:

```text
https://your-pipespec-host/?collection=platform-engineering
```

Sending that link to a teammate opens PipeSpec directly on that Workspace's detail view, ready to browse or export.

#### Downloading a Workspace from the Terminal (Bash & PowerShell)

Both the **Workspaces** view (list and detail pages) and **Settings → API & Sync** include a **CLI Workspace Downloader** panel with copyable **Bash** and **PowerShell** commands and direct script download links (`/scripts/download-workspace.sh` and `/scripts/download-workspace.ps1`):

- **Interactive mode**: Lists all available Workspaces, prompts you to choose one, prompts for the export target harness with the Workspace's default pre-selected, downloads the `.zip` bundle, checks for conflicts before overwriting, and unzips directly into your current directory.
- **Non-interactive mode**: Pass `--workspace` / `-Workspace`, `--harness` / `-Harness`, `--dir` / `-OutDir`, `--force` / `-Force`, `--list` / `-List`, or `PIPESPEC_API_KEY` for scripted or CI workflows.

---

## 9. Exporting & Importing Agent-Ready Bundles

### Exporting a Single Workflow (`Export Bundle`)

Click **`Export Bundle`** in the top-right corner of the top bar from any view to open the **Export Agent-Ready Pipeline Bundle** modal:

![Export Bundle modal showing Target Harness presets, frontmatter validation status, generated slash-command file preview, and Copy command Bash/PowerShell menu beside Download (.zip)](./images/export-bundle-modal.png)

1. **Choose a Target Harness**:
   - **PipeSpec** (`Generic`): Standard root-level layout (`WORKFLOW.md`, `agents/`, `skills/<slug>/SKILL.md` + attached skill files, `stations/`, `policies/`, `files/`, `pipeline.json`).
   - **OpenCode**: Native `.opencode/` structure (`.opencode/agents/<slug>.md`, `.opencode/skills/<slug>/SKILL.md` + attached skill files, `.opencode/commands/<workflow-id>.md`, `opencode.json`, `WORKFLOW.md`). After extracting the bundle into the project root, run the workflow in OpenCode with `/<workflow-id>`, for example `/feature-delivery-pipeline Build a login page`. Arguments are passed to the workflow as the request.
   - **Claude Code**: Native `.claude/` structure (`.claude/agents/<slug>.md`, `.claude/skills/<slug>/SKILL.md` + attached skill files, `.claude/commands/<workflow-id>.md`, `.mcp.json`, `WORKFLOW.md`). Run the workflow with `/<workflow-id>`; arguments are passed to it as the request.
   - **GitHub Copilot**: `.github/` structure (`.github/agents/<slug>.agent.md`, `.github/skills/<slug>/SKILL.md` + attached skill files and one workflow-launch skill at `.github/skills/<workflow-id>/SKILL.md`, `.vscode/mcp.json`, `WORKFLOW.md`). Invoke the workflow skill as a Copilot skill; its instructions read the matching exported workflow specification and use your request as the workflow input.
2. **Check the Validation Banner**: Directly under the harness buttons, PipeSpec displays real-time frontmatter compliance (e.g., `✓ 7/7 agents & skills valid for OpenCode`) so you know before downloading whether every exported file satisfies the target harness's schema.
3. **Configure Export Options**:
   - **`Include unused library files`**: Bundles compatible catalog items even if they are not currently placed on the canvas.
   - **`Include pipeline.json`**: Embeds the full PipeSpec graph JSON inside the ZIP so anyone can re-import the exact visual layout later.
   - **`Inline definitions in WORKFLOW.md`**: Embeds agent, skill, station, and policy Markdown inline inside `WORKFLOW.md` for single-file portability.
   - **`Export MCP for both OpenCode & Copilot`**: Emits both `opencode.json` and `.vscode/mcp.json` / `.mcp.json` side-by-side for mixed-tool teams.
4. **Inspect Archive Contents**: Click any file in the left **Archive Contents** tree (complete with byte sizes) to preview its exact generated contents in the right pane before downloading.
5. **Download or Copy CLI Command**:
   - Click **`Download (.zip)`** to download the complete repository-ready archive, including all workflow/station binary files under `files/` and every assigned Skill's attached binary files nested inside its skill folder (preserving original ZIP subfolders).
   - Use the **`Copy command`** dropdown to copy a Bash or PowerShell command that downloads and extracts the published workflow into the current directory with the selected harness (`--workflow <id>` / `-Workflow <id>`). The script prompts before overwriting files. Publish the workflow first; the command uses the server's published version, not unpublished changes or the dialog's export options.

### Running an Exported Bundle in Your Repository

1. Unzip the downloaded bundle into the root of your Git repository (or let an external synchronizer extract `/api/v1/collections/<slug>/bundle?format=zip` automatically).
2. Review the generated files (`WORKFLOW.md`, `.opencode/` or `.claude/` or `.github/`, and MCP config) and commit them if desired.
3. Point your AI harness at `WORKFLOW.md`—for example, tell OpenCode, Claude Code, or GitHub Copilot:
   > *"Execute `WORKFLOW.md` from station 01, respecting all artifact contracts, approval gates, and `.pipespec/runs/` checkpoint rules."*
4. As the agent executes each stage, it writes structured run checkpoints to `.pipespec/runs/<workflow-id>.json`, enabling clean resumption after human approval gates or interruptions.

### Exporting a Workspace (Multi-Workflow Bundle)

From a Workspace's header or Settings tab, click **Export Workspace** to download a unified multi-workflow `.zip`:
- Root `WORKFLOW.md` acts as a master index linking every member workflow.
- When the bundle contains multiple workflows, individual specifications live under `workflows/<workflow-slug>.md`; a single-workflow bundle uses the root `WORKFLOW.md`.
- OpenCode and Claude Code exports include a command file for each workflow in their respective command directories. GitHub Copilot exports include a discoverable skill for each workflow under `.github/skills/<workflow-id>/SKILL.md`. Duplicate workflow IDs receive numeric suffixes (for example, `release-flow-2`); each launcher points to its corresponding specification.
- All Agents, Skills, Stations, Policies, Binary Files, and MCP Servers across member workflows and Workspace-wide attachments are **automatically deduplicated** and merged into a single clean harness layout alongside `pipelines.json`.

### Importing Existing Pipelines, Folders & Configs

Click **`Import`** in the top navigation bar to open the **Import Pipeline, Bundle, or Harness Folder** modal:

![Import modal with Files / .zip / Folder and Paste Markdown / JSON tabs](./images/import-modal.png)

PipeSpec supports two input modes:
- **`Files / .zip / Folder` tab**: Drag and drop files onto the dropzone, click **`Choose .zip / .json / .md`**, or click **`Select Folder`** to ingest an entire local `.opencode/`, `.claude/`, or `.github/` directory straight from disk.
- **`Paste Markdown / JSON` tab**: Paste raw `WORKFLOW.md`, `pipeline.json`, `opencode.json`, `.mcp.json`, or an individual agent/skill Markdown file directly.

PipeSpec automatically detects **7 source formats**:
1. PipeSpec Workspace Backup `.json`
2. PipeSpec Single Workflow `pipeline.json`
3. PipeSpec Compiled `.zip` Bundle
4. Native Harness Repo Folder or `.zip` (`.opencode/`, `.claude/`, `.github/`)
5. Standalone `WORKFLOW.md`
6. Standalone Agent / Skill / Station / Policy `.md` files
7. MCP Config JSON (`opencode.json`, `.vscode/mcp.json`, `.mcp.json`)

Before committing, PipeSpec shows a full preview of detected definitions, target harness, and warnings, and lets you choose how to commit:
- **New Workflow** (loads the imported pipeline onto the canvas as a new workflow)
- **Merge into Library** (adds detected Agents, Skills, Stations, Policies, and MCP Servers into your Library without replacing your active canvas)
- **Restore Workspace Backup** (rehydrates a full saved backup snapshot)

---

## 10. Settings: General, Security, Skills Catalog & API Sync

Click **Settings** in the top navigation bar to personalize your local authoring workspace and configure organization-wide guardrails, remote skill discovery, and external synchronization.

### 10.1 General — Appearance, Default Harness, Canvas Defaults & Local Reset

Open **Settings → General** (selected by default) to customize browser-local preferences stored under `pipespec_user_preferences_v1`:

![Settings General view showing Appearance theme mode, Default Target Harness, Canvas Defaults toggles, and Local Preferences & Tour reset controls](./images/settings-general.png)

- **Appearance**: Choose **`System`** (automatically follows your operating system `prefers-color-scheme` in real time), **`Light`**, or **`Dark`**. Using the quick Sun/Moon toggle in the top bar stays synchronized with this setting.
- **Default Target Harness**: Choose **`OpenCode`** or **`GitHub / Claude`** as the pre-selected harness whenever you create a new blank workflow (from the Editor, Command Palette, Workflows view, or Workspaces view). Existing workflows and cloned workflows retain their own target harness.
- **Canvas Defaults**: Configure the initial state of editor canvas overlays and snapping whenever the Editor opens:
  - **`Snap stations to grid`**: Align stations to the 24px grid when dragging or placing (enabled by default).
  - **`Show minimap`**: Display the collapsible corner overview minimap by default.
  - **`Show artifact dependency links`**: Overlay dashed upstream-to-downstream artifact arcs across stations by default.
  - **`Expand station I/O cards`**: Open every station card's `Inputs & outputs` drawer by default so artifact contracts are immediately visible on the canvas.
- **Local Preferences & Tour**:
  - **`Reset local preferences & tour`**: Uses an inline two-step confirmation to restore appearance, default harness, canvas defaults, sidebar layout, export harness, and onboarding tour status to their defaults on this browser—without touching your current workflow draft or any shared PostgreSQL records.
  - **`Start / Replay editor tour`**: Jumps straight into the Editor and launches the 10-step Interactive Editor Tour.

### 10.2 Security — Advisory Air-Gapped Network Policy

Open **Settings → Security** to manage PipeSpec's browser-local **Air-gapped network policy**:

![Settings Security view showing Air-gapped network policy checkbox, OpenCode permissions preview, and Add allowed destination form](./images/settings-security.png)

- **Deny-by-Default Posture**: Enabled by default with **0 allowed destinations**, meaning exported `WORKFLOW.md` instructions explicitly prohibit all outbound network calls, web search, and browser tools unless listed.
- **Adding Allowed Destinations (up to 50)**:
  - **Host**: Exact lowercase hostname or IPv4 address (no wildcards—e.g., `api.internal.example` or `10.0.1.50`).
  - **Port (optional)**: Exact port `1–65535`. Leave blank to permit any port on that host.
  - **Protocol**: Choose **`HTTPS`**, **`HTTP`**, **`TCP`**, or **`UDP`**.
  - **Exact path** *(HTTP/HTTPS only)*: Exact path starting with `/` (e.g., `/v1/packages`), max 512 characters, with no query parameters, wildcards, or `..` traversal.
  - **Allowed operations**:
    - For `HTTP` / `HTTPS`: Select any combination of `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`.
    - For `TCP`: `CONNECT`.
    - For `UDP`: `SEND`.
- **Disabling the Air-Gapped Policy**: Unchecking **Air-gapped network policy** disables both the **Allowed destinations** controls (`Remove` buttons) and the **Add allowed destination** form while preserving your saved destination list in browser storage. Because allowed destinations are only emitted into `WORKFLOW.md` and `opencode.json` when the policy is enabled, re-enabling the checkbox restores full editing and export immediately.

![Settings Security view when Air-gapped network policy is disabled, preserving saved destinations while disabling edit and add controls](./images/settings-security-disabled.png)

- **Inspecting Synthesized OpenCode Permissions**: Expand **`OpenCode permissions`** to preview the exact `permission` block synthesized into `opencode.json` (`webfetch`, `websearch`, `browser`, and `execute` denied by default; exact `webfetch` URLs allowed for HTTP/HTTPS destinations that include `GET`).
- **Important Security Boundary**: This policy is **advisory** (embedded in `WORKFLOW.md` and `opencode.json`) and stored locally in your browser (`pipespec_shared_network_policy_v1`). Always enforce hard egress rules in your container, firewall, or CI runner as well.

### 10.3 Skills Catalog — Importing Remote `SKILL.md` Collections

Open **Settings → Skills catalog** to connect PipeSpec to external HTTP skill registries:

![Settings Skills catalog view for registering external HTTP skill catalog URLs](./images/settings-skills-catalog.png)

1. Paste an HTTPS catalog base URL (or `http://localhost:3000/api/demo-skill-catalog/` in local development to try the built-in demo catalog) and click **`Add catalog`**.
2. PipeSpec fetches `index.json` and the listed files directly from your browser, without credentials. The catalog must allow CORS; redirects are not supported.
3. Select the skills you want and import them into your shared Library in one click.
   - If a skill with the same ID already exists and belongs to another user, PipeSpec safely skips it and reports the skipped entries so nobody's work is overwritten.
   - `SKILL.md` (or `<name>.md` when `SKILL.md` is absent) becomes the skill entry. Every other listed file is downloaded and attached to that skill, retaining its relative path in exports. For example, `git-release.md` exports as `SKILL.md` beside `references/release-policy.md`.
   - Supporting files appear in the Library **Files** tab and the skill's **Attached Files** section. Reimporting updates the same skill and files; files removed from the catalog remain in the Library but are no longer attached to the imported skill.
   - Imports allow up to 200 skills, 50 supporting files per skill, 200 supporting files overall, 10 MB per supporting file, and 20 MB total. Paths must be portable relative paths without traversal or hidden segments. A missing or invalid supporting file aborts the import rather than saving an incomplete skill.

### 10.4 API & Sync — CLI Downloader, Personal API Keys & External Synchronizers

Open **Settings → API & Sync** to pull Workspaces from the terminal or integrate PipeSpec with CI/CD pipelines, GitOps bots, or a local synchronizer daemon. The page is split into three focused sub-tabs so each workflow stays uncluttered: **`CLI Downloader`**, **`API Keys`**, and **`Sync & REST API`**.

![Settings API & Sync view showing CLI Downloader, API Keys, and Sync & REST API sub-tabs with live sync metadata, curl snippets, and collapsible REST Endpoint Reference](./images/settings-api-sync.png)

#### `CLI Downloader` Sub-Tab (Bash & PowerShell)

Selected by default under **Settings → API & Sync**, switch between **Bash** (`curl -fsSL ... | bash`) and **PowerShell** (`irm ... | iex`) to copy interactive or flag-driven one-liners or download the served `download-workspace.sh` / `download-workspace.ps1` script files directly.

#### `API Keys` Sub-Tab (Signed In)

1. Sign in as admin and open **Settings → API & Sync → API Keys**.
2. Enter a descriptive **Key name** (e.g., `Prod Synchronizer Service`), choose permissions:
   - **`Read only (read:catalog)`**: Read-only access to manifests, changes, workflows, collections, files, and compiled bundles (recommended for pull synchronizers).
   - **`Read & write (write:catalog)`**: Adds permission to create/update/delete your own catalog items via REST (for CI/CD publishers).
3. Choose an **Expiration** (`30 days`, `90 days`, `1 year`, or `No expiry`) and click **`Create key`**.
4. **Copy the `ps_live_...` secret immediately**—PipeSpec displays the plaintext token **once** and stores only its SHA-256 hash in PostgreSQL.
5. Track each key's prefix, scopes, expiration date, and **Last used** timestamp, and click **`Revoke`** anytime to disable a key immediately.

#### `Sync & REST API` Sub-Tab — Live Sync Status, `curl` Templates & Endpoint Reference

Switch to **`Sync & REST API`** to view:
- **Base URL** (e.g., `http://localhost:3000/api/v1`)
- **Current sync revision & ETag** (e.g., `rev 42 · ETag "v1-r42-..."`)
- **Stored catalog items** counts
- **Four interactive copy-ready `curl` tabs**:
  1. **`Poll manifest (ETag)`** — Lightweight `GET /api/v1/sync/manifest` using `If-None-Match` so idle polling returns `304 Not Modified` with zero wasted bandwidth.
  2. **`Incremental changes`** — `GET /api/v1/sync/changes?sinceRevision=<n>` returning only items created, updated, or deleted since your last sync checkpoint.
  3. **`Pull compiled bundle`** — `GET /api/v1/workflows/<WORKFLOW_ID>/bundle?harness=opencode&format=zip` (or `/api/v1/collections/<slug>/bundle?format=zip`) to download a ready-to-extract harness archive.
  4. **`Push agent / skill`** — Authenticated `PUT` examples for automated CI publishers pushing updated Markdown definitions into PipeSpec.
- **Collapsible `REST Endpoint Reference (9 endpoints)`**: Expand on demand to inspect all catalog, sync, bundle, and CLI downloader routes.

For the full OpenAPI-style endpoint reference and a complete Node.js/shell synchronizer loop, see [REST API, Authentication & Synchronizer Protocol](./api-reference.md).

---

## 11. End-to-End Walkthrough & Troubleshooting FAQ

### 5-Minute Walkthrough: From Blank Canvas to Exported Repository

1. **Start a New Workflow**: Open the **Workflow Switcher** above the canvas and click **`New Workflow`** (or press **`Ctrl+K`**), pick **`OpenCode`** as the target harness, give it a name (e.g., *API Endpoint Delivery*), and choose **Blank Canvas**.
2. **Place & Connect Stations**: In the left Library sidebar under **Stations**, click **`+ Place`** on *Requirements Intake*, *Implementation*, and *Verification & QA*. Drag from each station's right output port to the next station's left input port.
3. **Add a Retry Loop & Approval Gate**:
   - Drag an edge from *Verification & QA*'s output port back to *Implementation*'s input port. Click the new edge, set Transition Type to **`Retry Loop`**, set **Max Retries** to `2`, and label it `tests failing`.
   - Click the edge between *Requirements Intake* and *Implementation*, check **Require Human Approval Before Proceeding**, and write a quick review prompt.
4. **Assign Agents & Skills**: Click *Implementation* on the canvas (confirm `Target: Implementation` appears in the Library sidebar), then click **`+ Station`** next to *OpenCode Engineer* and *Unit Test Verification*. Assign *Git & Diff Hygiene* as **`Global`**.
5. **Check Diagnostics & Variables**: Click empty canvas space to open **Workflow Settings**, add a variable `test_cmd` with default `npm test`, and confirm the bottom-left Diagnostics badge reads **`0 issues`**.
6. **Preview & Export**: Switch the right Inspector to **`WORKFLOW.md`** and toggle **`Resolved`** to inspect the compiled specification. Click **`Export Bundle`**, verify `Archive Contents`, and click **`Download OpenCode (.zip)`**. Unzip into your repo root and run it with OpenCode!

### Troubleshooting & Frequently Asked Questions

**Why are some Agents or Skills missing from the left Library sidebar?**
The Editor's Library sidebar automatically filters items to match your active workflow's **Target AI Harness** (`OpenCode` vs. `GitHub / Claude`), indicated by the badge at the top of the sidebar (e.g., `OpenCode · 5 hidden`). To see every item regardless of harness, open the full-page **Library** view and set the Harness dropdown to `All Harnesses`.

**Why can't I edit an Agent or Skill when I click it in the Station Inspector?**
Clicking an attached Agent or Skill inside the **Inspector** opens a **read-only Markdown preview**. Use its edit button or the preview's **Open in Editor Tab** button to open the definition, subject to your edit permissions.

**Why does Diagnostics report a cycle or unbounded retry on my feedback loop?**
Cycles remaining after retry edges are excluded produce a `cycle` error. A retry edge without a positive **Max Retries** value produces an `unbounded-retry` warning. Mark an appropriate back-edge as a **Retry Loop** and set its retry limit.

**Why does a station show `Missing upstream` under Artifact Contracts?**
One of the station's declared `inputs` (from its Markdown frontmatter) does not match any `outputs` declared by upstream stations (or edge handoff labels) along incoming non-retry paths. Either connect an upstream station that produces that artifact, add a matching handoff label, or edit the station's source `.md` frontmatter if the input is no longer required.

**Why can't I publish a workflow or upload a file?**
Anonymous visitors can design, import, and export locally, while writing to the shared PostgreSQL catalog requires signing in as admin (top-right **`Sign-In`** button). Also verify uploaded files are **10 MB or smaller**.

**How do I share a curated multi-workflow setup with teammates?**
Create a **Workspace** containing your workflows and Workspace-wide Agents, Skills, MCP Servers, and Files, then share its `?collection=<slug>` URL—or mint a `read:catalog` API key under **Settings → API & Sync** so teammates' local synchronizer scripts can pull `/api/v1/collections/<slug>/bundle?format=zip` automatically.

---

## Navigation

- Previous: [Capabilities, Compilation & Validation Engine](./capabilities.md)
- Next: [Security Model, Operations & Development Guide](./security-and-operations.md)
- [Documentation Home](./README.md) · [Documentation Plan](./PLAN.md)
