<p align="center">
  <img src="https://raw.githubusercontent.com/Aztech-1729/zeltra/main/packages/web/assets/logo.png" alt="Zeltra" width="88" />
</p>

<h1 align="center">zeltra-mcp</h1>

<p align="center">
  Local MCP whiteboard server for humans and AI agents.<br/>
  Zero runtime dependencies, offline-first, <code>.zeltra.json</code> format.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/zeltra-mcp"><img src="https://img.shields.io/npm/v/zeltra-mcp?color=cb3837&label=npm" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/zeltra-mcp"><img src="https://img.shields.io/npm/dt/zeltra-mcp?color=06b6d4&label=downloads" alt="npm downloads" /></a>
  <a href="https://github.com/Aztech-1729/zeltra/actions/workflows/ci.yml"><img src="https://github.com/Aztech-1729/zeltra/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933" alt="Node >=20" />
  <img src="https://img.shields.io/badge/dependencies-0-10b981" alt="0 dependencies" />
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License" />
</p>

## Preview

<p align="center">
  <img src="https://raw.githubusercontent.com/Aztech-1729/zeltra/main/docs/images/demo-live-agents-v041.gif" alt="Live agent cursors" width="100%" />
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/Aztech-1729/zeltra/main/docs/images/demo-visual-diff-v041.gif" alt="Visual diff review" width="100%" />
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/Aztech-1729/zeltra/main/docs/images/demo-circle-replay-v041.gif" alt="Circle-to-Edit and replay" width="100%" />
</p>

## Quick Start

```bash
npx -y zeltra-mcp@0.5.0 --serve
```

Open `http://127.0.0.1:4477`. No API keys or external services required. Also published as `@aztech-1729/zeltra-mcp@0.5.0` on GitHub Packages.

## MCP Setup

Add to Claude Desktop, Cursor, Windsurf, or any stdio MCP client config:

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

Claude Code CLI:

```bash
claude mcp add zeltra -- npx -y zeltra-mcp@0.5.0
```

## MCP Tools (22)

| Tool | Description |
| :--- | :--- |
| `get_board` | Read the full `.zeltra.json` document (`nodes`, `edges`, `agents`, `spatialPrompts`, `history`) |
| `get_circled_context` | Return pending Circle-to-Edit prompts and enclosed target node IDs |
| `propose_diagram_diff` | Propose node/edge additions, edits (`editEdges`), or deletions (`deleteEdgeIds`) with `reason` |
| `move_agent_cursor` | Broadcast a named agent cursor position over the local WebSocket bridge |
| `resolve_diff` | Status only; diff approval requires the human browser UI (HTTP `403` for agents) |
| `export_board` | Export the board as `.zeltra.json` or SVG (`theme`, `showDiff`) |
| `search_components` | Search 590,479 bundled offline icons by name, category, or pack |
| `resolve_components` | Resolve names/aliases to stable `pack:name` component IDs |
| `get_component` | Read component metadata, style, ports, and provenance |
| `list_component_packs` | List included compressed collections and local custom packs |
| `propose_diagram` | Propose a full layered graph or starter template for review |
| `propose_typed_diagram` | Propose editable `sequence`, `erd`, `uml`, `bpmn`, or `c4` diagrams |
| `refine_diagram` | Preview or propose quality and layout refinements |
| `auto_layout` | Preview or propose layered layout changes (`polish:true` optional) |
| `validate_diagram` | Check overlaps, overflow, invalid geometry, unsafe vectors, and dangling edges |
| `suggest_components` | Suggest matching components or contextual additions for a `nodeId` |
| `search_templates` | Find editable starter diagrams |
| `propose_project_plan` | Propose multi-phase plans and tasks directly on the canvas |
| `get_project_plan` | Read plan progress, per-task versions, dependencies, and evidence |
| `export_project_plan` | Export a project plan as Markdown checklist or JSON |
| `update_task_status` | Update accepted task status (`todo`/`in_progress`/`blocked`/`done`) with evidence |
| `show_workspace` | Return the live URL and focus or launch a Chromium/Chrome/Edge `--app` window |

## Resources & Prompts

- **Resources (3):** `zeltra://board/current` (JSON), `zeltra://board/svg` (dark SVG), `zeltra://plans/current` (Markdown)
- **Prompts (3):** `explain-repo` (`focus`), `architecture-review` (`area`), `security-audit` (`scope`)

## CLI Flags

- `zeltra-mcp --serve` — start the loopback UI and WebSocket bridge (`127.0.0.1:4477`, bridge v5)
- `zeltra-mcp --doctor [--json]` — read-only diagnostics (Node, bridge health, asset archive, Git status)
- `zeltra-mcp --export <out.svg|out.mmd|out.excalidraw|out.json> [--theme dark|light] [--input <board.json>] [--show-diff]` — export from live bridge, saved board, or `--input`
- `zeltra-mcp --git <status|save|commit|branches|branch|read|architecture|sync-architecture|watch-architecture|merge-driver>` — local Git snapshot and repo-map commands
- `zeltra-mcp --assets list` — list bundled icon collections

## Notes

- Bundles a seekable Brotli archive of **590,479 icons across 296 collections** (`850.3 MB` → `94.2 MB`). Third-party credits live in `vendor/components/native-credits/`.
- Runs on loopback only (`127.0.0.1:4477`). All agent edits go through browser review (`Accept` / `Reject`).
- Stop older bridge processes before upgrading to bridge v5.

## Links

- [GitHub Repository](https://github.com/Aztech-1729/zeltra) · [Releases](https://github.com/Aztech-1729/zeltra/releases) · [Issues](https://github.com/Aztech-1729/zeltra/issues)
- License: MIT © [Aztech-1729](https://github.com/Aztech-1729)
