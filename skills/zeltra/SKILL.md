---
name: zeltra
description: Create live project checklists, report verified task progress, present workspace views, draw, review, and version-control architecture diagrams on a live local Zeltra whiteboard via MCP (zeltra-mcp). Use when the user asks to visualize a system, propose visual PR-style diagram diffs, respond to Circle-to-Edit spatial prompts, move live AI agent cursors, export diagrams (.zeltra.json, SVG, Mermaid, Excalidraw), or commit architecture snapshots to Git.
---

# Zeltra v0.5.0 — Live Multi-Agent Whiteboard Skill

Use this skill to collaborate with the user on **Zeltra v0.5.0**, an open-source (MIT), zero-dependency, offline-first whiteboard backed by the local `zeltra-mcp@0.5.0` server (`http://127.0.0.1:4477`, **bridge protocol v5**, **22 MCP tools**, **590,479 offline icons / 296 collections** compressed from `850.3 MB → 94.2 MB`).

## Setup (No API Keys Required)

Requires **Node.js 20+**.

1. Start the local whiteboard UI & loopback bridge:
   ```bash
   npx -y zeltra-mcp@0.5.0 --serve
   ```
2. Register the MCP server in Claude Code, Codex, Cursor, Windsurf, or Gemini CLI:
   ```json
   {
     "mcpServers": {
       "zeltra": {
         "command": "npx",
         "args": ["-y", "zeltra-mcp@0.5.0"]
       }
     }
   }
   ```
   Or via Claude Code CLI:
   ```bash
   claude mcp add zeltra -- npx -y zeltra-mcp@0.5.0
   ```

## Available MCP Tools (22 Tools)

| Tool | Purpose |
| :--- | :--- |
| `get_board` | Read the full `.zeltra.json` document (`nodes`, `edges`, `agents`, `spatialPrompts`, `history`). |
| `get_circled_context` | Retrieve pending **Circle-to-Edit** lasso prompts and the exact enclosed target nodes. |
| `propose_diagram_diff` | Propose adding, editing, or deleting nodes/edges (including `editEdges`/`deleteEdgeIds`) as visual diffs (green `+ ADDED`, amber `~ MODIFIED`, red `− REMOVED`) with a clear `reason` and optional `diffGroupId`. |
| `move_agent_cursor` | Stream smooth 60fps named cursor movement (`agt_planner`, `agt_arch`, `agt_reviewer`) over the local WebSocket bridge (with `liveCursors` replay). |
| `resolve_diff` | Status check only — **human review is required in the browser UI** (returns HTTP `403` for agents). |
| `export_board` | Export the current board as `.zeltra.json` or SVG vector markup (`theme`, `showDiff`). |
| `search_components` | Search 590,479 native compressed components by name, category, or pack. |
| `resolve_components` | Resolve names/aliases to stable component IDs; handle ambiguous matches. |
| `get_component` | Read a portable component snapshot, style, ports and provenance. |
| `list_component_packs` | Discover included compressed collections and custom local packs. |
| `propose_diagram` | Propose a complete editorial/branded graph or starter template for human review. |
| `auto_layout` | Preview or propose layered layout changes (`polish:true` optional). |
| `validate_diagram` | Inspect overlaps, overflow, invalid geometry, unsafe vectors and dangling edges. |
| `suggest_components` | Suggest matching installed components or contextual additions for a `nodeId` without guessing unknown brands. |
| `search_templates` | Find editable starter diagrams. |
| `propose_project_plan` | Propose native phases and tasks with dependencies and acceptance criteria. |
| `get_project_plan` | Read plan progress, dependencies, evidence and task versions. |
| `update_task_status` | Record agent-reported task status (`todo`/`in_progress`/`blocked`/`done`) on an accepted plan. |
| `export_project_plan` | Export the checklist as Markdown or JSON. |
| `show_workspace` | Return the live canvas URL (`http://127.0.0.1:4477/`) and focus an open window or launch a floating Chromium/Chrome/Edge `--app` window (`openBrowser:true`, optional `forceNewWindow:true`). |
| `propose_typed_diagram` | Propose editable `sequence` (single-numbered), `erd`, `uml`, `bpmn`-inspired, or `c4` views. |
| `refine_diagram` | Preview or propose visual quality refinement. |

