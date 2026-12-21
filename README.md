<p align="center">
  <img src="packages/web/assets/logo.png" alt="Zeltra Logo" width="112" />
</p>

<h1 align="center">Zeltra</h1>

<p align="center">
  <strong>Open-source Git + Live Multi-Agent Whiteboard built from scratch for humans and AI agents.</strong><br/>
  Zero <code>.excalidraw</code> baggage. Zero API keys. Zero third-party executable rendering imports. One lean <code>.zeltra.json</code> format.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/zeltra-mcp"><img src="https://img.shields.io/npm/v/zeltra-mcp?color=cb3837&label=npm&logo=npm" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/zeltra-mcp"><img src="https://img.shields.io/npm/dt/zeltra-mcp?color=06b6d4&label=downloads" alt="npm downloads" /></a>
  <a href="https://github.com/Aztech-1729/zeltra/actions/workflows/ci.yml"><img src="https://github.com/Aztech-1729/zeltra/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
  <a href="https://github.com/Aztech-1729/zeltra/releases/latest"><img src="https://img.shields.io/github/v/release/Aztech-1729/zeltra?color=6366f1" alt="GitHub release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/dependencies-0-10b981.svg" alt="Zero dependencies" />
</p>

<p align="center"><strong>Works seamlessly with your favorite AI agents &amp; IDEs</strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/Claude_Code-D97757?style=for-the-badge&logo=anthropic&logoColor=white" alt="Claude Code" />
  <img src="https://img.shields.io/badge/ChatGPT_%2F_Codex-000000?style=for-the-badge&logo=openai&logoColor=white" alt="OpenAI Codex" />
  <img src="https://img.shields.io/badge/Gemini_CLI-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Google Gemini CLI" />
  <img src="https://img.shields.io/badge/Cursor-111827?style=for-the-badge&logo=cursor&logoColor=white" alt="Cursor" />
  <img src="https://img.shields.io/badge/Windsurf-0EA5E9?style=for-the-badge&logo=codeium&logoColor=white" alt="Windsurf" />
  <img src="https://img.shields.io/badge/Ollama_Local-1F2937?style=for-the-badge&logo=ollama&logoColor=white" alt="Ollama" />
  <img src="https://img.shields.io/badge/MCP_Protocol-6366F1?style=for-the-badge&logo=modelcontextprotocol&logoColor=white" alt="Model Context Protocol" />
</p>

---

## Why Zeltra?

Existing AI whiteboard tools split into two broken halves:
- **Static MCP diagram tools** dump dead JSON onto a canvas — no live presence, no review diffs, no replay.
- **Screen-overlay agents** draw temporary pixels that vanish — they can't be edited, versioned, or exported cleanly.

**Zeltra unifies both** in one zero-dependency, MIT-licensed architecture:

---

### 1. Live Multi-Agent Cursors & Choreographies
Watch named AI cursors (**Planner**, **Architect**, **Reviewer**) glide smoothly at 60fps via `requestAnimationFrame` lerp interpolation with glowing tapered fading motion trails, pulse rings, and live name badges — crisp at any zoom (`12%–400%`) and synced across every open browser window with `liveCursors` replay (`30s` TTL, cap `64`).

<p align="center">
  <img src="docs/images/demo-live-agents-v041.gif" alt="Zeltra Live Multi-Agent Choreography Animation" width="100%" />
</p>

### 2. Visual Diff Mode ("PRs for Diagrams")
AI agents propose edits without silently overwriting your board. Additions glow **green** (`+ ADDED`), edits glow **amber** (`~ MODIFIED`), removals show **red strikethrough** (`− REMOVED`), and you click **Accept All / Reject All** or review each change individually.

<p align="center">
  <img src="docs/images/demo-visual-diff-v041.gif" alt="Zeltra Visual Diff Review Animation" width="100%" />
</p>

### 3. Circle-to-Edit & Time-Travel Flight Recorder
Loop around any component with the red **Circle-to-Edit (`C`)** lasso, attach an instruction, and watch the agent update just that region while recording every step & reasoning note into an append-only replay timeline — exportable to **WebM video**, **2× PNG**, **SVG vector**, or **`.zeltra.json`**.

