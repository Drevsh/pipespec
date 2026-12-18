# PipeSpec Documentation Plan

This living plan tracks the creation of comprehensive technical documentation and a user-facing feature handbook under `/docs`. Each item is marked `[x]` as soon as its corresponding document is completed, and any additional topics discovered while inspecting the codebase are appended here before being written.

---

## Part I — Technical Reference

- [x] **1. Project Structure & Architecture** (`/docs/project-structure.md`)
  - Complete repository tree (root config, Drizzle migrations, Express server, React SPA layers)
  - End-to-end system architecture (Browser SPA, Express API, PostgreSQL / Cloud SQL, admin sessions, external synchronizers)
  - Frontend state management (`AuthContext`, `WorkspaceContext`, `uiReducer`, `historyReducer`, persistence & cloud sync hooks)
  - Server entry point, middleware pipeline, and native Node.js TypeScript module boundary (`.ts` extension invariant)

- [x] **2. Data Types, Persistence & Database Schema** (`/docs/data-types-and-schema.md`)
  - Core TypeScript domain types (`src/types/pipeline.ts`, `src/utils/workspaceStore.ts`)
  - Wire-format normalization, canonical hashing (`content_hash`), and volumetric limits (`FIRESTORE_LIMITS`)
  - PostgreSQL relational schema (`src/db/schema.ts` — all 10 tables, foreign keys, JSONB payloads, and `sync_events` revision log)
  - SQL migration history (`drizzle/` and `src/db/migrations/`)
  - Browser-local persistence (`localStorage` keys, schema migrations v0 → v2, draft vs. published state)

- [x] **3. REST API, Authentication & Synchronizer Protocol** (`/docs/api-reference.md`)
  - Authentication & authorization model (expiring admin sessions, scoped `ps_live_*` SHA-256 API keys, public read vs. owner/creator write semantics)
  - Full `/api/v1/*` reference: Catalog, Sync Manifest (`ETag`/`304`), Incremental Changes, Definitions (CRUD, batch upload, catalog skill import), MCP Servers, Workflows & compiled bundles, Workspaces / Collections & multi-workflow bundles, Skill Catalogs, Binary Files (multipart upload & sandboxed downloads), and API Key management
  - Dev-only `/api/demo-skill-catalog` mock server
  - Recommended external synchronizer service polling, ETag caching, and incremental delta-sync pattern

- [x] **4. Capabilities, Compilation & Validation Engine** (`/docs/capabilities.md`)
  - Target AI harness presets & adapters (`opencode`, `github-copilot`, `claude-code`, `generic`) and exported repository layouts
  - Markdown & YAML frontmatter validation (OpenCode vs. GitHub Copilot / Claude Code rules, station upload review)
  - Pipeline Linter (all 15 diagnostic rules including `missing-skill-file`, severities, and navigation targets)
  - Artifact Contract analysis (`inputs` / `outputs` matching across upstream/downstream stations)
  - Execution orchestration spec: topological stage sorting, Mermaid `flowchart LR` topology diagram with station `In:`/`Out:` artifact annotations, branching conditions (`default`, `on-pass`, `on-fail`, `retry`), approval gates, bounded retries, optional stations, and `.pipespec/runs/<workflow-id>.json` recovery checkpoints
  - Workflow variables (`{{var}}`), workflow policies (including mandatory policies), advisory air-gapped network policies, MCP server format conversion, canvas annotations (phase frames & sticky notes), multi-select bulk station utilities, and ZIP/JSON/Markdown bundle importer

---

## Part II — Feature Handbook (User Guide)

- [x] **5. PipeSpec Feature Handbook** (`/docs/handbook.md`)
  - **Getting Started**: Anonymous exploration vs. signed-in collaboration, drafts vs. publishing, and the 10-step Interactive Editor Tour
  - **Visual Pipeline Editor**: Canvas navigation (pan, zoom, snap, minimap, artifact links, auto-layout), stations, optional stations, canvas annotations (Phase Frames & Sticky Notes), multi-select Bulk Station Inspector (align, distribute, duplicate, delete, batch assign), drag-and-drop resource assignment, connecting edges/gates/retries, resizing, context menu, undo/redo, discard changes & reload workflow, keyboard shortcuts, `Ctrl+K` Command Palette, and live Diagnostics
  - **Inspector & Live Preview**: Station Inspector, Bulk Station Inspector (`Stations` tab), read-only previews for station/agent/skill definitions, editor-tab actions, Edge Inspector, Workflow Settings, and live `WORKFLOW.md` preview with Mermaid topology & variable substitution
  - **Library Management & Dedicated Editor Tabs**: Creating, editing in full-page Station/Agent/Skill/Policy editor tabs (`Source` / `Split` / `Preview`), filtering, and bulk-uploading Stations, AI Agents, Skills (including packaged `.zip` / `.md + binaries` uploads and Skill editor tab drag-and-drop attachments), Policies (including mandatory policies), MCP Servers, and Binary Files (up to 10 MB; workflow assignment via Editor/Workspaces)
  - **Workflows & Workspaces**: Managing saved workflows, building Workspaces via the 3-step creation wizard, editing Workspaces in the 6-tab editor (`Workflows`, `Agents`, `MCP servers`, `Files`, `Skills`, `Settings`), global vs. workflow-scoped resources, and `?collection=<slug>` shareable links
  - **Importing & Exporting**: Single-workflow vs. multi-workflow/workspace ZIP & `WORKFLOW.md` export across harness presets (including skill-attached files nested inside skill folders and one-click Bash/PowerShell CLI `Copy command` via `--workflow` / `-Workflow`), and importing existing bundles or Markdown specs
  - **Settings**: General (Appearance theme mode, Default Target Harness, Canvas Defaults, Reset local preferences & tour), Security (advisory air-gapped network policy with disabled destination controls when policy is off), HTTP Skills Catalogs, and API & Sync key management

---

## Part III — Security, Operations & Index

- [x] **6. Security Model, Operations & Development Guide** (`/docs/security-and-operations.md`)
  - Security architecture (zero-PII public catalog, local admin identity, hashed scoped API keys, ownership checks, sandboxed binary downloads, advisory vs. enforced boundaries, retired Firestore history)
  - Local development workflow, environment variables (`.env.example`), automated testing (`tsx --test`), linting, and production builds
  - Database migrations, Cloud Run + Cloud SQL deployment (including native Node.js TypeScript constraints), and on-premise self-hosting notes

- [x] **7. Documentation Index** (`/docs/README.md`)
  - Top-level entry point linking every technical guide and handbook chapter with role-based quick navigation
