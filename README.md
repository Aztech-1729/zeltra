<p align="center">
  <img src="packages/web/assets/logo.png" alt="Zeltra Logo" width="112" />
</p>

<h1 align="center">Zeltra</h1>

<p align="center">
  <strong>Open-source Git + Live Multi-Agent Whiteboard built from scratch for humans and AI agents.</strong><br/>
  Zero <code>.excalidraw</code> baggage. Zero API keys. Zero runtime dependencies. One lean <code>.zeltra.json</code> format.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/zeltra-mcp"><img src="https://img.shields.io/npm/v/zeltra-mcp?color=cb3837&label=npm" alt="npm version" /></a>
  <a href="https://github.com/Aztech-1729/zeltra/actions/workflows/ci.yml"><img src="https://github.com/Aztech-1729/zeltra/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
  <a href="https://github.com/Aztech-1729/zeltra/releases/tag/v0.1.0"><img src="https://img.shields.io/github/v/release/Aztech-1729/zeltra?color=6366f1" alt="GitHub release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/schema-.zeltra.json%20v1.0-06b6d4.svg" alt=".zeltra.json v1.0" />
  <img src="https://img.shields.io/badge/dependencies-0-10b981.svg" alt="Zero dependencies" />
</p>

---

## Why Zeltra?

Existing AI whiteboard tools split into two broken halves:
- **Static MCP diagram tools** dump dead JSON onto a canvas — no live presence, no review diffs, no replay.
- **Screen-overlay agents** draw temporary pixels that vanish — they can't be edited, versioned, or exported cleanly.

**Zeltra unifies both** in a single zero-dependency, MIT-licensed architecture:

### 1. Live Multi-Agent Cursors & Choreographies
Watch named AI cursors (**Planner**, **Architect**, **Reviewer**) glide across the canvas simultaneously with fading motion trails, drawing shapes, connectors, and sticky notes in real time — with `1x / 3x / Instant` speed controls and 3 built-in choreographies (**Microservices**, **AI Pipeline**, **PR #42**).

![Zeltra Live Multi-Agent Cursors](docs/images/live-agents.png)

### 2. Visual Diff Mode ("PRs for Diagrams")
AI agents propose edits without silently overwriting your board. Additions glow **emerald green** (`+ ADDED`), edits glow **amber** (`~ MODIFIED`), removals show **red dashed ghosts** (`− REMOVED`), and you click **Accept / Reject** per change or **Accept All / Reject All**.

![Zeltra Visual Diff Mode](docs/images/visual-diff.png)

### 3. Circle-to-Edit & Time-Travel Flight Recorder
Loop around any component with the red **Circle-to-Edit (`C`)** tool, type what to change, and scrub forward or backward through the append-only `history` event log with pinned agent reasoning notes — or export the replay directly to **WebM video**, **2× PNG**, **SVG vector**, or **`.zeltra.json`**.

![Zeltra Circle-to-Edit & Time-Travel Replay](docs/images/replay-circle-to-edit.png)

---

## Quick Start (Zero Clone)

Requires **Node.js >= 20** — zero dependencies, zero API keys.

```bash
npx -y zeltra-mcp --serve
```

Open **`http://127.0.0.1:4477`** in your browser.

### Run From Source

```bash
git clone https://github.com/Aztech-1729/zeltra.git
cd zeltra
npm start
```

Stream an external live WebSocket agent into your open board (in a second terminal):

```bash
npm run demo
```

Run tests:

```bash
npm test
```

---

## Connect Any AI Agent via MCP

Published on npm as **[`zeltra-mcp`](https://www.npmjs.com/package/zeltra-mcp)**. Add it to Claude Code, Cursor, Gemini CLI, or any MCP client:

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

### Exposed MCP Tools
| Tool | Description |
| :--- | :--- |
| `get_board` | Read the full `.zeltra.json` document (`nodes`, `edges`, `agents`, `spatialPrompts`) |
| `get_circled_context` | Retrieve pending Circle-to-Edit prompts and enclosed target nodes |
| `propose_diagram_diff` | Add, edit, or delete nodes & edges as visual diffs with `reason` + `diffGroupId` |
| `move_agent_cursor` | Stream live named cursor positions over WebSocket |
| `resolve_diff` | Accept or reject a single change or all pending diffs |
| `export_board` | Export `.zeltra.json` or SVG vector markup |

### Local board reliability and privacy

The bridge binds only to loopback. Browser sessions and local MCP processes share one revisioned board per port; no external API key is needed. Local OS processes are trusted. Do not expose this bridge to the internet.

The board is persisted in `~/.zeltra/board-4477.json` by default. Set `ZELTRA_STATE_FILE` to a separate absolute file for another workspace, or `:memory:` for temporary use. Run `npm start` as the long-lived bridge owner; MCP clients on the same port attach to it. A second process does not create a divergent board.

Browser drafts use optimistic revision checks. A conflict never silently overwrites local edits: use the Menu to download your recovery draft, accept the shared board, or explicitly replace the shared board. This release rejects conflicting full-board writes rather than automatically merging concurrent edits. Imported legacy local boards may require an explicit choice on first connection.

The interface uses system font fallbacks and no remote scripts. SVG export uses clean vector geometry, not pixel-identical hand-drawn ink.

### Browser Automation API (`window.ZeltraAI`)
```js
window.ZeltraAI.getBoard();
window.ZeltraAI.proposeAddNode({ kind: 'cylinder', x: 380, y: 80, label: 'Read Replica' }, { reason: 'Scale reads' });
window.ZeltraAI.runChoreography('microservices'); // 'microservices' | 'ai-pipeline' | 'pr-sprint'
window.ZeltraAI.resolveAll('accept');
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
├── .github/workflows/ci.yml   # Node 20 & 22 unit + MCP stdio CI
├── packages/
│   ├── schema/                # @zeltra/schema — .zeltra.json v1.0 types, factories, validator
│   ├── engine/                # @zeltra/engine — Canvas 2D renderer, diff resolver, choreographies, replay, exporters
│   ├── web/                   # Full-screen Zeltra UI (dark/light, Visual Diffs, Circle-to-Edit, Timeline Scrubber)
│   └── mcp-server/            # zeltra-mcp — zero-dependency stdio MCP server + RFC 6455 WebSocket bridge
├── scripts/live-agent-demo.js # External WebSocket agent demo (`npm run demo`)
├── docs/images/               # Real live Zeltra screenshots
├── CHANGELOG.md
├── CONTRIBUTING.md
└── LICENSE                    # MIT
```

---

## Roadmap
- [ ] Optional multiplayer human + AI room sync (WebRTC / relay)
- [ ] Animated GIF export alongside WebM replay video
- [ ] Auto-layout engine (Sugiyama / layered DAG arrangement)
- [ ] Keyboard-accessible per-node diff review navigation

---

## Contributing & License

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).  
Licensed under [MIT](LICENSE) © 2026 [Aztech-1729](https://github.com/Aztech-1729).
