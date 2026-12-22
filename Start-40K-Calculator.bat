@echo off
title Warhammer 40,000 - 11th Edition Visual Dice Calculator
set "APP_DIR=%~dp0"
if exist "%APP_DIR%40K Dice Calculator.exe" (
  start "" "%APP_DIR%40K Dice Calculator.exe"
  exit /b 0
)
set "INDEX_URL=file:///%APP_DIR:\=/%index.html"
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app="%INDEX_URL%" --window-size=1440,920
  exit /b 0
)
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app="%INDEX_URL%" --window-size=1440,920
  exit /b 0
)
start "" "%APP_DIR%index.html"
