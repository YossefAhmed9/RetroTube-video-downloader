# Contributing to RetroTube Deck

Thank you for your interest in contributing to **RetroTube Deck**!

## Development Setup

1. Fork the repository and clone your fork:
   ```powershell
   git clone https://github.com/<your-username>/RetroTube-video-downloader.git
   cd RetroTube-video-downloader
   ```
2. Install dependencies (this also fetches `bin/yt-dlp.exe` automatically):
   ```powershell
   npm install
   ```
3. Launch the app locally:
   ```powershell
   npm start
   ```

## Guidelines

- Create a focused branch from `main` for each change (e.g., `fix/clipboard-detection` or `feat/playlist-filter`).
- Keep pull requests small, clear, and scoped to one bug fix or feature.
- Verify syntax across modified JavaScript files before opening a PR:
  ```powershell
  node --check src/main/main.js
  node --check src/main/engine.js
  node --check src/main/preload.js
  node --check src/renderer/app.js
  ```
- Do **not** commit generated binaries (`bin/`, `dist/`, `node_modules/`).
- Test both **Midnight Deck** and **Studio Cream** themes when making UI changes.

## Reporting Issues

Please use the GitHub Issue templates and include your Windows version, Node/Electron version (if running from source), and steps to reproduce.
