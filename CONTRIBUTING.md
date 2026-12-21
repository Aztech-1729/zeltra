# Contributing to Zeltra

Thanks for helping build **Zeltra**! Everything here is MIT-licensed and intentionally **zero-dependency** so contributions stay fast, readable, and easy to run.

## Local Setup

Requires **Node.js >= 20**. No `npm install` needed to run or test Zeltra `v0.4.1`!

```bash
git clone https://github.com/Aztech-1729/zeltra.git
cd zeltra
npm start        # http://127.0.0.1:4477 (+ ws://127.0.0.1:4477, bridge v5)
npm test         # Run all 73 unit & integration tests
npm run demo     # Stream a live WebSocket AI agent diff (while `npm start` runs)
npm run pack:mcp # Dry-run standalone npm bundle for zeltra-mcp
```

## Guidelines
- Keep **zero runtime dependencies** across `schema`, `engine`, `components`, `web`, and `mcp-server`.
- Preserve the human-only `resolve_diff` HTTP `403` gate and canvas-only architecture (no `/workspace.html`).
- Validate any `.zeltra.json` changes in `packages/schema` and add matching regression tests.
- Make sure `npm test` passes (87/87) and the MCP stdio handshake exposes all 22 tools and exits cleanly when stdin closes.
- Open a clear PR describing what changed and include screenshots for UI changes.
