---
name: zeltra
description: Create live project plans, report verified task progress, present workspace views, and draw, review, or version-control architecture diagrams on a local Zeltra whiteboard via MCP (zeltra-mcp). Use when asked to visualize a system, propose visual diffs, respond to Circle-to-Edit prompts, move live agent cursors, export diagrams (.zeltra.json, SVG, Mermaid, Excalidraw), or snapshot architecture to Git.
---

# Zeltra Skill

Collaborate with the user on a local Zeltra whiteboard backed by `zeltra-mcp@0.5.2` (`http://127.0.0.1:4477`, bridge protocol v5, 22 MCP tools, 3 resources, 3 prompts, 590,479 bundled offline icons across 296 collections).

## Setup

Requires **Node.js 20+**. No API keys required.

1. Start the local UI and loopback bridge:
   ```bash
   npx -y zeltra-mcp@0.5.2 --serve
   ```
2. Register the MCP server (Claude Desktop, Cursor, Windsurf, Gemini CLI, Codex, Antigravity):
   ```json
   {
     "mcpServers": {
       "zeltra": {
         "command": "npx",
         "args": ["-y", "zeltra-mcp@latest"]
       }
     }
   }
   ```
   *(On Windows, use `"command": "npx.cmd"` if your MCP host does not resolve `npx`.)*
   Or via Claude Code CLI:
   ```bash
   claude mcp add zeltra -- npx -y zeltra-mcp@latest
   ```

## MCP Tools (22)

| Tool | Purpose |
| :--- | :--- |
| `get_board` | Read the full `.zeltra.json` document (`nodes`, `edges`, `agents`, `spatialPrompts`, `history`). |
| `get_circled_context` | Retrieve pending Circle-to-Edit lasso prompts and enclosed target node IDs. |
| `propose_diagram_diff` | Propose adding, editing, or deleting nodes/edges (including `editEdges`/`deleteEdgeIds`) as visual diffs (`+ ADDED`, `~ MODIFIED`, `− REMOVED`) with a clear `reason` and optional `diffGroupId`. |
| `move_agent_cursor` | Create, style, move, or dismiss a live cursor (`agentId`, `x`, `y`, optional `role`, hex `color`, `label`, `active:false`). |
| `resolve_diff` | Status check only — human review is required in the browser UI (returns HTTP `403` for agents). |
| `export_board` | Export the current board as `.zeltra.json` or SVG (`theme`, `showDiff`). |
| `search_components` | Search 590,479 native compressed components by name, category, or pack. |
| `resolve_components` | Resolve names/aliases to stable `pack:name` IDs; handle ambiguous matches. |
| `get_component` | Read a portable component snapshot, style, ports, and provenance. |
| `list_component_packs` | List included compressed collections and local custom packs. |
| `propose_diagram` | Propose a complete graph or starter template for human review. |
| `propose_typed_diagram` | Propose editable `sequence`, `erd`, `uml`, `bpmn`-inspired, or `c4` views. |
| `refine_diagram` | Preview or propose quality and layout refinements. |
| `auto_layout` | Preview or propose layered layout changes (`polish:true` optional). |
| `validate_diagram` | Inspect overlaps, overflow, invalid geometry, unsafe vectors, and dangling edges. |
| `suggest_components` | Suggest matching installed components or contextual additions for a `nodeId` without guessing unknown brands. |
| `search_templates` | Find editable starter diagrams. |
| `propose_project_plan` | Propose phases and tasks with dependencies and acceptance criteria. |
| `get_project_plan` | Read plan progress, dependencies, evidence, and task versions. |
| `update_task_status` | Record task status (`todo`/`in_progress`/`blocked`/`done`) on an accepted plan with evidence. |
| `export_project_plan` | Export the checklist as Markdown or JSON. |
| `show_workspace` | Return `http://127.0.0.1:4477/` and focus an open window or launch a Chromium/Chrome/Edge `--app` window (`openBrowser:true`, optional `forceNewWindow:true`). |

## Resources & Prompts

- **Resources (3):** `zeltra://board/current` (`application/json`), `zeltra://board/svg` (`image/svg+xml`, dark theme), `zeltra://plans/current` (`text/markdown`, full phase/task checklists).
- **Prompts (3):** `explain-repo` (`focus`), `architecture-review` (`area`), `security-audit` (`scope`).

## Core Workflows

### 1. Read Before Drawing
Always call `get_board` first so new nodes do not overlap existing elements and IDs remain unique.

### 2. Diagrams (`propose_diagram`)
Prefer `propose_diagram` over manually placing shapes.

- Resolve brands/icons first with `resolve_components` (e.g., MongoDB, Redis, Claude Code, Kubernetes, FastAPI). If ambiguous, use `search_components` or ask the user instead of guessing.
- Pass `title`, `subtitle`, `kicker`, and nodes with short `title`, informative `body`, semantic `role` (`human`, `platform`, `assistant`, `tool`, `service`, `database`, `output`, `deliverable`, `note`, `heading`, `badge`), optional `eyebrow`, and resolved `component` ID.
- Use `design: "professional"`, `theme: "light"` for editorial deliverables and omit manual coordinates so automatic layout runs. Use `design: "sketch"` only when asked for hand-drawn style.
- Use concise connector labels; mark conditional or review paths with `optional: true` or `role: "feedback"`. Avoid tiny boxes and arbitrary neon colors.
- Check the returned `quality` summary and call `validate_diagram` afterward to catch overflow, overlaps, small text, and routing fallbacks. `auto_layout` is a non-mutating preview until called with `apply: true` (which still requires review); `polish: true` previews or proposes upgrades to older committed nodes.
- Export clean vectors with `export_board({ format: "svg", theme: "light", showDiff: false })`.
- Do not fabricate unsupported SVG or download assets through agent tools. All compatible collections are bundled (`bundled: true`); use `list_component_packs`, `search_components`, and `resolve_components` directly, preserve provenance, and respect artwork licenses.

