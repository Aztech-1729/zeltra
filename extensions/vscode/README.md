# Zeltra Local (VS Code Extension)

Open a local **Zeltra** whiteboard (`http://127.0.0.1:4477`), map tracked workspace files into `.zeltra.json`, and save/commit `.zeltra/board.zeltra.json` snapshots straight from VS Code.

## Install from `.vsix`
Download `zeltra-local-0.3.0.vsix` from the [GitHub Release](https://github.com/Aztech-1729/zeltra/releases/latest) and run:
```bash
code --install-extension zeltra-local-0.3.0.vsix
```

## Run Locally or Package
- Open `extensions/vscode` in VS Code and press **F5** to launch the Extension Development Host.
- Package a fresh `.vsix`: `npx -y @vscode/vsce package --no-dependencies`
- Publish to VS Code Marketplace (requires publisher PAT): `npx -y @vscode/vsce publish --no-dependencies`
- Publish to Open VSX (requires Open VSX PAT): `npx -y ovsx publish zeltra-local-0.3.0.vsix`

## Requirements
- Start the local bridge separately (`npx -y zeltra-mcp --serve`).
- Git commands require a trusted local Git workspace, Node.js 20+, and machine-level `zeltra.cliPath` pointing to `zeltra-mcp.js`.
