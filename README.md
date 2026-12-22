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
- **3 Combat Sequence Modes**:
  - **Shooting** — Full Ranged phase resolution.
  - **Fighting** — Full Melee phase resolution (with `[CLEAVE X]`, `[LANCE]`, `[EXTRA ATTACKS]`, and Charge abilities).
  - **Shooting → Fighting** — Two-phase assault carry-over! Surviving target models and remaining HP carry over trial-by-trial from Shooting into Melee, dynamically recalculating `[CLEAVE X]` on surviving models, with an optional **2D6 Charge Roll** (and CP Re-roll) bridge.
- **17 Verified 11th Edition Datasheets & Accurate Bespoke Unit Models**:
  - **Space Marines**: Intercessor Squad, Assault Intercessor Squad, Terminator Squad, Eradicator Squad, Redemptor Dreadnought
  - **Orks** *(11th Ed Codex)*: Ork Boyz, Warboss, Ghazghkull Thraka
  - **Chaos Space Marines**: Legionaries
  - **Adeptus Custodes**: Custodian Guard
  - **Astra Militarum**: Leman Russ Battle Tank
  - **Tyranids**: Termagants, Hive Tyrant
  - **Necrons**: Necron Warriors
  - **Aeldari**: Wraithguard
  - **T'au Empire**: Crisis Battlesuits
  - **Imperial Knights**: Knight Paladin
  - Every datasheet features its own bespoke faction-styled SVG miniature illustration mounted on its authentic base size, shown on both the Datasheet Card and every individual model token in the Visual Target Squad Wound Grid.
- **Visual Dice Probabilities & Live Physical D6 Roller**:
  - **Per-Stage D6 Face Probability Strips**: See the exact 1–6 die faces colored by outcome (Fail, Normal Hit/Wound, Critical, Devastating, Saved, Unsaved, Re-rolled `↻`) alongside exact stage percentages.
  - **20,000-Trial Probability Distribution Chart**: Interactive PMF bars (`P = k`) + cumulative `P(≥ k)` curve + Mean marker + live green pin showing where your latest physical roll landed.
  - **Live Physical D6 Dice Tray & Luck Analysis**: Roll every die visually with SVG pips, re-roll arrows, ability badges, and an instant luck percentile verdict (`P(= rolled)` and `P(≥ rolled)`).
- **Live Updating Datasheets & Future Balance Dataslate Sync**:
  - Inline **Edit Profile** modal updates base stats, keywords, model artwork, and weapon profiles live across Attacker and Defender.
  - **Datasheet Sync / JSON Updater** imports/exports JSON profiles (persisted in `localStorage`) so you can keep profiles synchronized whenever Games Workshop releases new Codexes or Balance Dataslates.

## Quick Start

Zero build step required:

1. Open `index.html` directly in any modern web browser (or serve via GitHub Pages / local HTTP server).
2. Run the automated 11th Edition rules verification suite with Node.js:

```bash
node tests/engine.test.mjs
```

## Project Structure

```text
warhammer-40k-dice-calculator/
├── index.html               # Main application page
├── styles.css               # Dark & Light tactical cogitator theme
├── data/
│   ├── rules-11th.js        # 22 official 11th Edition weapon abilities & core rules
│   ├── datasheets-11th.js   # 17 verified 11th Edition datasheets across 10 factions
│   └── unit-models.js       # 17 bespoke miniature SVG models
├── engine/
│   └── dice-engine.js       # Pure 11th Edition analytical + 20,000-trial simulation engine
├── ui/
│   └── app.js               # Interactive UI, canvas charts, live dice tray & JSON updater
└── tests/
    └── engine.test.mjs      # Automated Node.js test suite for 11th Ed rules accuracy
```
