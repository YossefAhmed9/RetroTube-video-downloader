@echo off
title RetroTube Deck RT-8000
cd /d "%~dp0"

if not exist "node_modules\electron\dist\electron.exe" (
  echo [RetroTube] Installing dependencies first...
  call npm.cmd install
  if errorlevel 1 (
    echo [RetroTube] Setup failed. Press any key to exit.
    pause >nul
    exit /b 1
  )
)

if not exist "bin\yt-dlp.exe" (
  echo [RetroTube] Fetching yt-dlp engine...
  node scripts\fetch-ytdlp.js
)

start "" "node_modules\electron\dist\electron.exe" .
exit /b 0