<p align="center">
  <img src="docs/images/demo-circle-replay-v041.gif" alt="Zeltra Circle-to-Edit and Time-Travel Replay Animation" width="100%" />
</p>

### 4. Full Offline Whiteboard Editor (`v0.5.0`)
Right-click **context menu** (Cut, Copy, Paste, Copy PNG, Duplicate, Layer Order, Group/Ungroup, Lock/Unlock, Distribute H/V, Delete), **interactive Live Minimap** (with live AI cursor dots & click/drag pan), **Smart Magnetic Alignment Guides**, **Keynote Presentation Mode (`Shift+P`)**, **live `0.25x–10x` replay speed slider + `Auto-Cam`**, **image paste & drag-drop**, **15 drawing tools**, floating **Properties Inspector**, **8-handle resize**, **Undo/Redo**, **Snap-to-Grid**, **Command Palette (`Ctrl+K`)**, **Keyboard Shortcuts (`?`)**, **lossless embedded-scene SVG (`<desc id="zeltra-scene">`)**, **Mermaid `sequenceDiagram` + flowchart round-trip**, **`zeltra-mcp --doctor` & `--export`**, and **native MCP `resources` & `prompts`** — all offline with zero external CDNs.

---

## Quick Start (Zero Clone)

Requires **Node.js >= 20** — zero dependencies, zero API keys.

```bash
npx -y zeltra-mcp@0.5.0 --serve
```

