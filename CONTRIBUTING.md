# Contributing to Zeltra

Thanks for helping build **Zeltra**! Everything here is MIT-licensed and intentionally **zero-dependency** so contributions stay fast, readable, and easy to run.

## Local Setup

Requires **Node.js >= 20**. No `npm install` needed!

```bash
git clone https://github.com/Aztech-1729/zeltra.git
cd zeltra
npm start        # http://127.0.0.1:4477 (+ ws://127.0.0.1:4477)
npm test         # Run schema & engine unit tests
npm run demo     # Stream a live WebSocket AI agent diff (while `npm start` runs)
npm run pack:mcp # Dry-run standalone npm bundle for zeltra-mcp
```

## Guidelines
- Keep **zero runtime dependencies** across `schema`, `engine`, `web`, and `mcp-server`.
- Validate any `.zeltra.json` changes in `packages/schema` and add a matching test in `packages/schema/test.js` or `packages/engine/test.js`.
- Make sure `npm test` passes and the MCP stdio handshake exits cleanly when stdin closes.
- Open a clear PR describing what changed and include a screenshot for UI changes.
