# Warhammer 40,000 — 11th Edition Visual Dice Calculator

An interactive, visually rich **Warhammer 40,000 (11th Edition)** combat probability calculator, live physical D6 dice simulator, and official datasheet studio with bespoke miniature models for every unit.

## Features

- **Official 11th Edition Rules Engine (June 2026 Core Rules + December 2026 Balance Dataslate / MFM v1.7)**:
  - **Benefit of Cover (Sec. 13.08)**: Worsens incoming ranged attacker Ballistic Skill (BS) by 1 (not +1 Armor Save).
  - **Stealth & `[IGNORES COVER]` (Sec. 24.18 & Dec 2026 Errata)**: `[STEALTH]` grants Benefit of Cover and prevents `[IGNORES COVER]` from having any effect (`[TORRENT]` still auto-hits).
  - **Optional `[LETHAL HITS]`**: Choose **Auto-Optimal** (automatically declines Lethal Hits when chasing `[DEVASTATING WOUNDS]` / `[ANTI-X]` yields higher expected damage), **Always Use**, or **Decline (Off)**.
  - **Conditional Weapon Abilities**: Live evaluation against Defender keywords (e.g. `[LETHAL HITS (non-MONSTER/VEHICLE)]`, `[DEVASTATING WOUNDS (non-MONSTER/VEHICLE)]`).
  - **`[DEVASTATING WOUNDS]` (1-Model Cap)**: Mortal wounds equal to `D` bypassing saves (Feel No Pain still applies), strictly capped at 1 model per Critical Wound with no spillover.
  - **All 22 Official 11th Edition Weapon Abilities**: `[CLEAVE X]`, `[BLAST X]`, `[CLOSE-QUARTERS]`, `[HEAVY]` (`≤ 3"` movement), `[INDIRECT FIRE]` (`1–5` fail or `1–3` if Spotted & Stationary, no Hit re-rolls), `[HAZARDOUS]` (`1–2` fail in 11th Ed), `[MELTA X]` (added after Half/-1 Damage per official modifier order), `[RAPID FIRE X]`, `[SUSTAINED HITS X]`, `[TWIN-LINKED]`, `[ANTI-KEYWORD Y+]`, `[EXTRA ATTACKS]`, `[LANCE]`, `[TORRENT]`, `[PRECISION]`, `[ASSAULT]`, `[CONVERSION]`, `[ONE SHOT]`, `[PSYCHIC]`, and more.
- **HD-2D Dawn of War Battlefield Arena, Procedural Combat SFX & Live Step-by-Step Dice Console**:
  - Watch animated 60 FPS HD-2D squads rendered at their **exact 1-to-1 model counts** (1 to 30+ models in centered staggered formations) with weapon-accurate animations for all 183 ranged & melee weapons, smooth Charge Rush sprints, and dynamic melee clashes.
  - Built-in zero-dependency **Web Audio Procedural Sound Effects** (`🔊 SFX` mute toggle + volume slider) tailored to each weapon firing, charging warhorn & footsteps, chainsword revs / thunder hammer slams / power blade clashes, D6 dice rattle, deflected armor ricochets, faction-specific unit deaths (vehicle explosions, monster shrieks, Necron phase-out, Ork groans, infantry falls), and unit elimination fanfare.
  - Synchronized **step-by-step dice roll console** showing chronological rows (`ATTACKS` → `HIT` → `HIT RR` → `WOUND` → `WND RR` → `SAVE` → `DAMAGE` → `FNP`) with color-coded rounded-square D6 dice, live segmented **Wounds bars on BOTH units**, a full **Battle Dice Log & Past Battles Roll History** (inspect every die or replay any past roll), and a one-click **`⇄ 1st` Reverse First Shooter** button that flips who shoots and charges first (updating both the live duel and 10,000 simulated duels).
  - **5 Combat Modes**: **Full Duel** (both sides shoot & fight round-by-round until elimination), **Fight Duel** (both sides fight in **melee only** round-by-round until elimination, with **10,000 Simulated Melee Duels** & `⇄ 1st` strike-order reversal), **Shoot → Fight** (surviving-model carry-over, dynamic `[CLEAVE X]`, optional `2D6` Charge), **Shooting**, and **Fighting**.
- **Complete 11th Edition Roster — 1,010 Official Datasheets across All 29 Armies & Chapters + 76 HD-2D Sprites**:
  - Compiled directly from official **Wahapedia 11th Edition CSV exports (Dec 2026)** covering every non-Legends unit in **Space Marines** (plus dedicated **Blood Angels, Dark Angels, Space Wolves, Black Templars, Deathwatch** chapter rosters), **Orks**, **Chaos Space Marines**, **World Eaters**, **Death Guard**, **Thousand Sons**, **Emperor's Children**, **Chaos Daemons**, **Adeptus Custodes**, **Grey Knights**, **Astra Militarum**, **Adepta Sororitas**, **Adeptus Mechanicus**, **Imperial Agents**, **Imperial Knights**, **Chaos Knights**, **Adeptus Titanicus**, **Aeldari**, **Drukhari**, **Tyranids**, **Necrons**, **T'au Empire**, **Leagues of Votann**, and **Genestealer Cults**.
  - **76 dedicated HD-2D painted pixel-art miniature PNG sprites** (`assets/sprites/*.png`, Dawn of War × Octopath Traveler aesthetic) mapped across all 1,010 units with authentic per-unit physical tabletop heights (`heightMm`: 25mm swarms up to 340mm Titans), bespoke vector SVG fallbacks, optional **Custom Painted Model Photo upload** in `Edit Profile`, and instant Army Filter & Search.
  - Refresh the entire roster anytime with `python tools/sync_wahapedia.py --download`.
