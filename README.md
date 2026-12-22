<p align="center">
  <img src="packages/web/assets/logo.png" alt="Zeltra" width="96" />
</p>

<h1 align="center">Zeltra</h1>

<p align="center">Local open-source whiteboard for humans and AI agents.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/zeltra-mcp"><img src="https://img.shields.io/npm/v/zeltra-mcp?color=cb3837&label=npm&logo=npm" alt="npm" /></a>
  <a href="https://github.com/Aztech-1729/zeltra/actions/workflows/ci.yml"><img src="https://github.com/Aztech-1729/zeltra/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/Aztech-1729/zeltra/releases/latest"><img src="https://img.shields.io/github/v/release/Aztech-1729/zeltra?color=6366f1" alt="release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT" /></a>
  <img src="https://img.shields.io/badge/dependencies-0-10b981.svg" alt="0 runtime dependencies" />
</p>

<p align="center">
  <img src="docs/images/demo-live-agents-v041.gif" alt="Live agent cursors drawing on Zeltra" width="100%" />
</p>

<p align="center">
  <img src="docs/images/demo-visual-diff-v041.gif" alt="Visual diff review in Zeltra" width="49%" />
  <img src="docs/images/demo-circle-replay-v041.gif" alt="Circle-to-edit and replay timeline" width="49%" />
</p>

## Quick start

Requires Node.js >= 20.

```bash
npx -y zeltra-mcp@0.5.2 --serve
```

Open `http://127.0.0.1:4477`. A VS Code extension (`zeltra-local-0.5.2.vsix`) is on [GitHub Releases](https://github.com/Aztech-1729/zeltra/releases/latest); see [extensions/vscode/README.md](extensions/vscode/README.md).

### From source

```bash
git clone https://github.com/Aztech-1729/zeltra.git
cd zeltra
npm start        # http://127.0.0.1:4477
npm test         # 87/87 unit & integration tests
npm run demo     # Stream a sample agent diff
```

### MCP config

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

### Agent skill

Copy [skills/zeltra/SKILL.md](skills/zeltra/SKILL.md) to:
- Claude Code: `~/.claude/skills/zeltra/SKILL.md`
- Codex CLI: `~/.codex/skills/zeltra/SKILL.md`
- Antigravity / Gemini CLI: `~/.gemini/config/skills/zeltra/SKILL.md` or `.agents/skills/zeltra/SKILL.md`

## Features

- **Canvas editor** — infinite board, 15 drawing tools, inspector, right-click menu, undo/redo, command palette (`Ctrl+K`), image paste/drop, dark and light themes.
- **Navigation & layout** — live minimap with agent cursor dots, smart alignment guides, distribute H/V, layered auto-layout, keynote presentation mode (`Shift+P`).
- **Visual diffs** — agent changes arrive as pending added, modified, or removed overlays and wait for accept/reject in the browser.
- **Live agent cursors** — named, custom-colored cursors streamed over WebSocket across all open tabs.
- **Circle-to-edit** — lasso any region (`C`) with a note for agents to read via `get_circled_context`.
- **Replay** — append-only history scrubber with `0.25x–10x` speed slider and auto-camera.
- **Offline icon library** — 196 curated components plus a Brotli-compressed archive of 590,479 icons across 296 collections; attribution in [THIRD_PARTY_NOTICES.md](packages/components/THIRD_PARTY_NOTICES.md).
- **Export & import** — lossless embedded-scene SVG (`<desc id="zeltra-scene">`), 2× PNG, WebM replay, `.zeltra.json`, and Mermaid (`flowchart`/`sequenceDiagram`) or Excalidraw v2 round-trip.
- **CLI** — `zeltra-mcp --doctor [--json]` checks local health; `zeltra-mcp --export <out.svg|out.mmd|out.excalidraw|out.json> [--theme dark|light] [--input <file>] [--show-diff]` exports headless.
- **Local Git snapshots** — opt-in `zeltra-mcp --git save|commit|status|branches|branch|read|architecture|sync-architecture|watch-architecture|merge-driver` (never exposed over MCP).

## MCP

22 tools, 3 resources, and 3 prompts over stdio (shared with the loopback bridge).

### Tools (22)

| Group | Tools |
| :--- | :--- |
| Board & review | `get_board`, `get_circled_context`, `propose_diagram_diff`, `move_agent_cursor`, `resolve_diff` (human-only error stub), `export_board` |
| Diagrams & layout | `propose_diagram`, `propose_typed_diagram` (`sequence`, `erd`, `uml`, `bpmn`, `c4`), `refine_diagram`, `auto_layout`, `validate_diagram`, `search_templates` |
| Components | `search_components`, `resolve_components`, `get_component`, `suggest_components`, `list_component_packs` |
| Plans & canvas | `propose_project_plan`, `get_project_plan`, `update_task_status`, `export_project_plan`, `show_workspace` |

### Resources (3)

- `zeltra://board/current` — live `.zeltra.json` document (`application/json`)
- `zeltra://board/svg` — dark-theme SVG export (`image/svg+xml`)
- `zeltra://plans/current` — project plans checklist (`text/markdown`)

### Prompts (3)

- `explain-repo` (optional `focus`)
- `architecture-review` (optional `area`)
- `security-audit` (optional `scope`)

## `.zeltra.json`

```json
{
  "schemaVersion": "1.0",
  "boardId": "auth-flow",
  "viewport": { "x": 0, "y": 0, "zoom": 1 },
  "agents": [],
  "nodes": [
    { "id": "api", "kind": "rectangle", "x": 80, "y": 80, "w": 180, "h": 72, "label": "API" }
  ],
  "edges": [],
  "spatialPrompts": [],
  "history": []
}
```

Boards save to `~/.zeltra/board-4477.json` (override with `ZELTRA_STATE_FILE`, or `:memory:`). Override the port with `ZELTRA_PORT`.

## Security & privacy

The bridge binds strictly to loopback (`127.0.0.1`) with no external API keys, remote scripts, or telemetry, and should not be exposed to a network. Structural diff approval is enforced in the browser UI only: calling `resolve_diff` via MCP returns an error and via HTTP returns `403`.

## Project layout

```text
packages/
├── schema/       .zeltra.json v1.0 schema and validator
├── engine/       Canvas 2D renderer, diffs, SVG/Mermaid/Excalidraw export, replay
├── components/   Offline icon archive (590,479 icons), templates, layout compiler
├── web/          Browser UI (minimap, diffs, plans, presentation mode, scrubber)
└── mcp-server/   Zero-dependency stdio MCP server, loopback bridge, CLI
extensions/vscode/  VS Code extension
skills/zeltra/      SKILL.md for MCP-capable agents
benchmarks/         Reproducible benchmarks (benchmarks/README.md)
docs/images/        Demo GIFs
```

See [benchmarks/README.md](benchmarks/README.md), [CHANGELOG.md](CHANGELOG.md), and [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © 2026 [Aztech-1729](https://github.com/Aztech-1729).
