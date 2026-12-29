#!/usr/bin/env python3
"""
Warhammer 40,000 HD-2D Sprite Sheet Slicer & Chroma-Key Defringer
Slices the 7 generated HD-2D sprite sheets into 58 crisp, transparent, bottom-anchored
256x256 RGBA PNG sprites in assets/sprites/<unit-id>.png, plus a labeled contact sheet
for visual QA.
"""
import os
import sys
import glob
from collections import defaultdict
import numpy as np
from PIL import Image, ImageDraw

ARTIFACT_DIR = r"C:\Users\hermb\.gemini\antigravity\brain\e14a529d-8cf1-4903-90bb-0dbe4f0ff97a"
PROJECT_DIR = r"d:\warhammer-40k-dice-calculator"
OUT_DIR = os.path.join(PROJECT_DIR, "assets", "sprites")
CONTACT_PATH = os.path.join(ARTIFACT_DIR, "scratch", "sprite_contact_sheet.png")

# Each entry: (filename_pattern, rows, cols, key_color, slot_ids_row_major)
SHEETS = [
    (
        "space_marine_hd2d_spritesheet_3x3_*.jpg",
        3, 3, "green",
        [
            "sm-intercessor-squad", "sm-assault-intercessors", "sm-hellblasters",
            "sm-bladeguard", "sm-terminator-squad", "sm-eradicator-squad",
            "sm-redemptor-dreadnought", "sm-ballistus-dreadnought", "sm-gladiator-lancer",
        ],
    ),
    (
        "ork_deathguard_3x3_spritesheet_v2_*.jpg",
        3, 3, "magenta",
        [
            "ork-boyz", "ork-nobz", "ork-meganobz",
            "ork-flash-gitz", "ork-deff-dread", "ork-warboss",
            "ork-ghazghkull", "dg-plague-marines", "dg-mortarion",
        ],
    ),
    (
        "chaos_hd2d_sprites_3x3_*.jpg",
        3, 3, "green",
        [
            "csm-legionaries", "csm-chosen", "csm-forgefiend",
            "csm-abaddon", "we-berzerkers", "we-angron",
            "ts-rubric-marines", "ts-magnus", "ck-war-dog-brigand",
        ],
    ),
    (
        "warhammer_imperium_spritesheet_3x3_*.jpg",
        3, 3, "green",
        [
            "custodes-guard", "custodes-allarus", "gk-terminators",
            "gk-dreadknight", "as-battle-sisters", "as-paragon-warsuits",
            "admech-skitarii", "admech-kataphron", "ik-armiger-warglaive",
        ],
    ),
    (
        "wh40k_hd2d_spritesheet_3x3_*.jpg",
        3, 3, "green",
        [
            "ik-knight-paladin", "ael-wraithlord", "ael-wraithguard",
            "ael-guardians", "ael-avatar-khaine", "dru-incubi",
            "tau-crisis-suits", "tau-broadside", "tau-riptide",
        ],
    ),
    (
        "warhammer_hd2d_sprite_sheet_4x2_*.jpg",
        2, 4, "magenta",
        [
            "nec-warriors", "nec-skorpekh", "nec-doomsday-ark", "nec-nightbringer",
            "am-cadian-shock", "am-leman-russ", "am-rogal-dorn", "lov-hearthguard",
        ],
    ),
    (
        "tyranid_leviathan_sprite_sheet_*.jpg",
        2, 3, "green",
        [
            "tyr-termagants", "tyr-hive-tyrant", "tyr-exocrine",
            "tyr-tyrannofex", "gsc-aberrants", None,
        ],
    ),
    (
        "chaos_spritesheet_3x3_*.jpg",
        3, 3, "green",
        [
            "daemon-bloodletter", "daemon-bloodthirster", "daemon-great-unclean",
            "daemon-lord-of-change", "daemon-keeper-of-secrets", "daemon-pink-horror",
            "ec-noise-marine", "ec-flawless-blade", "ec-fulgrim",
        ],
    ),
    (
        "warhammer_hd2d_spritesheet_3x3_*.jpg",
        3, 3, "green",
        [
            "ia-inquisitor", "ia-assassin", "warhound-titan",
            "ba-sanguinary-guard", "da-deathwing-knight", "sw-thunderwolf",
            "sm-land-raider", "dru-raider", "am-sentinel",
        ],
    ),
    (
        "warhammer_3x3_spritesheet_1797958677726.jpg",
        3, 3, "magenta",
        [
            "custodes-dropship", "custodes-grav-tank", "custodes-dreadnought",
            "custodes-jetbike", "sm-gunship", "sm-outrider-bike",
            "sm-jump-marine", "am-valkyrie", "sororitas-tank",
        ],
    ),
    (
        "warhammer_3x3_spritesheet_1797958676468.jpg",
        3, 3, "magenta",
        [
            "chaos-heldrake", "chaos-tank", "dg-plagueburst",
            "chaos-knight", "chaos-juggernaut", "daemon-plaguebearer",
            "daemon-daemonette", "admech-archaeopter", "admech-dunecrawler",
        ],
    ),
    (
        "warhammer_vehicles_3x3_spritesheet_1797958678862.jpg",
        3, 3, "magenta",
        [
            "ork-dakkajet", "ork-battlewagon", "ork-stompa",
            "ork-warbiker", "aeldari-jetfighter", "aeldari-grav-tank",
            "aeldari-jetbike", "tau-hammerhead", "tau-aircraft",
        ],
    ),
    (
        "warhammer_3x3_spritesheet_1797958679517.jpg",
        3, 3, "magenta",
        [
            "tau-fire-warrior", "tau-kroot", "necron-monolith",
            "necron-scythe", "necron-doomstalker", "necron-lokhust",
            "tyr-harpy", "tyr-carnifex", "votann-hekaton",
        ],
    ),
    (
        "wh40k_units_3x3_spritesheet_1797958676486.jpg",
        3, 3, "magenta",
        [
            "am-cavalry", "gsc-goliath", "outlaw-bike",
            "tyr-genestealer", "aeldari-banshee", "sm-drop-pod",
            "sm-guilliman", "am-ogryn", "ork-gretchin",
        ],
    ),
    (
        "warhammer_dreadnoughts_sheet_2_1797975807574.jpg",
        3, 3, "magenta",
        [
            "custodes-achillus", "custodes-galatus", "custodes-telemon",
            "sm-brutalis-dread", "ba-dc-dread", "sw-wulfen-dread",
            "gk-venerable-dread", "tyr-winged-prime", "custodes-trajann",
        ],
    ),
    (
        "warhammer_heroes_3x3_spritesheet_1797975755433.jpg",
        3, 3, "magenta",
        [
            "sm-captain", "sm-apothecary", "sm-chaplain",
            "sm-librarian", "sm-lieutenant", "ork-painboy",
            "ork-weirdboy", "necron-cryptek", "as-hospitaller",
        ],
    ),
    (
        "wh40k_imperium_3x3_spritesheet_1797977463769.jpg",
        3, 3, "white",
        [
            "sm-techmarine", "sm-scout", "sm-aggressor",
            "custodes-sister-silence", "custodes-blade-champion", "as-seraphim",
            "am-commissar", "am-artillery", "admech-tech-priest",
        ],
    ),
    (
        "wh40k_chaos_gk_sprites_3x3_1797977472350.jpg",
        3, 3, "white",
        [
            "csm-helbrute", "csm-terminator", "csm-raptor",
            "csm-cultist", "dg-blightlord", "dg-bloat-drone",
            "ts-sorcerer", "we-eightbound", "gk-strike-marine",
        ],
    ),
    (
        "wh40k_3x3_spritesheet_1797977486740.jpg",
        3, 3, "white",
        [
            "necron-overlord", "necron-wraith", "aeldari-farseer",
            "aeldari-autarch", "aeldari-harlequin", "tyr-lictor",
            "tyr-zoanthrope", "ork-trukk", "tau-commander",
        ],
    ),
    (
        "astra_militarum_tanks_3x3_1797980632345.jpg",
        3, 3, "white",
        [
            "am-lr-demolisher", "am-lr-executioner", "am-lr-punisher",
            "am-lr-vanquisher", "am-lr-exterminator", "am-lr-eradicator",
            "am-baneblade", "am-shadowsword", "am-stormlord",
        ],
    ),
    (
        "astra_militarum_spritesheet_3x3_1797980636287.jpg",
        3, 3, "white",
        [
            "am-chimera", "am-hellhound", "am-manticore",
            "am-deathstrike", "am-hydra", "am-taurox",
            "am-lord-solar", "am-krieg", "am-catachan",
        ],
    ),
    (
        "ultramarines_vehicles_3x3_sheet_v2_1797980681463.jpg",
        3, 3, "white",
        [
            "sm-gladiator-reaper", "sm-gladiator-valiant", "sm-impulsor",
            "sm-storm-speeder", "sm-lr-crusader", "sm-lr-redeemer",
            "sm-repulsor-exec", "sm-vindicator", "sm-whirlwind",
        ],
    ),
    (
        "wh40k_heroes_sprite_sheet_v2_1797994328669.jpg",
        3, 3, "white",
        [
            "sm-calgar", "da-azrael", "ba-dante",
            "bt-helbrecht", "sw-logan-grimnar", "da-lion",
            "gk-draigo", "gk-crowe", "ba-mephiston",
        ],
    ),
    (
        "aeldari_sprite_sheet_3x3_1798000322700.jpg",
        3, 3, "white",
        [
            "ael-fire-dragon", "ael-dark-reaper", "ael-striking-scorpion",
            "ael-warp-spider", "ael-swooping-hawk", "ael-dire-avenger",
            "ael-ranger", "ael-fire-prism", "ael-wave-serpent",
        ],
    ),
    (
        "imperium_sororitas_agents_3x3_sprites_v2_1798000466223.jpg",
        3, 3, "white",
        [
            "as-morvenn-vahl", "as-celestine", "as-repentia",
            "as-arco-flagellant", "as-penitent-engine", "as-exorcist",
            "as-immolator", "ia-navy-breacher", "ia-arbites",
        ],
    ),
    (
        "gsc_votann_3x3_spritesheet_1798000324536.jpg",
        3, 3, "white",
        [
            "gsc-patriarch", "gsc-neophyte", "gsc-acolyte",
            "gsc-atalan-jackal", "gsc-ridgerunner", "lov-hearthkyn",
            "lov-thunderkyn", "lov-beserk", "lov-pioneer",
        ],
    ),
    (
        "chaos_sprites_3x3_v2_1798000374221.jpg",
        3, 3, "white",
        [
            "csm-vashtorr", "csm-maulerfiend", "csm-predator",
            "csm-vindicator", "csm-land-raider", "csm-chaos-lord",
            "csm-chaos-spawn", "csm-fabius-bile", "csm-lord-of-skulls",
        ],
    ),
    (
        "wh40k_faction_sprites_3x3_1798000322747.jpg",
        3, 3, "white",
        [
            "dru-kabalite", "dru-wych", "dru-scourge",
            "admech-sicarian", "admech-ironstrider", "admech-kastelan",
            "daemon-belakor", "daemon-nurglings", "tyr-norn-emissary",
        ],
    ),
    (
        "wh40k_3x3_spritesheet_v2_1798000485887.jpg",
        3, 3, "white",
        [
            "dg-deathshroud", "dg-poxwalker", "daemon-beast-nurgle",
            "daemon-flamer", "daemon-flesh-hound", "daemon-fiend",
            "ork-squighog", "ork-killa-kan", "tyr-biovore",
        ],
    ),
    # v4.8.0 Bespoke HD-2D Sheets 65-68 (36 unique sprites: all Ogryns + Orks + Tyranids + SM/Chaos/Necrons/T'au)
    (
        "astra_militarum_sprites_3x3_1798481690737.jpg",
        3, 3, "magenta",
        [
            "am-ogryn-squad", "am-ogryn-bodyguard", "am-nork-deddog",
            "am-ratlings", "am-primaris-psyker", "am-basilisk",
            "am-death-riders", "am-lord-marshal-dreir", "am-tempestus-aquilons",
        ],
    ),
    (
        "ork_units_3x3_spritesheet_1798481686027.jpg",
        3, 3, "magenta",
        [
            "ork-stormboyz", "ork-kommandos", "ork-beast-snagga-boyz",
            "ork-breaka-boyz", "ork-runtherd", "ork-deffkilla-wartrike",
            "ork-squigbuggy", "ork-mek-gunz", "ork-bossbunka",
        ],
    ),
    (
        "tyranid_leviathan_3x3_spritesheet_v2_1798481719125.jpg",
        3, 3, "green",
        [
            "tyr-gargoyles", "tyr-ripper-swarms", "tyr-barbgaunts",
            "tyr-neurogaunts", "tyr-swarmlord", "tyr-winged-hive-tyrant",
            "tyr-old-one-eye", "tyr-neurotyrant", "tyr-pyrovore",
        ],
    ),
    (
        "grimdark_units_3x3_sheet_1798482650500.jpg",
        3, 3, "magenta",
        [
            "sm-infernus-squad", "sm-desolation-squad", "sm-sternguard",
            "sm-firestrike-turret", "csm-noctilith-crown", "dg-miasmic-malignifier",
            "nec-scarab-swarms", "nec-canoptek-spyder", "tau-breacher-team",
        ],
    ),
    # v5.0.0 Zero-Duplicate Complete Roster Overhaul — Sheets 69-102 (302 bespoke sprites -> 903 total!)
    (
        "grimdark_spritesheet_3x3_1798502498877.jpg",
        3, 3, "magenta",
        [
            "bt-emperors-champion", "bt-sword-brethren", "ba-dc-captain",
            "ba-dc-captain-jump", "da-dw-terminators", "da-nephilim",
            "da-rw-command", "dw-watch-artemis", "dw-fortis-kt",
        ],
    ),
    (
        "warhammer_3x3_spritesheet_1798502497934.jpg",
        3, 3, "magenta",
        [
            "dw-decimus-kt", "sw-grey-hunters", "sw-wulfen",
            "sw-wulfen-shields", "sw-venerable-dread", "sw-wg-headtakers",
            "titan-warbringer", "we-lord-juggernaut", "we-dp-wings",
        ],
    ),
    (
        "chaos_spritesheet_3x3_1798502496012.jpg",
        3, 3, "magenta",
        [
            "we-exalted-eightbound", "we-slaughterbound", "we-goremongers",
            "dg-icon-bearer", "dg-tallyman", "dg-lord-contagion",
            "dg-lord-virulence", "dg-dp-wings", "dg-bloat-drone-hbl",
        ],
    ),
    (
        "chaos_warhammer_3x3_spritesheet_v2_1798502535216.jpg",
        3, 3, "green",
        [
            "dg-noxious-blightbringer", "ec-dp-wings", "ec-infractors",
            "ec-lord-exultant", "ec-sorcerer", "ec-lord-kakophonist",
            "ec-tormentors", "ts-scarab-occult", "ts-dp-wings",
        ],
    ),
    (
        "tsons_gk_sprite_sheet_3x3_final_1798502597601.jpg",
        3, 3, "magenta",
        [
            "ts-exalted-disc", "ts-infernal-master", "ts-sorcerer-foot",
            "ts-sorcerer-term", "ts-tzaangors", "ts-tzaangor-bows",
            "ts-tzaangor-shaman", "gk-brother-captain", "gk-chaplain",
        ],
    ),
    (
        "gk_votann_spritesheet_3x3_1798502499066.jpg",
        3, 3, "magenta",
        [
            "gk-paladin", "gk-gm-dreadknight", "gk-champion",
            "gk-techmarine", "gk-interceptor", "gk-purgation",
            "gk-purifier", "gk-grand-master", "lov-earthshakers",
        ],
    ),
    (
        "votann_imperial_agents_sheet_v3_1798502629206.jpg",
        3, 3, "magenta",
        [
            "lov-arkanyst", "lov-berehk", "lov-memnyr",
            "lov-yaegirs", "lov-kapricus-carrier", "lov-kapricus-defenders",
            "lov-steeljack-melee", "ia-aquila-kt", "ia-kroyle",
        ],
    ),
    (
        "imperial_drukhari_spritesheet_3x3_clean_1798502617280.jpg",
        3, 3, "magenta",
        [
            "ia-navigator", "ia-sanctifiers", "ia-subductor",
            "ia-vigilant", "ia-rogue-trader", "ia-voidsmen",
            "dru-lady-malys", "dru-wracks", "dru-archon",
        ],
    ),
    (
        "drukhari_red_corsairs_spritesheet_v2_1798502621519.jpg",
        3, 3, "magenta",
        [
            "dru-hand-archon", "dru-cronos", "dru-hellions",
            "dru-ravager", "dru-voidraven", "dru-scourges-carbine",
            "dru-succubus", "csm-rc-raiders", "csm-rc-reave-cap",
        ],
    ),
    (
        "csm_3x3_spritesheet_v2_1798502604120.jpg",
        3, 3, "magenta",
        [
            "csm-maelstrom-masters", "csm-huron", "csm-sorcerer-term",
            "csm-lord-jump", "csm-warp-talons", "csm-kravek-morne",
            "csm-sorcerer", "csm-mutilators", "csm-traitor-enforcer",
        ],
    ),
    (
        "sororitas_sprite_sheet_3x3_1798502587272.jpg",
        3, 3, "magenta",
        [
            "as-celestian-insidiants", "as-dominion", "as-novitiates",
            "as-intranzia", "as-canoness-jump", "as-zephyrim",
            "as-rhino", "as-dialogus", "as-dogmata",
        ],
    ),
    (
        "grimdark_spritesheet_3x3_1798502585984.jpg",
        3, 3, "magenta",
        [
            "as-imagifier", "as-mortifiers", "tau-crisis-starscythe",
            "tau-twin-lance", "tau-ax10-tigershark", "tau-sun-shark",
            "tau-tigershark", "tau-tidewall-droneport", "tau-tidewall-gunrig",
        ],
    ),
    (
        "tau_kroot_khorne_spritesheet_3x3_1798502672762.jpg",
        3, 3, "magenta",
        [
            "tau-firesight-team", "tau-pathfinders", "tau-kroot-farstalkers",
            "tau-kroot-trail-shaper", "tau-kroot-war-shaper", "tau-krootox-riders",
            "daemon-skullmaster", "daemon-bloodmaster", "daemon-skulltaker",
        ],
    ),
    (
        "gsc_spritesheet_3x3_1798502672675.jpg",
        3, 3, "green",
        [
            "gsc-abominant", "gsc-benefictus", "gsc-clamavus",
            "gsc-acolyte-flamers", "gsc-locus", "gsc-acolyte-iconward",
            "gsc-jackal-alphus", "gsc-goliath-truck", "gsc-primus",
        ],
    ),
    (
        "gsc_tyranid_3x3_spritesheet_1798502672428.jpg",
        3, 3, "green",
        [
            "gsc-nexos", "gsc-reductus-saboteur", "gsc-sanctus",
            "gsc-purestrains", "tyr-red-terror", "tyr-sporocyst",
            "tyr-toxicrene", "tyr-tyrannocyte", "tyr-tervigon",
        ],
    ),
    (
        "tyranids_sprite_sheet_3x3_1798502673895.jpg",
        3, 3, "green",
        [
            "tyr-hive-guard", "tyr-tyrant-guard", "tyr-hyperadapted-raveners",
            "tyr-neurolictor", "tyr-parasite-mortrex", "tyr-von-ryans",
            "tyr-prime-foot", "tyr-warriors-ranged", "tyr-venomthropes",
        ],
    ),
    (
        "chaos_daemons_sprite_sheet_3x3_1798502670120.jpg",
        3, 3, "green",
        [
            "daemon-fateskimmer", "daemon-changecaster", "daemon-fluxmaster",
            "daemon-blue-scribes", "daemon-hellflayers", "daemon-tormentbringer",
            "daemon-tranceweaver", "daemon-exalted-flamer", "daemon-karanak",
        ],
    ),
    (
        "wh40k_spritesheet_3x3_1798502672502.jpg",
        3, 3, "magenta",
        [
            "daemon-poxbringer", "daemon-sloppity-bilepiper", "daemon-spoilpox-scrivener",
            "daemon-rendmaster", "custodes-sentinel-guard", "custodes-aquilon-gauntlet",
            "custodes-aquilon-talons", "custodes-wardens", "custodes-ares-gunship",
        ],
    ),
    (
        "custodes_sisters_sheet_3x3_1798502854858.jpg",
        3, 3, "magenta",
        [
            "custodes-caladius-annihilator", "custodes-coronus", "custodes-pallas",
            "custodes-gyrfalcon", "custodes-sc-jetbike", "custodes-knight-centura",
            "custodes-vigilators", "custodes-witchseekers", "custodes-shield-captain",
        ],
    ),
    (
        "amber_epoch_custodes_admech_sheet_1798502852781.jpg",
        3, 3, "magenta",
        [
            "custodes-sc-allarus", "custodes-venatari-lances", "admech-hastarii-exterm",
            "admech-hastarii-fusil", "admech-vanguard", "admech-thulia-ghuld",
            "admech-kataphron-dest", "admech-archaeopter-fusilave", "admech-archaeopter-transvector",
        ],
    ),
    (
        "admech_spritesheet_3x3_v2_1798502879525.jpg",
        3, 3, "magenta",
        [
            "admech-fulgurite", "admech-datasmith", "admech-technoarcheologist",
            "admech-dragoon-jezzail", "admech-dragoon-lance", "admech-skorpius-disint",
            "admech-skorpius-dunerider", "admech-pteraxii-sky", "admech-pteraxii-steryl",
        ],
    ),
    (
        "grimdark_sprite_sheet_3x3_refined_1798502871116.jpg",
        3, 3, "magenta",
        [
            "admech-sicarian-infilt", "admech-sulphurhounds", "am-cadian-hwt",
            "am-cadian-recon", "am-rogal-dorn-cmd", "am-scout-sentinel",
            "am-fob", "am-avenger", "am-castellan",
        ],
    ),
    (
        "astra_militarum_spritesheet_3x3_1798502846455.jpg",
        3, 3, "magenta",
        [
            "am-commissar-graves-foot", "am-catachan-cmd", "am-krieg-cmd",
            "am-catachan-hwt", "am-centaur", "am-hippogriff",
            "am-commissar-graves-tank", "am-krieg-engineers", "am-krieg-hwt",
        ],
    ),
    (
        "grimdark_3x3_spritesheet_imperial_orks_v2_1798502867808.jpg",
        3, 3, "magenta",
        [
            "am-tempestus-cmd", "am-taurox-prime", "ork-bannernob",
            "ork-nazdreg", "ork-big-mek-mega", "ork-warboss-mega",
            "ork-mek", "ork-dakkarig", "ork-bigboss",
        ],
    ),
    (
        "ork_spritesheet_batch2_3x3_1798502999923.jpg",
        3, 3, "magenta",
        [
            "ork-zodgrod", "ork-gunwagon", "ork-warbuggy",
            "ork-beastboss-squig", "ork-big-mek", "ork-blitza-bommer",
            "ork-burna-bommer", "ork-wazbom-blastajet", "ork-red-gobbo-squigmobile",
        ],
    ),
    (
        "ork_necron_sprite_sheet_3x3_1798503003047.jpg",
        3, 3, "magenta",
        [
            "ork-wartrakk", "ork-wazdakka", "ork-painboss",
            "nec-macrocytes", "nec-tomb-crawlers", "nec-nekrosor-ammentar",
            "nec-flayed-ones", "nec-skorpekh-lord", "nec-annihilation-barge",
        ],
    ),
    (
        "necron_spritesheet_3x3_1798503001447.jpg",
        3, 3, "magenta",
        [
            "nec-reanimator", "nec-triarch-stalker", "nec-ophydian",
            "nec-convergence", "nec-obelisk", "nec-tesseract-vault",
            "nec-night-scythe", "nec-geomancer", "nec-psychomancer",
        ],
    ),
    (
        "warhammer_3x3_spritesheet_1798502997447.jpg",
        3, 3, "magenta",
        [
            "nec-lokhust-dest", "nec-lokhust-lord", "nec-tomb-blades",
            "nec-lychguard", "nec-overlord-shroud", "nec-royal-warden",
            "nec-praetorians", "sm-company-heroes", "sm-damned-legion",
        ],
    ),
    (
        "space_marine_3x3_spritesheet_v3_1798503094101.jpg",
        3, 3, "magenta",
        [
            "sm-wardens-ultramar", "sm-eradicator-hb", "sm-invictor",
            "sm-aethon-shaan", "sm-heavy-intercessor", "sm-bladeguard-ancient",
            "sm-caanok-var", "sm-apothecary-biologis", "sm-vanguard-vets",
        ],
    ),
    (
        "ultramarines_characters_sheet_3x3_1798503000917.jpg",
        3, 3, "magenta",
        [
            "sm-cato-sicarius", "sm-captain-bike", "sm-chaplain-jump",
            "sm-judiciar", "sm-incursors", "sm-infiltrators",
            "sm-feirros", "sm-librarian-phobos", "sm-librarian-term",
        ],
    ),
    (
        "amber_epoch_spritesheet_3x3_1798503032618.jpg",
        3, 3, "magenta",
        [
            "sm-lieutenant-phobos", "sm-lieutenant-combi", "sm-suboden-khan",
            "ael-war-walker", "ael-wraithblades", "ael-kharseth",
            "ael-prince-yriel", "ael-storm-guardians", "ael-visarch",
        ],
    ),
    (
        "aeldari_heroes_exodites_corsairs_3x3_v2_1798503065971.jpg",
        3, 3, "magenta",
        [
            "ael-asurmen", "ael-autarch-wayleaper", "ael-skyreavers",
            "ael-clanblade", "ael-dragon-knights", "ael-leystalker",
            "ael-stonesinger", "ael-voidreavers", "ael-hemlock",
        ],
    ),
    (
        "aeldari_spritesheet_3x3_refined_1798503068400.jpg",
        3, 3, "magenta",
        [
            "ael-shadow-weaver", "ael-vibro-cannon", "ael-starfangs",
            "ael-vyper", "ael-spiritseer", "ael-warlock",
            "ael-warlock-conclave", "ael-warlock-skyrunner", "ael-lhykhis",
        ],
    ),
    (
        "aeldari_harlequins_spritesheet_batch2_1798503057602.jpg",
        2, 3, "green",
        [
            "ael-phantom-titan", "ael-revenant-titan", "ael-wraithknight-glaive",
            "ael-voidweaver", "ael-troupe-master", None,
        ],
    ),
    # v5.1.0 Sheet 103: Seraptek Heavy Construct (Synaptic Obliterators), 7 Restored Matched Play Units & Kratos Tank (9 -> 912 total!)
    (
        "wh40k_3x3_spritesheet_9units_1798531157284.jpg",
        3, 3, "magenta",
        [
            "nec-seraptek-synaptic", "am-aegis-defence-line", "am-cyclops",
            "daemon-feculent-gnarlmaw", "daemon-skull-altar", "tau-tidewall-shieldline",
            "tyr-mucolid-spores", "tyr-spore-mines", "sm-kratos",
        ],
    ),
]


