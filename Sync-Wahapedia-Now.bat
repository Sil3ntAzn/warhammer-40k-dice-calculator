@echo off
title Warhammer 40K Dice Arena - Sync Latest Wahapedia 11th Ed Data
color 0B
cd /d "%~dp0"

echo.
echo =======================================================================
echo   WARHAMMER 40,000 (11TH ED) - LIVE WAHAPEDIA AUTO-SYNC
echo =======================================================================
echo.
echo   Downloading latest official 11th Edition datasheets, points,
echo   detachments (1-3 DP), stratagems, enhancements & leaders from
echo   https://wahapedia.ru/wh40k11ed/ ...
echo.

python tools\sync_wahapedia.py --download --force --bump-sw
if errorlevel 1 (
  echo.
  echo   [ERROR] Sync failed. Check your internet connection and try again.
  pause
  exit /b 1
)

echo.
echo   Running automated 11th Edition rules verification suite...
node tests\engine.test.mjs
if errorlevel 1 (
  echo.
  echo   [WARNING] Tests reported an issue after sync. Review output above.
  pause
  exit /b 1
)

echo.
echo   [SUCCESS] Local app is now 100%% synced with the latest Wahapedia 11th Ed data!
echo   Tip: The hosted phone app at https://sil3ntazn.github.io/warhammer-40k-dice-calculator/
echo        also auto-syncs with Wahapedia every day automatically via GitHub Actions.
echo.
pause
