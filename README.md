<div align="center">
  <img src="assets/icon.svg" alt="RetroTube Deck Logo" width="112" height="112" />
  <h1>RetroTube Deck (RT-8000)</h1>
  <p>
    <strong>A retro-modern Windows desktop application for downloading YouTube videos &amp; audio in every available quality — from 144p up to 4K / 8K 60fps HDR.</strong>
  </p>

  <p>
    <a href="https://github.com/YossefAhmed9/RetroTube-video-downloader/actions/workflows/build.yml">
      <img src="https://github.com/YossefAhmed9/RetroTube-video-downloader/actions/workflows/build.yml/badge.svg" alt="Build Windows App" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" />
    </a>
    <img src="https://img.shields.io/badge/platform-Windows%20x64-0078D6.svg" alt="Platform Windows x64" />
    <img src="https://img.shields.io/badge/electron-35-47848F.svg" alt="Electron 35" />
  </p>
</div>

---

## Features

- **Every Available Quality**: Inspects all YouTube streams (`144p` through `4K` / `8K 60fps HDR`) across `AV1`, `VP9`, and `H.264`.
- **3-Mode Deck**:
  - **Video + Audio**: Curated quality cards with automatic FFmpeg DASH merging (`MP4`, `MKV`, `WEBM`).
  - **Audio Deck**: One-click `MP3` (320 / 192 / 128 kbps), native `M4A / AAC`, `OPUS`, lossless `FLAC`, `WAV`, plus raw YouTube audio streams.
  - **All Streams**: Complete raw YouTube format table where any individual format ID can be selected.
- **Playlists, Shorts & Batch Downloads**: Inspect and queue entire playlists or multiple videos with configurable concurrency.
- **Pro Download Controls**:
  - Automatic metadata & cover-art thumbnail embedding
  - Embedded subtitles or standalone `.srt` export
  - Optional SponsorBlock integration
  - Browser cookie authentication (`Chrome`, `Edge`, `Firefox`, `Brave`, `Opera`) for age-restricted or member videos
  - Bandwidth rate limiting (`2M`, `5M`, `10M`, `25M`) and customizable filename templates
- **Retro-Modern Cassette-Futurism UI**:
  - Dual hardware themes (**Midnight Deck** and **Studio Cream**)
  - 20-segment phosphor LED progress meters with live speed & ETA telemetry
  - Clipboard YouTube link watcher, system tray support, sound effects, and one-click in-app `yt-dlp` updates

---

## Prerequisites

- **Windows 10 / 11 (x64)**
- **Node.js 18+** (includes `npm`)

> `yt-dlp.exe` is fetched automatically during `npm install`, and `ffmpeg-static` is bundled via npm dependencies.

---

## Quick Start

Clone the repository and launch:

```powershell
git clone https://github.com/YossefAhmed9/RetroTube-video-downloader.git
cd RetroTube-video-downloader
npm install
npm start
```

Or simply double-click `Launch-RetroTube.bat` — it automatically installs dependencies and fetches `yt-dlp.exe` on first run.

---

## Building Standalone Windows Executables

```powershell
# Portable single-file executable
npm run build:portable

# Portable executable + NSIS installer
npm run build:win
```

Build outputs are generated in `dist/`:
- `RetroTube-Deck-<version>-Portable.exe`
- `RetroTube-Deck-Setup-<version>.exe`

### Useful Scripts

| Script | Description |
| --- | --- |
| `npm start` | Launch RetroTube Deck in Electron |
| `npm run fetch-engine` | Force-download the latest official `yt-dlp.exe` binary |
| `npm run build:portable` | Build standalone portable `.exe` |
| `npm run build:win` | Build both portable `.exe` and NSIS installer |
| `node scripts/generate-icon.js` | Regenerate `assets/icon.png`, `icon.ico`, and `icon.svg` |

---

## Project Structure

```text
├── assets/                   # Application icons (.ico, .png, .svg)
├── scripts/
│   ├── fetch-ytdlp.js        # Postinstall script to fetch official yt-dlp.exe
│   └── generate-icon.js      # Procedural retro deck icon generator
├── src/
│   ├── main/
│   │   ├── main.js           # Electron main process, IPC, tray, settings, clipboard watcher
│   │   ├── preload.js        # Context-isolated preload bridge
│   │   └── engine.js         # yt-dlp + FFmpeg inspection & download queue engine
│   └── renderer/
│       ├── index.html        # Application markup
│       ├── styles.css        # Cassette-futurism themes & UI styling
│       └── app.js            # Renderer UI state & controls
├── Launch-RetroTube.bat      # One-click Windows launcher
└── package.json
```

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

This project is completely **free** for anyone to use, modify, and share under the [MIT License](LICENSE). All I ask is that you give credit and mention **Yossef Ahmed ([@YossefAhmed9](https://github.com/YossefAhmed9))** when using or redistributing it.