def dilate_bool(mask, radius=1):
    out = mask.copy()
    for _ in range(radius):
        padded = np.pad(out, 1, mode="constant", constant_values=False)
        out = (
            padded[:-2, :-2] | padded[:-2, 1:-1] | padded[:-2, 2:] |
            padded[1:-1, :-2] | padded[1:-1, 1:-1] | padded[1:-1, 2:] |
            padded[2:, :-2] | padded[2:, 1:-1] | padded[2:, 2:]
        )
    return out


def label_runs(mask):
    """Fast scanline run-based 8-connected component labeling in pure Python + NumPy."""
    h, w = mask.shape
    runs = []  # list of (y, x0, x1)
    row_run_ranges = []
    for y in range(h):
        row = mask[y]
        if not row.any():
            row_run_ranges.append((len(runs), len(runs)))
            continue
        padded = np.empty(w + 2, dtype=np.int8)
        padded[0] = 0
        padded[1:-1] = row.view(np.int8)
        padded[-1] = 0
        diff = np.diff(padded)
        starts = np.flatnonzero(diff == 1)
        ends = np.flatnonzero(diff == -1)
        r0 = len(runs)
        for s, e in zip(starts.tolist(), ends.tolist()):
            runs.append((y, s, e))
        row_run_ranges.append((r0, len(runs)))

    n = len(runs)
    parent = list(range(n))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            if ra < rb:
                parent[rb] = ra
            else:
                parent[ra] = rb

    for y in range(1, h):
        p0, p1 = row_run_ranges[y - 1]
        c0, c1 = row_run_ranges[y]
        if p0 == p1 or c0 == c1:
            continue
        i, j = p0, c0
        while i < p1 and j < c1:
            _, ps, pe = runs[i]
            _, cs, ce = runs[j]
            # 8-connected overlap: [ps - 1, pe] intersects [cs, ce - 1]
            if ps - 1 < ce and cs - 1 < pe:
                union(i, j)
            if pe < ce:
                i += 1
            else:
                j += 1

    groups = defaultdict(list)
    for idx in range(n):
        groups[find(idx)].append(idx)

    comps = []
    for root, idxs in groups.items():
        area = 0
        minx, miny, maxx, maxy = w, h, 0, 0
        sumx, sumy = 0.0, 0.0
        touches_border = False
        for idx in idxs:
            y, s, e = runs[idx]
            ln = e - s
            area += ln
            if s < minx:
                minx = s
            if e > maxx:
                maxx = e
            if y < miny:
                miny = y
            if y + 1 > maxy:
                maxy = y + 1
            sumx += ln * (s + e - 1) * 0.5
            sumy += ln * y
            if y == 0 or y == h - 1 or s == 0 or e == w:
                touches_border = True
        comps.append({
            "root": root,
            "runs": [runs[i] for i in idxs],
            "area": area,
            "bbox": (minx, miny, maxx, maxy),
            "cx": sumx / area,
            "cy": sumy / area,
            "touches_border": touches_border,
        })
    return comps