## Core Workflows

### 1. Read Before Drawing
Always call `get_board` first so new nodes do not overlap existing elements and IDs remain unique.

### Semantic architecture diagrams
Use `resolve_components` with names like MongoDB, Redis, Claude Code, Kubernetes, or FastAPI. If ambiguous, use `search_components` or ask the user instead of guessing. Submit a full graph via `propose_diagram` with unique node IDs, `component` set to a resolved ID/name, labeled edges and a meaningful reason. Use `search_templates` for editable starters. Call `validate_diagram` afterward; layout previews are nonmutating until `auto_layout` receives `apply: true`, which still requires human review. Do not manufacture unsupported SVG or download assets through agent tools. The published package contains all compatible native collections in a compressed offline archive. Only minimal development checkouts may need the legacy pack installer. Users must comply with artwork licenses.

### 2. Respond to Circle-to-Edit Prompts
1. Call `get_circled_context`.
2. Focus edits strictly on the enclosed `targetIds` and the user's `instruction`.
3. Move your named cursor near the target region with `move_agent_cursor`.
4. Submit changes via `propose_diagram_diff` with a concise `reason`.

### 3. Clean Layout Guidelines
- Keep node labels short (2–3 lines max) and leave at least **80–100px** horizontal gap between connected nodes so edge labels breathe cleanly.
- Supported `kind` values: `rectangle`, `diamond`, `ellipse`, `cylinder`, `sticky`, `text`, `frame`, `freehand`, `image`.
- Supported edge `routing` values: `straight`, `curved`, `elbow`.
- Never use `data:image/svg+xml` or `javascript:` URLs for `image` nodes; only safe raster formats (`png`, `jpeg`, `jpg`, `gif`, `webp`) or clean relative paths.

### 4. Respect Human Review
- Never attempt to bypass or auto-approve pending diffs through MCP.
- Tell the user to review the proposed changes in `http://127.0.0.1:4477` using **Accept All / Reject All**, individual review cards, or their own **Auto** toggle in the PR Review bar when they prefer direct drawing without green preview halos.

### 5. Git-Native Diagram Commands (Local Terminal)
When the user asks to version-control or map a local repository:
- `npx -y zeltra-mcp --git save` — save `.zeltra/board.zeltra.json`
- `npx -y zeltra-mcp --git commit "Update architecture"` — snapshot and commit only the board file
- `npx -y zeltra-mcp --git branches` / `--git branch <name>` — manage diagram branches
- `npx -y zeltra-mcp --git architecture > architecture.zeltra.json` — generate a starter architecture map from tracked local files and relative imports
- `npx -y zeltra-mcp --git read` — print the checked-out snapshot for manual import

## Interchange & Links
- Import/export **Mermaid** (`.mmd`, `.mermaid`), **Excalidraw v2** (`.excalidraw`), lossless **`.zeltra.json`**, **SVG**, **2× PNG**, and **WebM** replay video directly in the browser UI.
- **Repository:** https://github.com/Aztech-1729/zeltra
- **npm:** https://www.npmjs.com/package/zeltra-mcp
- **GitHub Releases:** https://github.com/Aztech-1729/zeltra/releases (`zeltra-local-0.5.0.vsix`)
- **Tests:** `73/73` unit & integration tests passing (`npm test`)
- **License:** MIT

### Connector review and contextual suggestions
Use `suggest_components` with `nodeId` to inspect optional architecture suggestions; they are deterministic local heuristics, not requirements. Submit connector label, routing, port, arrowhead, or style changes in `editEdges: [{id,updates}]`, or submit deletion in `deleteEdgeIds`; rewire with a delete and add proposal. Never bypass pending review. User-approved asset installation is in the local UI/CLI, not an MCP mutation.

