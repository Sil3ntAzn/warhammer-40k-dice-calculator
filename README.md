# Warhammer 40,000 — 11th Edition Visual Dice Calculator

An interactive, visually rich **Warhammer 40,000 (11th Edition)** combat probability calculator, live physical D6 dice simulator, and official datasheet studio with bespoke miniature models for every unit.

## Features

- **Official 11th Edition Rules Engine (June 2026 Core Rules + December 2026 Balance Dataslate / MFM v1.7)**:
  - **Attached Units — Combine Leaders & Bodyguards (Official 11th Ed Leader Rules)**: Attach any of **311 official Character Leaders** to their legal Bodyguard units directly in **Battle Forge** OR in **Unit A / Unit B** of the Dice Arena! Combines weapons, keywords, and **142 parsed "While leading" buffs** (e.g., Lieutenant `[LETHAL HITS]`, Chaplain `[LANCE]`, Judiciar `Fights First`, Technomancer `5+ FNP`, Cadre Fireblade `+1 Attacks`), allocates normal damage to Bodyguard models first while `[PRECISION]` snipes the Leader directly, renders the Leader's actual HD-2D sprite in formation inside a golden commander ring, and shows split Bodyguard + golden Leader wounds on the HUD.
  - **Dual-Unit Benefit of Cover (Sec. 13.08) & Stealth (Sec. 24.18)**: Toggle **Benefit of Cover (BS -1)** and **Stealth (Blocks `[IGNORES COVER]`)** independently on **Unit A, Unit B, or BOTH**! Live glowing cover walls render on each covered unit's battlefield flank alongside HUD `🛡️ COVER` / `👁 STEALTH` badges. Cover worsens incoming ranged BS by 1 (not +1 Armor Save), strictly clamped to `[2+, 6+]` per Sec. `03.05`.
  - **Engaged Close-Quarters Shooting (Sec. 10.06 & 24.07)**: Once units engage in Round 1 Fight Phase, Round 2+ shooting automatically restricts non-`MONSTER`/non-`VEHICLE` models strictly to `[CLOSE-QUARTERS]` weapons, allows `MONSTER`/`VEHICLE` units to shoot non-`[BLAST]` guns at `-1 to Hit` on non-`[CLOSE-QUARTERS]` weapons, and disables `[HEAVY]` while engaged (Sec. `24.16`).
  - **Fights First (Sec. 24.13) & Dead-Model Exclusion**: Official `Fights First` abilities (e.g., *Lion El'Jonson*, *Howling Banshees*, *Mephiston*) are auto-parsed across the roster and take strike priority in Round 2+ ongoing melee. Slain models are immediately excluded from all subsequent rolls (exact mixed-weapon survivor allocation) unless they have an active datasheet or stratagem **Fight-on-Death** / **Shoot-on-Death** ability (e.g., *Wraithblades 3+*, *Hellblasters 3+*).
  - **Verbatim 11th Ed `[HAZARDOUS]` (Sec. 06.03)**: Fails on unmodified `1–2`, dealing **1 Mortal Wound** (or **3 Mortal Wounds** if `MONSTER`/`VEHICLE`), allocated via Mortal Wounds rules (`06.02`, FNP applies).
  - **Optional `[LETHAL HITS]`**: Choose **Auto-Optimal** (automatically declines Lethal Hits when chasing `[DEVASTATING WOUNDS]` / `[ANTI-X]` yields higher expected damage), **Always Use**, or **Decline (Off)**.
  - **Conditional Weapon Abilities & Compound Anti-Keywords**: Live evaluation against Defender keywords including compound `ANTI-MONSTER/VEHICLE` and `[LETHAL HITS (non-MONSTER/VEHICLE)]`.
  - **`[DEVASTATING WOUNDS]` (1-Model Cap)**: Mortal wounds equal to `D` bypassing saves (Feel No Pain still applies), strictly capped at 1 model per Critical Wound with no spillover.
  - **All 22 Official 11th Edition Weapon Abilities**: `[CLEAVE X]`, `[BLAST X]`, `[CLOSE-QUARTERS]`, `[HEAVY]` (`≤ 3"` movement, unengaged), `[INDIRECT FIRE]` (`1–5` fail or `1–3` if Spotted & Stationary, no Hit re-rolls), `[HAZARDOUS]`, `[MELTA X]` (added after Half/-1 Damage per official modifier order), `[RAPID FIRE X]`, `[SUSTAINED HITS X]`, `[TWIN-LINKED]`, `[ANTI-KEYWORD Y+]`, `[EXTRA ATTACKS]`, `[LANCE]`, `[TORRENT]`, `[PRECISION]`, `[ASSAULT]`, `[CONVERSION]`, `[ONE SHOT]`, `[PSYCHIC]`, and more.
- **Battle Forge Army Builder, All 29 Codexes, 11th Ed 3-DP Multi-Detachments & Stratagems Tab (`🛡️ Army Builder & Codex`)**:
  - Built directly in the style of the official **Warhammer 40,000 App** with four dedicated views:
    - **📚 All 29 Armies & Codexes**: Visual Grand Alliance Codex library covering **all 29 official 11th Edition Armies** (**14 Imperium**, **7 Chaos**, **8 Xenos**) with painted HD-2D miniature icons, unit/detachment/stratagem counts, alliance filters, search, and one-click **Build Army**, **Codex & Detachments**, and **Stratagems** buttons.
    - **📋 Battle Forge Roster**: Muster and save multiple named armies across all 29 factions (`Incursion 1,000 · 2 DP` / `Strike Force 2,000 · 3 DP` / `Onslaught 3,000 · 4 DP`), with **official 11th Edition Multi-Detachment 3-DP stacking** (`3 DP`, `2 DP + 1 DP`, or `1 DP + 1 DP + 1 DP`), Allied Units & All-29-Armies catalog toggles, Munitorum Field Manual multi-size points tiers, Warlord assignment, combined Enhancements from all active Detachments, live muster validation, **full Army Import & Export** (`.json`, multi-army backup bundle, GW 40K App plain-text import/export, and direct shareable phone links), and **`⚔️ Send to Unit A / 🛡️ Send to Unit B`** buttons straight into the HD-2D Dice Arena!
    - **📜 Detachments & Army Rules**: Browse and mix-and-match across all **256 official 11th Edition Matched Play Detachments** — each labeled with its exact **1 DP / 2 DP / 3 DP** cost and **Force Disposition** (`Take and Hold`, `Priority Assets`, `Purge the Foe`, `Disruption`, `Reconnaissance`), with independent faction/All-29-Armies Codex browsing and live Detachment Points pips (`◆ ◆ ◆`).
    - **⚡ Stratagems Command Hub**: Inspect all **1,209 official 11th Edition Matched Play Stratagems** (10 Core Stratagems + every Detachment's official Stratagems — combining stratagems from all 1–3 stacked detachments in your army, or searching across **All 29 Armies**!) with Warhammer 40K App turn color-coding (Blue `Your Turn` / Crimson `Opponent's Turn` / Teal `Either Turn`), CP cost badges, structured `WHEN / TARGET / EFFECT / RESTRICTIONS` cards, and instant Phase, Turn, Source & keyword filters.
- **40K Competitive Meta Stats, Top Finishes & Playable Tournament Army Lists Tab (`📊 Meta Stats`)**:
  - Automatically synced daily from **[40kstats.tabletopbattles.com](https://40kstats.tabletopbattles.com/#home)** via GitHub Actions ([.github/workflows/sync-40kstats.yml](.github/workflows/sync-40kstats.yml)) and enhanced with competitive analytics:
    - **⚖️ Goldilocks Balance Zone Chart (45%–55% Shaded Target Band)**: Combines recent GT weeks (`5,012+` GT games across all 28 competitive factions) to avoid small-sample noise, flags low-sample (`<30` games) factions clearly, toggles **Real Win % (Mirror-Free)** vs **Overall Win %**, filters by Grand Alliance (`Imperium` / `Chaos` / `Xenos`), and ranks by Win %, Top 4s, 🏆 1st-Place Event Wins, Field %, Over-Rep Index (`Top 4 Share ÷ Field Share`), or TiWP (`4-0+` GT runs).
    - **📜 11th Ed Multi-Detachment Combos & Playable Top-Finish Army Lists (`144+` Lists Across All 28 Factions)**: Browse, filter (`🏆 1st Place Only`, Faction, Alliance), and full-text search across actual GT-winning army lists (search by player, event, detachment, or unit name!). Click **📜 View List**, **📋 Copy**, **💾 Export .TXT**, **📦 Export Battle Forge .JSON**, OR **🛡️ Play in Battle Forge** to auto-import that winning player's exact 11th Edition multi-detachments, units, enhancements & attached leaders so you can tweak the list, inspect its stratagems, or duel any squad in the HD-2D Arena!
    - **📅 Recent GT Events & 🧭 Meta Quadrant Matrix**: Inspect the latest 25 GT+ event podiums (`1st–4th`) and explore an interactive 2D **Field Popularity % vs Win Rate %** quadrant scatter chart (*Dominant Threats*, *Sleeper Killers*, *Popular Staples*, *Underdogs*).
- **Runs Directly on iPhone & Android + Live Shareable Links (Offline PWA)**:
  - **Live Shareable Web App**: Open or share **`https://sil3ntazn.github.io/warhammer-40k-dice-calculator/`** directly in Safari or Chrome on any phone — zero installation required!
  - **Share Exact Battles & Army Lists (`🔗 Share`)**: Tap `🔗 Share` in the Dice Arena to share a direct phone link encoding Unit A, Unit B, Attached Leaders, model counts, mode, Cover/Stealth, and First Striker — or tap `🔗 Share` in Battle Forge to share your entire army roster (including Detachment, Warlord, Enhancements & Attached Leaders). Opening the shared link on any phone loads that exact duel or imports that exact army immediately!
  - **Installable Offline Phone App (PWA)**: Powered by `manifest.webmanifest` + offline-first Service Worker (`sw.js`) — tap **Install** on Android Chrome or **Share → Add to Home Screen** on iPhone Safari to run full-screen and 100% offline at your local game store!
- **Warhammer 40K Imperial Cogitator Theme & QoL Toolkit**:
  - Styled with an **Imperial Aquila Crest**, forged-brass cogitator accents, sweeping battlefield bastion searchlights, Dark Grimdark mode (default), and **Imperial Parchment / Administratum Codex Light Mode**.
  - **One-Click QoL Tools**: `🎲 Random Duel` (picks a balanced matchup from all 1,010 official units), `📋 Copy` (copies a formatted Warhammer 40K matchup & win-odds summary to clipboard), Play/Pause toggle, and full keyboard shortcuts (`Space` Play/Pause, `→` Step Roll, `R` Fresh Battle, `S` Reverse 1st Striker, `M` Mute SFX).
- **HD-2D Dawn of War Battlefield Arena, Procedural Combat SFX & Live Step-by-Step Dice Console**:
  - Watch animated 60 FPS HD-2D squads rendered at their **exact 1-to-1 model counts** (1 to 30+ models in centered staggered formations) with weapon-accurate animations for all 183 ranged & melee weapons, smooth Charge Rush sprints, and dynamic melee clashes.
  - Built-in zero-dependency **Web Audio Procedural Sound Effects** (`🔊 SFX` mute toggle + volume slider) tailored to each weapon firing, charging warhorn & footsteps, chainsword revs / thunder hammer slams / power blade clashes, D6 dice rattle, deflected armor ricochets, faction-specific unit deaths (vehicle explosions, monster shrieks, Necron phase-out, Ork groans, infantry falls), and unit elimination fanfare.
  - Synchronized **step-by-step dice roll console** showing chronological rows (`ATTACKS` → `HIT` → `HIT RR` → `WOUND` → `WND RR` → `SAVE` → `DAMAGE` → `FNP`) with color-coded rounded-square D6 dice, live segmented **Wounds bars on BOTH units**, a full **Battle Dice Log & Past Battles Roll History** (inspect every die or replay any past roll), and a one-click **`⇄ 1st` Reverse First Shooter** button that flips who shoots and charges first (updating both the live duel and 10,000 simulated duels).
  - **5 Combat Modes**: **Full Duel** (both sides shoot & fight round-by-round until elimination), **Fight Duel** (both sides fight in **melee only** round-by-round until elimination, with **10,000 Simulated Melee Duels** & `⇄ 1st` strike-order reversal), **Shoot → Fight** (surviving-model carry-over, dynamic `[CLEAVE X]`, optional `2D6` Charge), **Shooting**, and **Fighting**.
- **Complete 11th Edition Roster — 1,010 Official Datasheets across All 29 Armies & Chapters + 121 HD-2D Sprites**:
  - Compiled directly from official **Wahapedia 11th Edition CSV exports (Dec 2026)** covering every non-Legends unit in **Space Marines** (plus dedicated **Blood Angels, Dark Angels, Space Wolves, Black Templars, Deathwatch** chapter rosters), **Orks**, **Chaos Space Marines**, **World Eaters**, **Death Guard**, **Thousand Sons**, **Emperor's Children**, **Chaos Daemons**, **Adeptus Custodes**, **Grey Knights**, **Astra Militarum**, **Adepta Sororitas**, **Adeptus Mechanicus**, **Imperial Agents**, **Imperial Knights**, **Chaos Knights**, **Adeptus Titanicus**, **Aeldari**, **Drukhari**, **Tyranids**, **Necrons**, **T'au Empire**, **Leagues of Votann**, and **Genestealer Cults**.
  - **121 dedicated HD-2D painted pixel-art miniature PNG sprites** (`assets/sprites/*.png`, Dawn of War × Octopath Traveler aesthetic) mapped by strict archetype accuracy across all 1,010 units — including faction-accurate Aircraft/Gunships (Orion Assault Dropship, Stormraven, Valkyrie, Heldrake, Dakkajet, Crimson Hunter, Razorshark, Doom Scythe, Archaeopter, Harpy), Tanks/Grav-Tanks/Transports (Caladius, Land Raider, Exorcist, Chaos Tank, Plagueburst Crawler, Dunecrawler, Battlewagon, Fire Prism, Hammerhead, Monolith, Hekaton, Goliath), Walkers/Titans, Jetbikes/Cavalry/Outriders, and authentic per-unit physical tabletop heights (`heightMm`: 25mm swarms up to 340mm Titans), with bespoke vector SVG fallbacks and optional **Custom Painted Model Photo upload** in `Edit Profile`.
  - **Automatic Daily Wahapedia 11th Edition Sync**: A scheduled GitHub Actions workflow ([.github/workflows/sync-wahapedia.yml](.github/workflows/sync-wahapedia.yml)) automatically checks `wahapedia.ru/wh40k11ed/` every day at `08:00 UTC` (and can also be triggered manually in one click), compiles any new datasheets, MFM points, detachments (1–3 DP), stratagems, enhancements & leader rules, runs all 24 verification test suites as a safety gate, updates `sw.js` cache + `data/sync-meta.json`, and redeploys your live phone/web app automatically! For local Windows copies, double-click **`Sync-Wahapedia-Now.bat`** anytime (or run `python tools/sync_wahapedia.py --download --force`).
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

### Option A — Phone & Instant Sharing (Live HTTPS PWA)
Open or send this link to any iPhone or Android phone:
- **Live App:** `https://sil3ntazn.github.io/warhammer-40k-dice-calculator/`
- **Install on Phone:** Tap **`📲 Install`** (Android) or Safari **Share → Add to Home Screen** (iPhone) for full-screen offline play.
- **Share a Duel or Army:** Click **`🔗 Share`** inside the app (even from the Windows `.exe`!) to generate a clickable phone link that loads that exact battle or imports that exact army list.

### Option B — One-Click Program (Windows)
Double-click **`40K Dice Calculator.exe`** (or **`Start-40K-Calculator.bat`**) in the project folder to launch the calculator immediately in a dedicated desktop app window. To test local PC edits over home Wi-Fi on your phone, double-click **`Start-40K-Phone-Server.bat`**.

To rebuild the `.exe` from source (`launcher/Program.cs`):
```powershell
powershell -ExecutionPolicy Bypass -File launcher\build-exe.ps1
```

### Option C — Local Browser & Automated Tests
1. Open `index.html` directly in any modern web browser.
2. Run the automated 11th Edition rules verification suite with Node.js:

```bash
node tests/engine.test.mjs
```

## Project Structure

```text
warhammer-40k-dice-calculator/
├── 40K Dice Calculator.exe     # One-click Windows desktop app launcher (built from launcher/Program.cs)
├── Start-40K-Calculator.bat    # Double-clickable script launcher fallback
├── Start-40K-Phone-Server.bat  # Local Wi-Fi server for testing PC edits directly on a phone
├── Sync-Wahapedia-Now.bat      # One-click Windows local Wahapedia 11th Ed live sync + test runner
├── .github/workflows/
│   ├── sync-wahapedia.yml          # Daily automated GitHub Actions Wahapedia sync + test gate + Pages deploy
│   └── sync-40kstats.yml           # Daily automated GitHub Actions 40kstats GT meta & Top-Finish lists sync
├── index.html                  # Main application page (PWA + Open Graph mobile share tags)
├── manifest.webmanifest        # Installable Progressive Web App manifest (iOS & Android)
├── sw.js                       # Offline-first Service Worker (precaches core app & caches sprites)
├── styles.css                  # Dark & Light tactical cogitator theme + Mobile responsive UI
├── assets/
│   ├── icons/                      # PWA Home Screen icons (192/512/Apple Touch) & 1200x630 Share Preview Card
│   └── sprites/                    # 121 dedicated HD-2D painted transparent PNG miniature sprites
├── data/
│   ├── rules-11th.js               # 22 official 11th Edition weapon abilities & core rules
│   ├── datasheets-11th.js          # 58 hand-tuned flagship profiles + 29-army FACTION_META
│   ├── datasheets-roster-11th.js   # 952 additional official Wahapedia 11th Ed datasheets (1,010 total)
│   ├── enhancements-11th.js        # 26 curated interactive faction & universal enhancements
│   ├── enhancements-roster-11th.js # 925 official Wahapedia 11th Ed detachment enhancements
│   ├── codex-11th.js               # 256 official 11th Ed Detachments (with 1-3 DP & Force Dispositions), 1,209 Stratagems, 29 Army Rules & 311 Leaders
│   ├── meta-stats-11th.js          # Auto-synced 40kstats GT win rates, Top 4 finishes, TiWP & recent GT events
│   ├── meta-lists-11th.js          # Auto-synced Top-Finish tournament army lists across all 28 factions
│   ├── meta-sync.json              # Lightweight 40kstats sync manifest for live app update checks
│   └── unit-models.js              # 121 HD-2D sprite mappings, tabletop heights (mm), & SVG fallbacks
├── engine/
│   └── dice-engine.js              # Pure 11th Edition analytical + 20,000-trial & full/melee duel engine
├── ui/
│   ├── sfx.js                      # Zero-dependency Web Audio procedural weapon, charge, melee & death SFX
│   ├── arena.js                    # 60 FPS HD-2D Dawn of War Battlefield Canvas, Wounds HUD & Dice Console
│   ├── army-builder.js             # Warhammer 40K App-style Battle Forge Roster, Detachments & Stratagems UI
│   ├── meta-stats.js               # 40K Competitive Meta Stats, Goldilocks chart, Quadrant Matrix & Playable Lists Hub
│   └── app.js                      # Interactive UI, canvas charts, live dice tray, Enhancements & JSON updater
├── tools/
│   ├── slice_sprites.py            # Chroma-key defringer & aspect-preserving sprite sheet slicer
│   ├── sync_wahapedia.py           # Live Wahapedia 11th Ed CSV importer (--download refreshes full roster)
│   └── sync_40kstats.py            # Live 40kstats.tabletopbattles.com GT winrate & Top-Finish lists auto-syncer
├── launcher/
│   ├── Program.cs                  # Zero-dependency C# Windows desktop launcher source
│   └── build-exe.ps1               # Reproducible .exe & icon build script
└── tests/
    └── engine.test.mjs             # Automated Node.js test suite (25 suites: rules, 1,010 units, 121 sprites, Army Builder, Attached Units, Meta Stats & 144 GT Lists)
```