def chroma_key_sheet(img_rgb, key_color):
    """
    Chroma-key full sheet with border-and-large-hole keying + anti-aliased edge
    feathering + color-spill desaturation (defringe).
    """
    arr = np.asarray(img_rgb, dtype=np.float32)
    R, G, B = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    if key_color == "green":
        score = G - np.maximum(R, B)
        pure_bg = (score > 82.0) & (G > 145.0)
    elif key_color == "magenta":
        score = np.minimum(R, B) - G
        pure_bg = (score > 82.0) & (R > 145.0) & (B > 145.0)
    elif key_color == "white":
        min_c = np.minimum(np.minimum(R, G), B)
        max_c = np.maximum(np.maximum(R, G), B)
        sat = max_c - min_c
        # Score high near pure #FFFFFF, low on shaded white armor or colored pixels
        score = np.maximum(0.0, min_c - 180.0 - sat * 2.5)
        pure_bg = (min_c > 240.0) & (sat < 14.0)
    else:
        raise ValueError(f"Unknown key_color: {key_color}")

    # Keep only border-connected background AND large interior pure-background holes
    bg_comps = label_runs(pure_bg)
    h, w = pure_bg.shape
    bg_mask = np.zeros((h, w), dtype=bool)
    min_hole_area = 28 if key_color == "white" else 16
    for c in bg_comps:
        if c["touches_border"]:
            for y, s, e in c["runs"]:
                bg_mask[y, s:e] = True
        elif c["area"] >= min_hole_area:
            if key_color == "white":
                # Punch out enclosed pure-#FFFFFF background gaps (between arms/tails/railings)
                # using 70th-percentile brightness so JPEG edge pixels don't block real holes,
                # while keeping shaded white armor panels (220-238) 100% opaque!
                vals_min = np.concatenate([min_c[y, s:e] for y, s, e in c["runs"]])
                vals_sat = np.concatenate([sat[y, s:e] for y, s, e in c["runs"]])
                if float(np.percentile(vals_min, 70)) >= 248.0 and float(np.median(vals_sat)) <= 6.0:
                    for y, s, e in c["runs"]:
                        bg_mask[y, s:e] = True
            else:
                for y, s, e in c["runs"]:
                    bg_mask[y, s:e] = True

    # Soft halo ring (2px outside hard background) for clean anti-aliased edges + defringe
    ring1 = dilate_bool(bg_mask, 1) & (~bg_mask)
    ring2 = dilate_bool(bg_mask, 2) & (~bg_mask)
    ring3 = dilate_bool(bg_mask, 3) & (~bg_mask)

    alpha = np.full((h, w), 255.0, dtype=np.float32)
    alpha[bg_mask] = 0.0

    # Immediate fringe pixels with strong key spill -> transparent or feathered
    if key_color == "white":
        feathered_hard = ring1 & (score > 46.0)
        alpha[feathered_hard] = 0.0
        bg_mask |= feathered_hard
        feathered_soft = ring2 & (~bg_mask) & (score > 20.0)
        alpha[feathered_soft] = np.clip(255.0 * (1.0 - (score[feathered_soft] - 20.0) / 36.0), 0.0, 255.0)
    else:
        feathered_hard = ring1 & (score > 52.0)
        alpha[feathered_hard] = 0.0
        bg_mask |= feathered_hard

        feathered_soft = ring2 & (~bg_mask) & (score > 16.0)
        alpha[feathered_soft] = np.clip(255.0 * (1.0 - (score[feathered_soft] - 16.0) / 42.0), 0.0, 255.0)

    # Despill (remove neon green / magenta tint from edge pixels so dark outlines stay pure)
    out_r = R.copy()
    out_g = G.copy()
    out_b = B.copy()
    despill_zone = ring3 & (~bg_mask) & (score > 6.0)
    if key_color == "green":
        cap = np.maximum(R, B) + 4.0
        out_g[despill_zone] = np.minimum(out_g[despill_zone], cap[despill_zone])
    elif key_color == "magenta":
        cap = G + 4.0
        excess = np.maximum(0.0, np.minimum(R, B) - cap)
        out_r[despill_zone] = np.maximum(0.0, out_r[despill_zone] - excess[despill_zone])
        out_b[despill_zone] = np.maximum(0.0, out_b[despill_zone] - excess[despill_zone])

    rgba = np.stack([
        np.clip(out_r, 0, 255),
        np.clip(out_g, 0, 255),
        np.clip(out_b, 0, 255),
        np.clip(alpha, 0, 255),
    ], axis=-1).astype(np.uint8)
    return rgba


