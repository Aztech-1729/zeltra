# Zeltra Local (VS Code Extension v0.4.1)

Open a local **Zeltra v0.4.1** whiteboard (`http://127.0.0.1:4477`), map tracked workspace files into `.zeltra.json`, and save/commit `.zeltra/board.zeltra.json` snapshots straight from VS Code.

- **100% canvas-only live workspace** — diagrams, project plans, diffs, 60fps smooth AI cursors, and replay all run on one infinite canvas with real-time multi-window sync (`bridge v5`, `Cache-Control: no-store`).
- **22 MCP tools & 590,479 offline vector icons** across **296 collections** (seekable Brotli archive, `850.3 MB → 94.2 MB`, zero runtime dependencies, zero API keys).
- **Dark/light parity** — obsidian-slate DB cylinders in dark mode, SVG `<clipPath>` rounded cards, clean single-numbered sequence diagrams, and human-only `resolve_diff` (HTTP `403`).

## Install from `.vsix`
Download `zeltra-local-0.4.1.vsix` from the [GitHub Release](https://github.com/Aztech-1729/zeltra/releases/latest) and run:
```bash
code --install-extension zeltra-local-0.4.1.vsix
```

## Run Locally or Package
- Open `extensions/vscode` in VS Code and press **F5** to launch the Extension Development Host.
- Package a fresh `.vsix`: `npx -y @vscode/vsce package --no-dependencies`
- Publish to VS Code Marketplace (requires publisher PAT): `npx -y @vscode/vsce publish --no-dependencies`
- Publish to Open VSX (requires Open VSX PAT): `npx -y ovsx publish zeltra-local-0.4.1.vsix`

## Requirements
- Start the local bridge separately (`npx -y zeltra-mcp@0.4.1 --serve`).
- Git commands require a trusted local Git workspace, Node.js 20+, and machine-level `zeltra.cliPath` pointing to `zeltra-mcp.js`.