### Professional diagram generation — required for complete diagrams
Always prefer `propose_diagram` over manually placing shapes. Provide `title`, `subtitle`, `kicker`, and nodes with short `title`, informative `body`, semantic `role`, and optional `eyebrow` and `component` (resolved ID). Use `design:"professional"`, `theme:"light"` for editorial deliverables, and automatic layout; omit coordinates. Use roles human/platform/assistant/tool/service/database/output/deliverable/note/heading/badge to establish hierarchy. A deliverable can form a lower row; notes should contain relevant caveats. Use brief connector labels, dashed `optional:true` or `role:"feedback"` edges for conditional/review paths. Avoid hand-drawn text, arbitrary neon colors and tiny boxes. Inspect `quality` returned by the compiler and call `validate_diagram` to check overflow, overlaps, small text, and routing fallback. Fix issues before presenting. `auto_layout` with `polish:true` previews or proposes upgrades to old committed nodes. Export with `export_board({format:"svg",theme:"light",showDiff:false})` for clean, editable-vector presentation; review remains in the board UI. Sketch mode is explicit opt-in, `design:"sketch"`. This is deterministic multi-pass layout and QA, not a claim of actual external AI agents.

### Native artwork
All eligible and compatible indexed collections are installed with the package. Use `list_component_packs`, `search_components` and `resolve_components` directly; do not ask the human to install a pack if its `bundled` flag is true. Use stable IDs, preserve provenance, and do not use restricted/unsupported assets.


## Live canvas-only workflow (Floating Browser Window)

Everything in Zeltra v0.5.0 — diagrams, project plans, task statuses, evidence, visual diffs, 60fps smooth AI cursors (with `liveCursors` replay), multi-window sync (`sync_request`, `#conflict-bar` with **Save Draft / Push Draft / Load Live Board**, `no-store` caching), dark-mode obsidian cylinders, SVG `<clipPath>` rounded cards, and replay — lives **directly on one infinite canvas** at `http://127.0.0.1:4477/`. No separate HTML checklist page exists.

Ask an agent: **"Create a complete project plan in Zeltra, open the live canvas window on my screen, and mark each task done only after verifying its acceptance criteria."**

Call `propose_project_plan`, then `show_workspace({ planId, view: "plan", openBrowser: true })` to focus an open canvas window or pop open a sleek floating **Chromium / Chrome / Edge `--app` window** straight onto the user's screen pointed at `http://127.0.0.1:4477/?planId=...` (pass `forceNewWindow: true` only when a second window is explicitly requested). Subsequent status refreshes leave `openBrowser: false`.

Review the proposed plan on the editable canvas. Once committed, call `get_project_plan` to read current task versions and `update_task_status` with real verification evidence. Prerequisites must be complete, `done`/`blocked` require evidence, and stale versions are rejected. Click **Plans** on the left Studio rail anytime to zoom straight to your plan cards on the canvas.

### Specialized diagram compiler

`propose_typed_diagram` accepts `diagramType` (sequence, erd, uml, bpmn or c4), a unique `diagramId`, title, and the relevant structured fields. See [benchmark fixtures](https://github.com/Aztech-1729/zeltra/blob/main/packages/components/typed-fixtures.js) for working examples. Sequence diagrams support participants, ordered messages and lifelines; ERD supports fields and labeled cardinalities; UML supports class fields/methods and labeled relations; BPMN-inspired views support lanes, start/end/task/gateway and flows; C4 supports labeled element types and technology. These are editable visual subsets, not full formal notations or BPMN execution. `refine_diagram` previews quality and layout changes; `apply:true` makes a proposal. Fixed plan and specialized geometry is excluded from generic auto-layout.

### Live repository architecture

From the intended local Git worktree, run `zeltra-mcp --git sync-architecture` to propose an incremental update to its architecture map; `zeltra-mcp --git watch-architecture 10` repeats the check every 10 seconds until interrupted. Only tracked path groups and inferred relative JS/TS imports are mapped; this is not an exhaustive language-aware dependency analyzer. Stable repository-scoped IDs preserve unrelated board content, and changes require review. This is opt-in local CLI functionality, not an MCP filesystem crawler.

### Benchmarks

Run `npm run bench:workspace` for reproducible native diagram fixtures, SVG/JSON exports and large-board viewport-selection timings. See [benchmark protocol](https://github.com/Aztech-1729/zeltra/blob/main/benchmarks/README.md) for external comparisons. External product scores are not supplied or inferred from Zeltra's tests.

Never invent evidence. Read the latest plan version before each status update. Wait for human acceptance of the initial plan. Do not mark downstream work complete merely because its prerequisite passed. Use the existing plan ID instead of repeatedly creating duplicate plans. For a screen/tab request, use show_workspace once with openBrowser true; subsequent refreshes must leave it false.