def bbox_dist(b1, b2):
    dx = max(0, b1[0] - b2[2], b2[0] - b1[2])
    dy = max(0, b1[1] - b2[3], b2[1] - b1[3])
    return (dx * dx + dy * dy) ** 0.5


def extract_units_from_sheet(rgba, rows, cols, expected_count):
    """
    Find the `expected_count` unit islands via connected components (no hard grid
    slicing so protruding wings, capes, and weapons are never clipped!), merge
    nearby detached pieces (sparks, muzzle flashes), and order row-major.
    """
    h, w, _ = rgba.shape
    fg = rgba[:, :, 3] > 35
    comps = label_runs(fg)
    comps.sort(key=lambda c: c["area"], reverse=True)

    if len(comps) < expected_count:
        raise RuntimeError(f"Expected {expected_count} units, found only {len(comps)} foreground islands!")

    mains = comps[:expected_count]
    extras = comps[expected_count:]

    # Build a mask per main unit and merge any nearby small detached islands (e.g. muzzle flashes)
    main_masks = []
    main_bboxes = []
    for m in mains:
        mm = np.zeros((h, w), dtype=bool)
        for y, s, e in m["runs"]:
            mm[y, s:e] = True
        main_masks.append(mm)
        main_bboxes.append(list(m["bbox"]))

    for ex in extras:
        if ex["area"] < 8:
            continue
        best_i, best_d = -1, 1e9
        for i, mb in enumerate(main_bboxes):
            d = bbox_dist(ex["bbox"], mb)
            if d < best_d:
                best_d = d
                best_i = i
        if best_i >= 0 and best_d <= 36.0:
            for y, s, e in ex["runs"]:
                main_masks[best_i][y, s:e] = True
            b = main_bboxes[best_i]
            eb = ex["bbox"]
            b[0] = min(b[0], eb[0])
            b[1] = min(b[1], eb[1])
            b[2] = max(b[2], eb[2])
            b[3] = max(b[3], eb[3])

    # Pair each main unit with its centroid for clean row-major sorting
    items = []
    for i, m in enumerate(mains):
        items.append({
            "cy": m["cy"],
            "cx": m["cx"],
            "mask": main_masks[i],
            "bbox": main_bboxes[i],
            "area": m["area"],
        })

    # Sort by cy into `rows` bands of up to `cols` units each, then sort each row by cx
    items.sort(key=lambda it: it["cy"])
    ordered = []
    for r in range(rows):
        row_items = items[r * cols:min(len(items), (r + 1) * cols)]
        row_items.sort(key=lambda it: it["cx"])
        ordered.extend(row_items)

    return ordered


