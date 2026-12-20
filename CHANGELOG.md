# Changelog

All notable changes to **Zeltra** are documented in this file.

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
