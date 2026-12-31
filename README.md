# Warhammer 40,000 — 11th Edition HD-2D Visual Dice Arena & Battle Forge (`v7.9.0`)

An interactive, beginner-friendly **Warhammer 40,000 (11th Edition, Dec 2026)** HD-2D combat simulator, 16,000-trial Mathhammer, 2–3v1 Focus Fire, Split-Fire Optimizer & CP/Buff ROI calculator, Battle Forge Army Builder across all 29 Codexes (with 5–0 GT Winner Diff & Crusade Narrative Tracker), Live Game-Day Tabletop Scoreboard, `60"×44"` Deployment Map (GW Layouts 1–8, Inch Ruler & Turn-1 Charge Threat Zones) & RTT/GT Tournament Pack, live ThriftHammer retail pricing tracker, Offline QR Share & Full Profile Backup, and Competitive GT Meta Stats Hub — running standalone on Windows, iPhone, Android, and desktop browsers (100% offline PWA capable).

**Live Phone & Web App:** [https://sil3ntazn.github.io/warhammer-40k-dice-calculator/](https://sil3ntazn.github.io/warhammer-40k-dice-calculator/)

## Key Features

- **Illustrated battlefields and equipped weapons.** Switch between Hive Ruins, Mars Forge, Fenris Ice, and Tomb World above the battlefield. Supported arena sprites change with equipped ranged weapons and fire from their drawn barrels. Bookmarks and shared matchup links carry your loadouts.
- **Warhammer field console.** Watch the active weapon and attack type in the battlefield HUD. Projectiles and melee effects follow the profile and represent hits and misses from the live roll.
- **Target Odds and quick matchups.** Try cover, charge rerolls and wounded defenders under **What-if conditions**. Use the **Range sweep** chart to mark sampled distances that meet an odds threshold, or compare builds across a **Defender shortlist**. Save the full setup, download an importable comparison file, or export a PNG results card. A **Full Profile Backup** also includes saved comparisons.
- **Recorded battlefield replays.** Switch to **Dice only** to keep wounds, dice and playback in view. Filter moments by weapon, side or highlight, then browse **Event results** for before-and-after wounds and model counts. **Share segment** exports just the selected events. The **Replay library** can resume an exact dice step, and a **Full Profile Backup** carries your bookmark names and notes.
- **Game Day Setup and Match Notes.** Pick two saved Battle Forge armies, their Force Dispositions, a deployment, and an optional Twist. The Scoreboard, Map, and Live Units share that match. Save round notes to Match History with snapshots of both rosters, then filter past games by opponent faction, mission, or note text.

- **🧭 New to Warhammer 40K? Interactive Primer & Live 7-Step Website Tour**:
  - Click **`🧭 New to 40K?`** in the **Tools** menu for a zero-experience plain-English walkthrough of Warhammer 40,000 (what the game is, points budgets, the 5 Turn Phases, and dice/stat decoding), then launch the **60-Second Live Guided Spotlight Tour** that walks step-by-step across the Dice Arena, Combat Modes, Unit Cards, Battle Forge Army Builder, and Meta Stats!
  - Switch anytime between **✨ Beginner View** (clean, streamlined cards) and **⚙️ Full Tabletop View** (expanded reference matrices & full rules prose), and hover or click any Core/Faction `[ABILITY]` pill for instant plain-English explanations.
- **Official 11th Edition Combat Engine (June 2026 Core Rules + Dec 2026 Balance Dataslate / MFM)**:
  - **Separate Bodyguard, 👑 Primary Leader & ✚ Support Wound Pools**: Attach up to **1 Primary Leader (`24.22`) + 1 Support Character (`24.34`)** across **311 official Leaders & 56 Support/Co-Leaders**. Bodyguard, Primary Leader, and Support Character wounds are tracked in **completely separate wound pools & HUD bars** (exact per-character Wounds, never averaged!) in both live battles and 10,000-trial simulations — normal attacks hit Bodyguards first until wiped while `[PRECISION]` targets Characters directly!
  - **Full Core Combat Tactics & Special Rules**:
    - **`[ONE SHOT]`** weapons fire once per battle and are tracked across multi-round duels.
    - **`Deadly Demise X`** triggers D6-on-6 Mortal Wound explosions automatically when Vehicles/Monsters are destroyed.
    - **Combat Distance (`6"`–`48"`), `Lone Operative (12"/15")` & `Battle-shocked`**: Optional Engagement Distance selector auto-enforces weapon Max Range, Half-Range (`[RAPID FIRE]` / `[MELTA]`), and `Lone Operative` across all **41 official Lone Operative datasheets**; `😱 Battle-shocked` enforces `OC = 0` and disables all Stratagems with 1-click `🛡️ Insane Bravery (1 CP)` clear!
    - **1-Click Canonical Target Benchmark Matrix (`🎯 Target Benchmark`), `🔥 Focus Fire (2–3v1)`, `⚖️ Compare Builds (A vs A')`, `🔁 3-Round Attrition Forecast`, `⚡ CP & Buff ROI ("Is It Worth 1 CP?")`, `🎲 2D6 Charge & 9" Deep Strike Odds` & Saved-Army Unit Picker**: Test Unit A against 7 canonical profiles (**GEQ** → **Titanic Knight**), run **2–3v1 Focus Fire** with shareable URLs, pin & compare **side-by-side Loadouts/Leaders**, forecast **3-Round survival & wipe probabilities** (accounting for Between-Round Regeneration & `[ONE SHOT]` depletion!), rank every Offensive & Defensive buff/stratagem by exact marginal wounds added or saved per 1 CP, check exact **2D6/3D6 Charge & 9" Deep Strike** odds, and load configured units straight from Battle Forge!
    - **🏆 Live Game-Day Scoreboard (Official *Chapter Approved 2026–27* Deck) + 📡 Live Phone-to-Phone Scoreboard Sync, 🗺️ `60"×44"` Deployment Map, 🎲 120-D6 Live Dice Roller, 📈 Match History & 🏆 Weekend Tournament Pack (`🏆 Scoreboard`)**: Phone-first 11th Ed companion with **zero-login Live Phone-to-Phone Sync (`📡 Link Phones`)** via scannable QR code & 6-char room code (Direct WebRTC P2P + EMQX/HiveMQ WSS + Port-443 firewall-safe fallback + **Offline QR Snapshot** for zero-signal basements, Shared / Seat-Locked P1-P2 / Spectator modes, anchor-synced Chess Clocks & **🕵️ Simultaneous Secret 11th Ed Force Disposition Reveal**!), official **`45 Primary / 45 Secondary / 10 Battle Ready = 100 VP`** scoring (15 VP/round cap, 20 VP Fixed-card cap), all **5 Official Force Dispositions × 25 Asymmetric Primary Missions**, all **6 Official Twist Cards** + **`🎲 Roll Match`** synced straight to the **`🗺️ 60"×44"` Deployment Map**, all **18 Official *Chapter Approved 2026–27* Secondary Mission Cards** (strict **4 Fixed-eligible** + **14 Tactical-only**, **＋ Physical Card Picker**, Round-1 *Defend Stronghold* auto-redraw, free *When Drawn* redraws & once-per-battle *New Orders* `-1 CP`), live **⚡ Army Detachment Stratagems** loaded straight from Battle Forge, **15-Step Undo**, **Live 120-D6 Tabletop Fast-Roll Dice Tray** (variable dice expressions + live Scoreboard CP sync!), **Offline Personal Match History & Win-Rate Career Dashboard**, and a **3-Round RTT / 5-Round GT / 6-Round Super-Major Tournament Pack** with 1-click Live Scoreboard round imports & Discord/BCP recap export!
    - **📊 Whole-Army Auditor, 🧠 Smart ThriftHammer Upgrade Recommender, 🎨 Hobby Battle Ready Painting Tracker, ⚔️ Army-vs-Army Matchup Heatmap, 🏆 Compare My Army vs Top-Finish GT List & 🤝 Opponent Briefing Card (Battle Forge)**: Audits your entire saved roster across 7 profiles, tracks per-unit hobby progress (**`📦 Unbuilt → 🔧 Built → 🩶 Primed → 🎨 Battle Ready`** auto-synced to `+10 VP Battle Ready` on the Scoreboard!), recommends legal gap-fixing upgrades sorted by punch & ThriftHammer street price, generates a clickable **Unit × Unit Matchup Heatmap** against saved armies or any of the **226 GT Lists**, diffs your roster side-by-side against any **5–0 GT Winner** (Shared Core, GT Tech Picks w/ 1-click `+ Add`, Role Split & ThriftHammer Cost Gap), and builds a 1-click printable **Pre-Game Opponent Gotcha Briefing**!
    - **📸 Real-Life Painted Miniature Photo Upload**: Snap or upload photos of your own painted miniatures directly on Unit A / Unit B cards (auto-compressed & saved offline) to watch your real models fight on the HD-2D Arena and appear across Battle Forge!
    - **Unified 11th Ed Core Stratagems + `🎲 Command Re-roll (1 CP)`**: Toggling `FIRE OVERWATCH (1 CP)`, `EXPLOSIVES (1 CP)` (*Grenades*, `6D6` on `4+` MW), `CRUSHING IMPACT (1 CP)` (*Tank Shock*, `T D6` on `5+` MW, max 6), or **`COMMAND RE-ROLL (1 CP)`** (1 free Save re-roll / Damage-or-Wound re-roll / Charge re-roll per phase) in either the Arena Tactics Strip or the Core Stratagems drawer stays 100% synced and fires identically in live battles & 10,000-trial Mathhammer!
    - **`💚 Between-Round Regeneration`** (auto-detects Necrons *Reanimation Protocols D3* & attached Apothecary *Narthecium +1 Bodyguard* in Round 2+, with manual override).
    - **`☠️ Fight on Death`** (visible condition selector + live HUD badge, auto-detecting abilities, stratagems, or manual `4+ / 3+ / 2+ / Always` override).
    - **Dual-Unit Benefit of Cover (Sec. `13.08`, BS `-1`) & Stealth (Sec. `24.18`, blocks `[IGNORES COVER]`)**, **Engaged Close-Quarters Shooting (`10.06`)**, **Fights First (`24.13`)**, **Firing Deck X (`24.14`)** mix-and-match embarked passengers, **Official 40K App Multi-Profile Weapon Switchers (`➤ Strike / Sweep`)**, **Dice (`D3`) vs Flat (`3`) styling**, **Verbatim 11th Ed `[HAZARDOUS]`**, **Optional `[LETHAL HITS]`**, and **All 23 Official 11th Edition Weapon Abilities**.
- **60 FPS HD-2D Dawn of War Arena, 4 Selectable Battlefield Biomes, 916 Bespoke Hand-Inked Sprites (100% Zero Intra-Faction Duplicates!) & Procedural Combat SFX**:
  - Switch between **4 Grimdark Battlefield Biomes** (**🌆 Hive City Ruins**, **🔴 Mars Forge World**, **❄️ Fenris Ice World**, **💚 Necron Tomb World**) with live reactive Cover walls, drifting Stealth shrouding mist, and Deadly Demise double shockwaves!
  - **916 unique hand-inked HD-2D painted transparent PNG sprites** (`assets/sprites/*.png`, **0 MD5 duplicates & 0 intra-faction duplicates across ALL 29 armies / 1,019 Matched Play datasheets!**) — every single Matched Play unit across all 29 armies has its own bespoke lore-accurate miniature sprite, including all 4 Legio Mortis / Black Legion *Chaos Titan Legions* God-Machines (*Chaos Warhound*, *Chaos Reaver*, *Chaos Warbringer Nemesis*, *Chaos Warlord*), *Seraptek Heavy Construct with Synaptic Obliterators*, *Drop Pod*, *Spore Mines*, *Mucolid Spores*, *Aegis Defence Line*, *Cyclops Demolition Vehicle*, *Feculent Gnarlmaw*, *Skull Altar*, *Tidewall Shieldline*, *Kratos Heavy Assault Tank*, all 11th Ed Exodite Drakesteeds, Necron Destroyer Cult & Tesseract Vault, Aeldari Phantom/Revenant Titans & Lhykhis, Da Red Gobbo's Squigmobile, all 4 Ogryn variants, all 23 Imperial Knights & 20 Chaos Knights, and all 6 Chaos Daemon Princes!
  - **7 Combat Modes**: **Full Duel**, **Shoot Duel**, **Fight Duel**, **Shoot → Fight**, **Shooting**, **Shoot to Wipe (One-Way Shooting Until Elimination)**, and **Fighting** — with `⇄ 1st` strike-order reversal, step-by-step D6 dice console, Battle Dice Log & Past Battles Replay, and zero-dependency Web Audio SFX.
- **Battle Forge Army Builder & All 29 Codexes (`🛡️ Army Builder & Codex`)**:
  - Muster armies across **all 29 official 11th Edition Armies** (**1,272 total official datasheets**: **1,019 Matched Play** including all 4 *Chaos Titan Legions* God-Machines + **253 toggleable `📜 Warhammer Legends`** units, plus **Official GW MFM `v1.7` Progressive Copy Pricing across 431 units** and **28 Assigned Agents Allied MFM pricing tables**!), **256 Matched Play Detachments** with 1–3 DP costs & Force Dispositions, **1,213 Stratagems**, **808+ Enhancements** with official per-model eligibility & full readable text in Wargear/Stats!
  - **Printable Game-Day Tabletop Cheat Sheet (`🖨️ Print / PDF`)** & **Complete Share Links**: Print or save a clean ink-friendly tabletop stat/wargear/enhancement/stratagem cheat sheet directly from Battle Forge, and share Army URLs that preserve custom wargear loadouts AND embarked Firing Deck transports!
  - **Complete 11th Ed Mustering Rules Validation**:
    - **Dynamic Detachment `BATTLELINE` Grants (Max 6 Copies)** across all **20 official detachments** (*Orks Runt Swarm* 6× Gretchin, *Bridgehead Strike* Warlord-conditional 6× Tempestus Scions, *Spearhead-At-Arms* 6× Armigers, *Houndpack Lance* 6× War Dogs, etc.).
    - **Universal Imperium & Chaos Allies + 11 Cross-Faction Allied Detachments**: Full official muster validation for **Freeblades** (Imperium: 1 Titanic Knight OR up to 3 Armigers), **Dreadblades** (Chaos: 1 Titanic Knight OR up to 3 War Dogs), **Assigned Agents** (Imperium: Retinue / Character / Requisitioned caps scaled by 1K / 2K / 3K pts), **Adeptus Titanicus** (Imperium: max 1 Titan), plus all **11 Allied Detachments** (*Brood Brother Auxilia*, *Shadow Legion*, *Questor Forgepact*, *Iconoclast Fiefdom*, *Final Day*, *Reaper's Wager*, *Tallyband Summoners*, *Carnival of Excess*, *Changehost of Deceit*, *Khorne Daemonkin*, *Deathwatch Support*) with live Allied Budget bars!
- **Live ThriftHammer Model & Entire Army Retail Pricing**:
  - Automatically synced from **[ThriftHammer.com](https://thrifthammer.com/)** (`1,037 / 1,272` total datasheets priced, incl. **96%+** of Matched Play kits + Warhammer Legends!) — displays live best US street prices, box-scaled multi-model costs, and **Entire Army Buy Cost** (best street price vs GW MSRP & total savings) in Battle Forge!
- **40K Competitive Meta Stats & 226 Playable GT Lists (`📊 Meta Stats`)**:
  - Auto-synced daily from **[40kstats.tabletopbattles.com](https://40kstats.tabletopbattles.com/#home)** with the **45%–55% Goldilocks Balance Chart**, Over-Rep Index, Meta Quadrant Matrix, and **226 playable Top-Finish GT lists** you can import into Battle Forge in 1 click!
- **📡 Live Warhammer 40K Rules, Official GW Errata & 6-Hourly Auto-Sync + Day-0 Core Rule Overrides**:
  - Open **`📖 Rules → 📡 Live Errata`** (or **`Datasheets`**) anytime to inspect live sync status across **all 5 automated feeds**: **Official GW `40k-rules.warhammer-community.com` Live Rules & MFM `v1.7`** (direct live Munitorum Field Manual points, **431 progressive copy-pricing brackets**, **28 Assigned Agents allied cost tables**, Core Rules & Event Companion Errata log, and direct per-faction `/updates` links), **Official Warhammer Community 40K Downloads API** (**30** direct Core Rules, Universal Rules Updates, Event Companions, all **21 Faction Packs** & **3 Legends PDFs**), **Wahapedia 11th Edition Compendium** (full statline & weapon profile erratas across **100% of all 1,272 units including all 58/58 flagship profiles & 253 Warhammer Legends**, detachments, stratagems, enhancements & leaders), **Chapter Approved 2026–27 Mission Deck hash tracking**, **40kstats GT Meta**, and **ThriftHammer USD Pricing**.
  - **Battle Forge Saved-Army Errata Drift Banner & Inline `📡 Errata` Unit Pills**: Automatically flags units in your saved Battle Forge armies affected by the latest MFM points, statline, or weapon erratas (and warns immediately if an MFM points bump pushes a list over its battle-size cap!), plus clickable **`📡 Errata`** pills on recently changed units in both Battle Forge and the Dice Arena that open a focused Unit Errata Spotlight diff!
  - **Every 6 Hours Cloud Auto-Sync**: GitHub Actions checks **Official GW `40k-rules.warhammer-community.com`**, **Official GW Downloads API**, AND **Wahapedia `Last_update.csv`** every 6 hours, authoritatively applies live GW MFM points & progressive/allied brackets, computes a structured **Auto-Detected Errata & Balance Dataslate Diff Log**, passes all **65 verification suites**, bumps the offline PWA cache, and deploys live automatically — while desktop & phone PWAs silently check for updates on boot AND whenever you reopen the app!
  - **⚡ Day-0 Core Rules Errata Overrides**: If GW drops a brand-new Core Rules Errata or Balance Dataslate mid-tournament, flip any of 7 live Dice Engine dials immediately (Benefit of Cover `BS -1` vs `+1 Save`, Stealth blocking `[IGNORES COVER]`, `[DEVASTATING WOUNDS]` 1-model cap vs spillover, `[HAZARDOUS]` fail threshold `1–2` vs `1` & Infantry MW, Fire Overwatch `6+` vs `5+`, `[INDIRECT FIRE]` unspotted floor) with instant recalculation, `📖 Rules ⚡N` indicator, Full Profile Backup persistence, and 1-click Reset to Official 11th Edition.
- **Phone-Ready Offline PWA, 📱 Tabletop QR Code Share, 📦 Full Profile Backup & 6-Hourly Auto-Sync**:
  - Click **`🔗 Share`** anywhere to copy a live phone link AND display an **instant offline scannable QR Code** for opponents standing across the table, plus **One-Click Full Profile Backup / Restore** (`.json` containing all Battle Forge armies, Hobby Painting progress, Career Match History, Scoreboard, 60"×44" Map & Custom Mini Photos!). Includes Tournament Chess-Clock countdown presets (`1h 30m` / `1h 15m` / `1h 00m`) with soft 15-min / 5-min / Time-Up audio alerts, offline iPhone/Android PWA install, Windows `.exe` launcher, and daily GitHub Actions auto-sync for Wahapedia, ThriftHammer, and 40kstats.

## Quick Start

### Option A — Phone & Instant Sharing (Live HTTPS PWA)
- **Live App:** `https://sil3ntazn.github.io/warhammer-40k-dice-calculator/`
- **Install on Phone:** Tap **`📲 Install`** (Android) or Safari **Share → Add to Home Screen** (iPhone).

### Option B — One-Click Windows Portable App
Double-click **`40K Dice Calculator.exe`** (or **`Start-40K-Calculator.bat`**) to launch in a standalone desktop window. To test local PC edits on your phone over Wi-Fi, run **`Start-40K-Phone-Server.bat`**.

### Option C — Local Browser & Automated Verification Tests
Serve the repository from its root with Python 3 and open [localhost:8000](http://localhost:8000/).

```bash
python -m http.server 8000 --bind 127.0.0.1
```

Run the verification suite with Node.js.

```bash
node tests/engine.test.mjs
```
Runs **automated verification test suites** covering Direct Official GW `40k-rules.warhammer-community.com` `v1.7` live sync, 431 Progressive Copy-Pricing brackets, 28 Assigned Agents Allied pricing tables, 4 Chaos Titan Legions God-Machines + `FRAME` keyword errata, GW `v1.7` Combined-Unit `[HAZARDOUS]` FAQ, all 30 Official GW Downloads PDFs, dedicated `Seraptek Heavy Construct with Synaptic Obliterators`, 8 restored Matched Play unarmed units, 253 Warhammer Legends datasheets (`1,272` total official units), 916 uniform 256px hand-inked HD-2D sprites (0 intra-faction duplicates across all 29 armies), 58/58 flagship live weapon & statline errata sync, Battle Forge saved-army errata drift detection, Mission Deck hash tracking, Live GW Official Downloads & Wahapedia 6-hourly errata sync, auto-diff changelog generation, all 7 Day-0 Core Rules Errata engine overrides, 11th Edition combat rules, Engagement Range `[BLAST]` lockout & special-ability exceptions, Live Phone-to-Phone Scoreboard Sync, One-Way Shoot to Wipe, Split-Fire Target Optimizer, Turn-1 Movement+Charge Threat Zones, Crusade Narrative Tracker (XP/Ranks/Honours/Scars/Supply/RP), exact Squads-Needed-to-Wipe breakpoints, GW Layouts 1–8 + Interactive Map Inch-Measure Ruler, Phone Screen Wake Lock & Haptic Feedback, CP & Buff ROI sensitivity, Battle Forge vs GT Winner Diff, Weekend RTT/GT Tournament Pack, Offline ISO QR Code Share & Full Profile Backup, Army-vs-Army Matchup Heatmap, Opponent Pre-Game Briefing/Gotcha Card, Live Tabletop Fast-Roll Dice Tray (120 D6 + clickable Command Re-roll), Smart ThriftHammer Roster Upgrade Recommender, Offline Painted Miniature Photo Store, Whole-Army Lethality & Reserves Auditor, Side-by-Side Build Comparator, 60"×44" Tabletop Deployment Map & 9" Deep Strike Screener, Personal Match History Win-Rate Tracker, 4 Arena Battlefield Biomes, separate Bodyguard/Leader/Support wound pools, Focus Fire (2–3v1) sequential damage & share links, exact 2D6/3D6 Charge & 9" Deep Strike odds, Live Game-Day Tabletop Scoreboard Primary/Secondary Mission Deck, VP caps, Undo & chess clocks, Combat Distance & Lone Operative, Battle-shock, Target Benchmark Matrix, unified Core Stratagems + `Command Re-roll`, `[ONE SHOT]`, `Deadly Demise`, `Fire Overwatch`, `Grenades`, `Tank Shock`, Regeneration, Universal Allies, complete Army & Arena Share links, printable Cheat Sheets, ThriftHammer pricing, Meta Stats & 226 GT lists, nightly auto-sync cache preservation, and the New-to-40K Guided Tour.

Run the Chromium browser checks with Python 3 and Node.js installed.

```bash
npm ci
npx playwright install chromium
npm run test:browser
```

## Project Structure

```text
warhammer-40k-dice-calculator/
├── 40K Dice Calculator.exe         # One-click Windows desktop app launcher
├── Start-40K-Calculator.bat        # Script launcher fallback
├── Start-40K-Phone-Server.bat      # Local Wi-Fi server for phones
├── Sync-Wahapedia-Now.bat          # One-click Windows Wahapedia sync + test runner
├── .github/workflows/
│   ├── sync-wahapedia.yml          # Daily Wahapedia 11th Ed sync + test gate + Pages deploy
│   ├── sync-40kstats.yml           # Daily 40kstats GT winrate & Top-Finish lists sync
│   └── sync-thrifthammer.yml       # Automated ThriftHammer live USD pricing sync
├── index.html                      # Main app (PWA, Open Graph tags, New-to-40K Tour overlay)
├── manifest.webmanifest            # Installable PWA manifest
├── sw.js                           # Pre-caches the app shell and preserves downloaded sprites across updates
├── styles.css                      # Imperial Cogitator Dark/Light theme + Print & Mobile UI
├── assets/
│   ├── icons/                      # PWA Home Screen icons & Share Preview Card
│   └── sprites/                    # 916 unique hand-inked HD-2D transparent 256px PNG sprites
├── data/
│   ├── rules-11th.js               # 23 official 11th Ed weapon abilities & core rules
│   ├── datasheets-11th.js          # 58 flagship profiles + 29-army FACTION_META
│   ├── datasheets-roster-11th.js   # 961 Wahapedia + GW MFM 11th Ed Matched Play datasheets (1,019 total)
│   ├── datasheets-legends-11th.js  # 253 official 11th Ed Warhammer Legends datasheets (1,272 total)
│   ├── enhancements-11th.js        # Curated interactive enhancements
│   ├── enhancements-roster-11th.js # 808 official 11th Ed detachment enhancements
│   ├── codex-11th.js               # 256 Detachments, 1,213 Stratagems, 311 Leaders, 431 GW Progressive Costs & 28 Allied Tables
│   ├── unit-prices-thrifthammer.js # Live ThriftHammer best US street vs GW MSRP pricing
│   ├── meta-stats-11th.js          # Auto-synced 40kstats GT win rates, Top 4s & events
│   ├── meta-lists-11th.js          # 226 playable Top-Finish GT army lists
│   └── unit-models.js              # 916 HD-2D sprite mappings, tabletop heights (mm) & SVG fallbacks
├── engine/
│   ├── dice-engine.js              # Pure 11th Ed combat, separate-wound-pool, Focus Fire & duel engine
│   └── simulation-worker.js        # Runs Arena odds calculations off the browser UI thread
├── ui/
│   ├── sfx.js                      # Zero-dependency Web Audio combat SFX
│   ├── arena.js                    # 60 FPS HD-2D Battlefield Canvas, 4 Biomes, Separate Wounds HUD & Dice Console
│   ├── army-builder.js             # Battle Forge Roster, Whole-Army Auditor, 29 Codexes, Allies & Validation UI
│   ├── tabletop-map.js             # Interactive 60"x44" Deployment Map, GW Layouts 1–8, WTC Terrain, Inch Ruler & 9" Screener
│   ├── fast-roller.js              # Live Tabletop 120-D6 Fast-Roll Dice Tray + Clickable Command Re-roll
│   ├── scoreboard.js               # Live Game-Day Scoreboard (CP, 100 VP, Secondary Deck, Chess Clock & RTT/GT Pack)
│   ├── meta-stats.js               # Competitive Meta Stats & Playable GT Lists UI
│   ├── qr.js                       # Zero-dependency Offline ISO/IEC 18004 QR Code Generator
│   └── app.js                      # Interactive UI, Charts, CP ROI, Focus Fire, Build Compare, Backup & Guided Tour
└── tests/
    ├── engine.test.mjs             # Automated Node.js verification suites
    └── browser/                    # Chromium tests for Arena, offline and Game Day workflows
```
