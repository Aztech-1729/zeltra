<p align="center">
  <img src="https://raw.githubusercontent.com/Aztech-1729/zeltra/main/packages/web/assets/logo.png" alt="Zeltra Logo" width="96" />
</p>

<h1 align="center">zeltra-mcp</h1>

<p align="center">
  <strong>Zero-dependency MCP server &amp; live WebSocket whiteboard bridge for AI agents.</strong><br/>
  Built from scratch around the lean <code>.zeltra.json</code> format — Visual Diffs, Live Multi-Agent Cursors, Circle-to-Edit &amp; Replay.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/zeltra-mcp"><img src="https://img.shields.io/npm/v/zeltra-mcp?color=cb3837&label=npm&logo=npm" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/zeltra-mcp"><img src="https://img.shields.io/npm/dt/zeltra-mcp?color=06b6d4&label=downloads" alt="npm downloads" /></a>
  <a href="https://github.com/Aztech-1729/zeltra/actions/workflows/ci.yml"><img src="https://github.com/Aztech-1729/zeltra/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933?logo=nodedotjs&logoColor=white" alt="Node >=20" />
  <img src="https://img.shields.io/badge/dependencies-0-10b981" alt="dependency-light" />
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Claude_Code-D97757?style=for-the-badge&logo=anthropic&logoColor=white" alt="Claude Code" />
  <img src="https://img.shields.io/badge/OpenAI_%2F_Codex-000000?style=for-the-badge&logo=openai&logoColor=white" alt="OpenAI" />
  <img src="https://img.shields.io/badge/Gemini_CLI-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Gemini CLI" />
  <img src="https://img.shields.io/badge/Cursor-111827?style=for-the-badge&logo=cursor&logoColor=white" alt="Cursor" />
  <img src="https://img.shields.io/badge/Windsurf-0EA5E9?style=for-the-badge&logo=codeium&logoColor=white" alt="Windsurf" />
  <img src="https://img.shields.io/badge/Ollama-1F2937?style=for-the-badge&logo=ollama&logoColor=white" alt="Ollama" />
  <img src="https://img.shields.io/badge/MCP-6366F1?style=for-the-badge&logo=modelcontextprotocol&logoColor=white" alt="MCP" />
</p>

---

## Live Preview

<p align="center">
  <img src="https://raw.githubusercontent.com/Aztech-1729/zeltra/main/docs/images/demo-live-agents.gif" alt="Zeltra Live Multi-Agent Cursors" width="100%" />
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/Aztech-1729/zeltra/main/docs/images/demo-visual-diff.gif" alt="Zeltra Visual Diff Review" width="100%" />
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/Aztech-1729/zeltra/main/docs/images/demo-circle-replay.gif" alt="Zeltra Circle-to-Edit and Replay" width="100%" />
</p>

---

## Quick Start

Serve the full **Zeltra** live whiteboard + WebSocket bridge with one command:

```bash
npx -y zeltra-mcp --serve
```

Open **`http://127.0.0.1:4477`** in your browser. Zero API keys, zero setup, zero external dependencies.

---

## Setup in Your AI Agent / IDE

### Claude Code / Claude Desktop / Cursor / Windsurf

Add to your MCP config (`claude_desktop_config.json`, `.cursor/mcp.json`, etc.):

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

### Claude Code CLI One-Liner

```bash
claude mcp add zeltra -- npx -y zeltra-mcp
```

---

## Available MCP Tools (15 Tools)