### 3. Typed Diagrams (`propose_typed_diagram`)
Use `propose_typed_diagram` with `diagramType` (`sequence`, `erd`, `uml`, `bpmn`, or `c4`), a unique `diagramId`, `title`, and the relevant structured fields. See [typed fixtures](https://github.com/Aztech-1729/zeltra/blob/main/packages/components/typed-fixtures.js) for working examples.

- Supported visual subsets: `sequence` (participants, ordered messages, lifelines), `erd` (fields, labeled cardinalities), `uml` (fields/methods, labeled relations), `bpmn`-inspired (lanes, start/end/task/gateway, flows), and `c4` (labeled types, technology).
- `refine_diagram` previews quality and layout changes; `apply: true` submits a proposal. Fixed plan and specialized geometry are excluded from generic `auto_layout`.

### 4. Circle-to-Edit Prompts
1. Call `get_circled_context`.
2. Limit edits to the enclosed `targetIds` and the user's `instruction`.
3. Move your named cursor near the target region with `move_agent_cursor`.
4. Submit changes via `propose_diagram_diff` with a concise `reason`.

### 5. Connector Edits & Contextual Suggestions
- Use `editEdges: [{ id, updates }]` for label, routing, port, arrowhead, or style edits, and `deleteEdgeIds` for deletions. Rewire by proposing a delete plus an add.
- `suggest_components` accepts a board `nodeId` for deterministic local heuristics (suggestions, not requirements).
- Asset installation stays in the local UI/CLI, never as an MCP mutation.

### 6. Project Plans & Canvas Workspace
Everything in Zeltra (diagrams, project plans, task status, evidence, diffs, cursors, replay) lives on one canvas at `http://127.0.0.1:4477/` with multi-window sync (`sync_request`, `#conflict-bar`, `no-store` caching). There is no separate HTML checklist page.

1. Call `propose_project_plan`. Reuse an existing plan ID rather than creating duplicates.
2. Call `show_workspace({ planId, view: "plan", openBrowser: true })` once to focus an open window or launch a `--app` window at `http://127.0.0.1:4477/?planId=...` (pass `forceNewWindow: true` only when a second window is requested). Leave `openBrowser: false` on subsequent updates.
3. Wait for human acceptance of the initial plan in the UI.
4. Once accepted, call `get_project_plan` before each update to read current task versions, then call `update_task_status` with real verification evidence.
   - Prerequisites must be complete before marking downstream work done.
   - `done` and `blocked` require evidence. Never invent evidence.
   - Stale task versions are rejected.

### 7. Layout & Safety Constraints
- Keep node labels short (2–3 lines max) and leave at least 80–100px horizontal gap between connected nodes.
- Supported `kind` values: `rectangle`, `diamond`, `ellipse`, `cylinder`, `sticky`, `text`, `frame`, `freehand`, `image`.
- Supported edge `routing` values: `straight`, `curved`, `elbow`.
- Never use `data:image/svg+xml` or `javascript:` URLs for `image` nodes; only safe raster formats (`png`, `jpeg`, `jpg`, `gif`, `webp`) or clean relative paths.

### 8. Respect Human Review
- Never attempt to bypass or auto-approve pending diffs through MCP.
- Direct the user to review proposals in `http://127.0.0.1:4477` via **Accept All / Reject All**, individual review cards, or their own **Auto** toggle in the review bar.

## Local CLI Commands

Run from the local terminal when requested:
- `npx -y zeltra-mcp@0.5.2 --doctor [--json]` — read-only environment and bridge diagnostics
- `npx -y zeltra-mcp@0.5.2 --export <out.svg|out.mmd|out.excalidraw|out.json> [--theme dark|light] [--input <board.json>] [--show-diff]` — export board artifacts
- `npx -y zeltra-mcp@0.5.2 --git save` — write `.zeltra/board.zeltra.json`
- `npx -y zeltra-mcp@0.5.2 --git commit "Update architecture"` — snapshot and commit only the board file
- `npx -y zeltra-mcp@0.5.2 --git branches` / `--git branch <name>` — manage diagram branches
- `npx -y zeltra-mcp@0.5.2 --git read` — print the checked-out snapshot
- `npx -y zeltra-mcp@0.5.2 --git architecture > architecture.zeltra.json` — generate a starter map from tracked files and relative JS/TS imports
- `npx -y zeltra-mcp@0.5.2 --git sync-architecture` — propose an incremental repo-map update (opt-in local CLI; maps tracked path groups and relative JS/TS imports, not full static analysis)
- `npx -y zeltra-mcp@0.5.2 --git watch-architecture 10` — poll every 10 seconds until interrupted

## Interchange, Benchmarks & Links
- Browser UI supports import/export for Mermaid (`.mmd`, `.mermaid`, including `sequenceDiagram`), Excalidraw v2 (`.excalidraw`), `.zeltra.json`, SVG (with embedded scene), 2× PNG, and WebM replay.
- Benchmarks: `npm run bench:workspace` (see [benchmark protocol](https://github.com/Aztech-1729/zeltra/blob/main/benchmarks/README.md)).
- [Repository](https://github.com/Aztech-1729/zeltra) · [npm](https://www.npmjs.com/package/zeltra-mcp) · [Releases](https://github.com/Aztech-1729/zeltra/releases) · License: MIT
