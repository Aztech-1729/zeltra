# Changelog

All notable changes to **Zeltra** are documented in this file.

## [0.5.2] — 2026-12-22

- Fixed `zeltra://plans/current` MCP resource throwing `Cannot read properties of undefined (reading 'flatMap')` when a board has active project plans (`zeltra-mcp.js` now loads full plan details via `workflowMod.projectPlans(doc, p.id)` before rendering Markdown).
- Added a regression test reading `zeltra://plans/current` on a board with a proposed plan (`packages/mcp-server/test.js`).
- Updated `skills/zeltra/SKILL.md` with custom `move_agent_cursor` parameters (`agentId`, `role`, hex `color`, `label`, `active:false`), Windows `npx.cmd` note, and `zeltra-mcp@latest` setup.

## [0.5.1] — 2026-12-22

- Minimal, rewritten `README.md`, `packages/mcp-server/README.md`, `extensions/vscode/README.md`, `CONTRIBUTING.md`, and `skills/zeltra/SKILL.md` (PR #25).
- Fixed `packages/mcp-server/README.md` GIF URLs to point to the current `-v041.gif` recordings and dropped stale `0.4.1` / `73/73` references.
- Trimmed hype wording in `package.json` and `packages/web/index.html` (`Zeltra — Local Whiteboard`, `Agent Demos`).
- Updated CI `test:public-npm` baseline from `0.4.1` to `0.5.0` (verified at `e253bd6`).

## [0.5.0] — 2026-12-21

### Added — Interactive Minimap, Smart Alignment Guides, Keynote Mode, Lossless SVG Scenes, Mermaid Sequence & Native MCP Resources/Prompts
- **Interactive Live Minimap (`#minimap-wrap`, `#btn-minimap`)**: Scaled glass overview showing frames, hue-tinted nodes, viewport rect, and **live glowing AI agent cursors** with click/drag panning. Shifts cleanly left of open right-side drawers and auto-hides on narrow windows (`<= 1120px`).
- **Smart Magnetic Alignment Guides (`computeAlignmentGuides`, `renderAlignmentGuides`)**: Snaps dragged nodes/selections to sibling `left`/`centerX`/`right`/`top`/`centerY`/`bottom` edges within `6 / zoom` world px (bypass with `Alt`), drawing crisp dashed guide lines with diamond end-caps.
- **Keynote Presentation Mode (`#btn-present`, `Shift+P`)**: Full-screen HUD-free slide view auto-collecting frames or logical board zones with smooth camera glides (`←` / `→` / `Space` / `Esc`).
- **Distribute Horizontally / Vertically (`distributeSelected`)**: Evenly spaces 3+ unlocked selected nodes with undo/redo & sync; wired into right-click context menu and Command Palette (`Ctrl+K`).
- **Live Replay Speed Slider Bar (`0.25x`–`10x`, PR #23)**: Instant mid-playback speed adjustment scaling `Auto-Cam` & inter-step pacing (`click` resets `1x`, `dblclick` toggles `Instant`).
- **Dynamic Custom AI Cursors & Bounded Lifecycle (PR #21–#22)**: Any AI agent creates, styles, moves & dismisses its own cursor (`agentId`, `role`, hex `color`, `label`, `active: false`) with LRU eviction, exact server-age TTL, and bounded tombstones (`cursor-presence.js`).
- **Lossless Embedded-Scene SVG (`exporter.js`)**: `exportToSVG({ embedScene: true })` embeds strictly XML-escaped `<desc id="zeltra-scene">` (stripping unsafe image `src` URIs) + `extractSceneFromSVG()` re-import round-trip.
- **Mermaid `sequenceDiagram` & Enhanced Excalidraw v2 Interop (`interop.js`)**: Full `sequenceDiagram` import/export round-trip alongside flowcharts, plus preserved `cylinder`, `sticky`, `frame`, `text`, and `opacity`.
- **Readable Branded Cylinder Sublabels (`component-render.js`)**: 1–2 line wrapping with readable minimum font floor (`>= 9.5px`) and clean ellipsis truncation.
- **CLI Power Commands & Rich Telemetry (`doctor.js`, `zeltra-mcp.js`, `bridge.js`)**: Added `zeltra-mcp --doctor [--json]`, `zeltra-mcp --export <out.svg|out.mmd|out.excalidraw|out.json>`, rich safe `GET /health` telemetry, and native **MCP `resources` + `prompts`** (keeping all 22 tools and HTTP `403` human-only gate intact).
- **Fixed**: Windows Node v24 libuv exit crash (`0xC0000409`) in `--export`/`--doctor`, `doctor.js` `git.available` check, 4-layer edge label clipping & replay cursor motion (PR #20), and `Auto-Cam` replay zoom/follow (PR #19).
- **Verified**: **`87/87`** unit & integration tests, **`10,000-node`** replay in **`1.00 ms`**, **`0`** console/CSP/HTTP errors, and Dark/Light Chrome CDP verification across `960×720` and `1440×900`.

## [0.4.1] — 2026-12-20

### Fixed — Multi-Window Sync, Smooth 60fps AI Cursors & Full Bug Sweep
- **Multi-window sync & history doubling**: Fixed `autoAcceptAI` synchronously resolving proposals on incoming WS `doc_update` (preventing cross-window HTTP `409` lockups and duplicate `resolve_accept` history entries). Added `sync.dirtySource` tracking (clean clients always adopt authoritative server state), Undo/Auto-Accept race guard, and WebSocket `{ type: 'sync_request' }` resync on focus/visibility/reconnect.
- **No-cache headers & live cursor replay (`bridge.js`)**: Sent `Cache-Control: no-store, no-cache, must-revalidate`, `Pragma: no-cache`, and `Expires: 0` on all static/JSON responses; added fast-path `move_agent_cursor` with `ts`, 30s in-memory `liveCursors` replay (capped at 64) for late-joining windows, and dead-socket pruning during broadcast.
- **Smooth 60fps AI cursors (`app.js`, `renderer.js`)**: Added `requestAnimationFrame` lerp interpolation, tapered quadratic glowing motion trails, pulse rings, zoom-invariant arrows & badges (`15%–400%`), preserved across `doc_update`, and paused when hidden.
- **Dark-mode cylinders, diff pills & Canvas↔SVG parity (`renderer.js`, `exporter.js`, `presentation.js`)**: Exported `adaptFillForDark` / `adaptStrokeForDark` so light database cylinders (`PostgreSQL`/`Redis`) and shapes adapt cleanly to hue-matched obsidian tones in both Dark Canvas and SVG exports while preserving Light Mode and sticky notes. Added SVG `<clipPath>` for card stripes/text, SVG frame & edge pill parity, and compact low-zoom diff badges.
- **Typed diagrams, markdown & engine hardening (`typed-diagrams.js`, `workflow.js`, `router.js`, `interop.js`, `typography.js`, `merge.js`, `professional.js`, `diagram.js`, `layout.js`)**: Fixed sequence `1. 1.` double-numbering (preserving decimals like `2.5 Gbps`), BPMN dark/auto contrast, `projectPlanMarkdown` over-escaping (keeps `<`/`>` escaped), `router.js` non-finite/coincident guards & `orthogonalSVGPath`, quote-aware Mermaid arrow parsing + richer Excalidraw round-trip, `contrastInk` alpha compositing, and `Object.hasOwn` merge safety.
- **Web UI & server hardening (`app.js`, `studio.js`, `styles.css`, `git.js`, `architecture.js`, `pack-jobs.js`, `workspace.js`, `zeltra-mcp.js`)**: Fixed `'w'`/`'n'` resize anchoring, `startReplay()` timer leak, `0.12` zoom-out floor, rapid right-click `InvalidStateError`, inline editor clamping, `studio.js` `401` token refresh, zero-overlap responsive HUD stacking (`760px`–`1440px`, keeping `v0.4.1`/`LOCAL LIVE`/`MCP Live` visible in narrow floating windows), missing MIME types, Windows `EPERM`/`EBUSY` atomic rename retries, null-byte/origin-form checks, binary skipping, ESM `.js→.ts` import resolution, and `pack-jobs` sync-launch recovery.
- **Verification**: `73/73` unit/integration tests, dual Chrome CDP E2E (Dark + Light, `960×720`/`1280×820`/`1360×820`, `0` HUD overlaps, `0` console/CSP errors, `42/42` cursor fanout, `3/3` late-join replay).

## [0.4.0] — 2026-12-20

### Added — Professional Compiler, 590k Offline Library, Canvas-Only Plans & Production Hardening
- **Professional Diagram Compiler (PR #11)**: Native editorial cards with eyebrows/titles/body/left accent bars, heading/note/badge variants, automatic card sizing, long-word wrapping, Polish action with undo, and `auto_layout(polish: true)`.
- **Complete Compressed Offline Component Library (PR #11)**: **590,479 native vector entries across 296 collections** in a seekable Brotli archive (**850.3 MB → 94.2 MB**, 88.92% smaller), zero external runtime dependencies.
- **22 MCP Tools & Typed Diagrams (PR #12)**: Live project plans (up to 24 phases / 200 tasks with dependency checks, versions & attributed evidence), editable `sequence`/`erd`/`uml`/`bpmn`/`c4` diagrams, viewport culling, `--git sync-architecture` / `--git watch-architecture`, and **bridge protocol v5**.
- **100% Canvas-Only & Floating Browser Window (PR #13)**: Removed separate `/workspace.html` pages; `Plans` rail button zooms straight to plan cards on the canvas, and `show_workspace({ openBrowser: true })` opens a sleek frameless floating Chromium/Chrome/Edge `--app` window.

### Fixed — Production Hardening (PR #14)
- **Single-window smart reuse**: `show_workspace({ openBrowser: true })` checks `clients.size > 0` before spawning a browser window — when a canvas window is already open, it broadcasts `focus_plan` to reuse and focus the existing window instead of opening duplicates. Added WS keepalive (`30s`).
- **Dark-mode heading contrast**: Backgroundless editorial/typed-diagram headings now always follow canvas `isDark` so they never render dark-on-dark even when `theme: "light"` is set.
- **Phase header overlap prevention**: `compileProjectPlan` pre-measures all phase heading widths and sizes column stride to prevent overlaps in `validate_diagram`.
- **Frame label contrast**: Fixed frame labels on light fills in dark Canvas & SVG export.
- **Bridge, CLI & focus hardening**: Startup race fix (`store` before `session`), JSON object body validation, single-serialize `broadcast()`, safe WS control-frame writes, strict `ZELTRA_PORT` validation, early-exit detection in `ensureSession`, `focusPlan()` helper (`?planId=` normalization + deleted-node filtering), `fitBoard` zoom floor `0.15`, and updated `packages/mcp-server/README.md` (`22 Tools`, `v0.4.0`, `bridge v5`).

## [0.3.1] — 2026-12-20

### Added & Hardened (PR #9 + Studio Sync Polish)
- **Reviewable connector edits & deletes**: MCP edits and deletions on edges use human review, JSON-safe rollback, and replay.
- **Obstacle-aware orthogonal routing (`packages/engine/router.js`)**: Shared Canvas, SVG, and hit-test geometry with mixed-port orientation handling.
- **Browser-authorized in-app pack installer (`pack-jobs.js`)**: Progress, logs, cancel, content-addressed payloads, and atomic pack index updates (native MCP clients cannot start downloads).
- **Contextual `Smart suggestions`**: Local heuristic suggestions (`suggest_components(nodeId)`) synced on canvas selection with accessible element picker and reviewable insertion.
- **Bridge protocol v4 & `--version` CLI**: Rejects outdated v3 bridge owners; browser badge follows package version.
- **Dynamic Studio board status pill**: Fixed the static `OFFLINE` badge next to `Local workspace` — now displays `LOCAL LIVE`, `CONFLICT`, or `OFFLINE` in real time.
- **VS Code Extension (`zeltra-local-0.3.1.vsix`)**: Attached to the `v0.3.1` release.
- **Verification**: `43/43` unit/integration tests, `5/5` Playwright Chromium E2E tests, `7/7` CI checks.

## [0.3.0] — 2026-12-20

### Added — Zeltra Studio & Universal Component Engine (PR #7)
- **196 bundled real vector technology components** (`@zeltra/components`): MongoDB, PostgreSQL, Redis, MySQL, MariaDB, SQLite, Cassandra, Elasticsearch, ClickHouse, Docker, Kubernetes, GitHub, Claude Code, Codex, Gemini, FastAPI, Kafka, and more — with pinned upstream provenance & third-party license notices (`THIRD_PARTY_NOTICES.md`).
- **297 discoverable optional collections**: Explicit local installation via `npm run assets -- install all|technology|ai|cloud|engineering|universal` (offline once installed, zero API keys).
- **15 MCP tools (up from 6)**: Added `search_components`, `resolve_components`, `get_component`, `list_component_packs`, `propose_diagram`, `auto_layout`, `validate_diagram`, `suggest_components`, and `search_templates` alongside existing review/board/cursor tools. Human-only `resolve_diff` enforcement remains strict (HTTP `403`).
- **Zeltra Studio UI (`packages/web/studio.js`)**: Left Studio navigation rail (`Board`, `Library`, `Templates`, `Packs`, `Agents`, `Versions`, `Layout`), searchable right-side Component Library with drag-and-drop & smart styling, **12 editable starter templates**, sanitized custom SVG import, and dependency-free layered auto-layout.
- **Zero-trust static SVG grammar (`packages/schema/vector.js`)**: Strict allowlist parser (`g`, `path`, `circle`, `ellipse`, `rect`, `line`, `polyline`, `polygon`) rejecting scripts, CSS, URLs, IDs, and event handlers.
- **Verification**: `36/36` unit/integration tests, `4/4` Playwright Chromium E2E tests, `7/7` CI checks, standalone tarball `494.8 kB` (44 files, 0 runtime dependencies).

## [0.2.3] — 2026-12-20

### Fixed & Hardened
- **Auto-Accept Undo safety edge case (`@zeltra/web`)**: Pressing Undo (`Ctrl+Z`) when it restores pending diffs now automatically pauses **Auto-Accept AI Draws** (`localStorage` → `'0'`) and alerts the user, so an undone deletion can never be silently re-accepted by a subsequent AI proposal.
- **Expanded Playwright E2E regression test (`tests/browser.spec.js`)**: Proves Undo pauses Auto-Accept, a subsequent AI proposal leaves the undone deletion intact, MCP `resolve_diff` stays HTTP `403`, and explicitly re-enabling Auto-Accept resumes direct commits on clean boards.
- **Multi-tier scale & RAM benchmark (`scripts/bench.js`)**: Benchmarks **1,000 / 5,000 / 10,000 nodes** (up to 12,000 edges) including heap RAM deltas.
- **VS Code extension packaging (`extensions/vscode/`)**: Bumped to `0.2.3`, added `.vscodeignore` and `LICENSE`, updated install & Marketplace/Open VSX publish docs, and attached `zeltra-local-0.2.3.vsix` to the GitHub Release.
- **README Agent Skill docs**: Documented installing `skills/zeltra/SKILL.md` for Claude Code, Codex CLI, Antigravity, and Gemini CLI.

## [0.2.2] — 2026-12-20

### Improved — Studio-Grade UI Overhaul & Hardened Auto-Accept
- **Studio-grade neutral design system (`packages/web/styles.css`)**: Switched to architectural warm drafting paper (Light `#f6f6f3`) and neutral obsidian slate (Dark `#0d0e11`) with crisp 1px hairlines, `color-mix(in oklab, ...)` semantic tints, specular inner top highlights, layered contact shadows, tactile `:active` micro-press feedback, tabular numeric alignment, `prefers-reduced-motion` support, and native `dialog:modal` / `::backdrop` scroll containment. Zero external CDNs or fonts.
- **Auto-Accept confirmation dialog (`#auto-accept-dialog`)**: Enabling `Auto-Accept AI Draws` while changes are pending now shows a native confirmation modal with exact `+ added / ~ modified / − deleted` counts, a clear deletion warning, and safe `autofocus` on `Cancel`.
- **Undo support for Auto-Accept**: Both confirming Auto-Accept and receiving auto-accepted remote AI diffs push an Undo snapshot so `Ctrl+Z` rolls them back cleanly.
- **Regression test & scale benchmark**: Added a dedicated Playwright E2E regression test for Auto-Accept confirmation/cancel/undo/direct-draw in `tests/browser.spec.js` and a 1,000-node scale benchmark at `scripts/bench.js` (`npm run bench`).
- **Stricter `main` branch protection**: Ruleset `30026034` enforces up-to-date branches (`strict_required_status_checks_policy: true`) and removes admin bypass.

## [0.2.1] — 2026-12-20

### Fixed & Improved
- **Auto-fit & clipped node labels (`@zeltra/engine`)**: Added `fitLabelLayout` so multi-line labels smoothly scale down and clip inside `rectangle`, `diamond`, `ellipse`, `cylinder` (below the top cap), and `sticky` bounds instead of overflowing across borders. Matched font scaling in SVG export (`exportToSVG`).
- **Auto-Accept AI Draws toggle (`@zeltra/web`)**: Added a human-controlled **Auto** toggle in the PR Review bar, Menu (`Auto-Accept AI Draws`), and Command Palette (`Ctrl+K`) persisted in `localStorage`. Defaults **OFF** to keep review gating intact; when **ON**, incoming AI proposals are accepted immediately with no green dashed preview overlays (MCP `resolve_diff` remains strictly human-only / HTTP `403`).

## [0.2.0] — 2026-12-20

### Added — Full Whiteboard Editor Suite (Excalidraw Parity)
- **Right-click context menu (`#context-menu`)**: Native popover menu with Cut, Copy, Paste, Copy Image (PNG), Duplicate, Layer Order (Send to Back, Send Backward, Bring Forward, Bring to Front), Group/Ungroup, Lock/Unlock, Insert Image, Select All, Zoom to Fit, and Delete.
- **Clipboard & image workflows**: `Ctrl+C`, `Ctrl+X`, `Ctrl+V`, system screenshot/image paste, drag-and-drop image import, and native file picker (`I`). Schema safely validates `data:image/(png|jpeg|jpg|gif|webp);base64,...` and clean relative paths while rejecting `svg+xml` and `javascript:`.
- **Expanded 15-tool toolbar**: Select (`V`), Hand/Pan (`H`), Rectangle (`R`), Diamond (`D`), Ellipse (`O`), Database Cylinder (`B`), Sticky Note (`N`), Frame (`F`), Arrow (`A`), Line (`L`), Freehand Pen (`P`), Text (`T`), Image (`I`), Circle-to-Edit AI Lasso (`C`), and Eraser (`E`).
- **Floating Properties Inspector (`#inspector`)**: Stroke & background swatches + custom pickers, fill style, stroke width & dash style, roughness, font family & size slider, text alignment, opacity slider, edge routing & start/end arrowheads, 6-way alignment, 4-way layer ordering, group/lock/duplicate/delete controls.
- **Multi-select, resize & history**: Marquee box drag, `Shift+Click`, group-aware selection, 8-handle resize (`Shift` preserves aspect ratio), full Undo/Redo stack (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`), Snap-to-Grid (`#btn-snap`), Command Palette (`Ctrl+K`), and Keyboard Shortcuts dialog (`?`).
- **Engine & exporter upgrades**: Safe image caching & rendering, locked padlock badges, `arrowStart`/`arrowEnd` heads, `textAlign` support, `getResizeHandles`, `getSelectionBounds`, `computeFreehandBounds`, `hitTestEdge`, and frame-aware `hitTestNode`.

### Added — Git-Native Collaboration & Interop (PR #2)
- **Bridge protocol v2 & strict human review boundary**: MCP `resolve_diff` and `window.ZeltraAI.resolveDiff`/`resolveAll` enforce human review in the browser UI; separate UI/agent auth capabilities.
- **Three-way semantic merge & Git CLI (`bin/git.js`, `bin/architecture.js`)**: `zeltra-mcp --git save|commit|branches|branch|read|architecture|merge-driver` with `.zeltra/board.zeltra.json` snapshots and conflict-safe merges.
- **Mermaid & Excalidraw v2 interchange**: Import/export `.mmd`/`.mermaid` flowcharts and `.excalidraw` v2 subsets alongside lossless `.zeltra.json`.
- **VS Code extension preview (`extensions/vscode/`)**: Local Extension Development Host commands for opening boards, architecture generation, and Git snapshots.
- **Expanded verification**: 29 unit/integration tests (`npm test`), packed standalone tarball test (`npm run test:packed`), and Playwright Chromium E2E sync/restart/conflict CI check.

## [0.1.2] — 2026-12-20

### Fixed & Hardened (PR #1)
- **Single-owner loopback bridge (`bin/bridge.js`)**: Shared revisioned board state across browser sessions and multiple local MCP processes with Bearer token auth, origin/host checks, and strict CSP.
- **Atomic disk persistence**: Persists board state safely in `~/.zeltra/board-<port>.json` (configurable via `ZELTRA_STATE_FILE` or `:memory:`).
- **Conflict recovery**: Optimistic revision checks preserve local browser drafts with Menu options to download recovery draft, accept shared board, or replace shared board.
- **WebSocket reliability**: Per-connection buffered frame decoder supporting split TCP headers, fragmentation, ping/pong, UTF-8 validation, and size limits.
- **Schema & diff integrity**: Rejects duplicate IDs, dangling edges, and unsafe styles; keeps pending edits/deletes rollback-safe and removes incident connectors on deletion acceptance.
- **Offline mode**: Removed remote Google Fonts dependency in favor of system fonts and extracted `theme-init.js`.
- **Spacing polish**: Widened `Read Replica (Live Agent)` gap in `scripts/live-agent-demo.js` (`x: 615` → `x: 685`) so the `replicate` edge label clears the Circle-to-Edit ring cleanly.
- **Cross-platform CI**: Runs all 14 tests and `npm run pack:mcp` on Ubuntu, Windows, and macOS across Node 20 & 22.

## [0.1.1] — 2026-12-20

### Changed
- Replaced all static README images with **3 live animated GIF demos** (`demo-live-agents.gif`, `demo-visual-diff.gif`, `demo-circle-replay.gif`).
- Added real **AI Agent brand logo badges** (Claude Code, OpenAI/Codex, Gemini CLI, Cursor, Windsurf, Ollama, MCP) to both the GitHub README and `zeltra-mcp` npm homepage.
- Upgraded `packages/mcp-server/README.md` with absolute raw GitHub URLs so logo and animated GIFs render directly on `npmjs.com/package/zeltra-mcp`.
- Added zero-secret GitHub Packages publish workflow (`@aztech-1729/zeltra-mcp`).

## [0.1.0] — 2026-12-20

### Added
- **`@zeltra/schema`**: Zero-dependency `.zeltra.json` v1.0 schema, TypeScript definitions (`index.d.ts`), factory helpers, and runtime validator.
- **`@zeltra/engine`**: From-scratch deterministic hand-drawn Canvas 2D renderer (`rectangle`, `diamond`, `ellipse`, `cylinder`, `sticky`, `text`, `frame`, `freehand`), curved/elbow/straight edge router, Visual Diff halos/badges (`+ ADDED`, `~ MODIFIED`, `− REMOVED`), Accept/Reject diff resolver, append-only Flight Recorder (`buildStateAtStep`), and `.zeltra.json` / SVG / 2× PNG exporters.
- **Live Multi-Agent Choreography**: Parallel cursor playback (`Planner`, `Architect`, `Reviewer`) with motion trails for `Microservices`, `AI Pipeline`, and `PR #42`.
- **`@zeltra/web`**: Full-screen dark/light whiteboard UI with PR Review bar, per-change floating Review Card, Circle-to-Edit (`C`) lasso prompts, Agent Replay & Reasoning drawer, Time-Travel scrubber (`1x / 3x / Instant`), WebM replay video export, and `window.ZeltraAI` browser API.
- **`zeltra-mcp`** *(published on npm)*: Zero-dependency stdio MCP server + RFC 6455 WebSocket live bridge exposing `get_board`, `get_circled_context`, `propose_diagram_diff`, `move_agent_cursor`, `resolve_diff`, and `export_board`.
- **`scripts/live-agent-demo.js`**: External Node.js WebSocket live-agent demo (`npm run demo`).
- **CI**: GitHub Actions workflow testing Node 20 & Node 22 unit tests and MCP stdio handshake.
- **Branding**: Transparent `512×512` `logo.png` and real toast-free `1440×900` README screenshots.