| Tool | Description |
| :--- | :--- |
| `get_board` | Read the full `.zeltra.json` document (`nodes`, `edges`, `agents`, `spatialPrompts`, `history`) |
| `get_circled_context` | Return pending **Circle-to-Edit** spatial prompts and enclosed target nodes |
| `propose_diagram_diff` | Propose adding, editing, or deleting nodes & edges as **green / amber / red** visual diffs with `reason` |
| `move_agent_cursor` | Broadcast live named AI cursor positions (`Planner`, `Architect`, `Reviewer`) over WebSocket |
| `resolve_diff` | Human review required; decisions are made in the browser UI. |
| `export_board` | Export the board as `.zeltra.json` or crisp vector **SVG** |
| `search_components` | Search installed components by name, category, or pack. |
| `resolve_components` | Resolve names/aliases to stable component IDs; handle ambiguous matches. |
| `get_component` | Read a portable component snapshot, style, ports and provenance. |
| `list_component_packs` | Discover included compressed collections and custom packs. |
| `propose_diagram` | Propose a complete graph or starter template for human review. |
| `auto_layout` | Preview or propose layered layout changes. |
| `validate_diagram` | Inspect overlaps, invalid geometry, unsafe vectors and dangling edges. |
| `suggest_components` | Suggest matching installed components without guessing unknown brands. |
| `search_templates` | Find editable starter diagrams. |

---

## Features Included in the Standalone Bundle
- Full **`.zeltra.json` v1.0** schema & validator (`vendor/schema`)
- From-scratch **Canvas 2D engine** with rough hand-drawn styling, images, visual diffs, 3-way merge, Mermaid/Excalidraw interop, choreographies & replay (`vendor/engine`)
- Full-screen **Zeltra Web UI v0.2** with dark/light modes, **right-click context menu**, **copy/cut/paste**, **images**, **15 tools**, **Properties Inspector**, **Undo/Redo**, **Command Palette (`Ctrl+K`)**, **Circle-to-Edit**, **PR Review Bar**, **Time-Travel Scrubber**, **WebM video export**, **2× PNG** & **SVG** (`vendor/web`)
- Zero-dependency **stdio JSON-RPC 2.0 MCP server** + **RFC 6455 WebSocket bridge (v3)** + **Git-native CLI (`--git`)** (`bin/zeltra-mcp.js`)

---

## Links
- **GitHub Repository:** https://github.com/Aztech-1729/zeltra
- **Releases:** https://github.com/Aztech-1729/zeltra/releases
- **Issues & Feature Requests:** https://github.com/Aztech-1729/zeltra/issues

## License
MIT © [Aztech-1729](https://github.com/Aztech-1729)

## Universal Component Engine

196 curated components, 590,479 compressed native icon entries, local SVG/JSON imports, 12 editable starter diagrams, native vector brand cards and layered graph layout. Use `search_components` and `resolve_components` before `propose_diagram`. Use `--assets list` to inspect included collections. No separate downloads are needed in the published package. The installed runtime requires no external dependencies; brand licensing and supported SVG restrictions apply. Stop older bridge owners before upgrading. See the [source documentation](https://github.com/Aztech-1729/zeltra) and bundled component licenses for scope.

## Connector review and local suggestions

`propose_diagram_diff` now supports `editEdges` and `deleteEdgeIds` (rewiring remains delete + add). `suggest_components` can accept a board `nodeId` to return local contextual suggestions. Pack downloads are user-authorized in the browser or local CLI, never exposed as agent tools. Stop older v3 owners before running bridge v4.

## Professional diagram compiler
Prefer `propose_diagram` with `title`, `subtitle`, `kicker`, and nodes with `title`, `body`, `eyebrow`, `role`, optional `component`. Automatic layout and visual QA are defaults. `auto_layout` supports `polish:true`, and `validate_diagram` reports overflow and layout advisories. `export_board` accepts `theme:light|dark` and `showDiff:true|false`. Use `design:sketch` for traditional handwritten diagrams.

## Native artwork distribution
The package includes a lossless seekable Brotli archive with 590,479 native icon entries across 296 collections. No raw Iconify/Lobe dependencies are installed at runtime, no manual pack installation is needed, and no full archive extraction is performed. Search by stable `pack:name` IDs. Build-only pinned artwork packages are required by contributors, not end users. Original artwork licenses apply; see the included `vendor/components/native-credits/` for attribution and license information. Update Zeltra to update its built-in catalog.
