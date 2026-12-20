<p align="center">
  <img src="packages/web/assets/logo.png" alt="Zeltra Logo" width="112" />
</p>

<h1 align="center">Zeltra</h1>

<p align="center">
  <strong>Open-source Git + Live Multi-Agent Whiteboard built from scratch for humans and AI agents.</strong><br/>
  Zero `.excalidraw` baggage. Zero API keys. One lean <code>.zeltra.json</code> format.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/schema-.zeltra.json%20v1.0-6366f1.svg" alt=".zeltra.json v1.0" />
  <img src="https://img.shields.io/badge/MCP-ready-10b981.svg" alt="MCP Ready" />
  <img src="https://img.shields.io/badge/dependencies-0-06b6d4.svg" alt="Zero dependencies" />
</p>

---

## Why Zeltra?

Existing AI whiteboard tools split into two broken halves:
- **Static MCP diagram tools** dump dead JSON onto a canvas — no live presence, no review diffs, no replay.
- **Screen-overlay agents** draw temporary pixels that vanish — they can't be edited, versioned, or exported cleanly.

**Zeltra unifies both** in a single zero-dependency, MIT-licensed architecture:

### 1. Live Multi-Agent Cursors
Watch named AI cursors (**Planner**, **Architect**, **Reviewer**) glide across the canvas and draw shapes, connectors, and sticky notes in real time with fading motion trails and a `1x / 3x / Instant` speed switch.

![Zeltra Live Multi-Agent Cursors](docs/images/live-agents.png)

### 2. Visual Diff Mode ("PRs for Diagrams")
AI agents propose edits without silently overwriting your board. Additions glow **emerald green** (`+ ADDED`), edits glow **amber** (`~ MODIFIED`), removals show **red dashed ghosts** (`− REMOVED`), and you click **Accept / Reject** per change or **Accept All / Reject All**.

![Zeltra Visual Diff Mode](docs/images/visual-diff.png)

### 3. Circle-to-Edit & Time-Travel Flight Recorder
Loop around any component with the red **Circle-to-Edit (`C`)** tool, type what to change, and scrub forward or backward through the append-only `history` event log with pinned agent reasoning notes — or export the replay directly to **WebM video**, **2× PNG**, **SVG vector**, or **`.zeltra.json`**.

![Zeltra Circle-to-Edit & Time-Travel Replay](docs/images/replay-circle-to-edit.png)

---

## Quick Start (`npx zeltra-mcp`)

Requires **Node.js >= 20** — zero dependencies, zero API keys.

```bash
npx -y zeltra-mcp --serve
```

Open **`http://127.0.0.1:4477`** in your browser.

Or run from source:

```bash
git clone https://github.com/Aztech-1729/zeltra.git
cd zeltra
npm start
```

Run the external live WebSocket agent demo (while `npm start` or `npx zeltra-mcp --serve` is running):

```bash
npm run demo
```

Run unit tests:

```bash
npm test
```

---

## Connect Any AI Agent via MCP

Add **Zeltra** to Claude Code, Cursor, Gemini CLI, or any MCP client:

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
| `propose_diagram_diff` | Add/edit/remove nodes & edges as visual diffs with `reason` + `diffGroupId` |
| `move_agent_cursor` | Stream live named cursor positions over WebSocket |
| `resolve_diff` | Accept or reject a single change or all pending diffs |
| `export_board` | Export `.zeltra.json` or SVG vector markup |

---

## Monorepo Architecture

```text
zeltra/
├── packages/
│   ├── schema/      # @zeltra/schema — .zeltra.json v1.0 types, factories, runtime validator
│   ├── engine/      # @zeltra/engine — From-scratch Canvas 2D renderer, diff resolver, replay engine, exporters
│   ├── web/         # Full-screen Zeltra UI (dark/light, Visual Diffs, Circle-to-Edit, Timeline Scrubber)
│   └── mcp-server/  # Zero-dependency stdio MCP server + RFC 6455 WebSocket live bridge
├── docs/images/     # Launch showcase visuals
├── LICENSE          # MIT
└── README.md
```

---

## License

[MIT](LICENSE) © 2026 [Aztech-1729](https://github.com/Aztech-1729)
