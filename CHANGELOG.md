# Changelog

All notable changes to **Zeltra** are documented in this file.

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