Open **`http://127.0.0.1:4477`** in your browser. (Also available on GitHub Packages as `@aztech-1729/zeltra-mcp@0.5.0` and VS Code extension `zeltra-local-0.5.0.vsix` on [GitHub Releases](https://github.com/Aztech-1729/zeltra/releases/latest).)

### Run From Source

```bash
git clone https://github.com/Aztech-1729/zeltra.git
cd zeltra
npm start        # Live app + WebSocket bridge (http://127.0.0.1:4477)
npm run demo     # Stream a live external AI agent diff over WebSocket
npm test         # Run schema & engine unit tests
```

---

## Connect Any AI Agent via MCP

Published on npm as **[`zeltra-mcp`](https://www.npmjs.com/package/zeltra-mcp)** (and GitHub Packages as `@aztech-1729/zeltra-mcp`).

```json
{
  "mcpServers": {
    "zeltra": {
      "command": "npx",
      "args": ["-y", "zeltra-mcp"]
    }
  }
}
```

### Exposed MCP Tools (22 total)
| Tool | Description |
| :--- | :--- |
| `get_board` | Read the full `.zeltra.json` document (`nodes`, `edges`, `agents`, `spatialPrompts`) |
| `get_circled_context` | Retrieve pending Circle-to-Edit prompts and enclosed target nodes |
| `propose_diagram_diff` | Add, edit, or delete nodes & edges as visual diffs with `reason` + `diffGroupId` |
| `move_agent_cursor` | Stream live named cursor positions over WebSocket |
| `resolve_diff` | Compatibility stub; decisions require human review in the UI |
| `export_board` | Export `.zeltra.json` or SVG vector markup |
| `search_components` | Search installed components by name, category, or pack. |
| `resolve_components` | Resolve names/aliases to stable component IDs; handle ambiguous matches. |
| `get_component` | Read a portable component snapshot, style, ports and provenance. |
| `list_component_packs` | Discover built-in compressed collections and custom local packs. |
| `propose_diagram` | Propose a complete graph or starter template for human review. |
| `auto_layout` | Preview or propose layered layout changes. |
| `validate_diagram` | Inspect overlaps, invalid geometry, unsafe vectors and dangling edges. |
| `suggest_components` | Suggest matching installed components without guessing unknown brands. |
| `search_templates` | Find editable starter diagrams. |
| `propose_project_plan` | Propose native phases and tasks with dependencies and acceptance criteria. |
| `get_project_plan` | Read plan progress, dependencies, evidence and task versions. |
| `update_task_status` | Record agent-reported task status on an accepted plan. |
| `export_project_plan` | Export the checklist as Markdown or JSON. |
| `show_workspace` | Return the live canvas URL (`http://127.0.0.1:4477/`) and optionally open a floating Chromium/Chrome/Edge app window (reuses already-open windows unless `forceNewWindow: true`). |
| `propose_typed_diagram` | Propose editable sequence, ERD, UML, BPMN-inspired or C4 views. |
| `refine_diagram` | Preview or propose visual quality refinement. |


## Universal Component Engine & Studio

Open the Component Library from the left rail or press `/`. Search by name, choose a category or pack, click/drag a component onto the canvas, or Shift-click to apply it to a selected node. Smart styling matches recognized labels. The Templates tab inserts editable native diagrams; Layout arranges the selected graph. Brand cards are native Canvas elements, not external images: their safe static vector snapshot is saved in `.zeltra.json` and included in SVG and raster exports. Export asset credits alongside redistributed diagrams.

The bundled catalog contains 196 curated semantic components sourced from pinned Iconify and Lobe artwork (see [third-party notices](packages/components/THIRD_PARTY_NOTICES.md) if present, and bundled license files). The full compatible Iconify and Lobe catalog ships inside Zeltra as a compressed, seekable static-vector archive. All compatible eligible static vectors are indexed locally and work offline immediately; no separate pack install is required. The upstream manifest indexes 296 Iconify collections plus Lobe AI icons. Catalog availability is not an assertion that every upstream graphic is safe or licensed for redistribution.

### Install asset packs from this checkout

```sh
npm run assets -- list
npm run assets -- install technology
npm run assets -- install ai
npm run assets -- install cloud
npm run assets -- install engineering
npm run assets -- install universal
npm run assets -- install all
npm run assets -- update
npm run assets -- remove tabler
npm run assets -- import ./licensed-svg-folder my-company-icons MIT
```

Use the actual license of the imported artwork, not the example license unless it really applies. A local Iconify JSON file can also be imported. After publication, the equivalent commands use `npx -y zeltra-mcp --assets ...`. The Packs tab identifies native included collections. Separate downloads are only a legacy fallback for minimal development checkouts. Optional downloads require connectivity to pinned upstream sources; files stay on the local machine in the configured asset directory. Restricted/unrecognized licenses are excluded from automatic upstream installation, and unsupported SVG constructs are skipped and counted. Brand and service artwork remains subject to its source license and trademark restrictions. Official AWS/Azure/GCP or community SVG folders can be imported when the user has appropriate rights; this is not a blanket license or a full vendor-stencil importer.

### Agent workflow

1. Read the board, then use `resolve_components` or `search_components`. Use returned stable IDs and ask for clarification for ambiguous brands.
2. Submit a graph using `propose_diagram`. For a known template, pass `template` with a returned template ID.
3. Inspect the board with `validate_diagram`; use `auto_layout` for a preview or apply a reviewable proposal.
4. The human accepts/rejects in the UI. Existing review and replay behavior is preserved.

Example arguments to `propose_diagram`:

```json
{
  "nodes": [
    {
      "id": "api",
      "component": "FastAPI",
      "label": "Order API"
    },
    {
      "id": "db",
      "component": "MongoDB",
      "label": "Orders"
    },
    {
      "id": "cache",
      "component": "Redis",
      "label": "Session cache"
    }
  ],
  "edges": [
    {
      "from": "api",
      "to": "db",
      "label": "Read/write"
    },
    {
      "from": "api",
      "to": "cache",
      "label": "Cache"
    }
  ],
  "direction": "LR",
  "reason": "Design order-service data flow"
}
```

The dependency-free layout uses layers and deterministic placement (including cycles); it is not ELK or a full obstacle-avoiding router. Twelve starter diagrams cover common workflows, not full UML/BPMN execution or all proprietary stencil formats. Mermaid/Excalidraw interchange remains lossy for semantic branding; use native JSON for complete fidelity. For security, imported SVG is parsed through a restricted static vector grammar; scripts, external resources, event handlers, gradients and other unsupported constructs are not executed.

**Upgrade note:** Zeltra `v0.4.1` uses **bridge protocol v5**. Stop any older pre-v5 owner process before launching it. Existing boards and legacy asset packs remain readable; incompatible running services are rejected rather than silently sharing weaker capabilities.

### Reusable Agent Skill (`SKILL.md`)
Copy [`skills/zeltra/SKILL.md`](skills/zeltra/SKILL.md) into any Agent Skills-compatible directory:
- **Claude Code:** `~/.claude/skills/zeltra/SKILL.md`
- **Codex CLI:** `~/.codex/skills/zeltra/SKILL.md`
- **Antigravity / Gemini CLI:** `~/.gemini/config/skills/zeltra/SKILL.md` or `.agents/skills/zeltra/SKILL.md`

### Local board reliability and privacy

The bridge binds only to loopback. Browser sessions and local MCP processes share one revisioned board per port; no external API key is needed. Local OS processes are trusted. Do not expose this bridge to the internet.

The board is persisted in `~/.zeltra/board-4477.json` by default. Set `ZELTRA_STATE_FILE` to a separate absolute file for another workspace, or `:memory:` for temporary use. Run `npm start` for a foreground bridge, or start an MCP client (it starts a detached bridge when needed). Clients rediscover the bridge before tool calls and recover it on demand. A second process does not create a divergent board. If a write fails after sending, inspect the board before retrying. Detached bridges remain active after MCP exits; stop the owner process explicitly.

Browser drafts use optimistic revision checks with `Cache-Control: no-store, no-cache, must-revalidate` so tabs never serve stale bundles. On focus/reconnect, clients send `sync_request` over WebSocket to stay locked to the authoritative bridge state, receive replayed active AI cursors (`liveCursors`, 30s TTL, cap 64), and debounce `autoAcceptAI` to prevent cross-window races. A conflict never silently overwrites local edits: the visible `#conflict-bar` (and Menu) lets you click **Save Draft**, **Push Draft**, or **Load Live Board**, and legacy offline drafts are auto-backed up. Independent changes merge against a known common revision; overlapping fields, conflicting pending reviews, or broken graph references still require an explicit choice.

The interface uses system font fallbacks and no remote scripts. SVG export uses clean vector geometry with `<clipPath>` rounded cards, frame and edge pill parity, and `adaptFillForDark`/`adaptStrokeForDark` obsidian cylinder adaptation matching Canvas rendering.

### Browser Automation API (`window.ZeltraAI`)
```js
window.ZeltraAI.getBoard();
window.ZeltraAI.proposeAddNode(
  { kind: 'cylinder', x: 380, y: 80, label: 'Read Replica' },
  { reason: 'Scale read traffic' }
);
window.ZeltraAI.runChoreography('microservices'); // 'microservices' | 'ai-pipeline' | 'pr-sprint'
// Approve/reject in the visible human review controls.
window.ZeltraAI.exportSVG();
```

---

## `.zeltra.json` v1.0 Schema

```json
{
  "schemaVersion": "1.0",
  "boardId": "arch-auth-flow",
  "viewport": { "x": 0, "y": 0, "zoom": 1 },
  "agents": [
    { "id": "agt_arch", "role": "Architect", "color": "#06b6d4", "cursor": { "x": 245, "y": 172, "active": true } }
  ],
  "nodes": [
    {
      "id": "node_redis",
      "kind": "rectangle",
      "x": 55, "y": 80, "w": 185, "h": 78,
      "label": "Redis Cache",
      "diff": { "state": "added", "proposedBy": "agt_arch", "reason": "Buffer webhook bursts", "previous": null }
    }
  ],
  "edges": [
    { "id": "edge_1", "from": "node_api", "to": "node_redis", "label": "enqueue", "routing": "curved", "diff": { "state": "added" } }
  ],
  "spatialPrompts": [],
  "history": []
}
```

---

## Monorepo Architecture

```text
zeltra/
├── .github/workflows/
│   ├── ci.yml                       # 7/7 CI jobs: browser + Node 20/22 (Ubuntu/macOS/Windows)
│   └── publish-github-packages.yml  # Auto-publish @aztech-1729/zeltra-mcp on release
├── packages/
│   ├── schema/                      # @zeltra/schema — .zeltra.json v1.0 types & validator
│   ├── engine/                      # @zeltra/engine — Canvas 2D renderer, diffs, SVG export, replay
│   ├── components/                  # Offline catalog (590,479 icons / 296 collections) & compilers
│   ├── web/                         # Full-screen Zeltra UI (dark/light, Diffs, Plans, Scrubber)
│   └── mcp-server/                  # zeltra-mcp — zero-dep stdio MCP server + WebSocket bridge (v5)
├── extensions/vscode/               # VS Code extension (zeltra-local-0.5.0.vsix)
├── skills/zeltra/SKILL.md           # Reusable Agent Skill definition
├── benchmarks/                      # Reproducible diagram & large-board benchmarks
├── scripts/live-agent-demo.js       # External WebSocket live-agent demo
├── docs/images/                     # Live animated GIF demos
├── CHANGELOG.md
├── CONTRIBUTING.md
└── LICENSE                          # MIT
```

---

## Contributing & License

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).  
Licensed under [MIT](LICENSE) © 2026 [Aztech-1729](https://github.com/Aztech-1729).

### Review authorization

MCP `resolve_diff` is retained for compatibility but returns a human-review-required error. The local browser's review controls perform decisions. The native agent token cannot open the UI write WebSocket. This is an API capability boundary, not protection against arbitrary local code execution or a malicious process controlling the browser/OS. Local processes remain trusted; never expose this server remotely.

## Git-native board workflow (preview)

From a Git working tree, run `zeltra-mcp --git save` to write `.zeltra/board.zeltra.json`, `zeltra-mcp --git commit "Update architecture"` to snapshot and commit only that file, `zeltra-mcp --git branches` to list branches, and `zeltra-mcp --git branch NAME` to create one. Use standard `git switch`, `git log`, and `git merge`. `zeltra-mcp --git read` prints the checked-out snapshot for import; it does not silently replace a live board. `zeltra-mcp --git architecture > architecture.zeltra.json` generates a local architecture overview from tracked paths and inferred relative JS/TS imports, not a complete dependency graph. Import the output in the browser.

For an opt-in semantic merge driver, install `zeltra-mcp` on PATH, add `*.zeltra.json merge=zeltra` to the repository's `.gitattributes`, then run `git config --local merge.zeltra.driver 'zeltra-mcp --git merge-driver %O %A %B'`. Merge driver conflicts exit nonzero and preserve the ours file for manual resolution. It preserves the incoming branch's replay history and records reconciled graph changes, rather than interleaving divergent event timelines. Git commands execute only when explicitly invoked locally, never through MCP.

## Diagram interchange (preview)

Import `.mmd`, `.mermaid`, `.excalidraw` and `.zeltra.json` using the board Menu, or export Mermaid and Excalidraw from the export dialog. Supported Mermaid subset: flowchart/graph, simple nodes and directed arrows with optional labels. Excalidraw v2 supports rectangles, ellipses, diamonds, text, freedraw and bound arrows. Unsupported imports report errors/warnings; nonportable shapes export as basic rectangles and the formats do not retain review metadata, exact styling or replay history. Keep `.zeltra.json` for lossless native backups.

## VS Code extension

See [extensions/vscode](extensions/vscode/README.md) for `zeltra-local-0.5.0.vsix` (available on [GitHub Releases](https://github.com/Aztech-1729/zeltra/releases/latest)) and local Extension Development Host setup. Commands open the board, generate tracked-workspace architecture, save a snapshot and commit it. No Marketplace publication is claimed.

## Verification and protected branches

`npm test` runs all **73/73** unit and Git integration tests; `npm run test:packed` installs and runs the actual locally built tarball. CI runs **7/7** jobs: Playwright Chromium synchronization/restart/conflict tests (`browser`) plus Node `20` & `22` across Ubuntu, macOS, and Windows. For GitHub repository settings, enable a main-branch ruleset requiring pull requests and the six matrix checks plus the `browser` check, prevent force-push and deletion, and allow maintainers to bypass only for emergencies.

**Upgrade note:** Zeltra `v0.4.1` uses bridge protocol **v5** (human-only `resolve_diff` HTTP `403`, `/workspace.html` removed → `404`). Stop any pre-v5 owner process before upgrading. The persisted board file remains compatible; incompatible running services are rejected rather than silently sharing their weaker capabilities.

## Studio hardening

- Choose an existing component on the canvas or from the suggestion panel's accessible element picker to see local, explainable architecture suggestions. Clicking Propose creates a normal reviewable node and connector; suggestions are not AI model output and are optional design ideas, not architectural requirements.
- MCP `suggest_components` accepts `nodeId` for contextual suggestions. `propose_diagram_diff` accepts `editEdges: [{id,updates}]` and `deleteEdgeIds: [id]`. Supported connector edits: label, routing, ports, arrowheads and style; rewire via delete + add. Pending connectors cannot be changed until reviewed.
- Elbow connectors use bounded obstacle-aware orthogonal routing, with shared Canvas/SVG/hit-test geometry. Dense or overlapping obstacles can force a fallback; the router is not an exhaustive graph optimizer.
- Pack downloads run in a separate child process, one job at a time, only through the local browser UI after confirmation. CLI and MCP remain available; agents cannot start downloads. Content-addressed pack files protect a previous installation against partial writes; cancellation leaves completed collections installed. Older generations remain on disk until pack removal.
- `npm run test:assets-online` exercises real upstream downloads. `npm run test:public-npm -- 0.4.1 19838ee7d224ecc1bbdece8893f67c5e00fbba0a` verifies the public `zeltra-mcp@0.4.1` release and executes the installed package. `zeltra-mcp --version` reports `0.4.1`.

## Professional diagram compiler
Zeltra's default agent output is now editable presentation cards, not sketch-style shapes. Use `propose_diagram` with a title, subtitle, kicker, optional footer, and semantic node fields `title`, `body`, `eyebrow`, `role` and `component`. It automatically sizes text, compares directional layouts, places deliverables/notes, and returns a quality report. The existing visual review workflow remains mandatory. Older standalone agent graph batches are automatically styled and laid out; use `layout:"manual"` to retain coordinates or `design:"sketch"` to retain the sketch aesthetic. Explicit semantic diamonds and cylinders remain shapes. The Studio **Polish diagram** action restyles and arranges committed unlocked elements with undo. Use light/dark clean exports with optional review markings. The layout and QA pipeline is deterministic and offline, not an external LLM swarm; dense or unusual diagrams may still need human adjustment. See `packages/components/professional-fixture.js` for the reference composition and `professional.test.js` for regression criteria.

## Complete compressed native library — one install
The published `npx -y zeltra-mcp@0.5.0 --serve` package contains a **lossless seekable Brotli-compressed archive of all 590,479 supported native icon entries across 296 collections** (`850.3 MB → 94.2 MB`, **88.92%** smaller), plus the 196 curated core components. Iconify 2.2.572 and Lobe 1.107.0 are pinned *build-time* data inputs only. The published package has zero external runtime dependencies, no API keys, no first-run asset downloads, and no decompression of the whole catalog to disk. Normal installation needs only the single Zeltra tarball.

- Exact stable IDs, aliases, transformations, canonical vector geometry, source revision and license metadata are preserved. Identical geometry is deduplicated within each collection.
- The compressed searchable name index loads once. Independently Brotli-compressed blocks are read by offset; the runtime caches at most 24 decoded blocks with an estimated 8 MiB cache budget. This budget applies to vector blocks, not total process memory.
- Source contributors still install the original pinned build inputs (~850 MB) with ordinary `npm install`; `npm run assets:index` builds and verifies the compressed archive. `npm run test:packed` tests the actual tarball in an empty npm cache, offline, with scripts disabled. It verifies all entries, counts, absence of raw runtime dependencies, and actual package storage savings. `npm run test:native-assets` reports storage and lookup benchmarks.
- The generated archive is not committed to Git; the package build includes it. Building from source requires the original data packages and temporary disk space. Published builds do not.
- The original 77,670 unsupported vector entries and the restricted PrestaShop collection remain excluded. Bundled artwork retains original licenses and trademarks; generated `native-credits/` includes source/author/license attribution, standard SPDX license texts and upstream supplied notices. Review the applicable collection's original license and copyright requirements for redistribution. Export asset credits with shared diagrams.


Previously downloaded copies of included collections no longer hide the fuller native library. They remain untouched on disk; custom packs continue to load. The collection/category filters reflect the entire installed native catalog.


## Live canvas-only workflow (Floating Browser Window)

Everything in Zeltra — diagrams, project plans (up to **24 phases / 200 tasks** with dependencies & evidence), task statuses, visual diffs, live AI cursors, and replay — lives **directly on one infinite canvas** at `http://127.0.0.1:4477/`. `/workspace.html` has been removed (`404`); no separate HTML checklist page is opened.

Ask an agent: **"Create a complete project plan in Zeltra, open the live canvas window on my screen, and mark each task done only after verifying its acceptance criteria."**

The agent should call `propose_project_plan`, then `show_workspace` with `openBrowser: true` to pop open a sleek floating **Chromium / Chrome / Edge `--app` window** pointed straight at your live local canvas. Example tool arguments:

```json
{
  "planId": "launch",
  "title": "Launch production app",
  "phases": [{
    "id": "build", "title": "Implementation",
    "tasks": [
      {"id": "api", "title": "Build API", "assignee": "Backend agent", "acceptance": "API tests pass"},
      {"id": "ui", "title": "Build UI", "dependsOn": ["api"], "acceptance": "Browser tests pass"}
    ]
  }]
}
```

`show_workspace({planId:"plan:launch",view:"plan",openBrowser:true})` focuses an already-open Zeltra canvas window (or launches a floating frameless `--app=http://127.0.0.1:4477/?planId=plan%3Alaunch` Chromium/Chrome/Edge window unless `forceNewWindow: true` is passed, falling back to the OS default browser if no Chromium browser is found). Set `ZELTRA_DISABLE_BROWSER_OPEN=1` to disable automatic launching.

Review the proposed plan directly on the editable canvas. Once committed, call `get_project_plan({planId:"plan:launch"})` to read the current task versions. After actually verifying the work, call:

```json
{
  "taskId": "plan:launch:task:api",
  "status": "done",
  "expectedVersion": 0,
  "evidence": "API unit suite passed",
  "agentId": "backend"
}
```

Pass these arguments to `update_task_status`. Evidence above is illustrative; use real results. Statuses are `todo`, `in_progress`, `blocked`, and `done`. Prerequisites must be complete, `done`/`blocked` require evidence, and stale task versions are rejected. Progress updates are attributed, recorded in native history, and rendered live on the canvas. Export via `export_project_plan({planId:"plan:launch",format:"markdown"})` or JSON.

Click the **Plans** button on the left Studio rail anytime to zoom straight to your plan cards on the canvas. Multiple local browser windows share state over WebSocket. Do not expose the trusted-local bridge to the internet.

### Specialized diagram compiler

`propose_typed_diagram` accepts `diagramType` (`sequence`, `erd`, `uml`, `bpmn`, or `c4`), a unique `diagramId`, title, and the relevant structured fields. Sequence messages strip existing leading step prefixes to prevent double-numbering, and all typed views adapt cleanly to dark and light canvases. See [benchmark fixtures](packages/components/typed-fixtures.js) for working examples. Sequence diagrams support participants, ordered messages and lifelines; ERD supports fields and labeled cardinalities; UML supports class fields/methods and labeled relations; BPMN-inspired views support lanes, start/end/task/gateway and flows; C4 supports labeled element types and technology. These are editable visual subsets, not full formal notations or BPMN execution. `refine_diagram` previews quality and layout changes; `apply:true` makes a proposal. Fixed plan and specialized geometry is excluded from generic auto-layout.

### Live repository architecture

From the intended local Git worktree, run `zeltra-mcp --git sync-architecture` to propose an incremental update to its architecture map; `zeltra-mcp --git watch-architecture 10` repeats the check every 10 seconds until interrupted. Only tracked path groups and inferred relative JS/TS imports are mapped; this is not an exhaustive language-aware dependency analyzer. Stable repository-scoped IDs preserve unrelated board content, and changes require review. This is opt-in local CLI functionality, not an MCP filesystem crawler.

### Benchmarks

Run `npm run bench:workspace` for reproducible native diagram fixtures, SVG/JSON exports and large-board viewport-selection timings. See [benchmark protocol](benchmarks/README.md) for external comparisons. External product scores are not supplied or inferred from Zeltra's tests.