def normalize_sprite(rgba, mask, bbox, target_h=256):
    """
    Crop unit cleanly using its isolated component mask and normalize to exact
    uniform vertical height (256px tall, content spanning y=8..248, natural width
    preserving exact aspect ratio). This lets the Battlefield Arena scale every
    unit purely by its true tabletop `heightMm` while keeping wide tanks/monsters
    (Leman Russ, Gladiator, Exocrine, Termagant) at authentic proportions!
    """
    x0, y0, x1, y1 = bbox
    h, w, _ = rgba.shape
    x0 = max(0, x0 - 2)
    y0 = max(0, y0 - 2)
    x1 = min(w, x1 + 2)
    y1 = min(h, y1 + 2)

    sub_rgba = rgba[y0:y1, x0:x1].copy()
    sub_mask = dilate_bool(mask[y0:y1, x0:x1], 2)
    sub_rgba[~sub_mask, 3] = 0

    ys, xs = np.nonzero(sub_rgba[:, :, 3] > 10)
    if len(xs) == 0:
        raise RuntimeError("Empty sprite after masking!")
    tx0, tx1 = int(xs.min()), int(xs.max()) + 1
    ty0, ty1 = int(ys.min()), int(ys.max()) + 1
    cropped = Image.fromarray(sub_rgba[ty0:ty1, tx0:tx1], mode="RGBA")

    cw, ch = cropped.size
    pad_top = 8
    pad_bottom = 8
    pad_x = 8
    inner_h = target_h - pad_top - pad_bottom  # 240px exact body height
    scale = inner_h / ch
    nw = max(1, int(round(cw * scale)))
    nh = inner_h

    # Cap extreme aspect ratios only defensively (max 2.2x height)
    max_w = int(round(inner_h * 2.2))
    if nw > max_w:
        scale = max_w / cw
        nw = max_w
        nh = max(1, int(round(ch * scale)))

    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas_w = nw + pad_x * 2
    canvas = Image.new("RGBA", (canvas_w, target_h), (0, 0, 0, 0))
    py = target_h - pad_bottom - nh  # Feet ALWAYS anchored at y = 248 / 256 (96.9%)
    canvas.paste(resized, (pad_x, py), resized)
    return canvas


