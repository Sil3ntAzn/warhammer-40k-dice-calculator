@echo off
title Warhammer 40K Dice Arena - Local Wi-Fi Phone Server
color 0E
cd /d "%~dp0"

echo.
echo =======================================================================
echo   WARHAMMER 40,000 (11TH ED) - LOCAL WI-FI PHONE SERVER
echo =======================================================================
echo.
echo   TIP: Your app is also live on GitHub Pages for instant phone sharing:
echo   https://sil3ntazn.github.io/warhammer-40k-dice-calculator/
echo.
echo   Use this script if you want to open LOCAL edits from your PC directly
echo   on your iPhone or Android phone on the same Wi-Fi network.
echo.

for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -notmatch 'Loopback|vEthernet|WSL|Virtual' -and $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1 -ExpandProperty IPAddress)"`) do set LAN_IP=%%I

if "%LAN_IP%"=="" (
  echo   Local URL:  http://localhost:4040/
) else (
  echo   Open this URL on your phone ^(same Wi-Fi^):
  echo.
  echo       http://%LAN_IP%:4040/
  echo.
  echo   On this PC: http://localhost:4040/
)

echo   Press CTRL+C in this window to stop the server.
echo =======================================================================
echo.

set "PYCMD="
where py >nul 2>&1 && (
  py -3 --version >nul 2>&1 && set "PYCMD=py -3"
)
if not defined PYCMD (
  where python >nul 2>&1 && (
    python --version >nul 2>&1 && set "PYCMD=python"
  )
)
if not defined PYCMD (
  where python3 >nul 2>&1 && (
    python3 --version >nul 2>&1 && set "PYCMD=python3"
  )
)
if not defined PYCMD (
  echo   [ERROR] Python 3 was not found on PATH. Install Python 3 or open the live web app:
  echo   https://sil3ntazn.github.io/warhammer-40k-dice-calculator/
  pause
  exit /b 1
)

%PYCMD% -m http.server 4040 --bind 0.0.0.0
pause
