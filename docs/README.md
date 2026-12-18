# PipeSpec Documentation

Welcome to the PipeSpec documentation suite. PipeSpec is a visual authoring studio and compilation engine for declarative AI agentic pipelines (`WORKFLOW.md`, agents, skills, stations, workflow policies, MCP configs, and binary assets) targeting OpenCode, Claude Code, GitHub Copilot, and generic agent runners.

---

## Documentation Map

### Part I — Technical Reference

| Guide | What It Covers |
| --- | --- |
| [Project Structure & Architecture](./project-structure.md) | Repository tree, full-stack architecture diagram, React state layers, Express routers, and native Node.js TypeScript module boundary. |
| [Data Types, Persistence & Database Schema](./data-types-and-schema.md) | All TypeScript domain models, validation limits, all 10 PostgreSQL tables (`src/db/schema.ts`), Drizzle SQL migrations, and `localStorage` draft keys. |
| [REST API, Authentication & Synchronizer Protocol](./api-reference.md) | Complete `/api/v1/*` and binary file API reference, admin sessions + scoped `ps_live_*` API key auth, `ETag` manifest polling, incremental changes, compiled bundle downloads, and Bash/PowerShell CLI download scripts (`--workflow` / `-Workflow`). |
| [Capabilities, Compilation & Validation Engine](./capabilities.md) | Target harness layouts, compiled `WORKFLOW.md` (with Mermaid `flowchart LR` artifact I/O topology) & `.pipespec/runs/` checkpoint protocol, 15 Pipeline Linter rules, Artifact Contracts, Frontmatter validation, Canvas Annotations & Multi-Select Bulk Operations, packaged Skill uploads & binary attachments, MCP conversion, network policies, and ZIP/Markdown import. |

### Part II — Feature Handbook (User Guide)

| Guide | What It Covers |
| --- | --- |
| [PipeSpec Feature Handbook](./handbook.md) | Task-oriented walkthrough of every UI view and workflow: Editor & Canvas (Phase Frames, Sticky Notes, Discard & reload, and Canvas Defaults), Optional Stations, Multi-Select Bulk Station Inspector, Shortcuts & Command Palette, Dedicated Editor Tabs, Inspector & Read-Only Preview, Library, Workflows, Workspaces (3-step wizard & 6-tab editor), Export/Import (with Bash/PowerShell CLI `Copy command`), and Settings (General, Security, Skills Catalog, API & Sync). |

### Part III — Security, Operations & Living Plan

| Guide | What It Covers |
| --- | --- |
| [Security Model, Operations & Development Guide](./security-and-operations.md) | Security boundaries, zero-PII catalog design, environment variables, npm scripts, `tsx --test` test suite, Drizzle migrations, Cloud Run deployment checklist, and on-premise notes. |
| [Documentation Plan](./PLAN.md) | Complete documentation plan and completion checklist. |

---

## Quick Start by Role

- **New to PipeSpec?** Start with the [Feature Handbook](./handbook.md) (Chapters 1–3) to learn the Editor, Stations, Inspector, and Export flow.
- **Authoring Agents, Skills & Workspaces?** Read [Feature Handbook — Managing the Shared Library](./handbook.md#7-managing-the-shared-library), [Organizing Workflows & Workspaces](./handbook.md#8-organizing-workflows--workspaces), and [Capabilities — Frontmatter & Linting](./capabilities.md#3-pipeline-linter-15-diagnostic-rules).
- **Building an External Synchronizer or CI Integration?** Jump directly to [REST API & Synchronizer Protocol](./api-reference.md#external-synchronizer-integration-guide) or [Settings: API & Sync](./handbook.md#104-api--sync--personal-api-keys--external-synchronizers).
- **Contributing Code or Deploying PipeSpec?** Read [Project Structure & Architecture](./project-structure.md) and [Security Model, Operations & Development Guide](./security-and-operations.md).
