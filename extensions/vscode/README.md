# Zeltra Local

Open a local Zeltra whiteboard (`http://127.0.0.1:4477`), map tracked workspace files into `.zeltra.json`, and save or commit `.zeltra/board.zeltra.json` snapshots from VS Code.

## Commands
- `Zeltra: Open Local Board`
- `Zeltra: Generate Workspace Architecture`
- `Zeltra: Save Board Snapshot`
- `Zeltra: Commit Board Snapshot`

## Install
Download `zeltra-local-0.5.1.vsix` from the [latest release](https://github.com/Aztech-1729/zeltra/releases/latest) and run:
```bash
code --install-extension zeltra-local-0.5.1.vsix
```

## Build & Publish
- Press **F5** in `extensions/vscode` to launch the Extension Development Host.
- Package: `npx -y @vscode/vsce package --no-dependencies`
- Publish: `npx -y @vscode/vsce publish --no-dependencies` or `npx -y ovsx publish zeltra-local-0.5.1.vsix`

## Requirements
- Local bridge running separately (`npx -y zeltra-mcp@0.5.1 --serve`).
- For Git commands: trusted local Git workspace, Node.js 20+, and machine-level `zeltra.cliPath` set to `zeltra-mcp.js`.