- **Visual Dice Probabilities & Live Physical D6 Roller**:
  - **Per-Stage D6 Face Probability Strips**: See the exact 1–6 die faces colored by outcome (Fail, Normal Hit/Wound, Critical, Devastating, Saved, Unsaved, Re-rolled `↻`) alongside exact stage percentages.
  - **20,000-Trial Probability Distribution Chart**: Interactive PMF bars (`P = k`) + cumulative `P(≥ k)` curve + Mean marker + live green pin showing where your latest physical roll landed.
  - **Live Physical D6 Dice Tray & Luck Analysis**: Roll every die visually with SVG pips, re-roll arrows, ability badges, and an instant luck percentile verdict (`P(= rolled)` and `P(≥ rolled)`).
- **Live Updating Datasheets & Future Balance Dataslate Sync**:
  - Inline **Edit Profile** modal updates base stats, keywords, model artwork, and weapon profiles live across Attacker and Defender.
  - **Datasheet Sync / JSON Updater** imports/exports JSON profiles (persisted in `localStorage`) so you can keep profiles synchronized whenever Games Workshop releases new Codexes or Balance Dataslates.

- **Add or Remove Enhancements (950+ Official Detachment & Custom Builder)**:
  - Equip or remove enhancements with one click on both Attacker and Defender — includes 26 curated interactive enhancements plus **925 official 11th Edition detachment enhancements** across all 29 armies/chapters, with live search and faction filtering.
  - Create and save your own custom offensive or defensive enhancements (persisted in `localStorage`) with live Base → Effective stat and weapon profile updates.
- **One-Click Windows Program Launcher**:
  - Double-click **`40K Dice Calculator.exe`** (or **`Start-40K-Calculator.bat`**) to open the calculator directly in its own standalone desktop app window with automatic local hosting and clean shutdown when closed.

## Quick Start

### Option A — One-Click Program (Windows)
Double-click **`40K Dice Calculator.exe`** (or **`Start-40K-Calculator.bat`**) in the project folder to launch the calculator immediately in a dedicated desktop app window.

To rebuild the `.exe` from source (`launcher/Program.cs`):
```powershell
powershell -ExecutionPolicy Bypass -File launcher\build-exe.ps1
```

### Option B — Browser / GitHub Pages
1. Open `index.html` directly in any modern web browser (or serve via GitHub Pages / local HTTP server).
2. Run the automated 11th Edition rules verification suite with Node.js:

```bash
node tests/engine.test.mjs
```

## Project Structure

```text
warhammer-40k-dice-calculator/
├── 40K Dice Calculator.exe  # One-click Windows desktop app launcher (built from launcher/Program.cs)
├── Start-40K-Calculator.bat # Double-clickable script launcher fallback
├── index.html               # Main application page
├── styles.css               # Dark & Light tactical cogitator theme
├── assets/
│   └── sprites/                    # 76 dedicated HD-2D painted transparent PNG miniature sprites
├── data/
│   ├── rules-11th.js               # 22 official 11th Edition weapon abilities & core rules
│   ├── datasheets-11th.js          # 58 hand-tuned flagship profiles + 29-army FACTION_META
│   ├── datasheets-roster-11th.js   # 952 additional official Wahapedia 11th Ed datasheets (1,010 total)
│   ├── enhancements-11th.js        # 26 curated interactive faction & universal enhancements
│   ├── enhancements-roster-11th.js # 925 official Wahapedia 11th Ed detachment enhancements
│   └── unit-models.js              # 76 HD-2D sprite mappings, tabletop heights (mm), & SVG fallbacks
├── engine/
│   └── dice-engine.js              # Pure 11th Edition analytical + 20,000-trial & full/melee duel engine
├── ui/
│   ├── sfx.js                      # Zero-dependency Web Audio procedural weapon, charge, melee & death SFX
│   ├── arena.js                    # 60 FPS HD-2D Dawn of War Battlefield Canvas, Wounds HUD & Dice Console
│   └── app.js                      # Interactive UI, canvas charts, live dice tray, Enhancements & JSON updater
├── tools/
│   ├── slice_sprites.py            # Chroma-key defringer & aspect-preserving sprite sheet slicer
│   └── sync_wahapedia.py           # Live Wahapedia 11th Ed CSV importer (--download refreshes full roster)
├── launcher/
│   ├── Program.cs                  # Zero-dependency C# Windows desktop launcher source
│   └── build-exe.ps1               # Reproducible .exe & icon build script
└── tests/
    └── engine.test.mjs             # Automated Node.js test suite (18 suites: rules, 1,010 units, 76 sprites, SFX)
```
