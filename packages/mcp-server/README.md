# zeltra-mcp

Zero-dependency local **MCP server** & live **WebSocket bridge** for [Zeltra](https://github.com/Aztech-1729/zeltra) — the open-source Git + Live Multi-Agent Whiteboard.

## Quick Start

Serve the live whiteboard + WebSocket bridge:

```bash
npx zeltra-mcp --serve
```

Open `http://127.0.0.1:4477` in your browser.

## Connect to Claude Code / Cursor / Gemini CLI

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

## Available Tools
- `get_board` — Read the full `.zeltra.json` document
- `get_circled_context` — Fetch pending Circle-to-Edit prompts and target nodes
- `propose_diagram_diff` — Add, modify, or delete nodes/edges as green/amber/red diffs
- `move_agent_cursor` — Stream live named AI cursor positions
- `resolve_diff` — Accept or reject a change or all pending diffs
- `export_board` — Export `.zeltra.json` or vector SVG

## License
MIT © [Aztech-1729](https://github.com/Aztech-1729)
