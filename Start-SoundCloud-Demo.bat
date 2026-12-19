@echo off
chcp 65001 >nul
title SoundCloud Desktop

powershell -NoProfile -Command "try { (Invoke-WebRequest -Uri 'http://127.0.0.1:4173/' -UseBasicParsing -TimeoutSec 1) | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  start "SoundCloud Desktop Server" /min cmd /c "node ""D:\SoundCloud-Desktop-main\ui\scripts\demo-server.mjs"""
  timeout /t 2 /nobreak >nul
)

if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
  start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --app=http://127.0.0.1:4173/ --window-size=1280,820
) else if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
  start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --app=http://127.0.0.1:4173/ --window-size=1280,820
) else (
  start "" "http://127.0.0.1:4173/"
)