def build_contact_sheet(saved_sprites, out_path=None):
    """Build a dark-background labeled contact sheet of sliced sprites for rapid visual QA."""
    target_path = out_path or CONTACT_PATH
    os.makedirs(os.path.dirname(target_path), exist_ok=True)
    cols = min(9, max(6, int(round(len(saved_sprites) ** 0.5))))
    rows = (len(saved_sprites) + cols - 1) // cols
    cell_w, cell_h = 186, 186
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (15, 23, 42, 255))
    draw = ImageDraw.Draw(sheet)

    for idx, (uid, path) in enumerate(saved_sprites):
        r = idx // cols
        c = idx % cols
        ox, oy = c * cell_w, r * cell_h
        bg_col = (24, 33, 52, 255) if (r + c) % 2 == 0 else (30, 41, 59, 255)
        draw.rectangle([ox + 2, oy + 2, ox + cell_w - 3, oy + cell_h - 3], fill=bg_col, outline=(71, 85, 105, 255))
        draw.line([(ox + 14, oy + 154), (ox + cell_w - 14, oy + 154)], fill=(245, 158, 11, 140), width=1)

        spr = Image.open(path).convert("RGBA")
        sw, sh = spr.size
        fit = min(168 / sw, 146 / sh)
        tw, th = max(1, int(round(sw * fit))), max(1, int(round(sh * fit)))
        spr_fit = spr.resize((tw, th), Image.Resampling.LANCZOS)
        sheet.paste(spr_fit, (ox + (cell_w - tw) // 2, oy + 156 - th), spr_fit)
        draw.text((ox + 8, oy + 164), f"{idx+1:02d}. {uid}", fill=(226, 232, 240, 255))

    sheet.convert("RGB").save(target_path, "PNG")
    print(f"\nSaved QA contact sheet ({len(saved_sprites)} sprites): {target_path}")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    only_last = 0
    if "--only-last" in sys.argv:
        i = sys.argv.index("--only-last")
        only_last = int(sys.argv[i + 1])
    sheets_to_run = SHEETS[-only_last:] if only_last > 0 else SHEETS
    saved = []

    for pattern, rows, cols, key_color, slot_ids in sheets_to_run:
        matches = sorted(glob.glob(os.path.join(ARTIFACT_DIR, pattern)))
        if not matches:
            print(f"ERROR: No sheet matched pattern '{pattern}' in {ARTIFACT_DIR}", file=sys.stderr)
            sys.exit(1)
        sheet_path = matches[-1]
        print(f"Processing {os.path.basename(sheet_path)} ({rows}x{cols}, key={key_color})...")
        img = Image.open(sheet_path).convert("RGB")
        rgba = chroma_key_sheet(img, key_color)
        active_ids = [uid for uid in slot_ids if uid is not None]
        units = extract_units_from_sheet(rgba, rows, cols, len(active_ids))

        for slot_idx, unit_id in enumerate(active_ids):
            item = units[slot_idx]
            sprite = normalize_sprite(rgba, item["mask"], item["bbox"], target_h=256)
            out_path = os.path.join(OUT_DIR, f"{unit_id}.png")
            sprite.save(out_path, "PNG", optimize=True)
            saved.append((unit_id, out_path))
            print(f"  [{len(saved):03d}] {unit_id}.png  size={sprite.size}")

    if only_last > 0 and len(saved) > 81:
        page_size = 81
        for p_idx in range(0, len(saved), page_size):
            chunk = saved[p_idx:p_idx + page_size]
            qa_path = os.path.join(ARTIFACT_DIR, "scratch", f"qa_v5_page{p_idx // page_size + 1}.png")
            build_contact_sheet(chunk, qa_path)
    else:
        qa_path = os.path.join(ARTIFACT_DIR, "scratch", "sprites_20_22_check.png") if only_last > 0 else CONTACT_PATH
        build_contact_sheet(saved, qa_path)
    print(f"\nSUCCESS: Generated {len(saved)} HD-2D transparent PNG sprites in {OUT_DIR}")


if __name__ == "__main__":
    main()
