# Contributing to Zeltra

Zeltra is MIT-licensed and keeps zero runtime dependencies across all published packages.

## Local setup

Requires Node.js >= 20. `npm install` is only needed if you are rebuilding the compressed native icon archive (`npm run assets:index`).

```bash
git clone https://github.com/Aztech-1729/zeltra.git
cd zeltra
npm start        # http://127.0.0.1:4477 (bridge v5)
npm test         # Run unit & integration tests (87/87)
npm run demo     # Stream a live agent diff (while `npm start` runs)
npm run pack:mcp # Dry-run standalone zeltra-mcp tarball
```

## Guidelines

- Keep zero runtime dependencies in `schema`, `engine`, `components`, `web`, and `mcp-server`.
- Preserve the human-only `resolve_diff` HTTP `403` gate and canvas-only architecture (no `/workspace.html`).
- Update `packages/schema` and add regression tests for any `.zeltra.json` changes.
- Confirm `npm test` passes (87/87) and the MCP stdio server exposes 22 tools, 3 resources, and 3 prompts, exiting cleanly on stdin close.
- Open a clear PR describing what changed, with screenshots for UI changes.
