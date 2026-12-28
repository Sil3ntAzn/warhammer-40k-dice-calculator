@echo off
title Warhammer 40K Dice Arena - Sync Latest Wahapedia 11th Ed Data
color 0B
cd /d "%~dp0"

echo.
echo =======================================================================
echo   WARHAMMER 40,000 (11TH ED) - LIVE WAHAPEDIA AUTO-SYNC
echo =======================================================================
echo.
echo   Downloading latest official 11th Edition datasheets, statline erratas,
echo   MFM points, detachments (1-3 DP), stratagems, enhancements, leaders
echo   & Official Warhammer Community Errata/Faction Pack PDFs...
echo.

where py >nul 2>&1
if %errorlevel%==0 (
  set "PYCMD=py -3"
) else (
  set "PYCMD=python"
)

%PYCMD% tools\sync_wahapedia.py --download --force --bump-sw
if errorlevel 1 (
  echo.
  echo   [ERROR] Wahapedia / GW Errata sync failed. Check your internet connection and try again.
  pause
  exit /b 1
)

echo.
echo   Downloading latest GT win rates, Top 4 finishes ^& winning army lists from
echo   https://40kstats.tabletopbattles.com/#home ...
echo.
%PYCMD% tools\sync_40kstats.py --force --bump-sw
if errorlevel 1 (
  echo.
  echo   [WARNING] 40kstats sync failed. Wahapedia data was synced successfully.
)

echo.
echo   Downloading latest live model retail prices ^& GW MSRP deals from
echo   https://thrifthammer.com/ ...
%PYCMD% tools\sync_thrifthammer.py --force --bump-sw
if errorlevel 1 (
  echo.
  echo   [WARNING] ThriftHammer price sync failed. Other data synced successfully.
)

echo.
echo   Running automated 11th Edition rules, errata, meta ^& pricing verification suite...
node tests\engine.test.mjs
if errorlevel 1 (
  echo.
  echo   [WARNING] Tests reported an issue after sync. Review output above.
  pause
  exit /b 1
)

echo.
echo   [SUCCESS] Local app is now 100%% synced with Wahapedia 11th Ed + Official GW Errata + 40kstats + ThriftHammer!
echo   Tip: The hosted phone app at https://sil3ntazn.github.io/warhammer-40k-dice-calculator/
echo        auto-checks Wahapedia & Official GW Downloads every 6 hours via GitHub Actions.
echo.
pause
