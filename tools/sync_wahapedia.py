#!/usr/bin/env python3
"""
Warhammer 40,000 — Official 11th Edition Full Roster & Enhancements Compiler
Reads Wahapedia 11th Edition CSV exports (local cache or live download with --download)
and compiles ALL active non-Legends datasheets across all 29 armies & Space Marine chapters
into `data/datasheets-roster-11th.js`, plus official detachment enhancements into
`data/enhancements-roster-11th.js`.

Usage:
  python tools/sync_wahapedia.py                 # compile from cached CSVs
  python tools/sync_wahapedia.py --download      # fetch latest CSVs from Wahapedia first
"""
import argparse
import csv
from datetime import datetime, timezone
import html
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from collections import defaultdict

PROJECT_DIR = str(Path(__file__).resolve().parent.parent)
DEFAULT_CACHE = os.path.join(tempfile.gettempdir(), "waha11_cache")
OUT_ROSTER_JS = os.path.join(PROJECT_DIR, "data", "datasheets-roster-11th.js")
OUT_ENH_JS = os.path.join(PROJECT_DIR, "data", "enhancements-roster-11th.js")
OUT_CODEX_JS = os.path.join(PROJECT_DIR, "data", "codex-11th.js")
OUT_SYNC_META = os.path.join(PROJECT_DIR, "data", "sync-meta.json")
SW_JS_PATH = os.path.join(PROJECT_DIR, "sw.js")
WAHA_BASE_URL = "https://wahapedia.ru/wh40k11ed/"

CSV_FILES = [
    "Last_update.csv",
    "Factions.csv",
    "Source.csv",
    "Datasheets.csv",
    "Datasheets_models.csv",
    "Datasheets_models_cost.csv",
    "Datasheets_unit_composition.csv",
    "Datasheets_wargear.csv",
    "Datasheets_options.csv",
    "Datasheets_keywords.csv",
    "Datasheets_abilities.csv",
    "Abilities.csv",
    "Enhancements.csv",
    "Detachments.csv",
    "Detachment_abilities.csv",
    "Stratagems.csv",
    "Datasheets_leader.csv",
    "Datasheets_enhancements.csv",
]

SM_CHAPTER_SOURCES = {
    "Blood Angels",
    "Dark Angels",
    "Space Wolves",
    "Black Templars",
    "Deathwatch",
}

FACTION_NAME_NORM = {
    "T’au Empire": "T'au Empire",
    "Emperor’s Children": "Emperor's Children",
}


def norm_faction(name):
    return FACTION_NAME_NORM.get(name, name.replace("’", "'"))


def strip_html(text):
    if not text:
        return ""
    s = re.sub(r"<br\s*/?>", " ", text, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    s = s.replace("’", "'").replace("–", "—").replace("“", '"').replace("”", '"')
    return re.sub(r"\s+", " ", s).strip()


MINOR_TITLE_WORDS = {"Of", "In", "The", "And", "With", "On"}
HYPHEN_KEEP_LOWER = {"at", "of", "in", "the", "on", "to", "and", "de", "la", "du"}


def polish_unit_name(name):
    """Normalize Wahapedia casing quirks (e.g. 'Brother-captain' -> 'Brother-Captain', 'Beasts Of Nurgle' -> 'Beasts of Nurgle')."""
    if not name:
        return ""
    s = name.strip()
    # 1. Lowercase mid-name English prepositions/articles/conjunctions (preserve start of name!)
    tokens = s.split(" ")
    for i in range(1, len(tokens)):
        if tokens[i] in MINOR_TITLE_WORDS:
            tokens[i] = tokens[i].lower()
    s = " ".join(tokens)
    # 2. Capitalize proper hyphenated segments (e.g. 'Brother-captain' -> 'Brother-Captain', 'Voidsmen-at-arms' -> 'Voidsmen-at-Arms')
    def _cap_hyphen(m):
        seg = m.group(1)
        if seg.lower() in HYPHEN_KEEP_LOWER and m.end() < len(s) and s[m.end()] == "-":
            return "-" + seg.lower()
        return "-" + seg[0].upper() + seg[1:]
    s = re.sub(r"-([a-z][a-zA-Z']*)", _cap_hyphen, s)
    return s


def slugify(text):
    s = text.lower().replace("’", "").replace("'", "")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s or "unit"


def fetch_url_with_retry(url, retries=3, timeout=25):
    last_err = None
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "Mozilla/5.0 (compatible; W40K-Dice-Arena-AutoSync/1.0)"},
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as exc:
            last_err = exc
            if attempt < retries:
                time.sleep(1.5 * attempt)
    raise last_err


def fetch_remote_last_update():
    """Fetch only tiny Last_update.csv (~40 bytes) from Wahapedia to check if anything changed."""
    raw = fetch_url_with_retry(WAHA_BASE_URL + "Last_update.csv", retries=3, timeout=15)
    text = raw.decode("utf-8-sig", errors="replace")
    rows = list(csv.DictReader(text.splitlines(), delimiter="|"))
    ts = (rows[0].get("last_update") or "").strip() if rows else ""
    return ts, raw


def load_existing_sync_meta():
    if not os.path.exists(OUT_SYNC_META):
        return {}
    try:
        with open(OUT_SYNC_META, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def download_csvs(cache_dir, pre_fetched_last_update=None):
    os.makedirs(cache_dir, exist_ok=True)
    for fn in CSV_FILES:
        if fn == "Last_update.csv" and pre_fetched_last_update is not None:
            data = pre_fetched_last_update
        else:
            url = WAHA_BASE_URL + fn
            print(f"Downloading {url}...")
            data = fetch_url_with_retry(url, retries=3, timeout=25)
        with open(os.path.join(cache_dir, fn), "wb") as f:
            f.write(data)


def bump_service_worker_cache(date_slug):
    """Update sw.js CACHE_NAME whenever Wahapedia data updates so installed phone PWAs refresh cleanly."""
    if not os.path.exists(SW_JS_PATH):
        return
    with open(SW_JS_PATH, encoding="utf-8") as f:
        text = f.read()
    new_name = f"w40k-arena-{date_slug}"
    updated = re.sub(
        r"const\s+CACHE_NAME\s*=\s*['\"][^'\"]+['\"]\s*;",
        f"const CACHE_NAME = '{new_name}';",
        text,
        count=1,
    )
    if updated != text:
        with open(SW_JS_PATH, "w", encoding="utf-8", newline="\n") as f:
            f.write(updated)
        print(f"Updated sw.js cache key -> {new_name}")


def load_csv(cache_dir, fn):
    p = os.path.join(cache_dir, fn)
    if not os.path.exists(p):
        return []
    with open(p, encoding="utf-8-sig", newline="") as f:
        raw_lines = f.read().splitlines()
    if not raw_lines:
        return []
    header = raw_lines[0]
    expected_pipes = header.count("|")
    if expected_pipes <= 0:
        return list(csv.DictReader(raw_lines, delimiter="|"))
    # Reassemble Wahapedia records split by unquoted newlines inside HTML/flavor fields
    repaired = [header]
    buf = ""
    for ln in raw_lines[1:]:
        if not buf:
            if not ln.strip():
                continue
            buf = ln
        else:
            buf = (buf + " " + ln) if ln else buf
        if buf.count("|") >= expected_pipes:
            repaired.append(buf)
            buf = ""
    if buf and buf.count("|") >= expected_pipes:
        repaired.append(buf)
    return list(csv.DictReader(repaired, delimiter="|"))


FLAGSHIP_WAHA_ALIASES = {
    ("orks", "boyz"): "ork-boyz",
    ("adeptus custodes", "custodianguardsodality"): "custodes-guard",
    ("grey knights", "brotherhoodterminatorsquad"): "gk-terminators",
    ("space marines", "eradicatorsquadwithmeltarifles"): "sm-eradicator-squad",
}


def load_existing_flagship_units():
    """Query Node.js to get our 58 hand-verified flagship units so we never duplicate them, while still syncing their live MFM points."""
    cmd = [
        "node", "-e",
        "const d = require('./data/datasheets-11th.js').OFFICIAL_DATASHEETS;"
        "console.log(JSON.stringify(d.map(u => ({ id: u.id, faction: u.faction, name: u.name, models: u.models || 1 }))));"
    ]
    out = subprocess.check_output(cmd, cwd=PROJECT_DIR, text=True)
    items = json.loads(out)
    by_fn = {}
    by_id = set()
    by_models = {}
    for it in items:
        by_id.add(it["id"])
        by_models[it["id"]] = int(it.get("models") or 1)
        by_fn[(norm_faction(it["faction"]).lower(), re.sub(r"[^a-z0-9]+", "", it["name"].lower()))] = it["id"]
    for alias_key, fid in FLAGSHIP_WAHA_ALIASES.items():
        if fid in by_id:
            by_fn[alias_key] = fid
    return by_id, by_fn, by_models


def parse_wargear_abilities(desc_raw):
    """Parse Wahapedia pipe-CSV weapon description tags into 11th Edition engine ability objects."""
    clean = strip_html(desc_raw)
    if not clean or clean == "-":
        return []
    out = []
    seen = set()
    for raw_part in clean.split(","):
        part = raw_part.strip()
        if not part or part == "-":
            continue
        low = part.lower()

        # Conditional suffix like "lethal hits: non-monster/vehicle" or "devastating wounds: infantry"
        cond = None
        if ":" in part:
            left, right = part.split(":", 1)
            part = left.strip()
            low = part.lower()
            cond_raw = right.strip()
            if cond_raw:
                cond = cond_raw.upper().replace("NON-", "non-")

        ab = None
        # ANTI-KEYWORD X+
        m = re.match(r"^anti-(.+?)\s+(\d)\+?$", low)
        if m:
            kw = m.group(1).strip().upper()
            val = int(m.group(2))
            ab = {"id": "ANTI", "keyword": kw, "value": val}
        elif low == "pistol" or low == "close-quarters" or low == "close quarters":
            ab = {"id": "CLOSE-QUARTERS"}
        elif low == "assault":
            ab = {"id": "ASSAULT"}
        elif low == "heavy":
            ab = {"id": "HEAVY"}
        elif low == "torrent":
            ab = {"id": "TORRENT"}
        elif low == "ignores cover":
            ab = {"id": "IGNORES COVER"}
        elif low == "twin-linked":
            ab = {"id": "TWIN-LINKED"}
        elif low == "lethal hits":
            ab = {"id": "LETHAL HITS"}
        elif low == "devastating wounds":
            ab = {"id": "DEVASTATING WOUNDS"}
        elif low == "lance":
            ab = {"id": "LANCE"}
        elif low == "precision":
            ab = {"id": "PRECISION"}
        elif low == "hazardous":
            ab = {"id": "HAZARDOUS"}
        elif low == "indirect fire":
            ab = {"id": "INDIRECT FIRE"}
        elif low == "extra attacks":
            ab = {"id": "EXTRA ATTACKS"}
        elif low == "one shot":
            ab = {"id": "ONE SHOT"}
        elif low == "psychic":
            ab = {"id": "PSYCHIC"}
        elif low == "conversion":
            ab = {"id": "CONVERSION"}
        else:
            # Parameterized abilities: BLAST X, CLEAVE X, MELTA X, RAPID FIRE X, SUSTAINED HITS X
            for key, regex in [
                ("BLAST", r"^blast(?:\s+([0-9d+]+))?$"),
                ("CLEAVE", r"^cleave\s+([0-9d+]+)$"),
                ("MELTA", r"^melta\s+([0-9d+]+)$"),
                ("RAPID FIRE", r"^rapid\s+fire\s+([0-9d+]+)$"),
                ("SUSTAINED HITS", r"^sustained\s+hits\s+([0-9d+]+)$"),
            ]:
                mm = re.match(regex, low)
                if mm:
                    val_s = mm.group(1)
                    if val_s is None:
                        val = 1
                    elif val_s.isdigit():
                        val = int(val_s)
                    else:
                        val = val_s.upper()
                    ab = {"id": key, "value": val}
                    break

        if ab:
            if cond:
                ab["condition"] = cond
            sig = json.dumps(ab, sort_keys=True)
            if sig not in seen:
                seen.add(sig)
                out.append(ab)
    return out


def parse_int(val, default):
    if val is None:
        return default
    m = re.search(r"-?\d+", str(val))
    return int(m.group(0)) if m else default


def parse_starting_models_and_pts(cost_rows, comp_rows):
    """Extract smallest legal starting unit size & base points from Wahapedia cost/composition tables (skipping Wargear Option add-ons!)."""
    tiers = []
    in_wargear = False
    for r in cost_rows:
        desc = strip_html(r.get("description") or "")
        cost_s = (r.get("cost") or "").strip()
        dlow = desc.lower()
        if not cost_s or not re.search(r"\d", cost_s):
            if "wargear" in dlow:
                in_wargear = True
            elif "unit" in dlow or "cost" in dlow:
                in_wargear = False
            continue
        if in_wargear or dlow.startswith("per ") or dlow.startswith("+"):
            continue
        pts = parse_int(cost_s, 0)
        if pts <= 0:
            continue
        # Parse model count from e.g. "5 models", "1 model", "3-6 models", "10 models"
        m = re.search(r"(\d+)\s*model", desc, re.I)
        cnt = int(m.group(1)) if m else None
        if cnt is None:
            nums = [int(x) for x in re.findall(r"\b(\d+)\b", desc)]
            if nums:
                cnt = sum(nums) if len(nums) <= 3 and sum(nums) <= 30 else nums[0]
            else:
                continue
        tiers.append((max(1, min(30, cnt)), pts))

    if tiers:
        tiers.sort(key=lambda x: (x[0], x[1]))
        return tiers[0][0], tiers[0][1]

    # Fallback: parse Datasheets_unit_composition.csv
    total = 0
    for r in comp_rows:
        desc = strip_html(r.get("description") or "")
        m = re.match(r"^(\d+)(?:-\d+)?\s+", desc)
        if m:
            total += int(m.group(1))
    return max(1, min(30, total or 1)), 0


def estimate_height_mm(name, faction, keywords, base_size, wounds):
    """Accurate physical miniature height (mm) from tabletop base size, role, and keywords."""
    n = name.lower()
    kw = set(k.upper() for k in keywords)
    bs = (base_size or "").lower()

    # Titans
    if "warlord titan" in n:
        return 340
    if "warbringer" in n or "reaver titan" in n:
        return 260
    if "warhound" in n or faction == "Adeptus Titanicus":
        return 215

    # Titanic & Knights
    if "TITANIC" in kw:
        if any(x in n for x in ("baneblade", "shadowsord", "stormlord", "banehammer", "banesword", "doomhammer", "hellhammer", "stormsword")):
            return 125
        if "monolith" in n or "obelisk" in n or "tesseract" in n:
            return 165
        if "stompa" in n or "gorkanaut" in n or "morkanaut" in n:
            return 185
        return 175

    # Primarchs & Greater Daemons
    if "PRIMARCH" in kw or any(x in n for x in ("bloodthirster", "great unclean", "lord of change", "keeper of secrets", "be'lakor", "shalaxi", "skari", "rotigus", "kairos", "fulgrim", "angron", "mortarion", "magnus", "guilliman", "lion el", "silent king")):
        return 145

    # Armigers / War Dogs / Dreadknights / Riptides
    if any(x in n for x in ("armiger", "war dog", "dreadknight", "riptide", "ghostkeel", "wraithknight", "wraithlord", "avatar", "tyrannofex", "norn ")):
        return 112

    # Walkers / Dreadnoughts / Monsters
    if "WALKER" in kw or ("INFANTRY" not in kw and any(x in n for x in ("dreadnought", "sentinel", "deff dread", "killa kan", "helbrute", "invictor"))):
        return 92
    if "MONSTER" in kw:
        if wounds >= 14:
            return 118
        if wounds >= 10:
            return 98
        return 76

    # Vehicles / Tanks / Flyers
    if "VEHICLE" in kw or "AIRCRAFT" in kw:
        if any(x in n for x in ("thunderhawk", "manta", "orion", "ares gunship", "vampire", "harridan")):
            return 145
        if "AIRCRAFT" in kw or any(x in n for x in ("valkyrie", "stormraven", "corvus blackstar", "heldrake", "night scythe", "archaeopter")):
            return 118
        if wounds >= 14:
            return 102
        if wounds >= 10:
            return 88
        return 68

    # Mounted / Bikes / Cavalry
    if "MOUNTED" in kw or "bike" in n or "outri" in n or "thunderwolf" in n or "squighog" in n or "cavalry" in n or "rough rider" in n:
        return 56

    # Battlesuits / Heavy Exo / Terminators / Centurions / Custodes
    if "TERMINATOR" in kw or "GRAVIS" in kw or "CENTURION" in kw or "battlesuit" in n or "paragon" in n or "kataphron" in n or "meganob" in n or "obliterator" in n or "bullgryn" in n or "ogryn" in n:
        return 50
    if "JUMP PACK" in kw or "FLY" in kw:
        return 48

    # Base size fallback for Infantry / Swarms
    m = re.search(r"(\d+(?:\.\d+)?)\s*mm", bs)
    mm = float(m.group(1)) if m else 32.0
    if "SWARM" in kw or "gretchin" in n or "ripper" in n or "scarab" in n or "nurgling" in n:
        return 25
    if mm >= 80:
        return 84
    if mm >= 60:
        return 64
    if mm >= 50:
        return 52
    if mm >= 40:
        return 44
    if mm >= 32:
        return 38
    return 31


def assign_model_key(name, faction, keywords, role, wounds):
    """Map every official 11th Ed datasheet to its exact matching HD-2D painted miniature sprite by strict archetype priority."""
    n = name.lower()
    kw = set(k.upper() for k in keywords)
    is_veh = "VEHICLE" in kw
    is_mon = "MONSTER" in kw
    is_inf = "INFANTRY" in kw
    is_walk = "WALKER" in kw
    # Strict aircraft detection: must be AIRCRAFT keyword OR a non-infantry VEHICLE/MONSTER with an aircraft chassis name
    is_air = "AIRCRAFT" in kw or ((is_veh or is_mon) and not is_inf and any(x in n for x in (
        "dropship", "bomber", "bommer", "jetfighter", "strike fighter", "wraithfighter",
        "valkyrie", "vendetta", "vulture", "stormraven", "stormtalon", "stormhawk",
        "corvus blackstar", "thunderhawk", "fire raptor", "storm eagle", "xiphon",
        "nephilim", "dark talon", "razorwing", "voidraven", "hemlock", "crimson hunter",
        "nightwing", "night scythe", "doom scythe", "heldrake", "hell blade", "hell talon",
        "sun shark", "razorshark", "tiger shark", "barracuda", "manta", "dakkajet",
        "wazbom", "harpy", "hive crone", "harridan", "archaeopter", "marauder", "ares gunship"
    )))
    # Strict mounted detection: official MOUNTED keyword, or explicit bike/jetbike/cavalry non-infantry unit
    is_mounted = "MOUNTED" in kw or (not is_inf and any(x in n for x in (
        "jetbike", "dawneagle", "gyrfalcon", "outrider", "on bike", "biker",
        "windrider", "skyrunner", "shining spear", "skyweaver", "shroud runner",
        "warbiker", "wartrike", "deffkopta", "squighog", "wartrakk", "squigmobile",
        "rough rider", "death rider", "serberys", "jackal", "pioneer",
        "bloodcrusher", "juggernaut", "lokhust", "tomb blade"
    )))
    is_term = "TERMINATOR" in kw or "GRAVIS" in kw or "CENTURION" in kw
    is_jump = "JUMP PACK" in kw or ("FLY" in kw and "INFANTRY" in kw)

    # Adeptus Titanicus
    if faction == "Adeptus Titanicus":
        return "warhound-titan"

    # Chaos Daemons
    if faction == "Chaos Daemons":
        if "soul grinder" in n:
            return "forgefiend"
        if "bloodthirster" in n or "skarbrand" in n or ("KHORNE" in kw and is_mon and wounds >= 12):
            return "daemon-bloodthirster"
        if "great unclean" in n or "rotigus" in n or ("NURGLE" in kw and is_mon and wounds >= 12):
            return "daemon-great-unclean"
        if "lord of change" in n or "kairos" in n or ("TZEENTCH" in kw and is_mon and wounds >= 12):
            return "daemon-lord-of-change"
        if "keeper of secrets" in n or "shalaxi" in n or "be'lakor" in n or ("SLAANESH" in kw and is_mon and wounds >= 12):
            return "daemon-keeper-of-secrets"
        if "bloodcrusher" in n or "skullmaster" in n or "rendmaster" in n or "skull cannon" in n or "blood throne" in n:
            return "chaos-juggernaut"
        if "TZEENTCH" in kw or any(x in n for x in ("horror", "flamer", "screamer", "chariot", "fateskimmer", "fluxmaster", "scribes")):
            return "daemon-pink-horror"
        if "NURGLE" in kw or any(x in n for x in ("plaguebearer", "nurgling", "beast of nurgle", "plague drone", "poxbringer", "epidemius", "horticulous")):
            return "daemon-plaguebearer"
        if "SLAANESH" in kw or any(x in n for x in ("daemonette", "seeker", "fiend", "hellflayer", "epitome", "enrapturess", "tormentbringer", "tranceweaver", "masque", "syll")):
            return "daemon-daemonette"
        return "daemon-bloodletter"

    # Emperor's Children
    if faction == "Emperor's Children":
        if is_air or "heldrake" in n:
            return "chaos-heldrake"
        if "keeper of secrets" in n or "shalaxi" in n:
            return "daemon-keeper-of-secrets"
        if "fulgrim" in n or "daemon prince" in n or is_mon:
            return "ec-fulgrim"
        if any(x in n for x in ("rhino", "land raider", "predator", "vindicator")):
            return "chaos-tank"
        if is_veh or is_walk:
            return "forgefiend"
        if any(x in n for x in ("daemonette", "seeker", "fiend")):
            return "daemon-daemonette"
        if any(x in n for x in ("noise", "kakophonist", "tormentor")):
            return "ec-noise-marine"
        return "ec-flawless-blade"

    # Imperial Agents
    if faction == "Imperial Agents":
        if is_air:
            return "am-valkyrie" if "valkyrie" in n else "sm-gunship"
        if any(x in n for x in ("immolator", "sororitas rhino")):
            return "sororitas-tank"
        if is_veh:
            return "gladiator-tank"
        if any(x in n for x in ("assassin", "vindicare", "eversor", "callidus", "culexus")):
            return "ia-assassin"
        if "grey knight" in n:
            return "grey-knight-term"
        if "sisters of battle" in n:
            return "sister-of-battle"
        if "deathwatch" in n:
            return "dw-veteran"
        if "chimera" in n:
            return "am-chimera"
        if "rhino" in n:
            return "sm-rhino"
        return "ia-inquisitor"

    # Adeptus Custodes
    if faction == "Adeptus Custodes":
        if is_air:
            return "custodes-dropship"
        if "galatus" in n:
            return "custodes-galatus"
        if "achillus" in n:
            return "custodes-achillus"
        if "telemon" in n:
            return "custodes-telemon"
        if is_walk or any(x in n for x in ("dreadnought", "contemptor")):
            return "custodes-dreadnought"
        if "land raider" in n:
            return "sm-land-raider"
        if is_veh or any(x in n for x in ("caladius", "coronus", "pallas", "grav-tank", "grav-carrier", "rhino")):
            return "custodes-grav-tank"
        if is_mounted or any(x in n for x in ("jetbike", "vertus", "dawneagle", "gyrfalcon")):
            return "custodes-jetbike"
        if "ANATHEMA PSYKANA" in kw or any(x in n for x in ("prosecutor", "witchseeker", "vigilator", "knight-centura", "aleya")):
            return "custodes-sister-silence"
        if "blade champion" in n:
            return "custodes-blade-champion"
        if "venatari" in n or is_jump:
            return "ba-sanguinary-guard"
        if any(x in n for x in ("trajann", "valerian", "shield-captain")):
            return "custodes-trajann"
        if is_term or any(x in n for x in ("allarus", "aquilon", "warden")):
            return "allarus-custodian"
        return "custodian-guard"

    # Grey Knights
    if faction == "Grey Knights":
        if is_air:
            return "sm-gunship"
        if "dreadnought" in n:
            return "gk-venerable-dread"
        if is_walk or "dreadknight" in n:
            return "dreadknight"
        if is_veh or any(x in n for x in ("land raider", "rhino", "razorback")):
            if "crusader" in n:
                return "sm-lr-crusader"
            if "redeemer" in n:
                return "sm-lr-redeemer"
            if "rhino" in n or "razorback" in n:
                return "sm-rhino"
            return "sm-land-raider"
        if is_term or any(x in n for x in ("terminator", "paladin", "grand master", "draigo", "voldus", "brother-captain", "chaplain", "librarian")):
            return "grey-knight-term"
        return "gk-strike-marine"

    # Space Marine Chapters & Core Space Marines
    if faction in ("Space Marines", "Blood Angels", "Dark Angels", "Space Wolves", "Black Templars", "Deathwatch"):
        if is_air:
            return "sm-gunship"
        if "drop pod" in n:
            return "sm-drop-pod"
        if "guilliman" in n:
            return "sm-guilliman"
        if is_walk or "dreadnought" in n or "invictor" in n:
            if "death company" in n:
                return "ba-dc-dread"
            if "wulfen" in n or (faction == "Space Wolves" and "dreadnought" in n):
                return "sw-wulfen-dread"
            if "brutalis" in n:
                return "sm-brutalis-dread"
            if "ballistus" in n or "deredeo" in n:
                return "ballistus-dreadnought"
            return "redemptor-dreadnought"
        if "land raider crusader" in n:
            return "bt-tank" if faction == "Black Templars" else "sm-lr-crusader"
        if "land raider redeemer" in n:
            return "sm-lr-redeemer"
        if "land raider" in n:
            return "bt-tank" if faction == "Black Templars" else "sm-land-raider"
        if "repulsor executioner" in n:
            if faction == "Dark Angels":
                return "da-tank"
            if faction == "Black Templars":
                return "bt-tank"
            return "sm-repulsor-exec"
        if "repulsor" in n:
            if faction == "Black Templars":
                return "bt-tank"
            return "sm-repulsor"
        if "vindicator" in n:
            return "sm-vindicator"
        if "whirlwind" in n:
            return "sm-whirlwind"
        if "predator" in n:
            if faction == "Blood Angels":
                return "ba-tank"
            return "sm-predator"
        if "rhino" in n or "razorback" in n:
            return "sm-rhino"
        if "gladiator reaper" in n:
            return "sw-tank" if faction == "Space Wolves" else ("ba-tank" if faction == "Blood Angels" else "sm-gladiator-reaper")
        if "gladiator valiant" in n:
            return "ba-tank" if faction == "Blood Angels" else ("bt-tank" if faction == "Black Templars" else "sm-gladiator-valiant")
        if "gladiator" in n:
            if faction == "Blood Angels":
                return "ba-tank"
            if faction == "Dark Angels":
                return "da-tank"
            if faction == "Space Wolves":
                return "sw-tank"
            if faction == "Black Templars":
                return "bt-tank"
            return "gladiator-tank"
        if "impulsor" in n:
            return "bt-tank" if faction == "Black Templars" else "sm-impulsor"
        if "storm speeder" in n or "land speeder" in n or "darkshroud" in n or "vengeance" in n:
            return "sm-storm-speeder"
        if any(x in n for x in ("spartan", "kratos", "sicaran", "fellblade", "falchion", "mastodon", "astraeus")):
            return "sm-land-raider"
        if "invader atv" in n:
            return "sm-outrider-bike"
        if is_veh:
            if faction == "Blood Angels":
                return "ba-tank"
            if faction == "Dark Angels":
                return "da-tank"
            if faction == "Space Wolves":
                return "sw-tank"
            if faction == "Black Templars":
                return "bt-tank"
            return "gladiator-tank"
        if is_mounted:
            return "sw-thunderwolf" if "thunderwolf" in n else "sm-outrider-bike"
        # Iconic Space Marine Leader & Support Character sprites (never clone plain Intercessors!)
        if "techmarine" in n or "iron father" in n or "iron priest" in n:
            return "sm-techmarine"
        if "apothecary" in n or "sanguinary priest" in n:
            return "sm-apothecary"
        if "chaplain" in n or "judiciar" in n or "asmodai" in n or "grimaldus" in n or "astorath" in n or "lemartes" in n:
            return "sm-chaplain"
        if "librarian" in n or "tigurius" in n or "ezekiel" in n or "mephiston" in n or "njal" in n:
            return "sm-librarian"
        if "lieutenant" in n or "castellan" in n:
            return "sm-lieutenant"
        if faction == "Blood Angels" and (is_jump or any(x in n for x in ("sanguin", "dante", "death company"))):
            return "ba-sanguinary-guard"
        if faction == "Dark Angels" and (is_term or any(x in n for x in ("deathwing", "lion", "belial", "inner circle"))):
            return "da-deathwing-knight"
        if is_jump or "inceptor" in n or "suppressor" in n or "shrike" in n:
            return "sm-jump-marine"
        if any(x in n for x in ("aggressor", "centurion", "heavy intercessor", "indomitor")):
            return "sm-aggressor"
        if is_term:
            return "eradicator" if any(x in n for x in ("eradicator", "gravis")) else "terminator"
        if any(x in n for x in ("scout", "infiltrator", "incursor", "eliminator", "reiver", "phobos", "spectrus")):
            return "sm-scout"
        if any(x in n for x in ("captain", "helbrecht", "calgar", "azrael", "lazarus", "ventris", "sicarius", "he'stan", "adrax", "kantor", "kaius", "ancient", "ragnar", "marshal", "execrator")):
            return "sm-captain"
        if faction == "Deathwatch" and not is_term:
            return "dw-veteran"
        if faction == "Black Templars" and any(x in n for x in ("crusader", "sword brethren", "emperor's champion", "champion")):
            return "bt-crusader"
        if any(x in n for x in ("bladeguard", "sword brethren", "crusader", "champion", "wolf guard", "headtaker")):
            return "bladeguard"
        if "CHARACTER" in kw and is_inf:
            return "sm-captain"
        if any(x in n for x in ("hellblaster", "desolation", "devastator", "sternguard", "infernus")):
            return "hellblaster"
        if faction == "Space Wolves":
            return "sw-marine"
        if faction == "Blood Angels":
            return "ba-marine"
        if faction == "Dark Angels":
            return "da-marine"
        if faction == "Black Templars":
            return "bt-crusader"
        if any(x in n for x in ("assault", "vanguard", "blood claw", "wulfen")):
            return "assault-intercessor"
        return "intercessor"

    # Orks
    if faction == "Orks":
        if is_air:
            return "ork-dakkajet"
        if any(x in n for x in ("stompa", "gorkanaut", "morkanaut", "gargantuan")):
            return "ork-stompa"
        if is_walk or any(x in n for x in ("deff dread", "killa kan", "mega dread", "meka-dread")):
            return "deff-dread"
        if is_mounted or any(x in n for x in ("warbiker", "wartrike", "deffkopta", "squighog", "wartrakk", "squigmobile", "wazdakka")):
            return "ork-warbiker"
        if any(x in n for x in ("trukk", "buggy", "squigbugg", "snazzwagon", "dragsta", "scrapjet", "boosta-blasta")):
            return "ork-trukk"
        if is_veh or any(x in n for x in ("battlewagon", "gunwagon", "rig", "mek gun", "bossbunka")):
            return "ork-battlewagon"
        if "ghazghkull" in n:
            return "ghazghkull"
        if ("gretchin" in n or "grot" in n) and "zodgrod" not in n:
            return "ork-gretchin"
        if "meganob" in n or "mega armour" in n:
            return "meganob"
        if any(x in n for x in ("flash git", "loota", "burna", "tankbusta", "mek")):
            return "flash-git"
        if "painboy" in n or "painboss" in n:
            return "ork-painboy"
        if "weirdboy" in n or "wurrboy" in n:
            return "ork-weirdboy"
        if any(x in n for x in ("warboss", "boss", "mozrog", "zodgrod", "snikrot")):
            return "ork-warboss"
        if "nob" in n or "breaka" in n or "runtherd" in n or "CHARACTER" in kw:
            return "ork-nob"
        return "ork-boyz"

    # Chaos Space Marines
    if faction == "Chaos Space Marines":
        if is_air or "heldrake" in n:
            return "chaos-heldrake"
        if "abaddon" in n:
            return "abaddon"
        if "helbrute" in n or "defiler" in n:
            return "csm-helbrute"
        if any(x in n for x in ("rhino", "land raider", "predator", "vindicator", "spartan", "kratos", "sicaran")):
            return "chaos-tank"
        if "daemon prince" in n:
            return "daemon-primarch-red"
        if is_mounted or "biker" in n or "discordant" in n:
            return "chaos-juggernaut"
        if is_veh or is_mon or is_walk or any(x in n for x in ("fiend", "venomcrawler", "lord of skulls")):
            return "forgefiend"
        if is_jump or any(x in n for x in ("raptor", "warp talon", "haarken")):
            return "csm-raptor"
        if is_term or "terminator" in n or "obliterator" in n:
            return "csm-terminator"
        if any(x in n for x in ("cultist", "traitor", "fellgor", "commune", "spawn")):
            return "csm-cultist"
        if any(x in n for x in ("chosen", "possessed", "lord", "master", "sorcerer", "huron", "fabius", "cypher")):
            return "csm-chosen"
        return "csm-legionaries"

    # World Eaters
    if faction == "World Eaters":
        if is_air or "heldrake" in n:
            return "chaos-heldrake"
        if "bloodthirster" in n or "skarbrand" in n:
            return "daemon-bloodthirster"
        if "angron" in n or "daemon prince" in n or (is_mon and "spawn" not in n):
            return "daemon-primarch-red"
        if "helbrute" in n or "defiler" in n:
            return "csm-helbrute"
        if any(x in n for x in ("rhino", "land raider", "predator", "vindicator")):
            return "chaos-tank"
        if is_mounted or any(x in n for x in ("bloodcrusher", "invocatus", "juggernaut")):
            return "chaos-juggernaut"
        if is_veh or is_walk:
            return "forgefiend"
        if is_term or "terminator" in n:
            return "csm-terminator"
        if any(x in n for x in ("eightbound", "slaughterbound", "master of executions", "kharn", "khârn")):
            return "we-eightbound"
        if any(x in n for x in ("jakhal", "goremonger", "spawn")):
            return "csm-cultist"
        if "bloodletter" in n or "flesh hound" in n:
            return "daemon-bloodletter"
        return "berzerker"

    # Death Guard
    if faction == "Death Guard":
        if "great unclean" in n or "rotigus" in n:
            return "daemon-great-unclean"
        if "mortarion" in n or "daemon prince" in n or (is_mon and "spawn" not in n):
            return "daemon-primarch-green"
        if "helbrute" in n or "defiler" in n:
            return "csm-helbrute"
        if any(x in n for x in ("bloat-drone", "blight-hauler")):
            return "dg-bloat-drone"
        if is_walk:
            return "forgefiend"
        if is_veh or any(x in n for x in ("plagueburst", "rhino", "land raider", "predator")):
            return "dg-plagueburst"
        if is_term or any(x in n for x in ("blightlord", "deathshroud", "typhus", "lord of contagion", "lord of virulence")):
            return "dg-blightlord"
        if any(x in n for x in ("plaguebearer", "nurgling", "beast of nurgle", "plague drone", "poxwalker", "spawn")):
            return "daemon-plaguebearer"
        return "plague-marine"

    # Thousand Sons
    if faction == "Thousand Sons":
        if is_air or "heldrake" in n:
            return "chaos-heldrake"
        if "lord of change" in n or "kairos" in n:
            return "daemon-lord-of-change"
        if "magnus" in n or "daemon prince" in n or "mutalith" in n or (is_mon and "spawn" not in n):
            return "daemon-primarch-blue"
        if "helbrute" in n or "defiler" in n:
            return "csm-helbrute"
        if any(x in n for x in ("rhino", "land raider", "predator", "vindicator")):
            return "chaos-tank"
        if is_veh or is_walk:
            return "forgefiend"
        if any(x in n for x in ("ahriman", "sorcerer", "infernal master")):
            return "ts-sorcerer"
        if any(x in n for x in ("cultist", "tzaangor", "spawn")):
            return "csm-cultist"
        if any(x in n for x in ("horror", "flamer", "screamer")):
            return "daemon-pink-horror"
        return "rubric-marine"

    # Astra Militarum — Exact Gun-Variant & Regiment Sprite Mapping!
    if faction == "Astra Militarum":
        if is_air:
            return "am-valkyrie"
        if is_walk or "sentinel" in n:
            return "am-sentinel"
        # All 8 Baneblade Super-Heavy Chassis Variants + Rogal Dorn
        if "shadowsword" in n:
            return "am-shadowsword"
        if "stormlord" in n:
            return "am-stormlord"
        if "hellhammer" in n:
            return "am-hellhammer"
        if "stormsword" in n:
            return "am-stormsword"
        if "banesword" in n:
            return "am-banesword"
        if "doomhammer" in n:
            return "am-doomhammer"
        if "banehammer" in n:
            return "am-banehammer"
        if "baneblade" in n or "macharius" in n or "malcador" in n:
            return "am-baneblade"
        if "rogal dorn" in n:
            return "rogal-dorn"
        # All 8 Distinct Leman Russ Turret Gun Variants!
        if "leman russ" in n:
            if "demolisher" in n:
                return "am-lr-demolisher"
            if "executioner" in n:
                return "am-lr-executioner"
            if "punisher" in n:
                return "am-lr-punisher"
            if "vanquisher" in n:
                return "am-lr-vanquisher"
            if "exterminator" in n:
                return "am-lr-exterminator"
            if "eradicator" in n:
                return "am-lr-eradicator"
            if "commander" in n:
                return "am-lr-commander"
            return "leman-russ"
        # Distinct Tracked Artillery, Flame Tanks & Transports
        if "hellhound" in n:
            return "am-hellhound"
        if "manticore" in n:
            return "am-manticore"
        if "deathstrike" in n:
            return "am-deathstrike"
        if "wyvern" in n:
            return "am-wyvern"
        if "hydra" in n:
            return "am-hydra"
        if "taurox" in n:
            return "am-taurox"
        if "chimera" in n or "centaur" in n or "hippogriff" in n:
            return "am-chimera"
        if any(x in n for x in ("basilisk", "artillery", "field ordnance")):
            return "am-artillery"
        if is_veh:
            return "am-lr-commander" if "graves" in n else "leman-russ"
        # Mounted & Supreme Commander
        if "leontus" in n or "lord solar" in n:
            return "am-lord-solar"
        if is_mounted or any(x in n for x in ("rough rider", "death rider", "dreir")):
            return "am-cavalry"
        if "ogryn" in n or "bullgryn" in n or "nork" in n:
            return "am-ogryn"
        # Distinct Regiments (Death Korps of Krieg, Catachan Jungle Fighters, Officers, Cadians)
        if "krieg" in n and "command" not in n:
            return "am-krieg"
        if "catachan" in n and "command" not in n:
            return "am-catachan"
        if "CHARACTER" in kw or any(x in n for x in ("commissar", "castellan", "command", "creed", "gaunt", "straken", "marbo", "tempestor", "preacher", "psyker")):
            return "am-commissar"
        return "guardsman"

    # Adepta Sororitas
    if faction == "Adepta Sororitas":
        if is_walk or any(x in n for x in ("paragon", "morvenn", "penitent", "mortifier")):
            return "paragon-warsuit"
        if is_veh or any(x in n for x in ("immolator", "castigator", "exorcist", "rhino")):
            return "sororitas-tank"
        if is_jump or any(x in n for x in ("seraphim", "zephyrim", "celestine")):
            return "as-seraphim"
        if any(x in n for x in ("hospitaller", "dialogus", "imagifier", "dogmata")):
            return "as-hospitaller"
        return "sister-of-battle"

    # Adeptus Mechanicus
    if faction == "Adeptus Mechanicus":
        if is_air or "archaeopter" in n:
            return "admech-archaeopter"
        if any(x in n for x in ("tech-priest", "dominus", "manipulus", "enginseer", "technoarcheologist", "datasmith", "cawl")):
            return "admech-tech-priest"
        if is_walk or (not is_inf and any(x in n for x in ("onager", "dunecrawler", "ironstrider", "sydonian dragoon", "dragoon"))):
            return "admech-dunecrawler"
        if is_veh or (not is_inf and any(x in n for x in ("skorpius", "disintegrator", "dunerider"))):
            return "admech-dunecrawler"
        if is_mounted or "serberys" in n:
            return "am-cavalry"
        if any(x in n for x in ("kataphron", "kastelan")):
            return "kataphron"
        return "skitarii"

    # Imperial Knights — Distinct Chassis & Weapon Loadout Variants!
    if faction == "Imperial Knights":
        if is_inf and not is_veh:
            return "ia-inquisitor"
        if "helverin" in n or "moirax" in n:
            return "ik-helverin"
        if "armiger" in n or wounds <= 14:
            return "armiger-warglaive"
        if "canis rex" in n or "preceptor" in n:
            return "ik-canis-rex"
        if any(x in n for x in ("castellan", "crusader", "porphyrion", "asterius", "castigator", "atrapos")):
            return "ik-castellan"
        if any(x in n for x in ("valiant", "errant", "acheron", "gallant", "lancer")):
            return "ik-valiant"
        return "knight-paladin"

    # Chaos Knights — Distinct Chassis & Weapon Loadout Variants!
    if faction == "Chaos Knights":
        if any(x in n for x in ("karnivore", "huntsman")):
            return "ck-karnivore"
        if "war dog" in n or wounds <= 14:
            return "war-dog"
        if any(x in n for x in ("abominant", "tyrant", "porphyrion", "asterius", "magaera", "styrix")):
            return "ck-abominant"
        if any(x in n for x in ("rampager", "lancer", "acheron", "desecrator")):
            return "ck-rampager"
        return "chaos-knight"

    # Aeldari
    if faction == "Aeldari":
        if is_air:
            return "aeldari-jetfighter"
        if "avatar" in n or "yncarne" in n:
            return "avatar-khaine"
        if is_walk or any(x in n for x in ("wraithlord", "wraithknight", "wraithseer", "phantom titan", "revenant titan")):
            return "wraithlord"
        if is_mounted:
            return "aeldari-jetbike"
        if is_veh or (not is_inf and any(x in n for x in ("falcon", "fire prism", "night spinner", "wave serpent", "starweaver", "voidweaver", "vyper", "hornet", "lynx", "scorpion", "cobra", "starfang"))):
            return "aeldari-grav-tank"
        if any(x in n for x in ("harlequin", "troupe", "solitaire", "death jester", "shadowseer")):
            return "aeldari-harlequin"
        if any(x in n for x in ("farseer", "warlock", "spiritseer", "eldrad")):
            return "aeldari-farseer"
        if is_jump or any(x in n for x in ("autarch", "swooping hawk", "baharroth", "warp spider", "lhykhis", "skyreaver")):
            return "aeldari-autarch"
        if any(x in n for x in ("banshee", "jain zar", "scorpion", "karandras", "fuegan", "maugan", "asurmen")):
            return "aeldari-banshee"
        if "wraith" in n:
            return "wraithguard"
        return "aeldari-guardian"

    # Drukhari
    if faction == "Drukhari":
        if is_air:
            return "aeldari-jetfighter"
        if is_mounted:
            return "aeldari-jetbike"
        if is_veh or is_mon or any(x in n for x in ("raider", "ravager", "venom", "talos", "cronos", "tantalus")):
            return "dru-raider"
        if is_jump or "scourge" in n:
            return "aeldari-autarch"
        if any(x in n for x in ("wych", "lelith", "succubus", "hellion")):
            return "aeldari-harlequin"
        return "incubi"

    # Tyranids
    if faction == "Tyranids":
        if is_air or "gargoyle" in n:
            return "tyr-harpy"
        if any(x in n for x in ("zoanthrope", "neurotyrant", "venomthrope", "neurothrope", "maleceptor")):
            return "tyr-zoanthrope"
        if any(x in n for x in ("lictor", "deathleaper", "leaper", "parasite")):
            return "tyr-lictor"
        if any(x in n for x in ("tyrannofex", "tervigon", "norn ", "hierophant")):
            return "tyrannofex"
        if any(x in n for x in ("exocrine", "haruspex", "psychophage", "biovore", "pyrovore", "toxicrene", "sporocyst", "tyrannocyte")):
            return "exocrine"
        if any(x in n for x in ("carnifex", "screamer-killer", "old one eye", "trygon", "mawloc", "hive guard", "tyrant guard")):
            return "tyr-carnifex"
        if "winged tyranid prime" in n or "tyranid prime" in n:
            return "tyr-winged-prime"
        if is_mon or wounds >= 8:
            return "hive-tyrant"
        if any(x in n for x in ("genestealer", "broodlord", "hormagaunt", "ravener", "tyranid warrior")):
            return "tyr-genestealer"
        return "termagant"

    # Necrons
    if faction == "Necrons":
        if is_air or "scythe" in n or "night shroud" in n:
            return "necron-scythe"
        if any(x in n for x in ("monolith", "obelisk", "tesseract", "convergence")):
            return "necron-monolith"
        if "c'tan" in n or "silent king" in n:
            return "ctan-nightbringer"
        if any(x in n for x in ("canoptek wraith", "canoptek spyder", "scarab", "ophydian")):
            return "necron-wraith"
        if is_walk or any(x in n for x in ("doomstalker", "reanimator", "triarch stalker", "seraptek")):
            return "necron-doomstalker"
        if is_mounted or "lokhust" in n or "tomb blade" in n:
            return "necron-lokhust"
        if is_veh or (not is_inf and any(x in n for x in ("doomsday ark", "ghost ark", "barge"))):
            return "doomsday-ark"
        if any(x in n for x in ("plasmancer", "technomancer", "chronomancer", "psychomancer", "geomancer", "orikan", "illuminor", "cryptek")):
            return "necron-cryptek"
        if any(x in n for x in ("overlord", "imotekh", "trazyn", "royal warden", "lychguard", "praetorian")) or ("lord" in n and "destroyer" not in n):
            return "necron-overlord"
        if any(x in n for x in ("skorpekh", "hexmark", "flayed")):
            return "skorpekh"
        return "necron-warriors"

    # T'au Empire — Distinct Gunships, Crisis Variants & Commanders!
    if faction == "T'au Empire":
        if "sky ray" in n:
            return "tau-sky-ray"
        if "devilfish" in n or "piranha" in n or "tetra" in n:
            return "tau-devilfish"
        if "hammerhead" in n:
            return "tau-hammerhead"
        if is_air:
            return "tau-aircraft"
        if any(x in n for x in ("riptide", "stormsurge", "ta'unar", "ghostkeel", "r'varna", "y'vahra")):
            return "riptide-battlesuit"
        if "broadside" in n:
            return "broadside-battlesuit"
        if is_veh and "BATTLESUIT" not in kw and not is_walk:
            return "tau-devilfish"
        if "farsight" in n:
            return "tau-farsight"
        if any(x in n for x in ("commander", "shadowsun")):
            return "tau-commander"
        if "sunforge" in n:
            return "tau-crisis-sunforge"
        if "fireknife" in n:
            return "tau-crisis-fireknife"
        if "BATTLESUIT" in kw or any(x in n for x in ("crisis", "stealth")):
            return "crisis-battlesuit"
        if "kroot" in n:
            return "tau-kroot"
        return "tau-fire-warrior"

    # Leagues of Votann
    if faction == "Leagues of Votann":
        if is_mounted or "pioneer" in n:
            return "outlaw-bike"
        if is_veh or any(x in n for x in ("hekaton", "sagitaur", "kapricus")):
            return "votann-hekaton"
        return "votann-hearthguard"

    # Genestealer Cults
    if faction == "Genestealer Cults":
        if is_mounted or "jackal" in n:
            return "outlaw-bike"
        if is_veh or any(x in n for x in ("goliath", "ridgerunner")):
            return "gsc-goliath"
        return "aberrant"

    return "intercessor"


def build_weapons_for_datasheet(wargear_rows, loadout_html, start_models, comp_rows=None):
    """Build clean 11th Ed weapon profiles with accurate per-role default active flags & profile groups."""
    loadout_low = strip_html(loadout_html).lower()
    comp_lines = [strip_html(c.get("description") or "") for c in (comp_rows or []) if strip_html(c.get("description") or "")]
    def_blocks = parse_loadout_defaults(loadout_html)

    # Compute exact role counts at `start_models` from `Datasheets_unit_composition.csv`
    branches = [[]]
    for cl in comp_lines:
        if re.match(r"^or:?$", cl.strip(), flags=re.I):
            branches.append([])
        else:
            branches[-1].append(cl)
    parsed_branches = []
    for blines in branches:
        b_roles = []
        for cl in blines:
            for seg in re.split(r"\s*,\s*(?=\d+)|\s+and\s+(?=\d+)", cl, flags=re.I):
                mc = re.match(r"^(\d+)(?:\s*[-–—]\s*(\d+))?\s+(.+)$", seg.strip())
                if not mc:
                    continue
                rmin = int(mc.group(1))
                rmax = int(mc.group(2)) if mc.group(2) else rmin
                rname = re.sub(r"\s*[—–-]\s*epic hero$", "", mc.group(3), flags=re.I)
                rname = re.sub(r"\s+models?$", "", rname, flags=re.I).strip().lower()
                b_roles.append((rname, rmin, rmax))
        if b_roles:
            parsed_branches.append(b_roles)
    role_rows = parsed_branches[0] if parsed_branches else []
    if len(parsed_branches) > 1:
        role_rows = min(parsed_branches, key=lambda b: 0 if sum(x[1] for x in b) <= start_models <= sum(x[2] for x in b) else min(abs(start_models - sum(x[1] for x in b)), abs(start_models - sum(x[2] for x in b))))

    role_counts = {}
    if len(role_rows) == 1:
        role_counts[role_rows[0][0]] = start_models
    elif len(role_rows) > 1:
        rem = start_models
        var_roles = []
        for rn, rmin, rmax in role_rows:
            if rmin == rmax:
                take = min(rem, rmin)
                role_counts[rn] = take
                rem -= take
            else:
                var_roles.append((rn, rmin, rmax))
        if len(var_roles) == 1:
            role_counts[var_roles[0][0]] = max(0, rem)
        elif var_roles:
            min_sum = sum(x[1] for x in var_roles) or 1
            scale = start_models / min_sum
            used = 0
            for idx_v, (rn, rmin, rmax) in enumerate(var_roles):
                est = max(0, rem - used) if idx_v == len(var_roles) - 1 else max(rmin, min(rmax, round(rmin * scale)))
                role_counts[rn] = est
                used += est

    def _single_role_qty(sub):
        wl = re.sub(r"^(?:every|each|the|all)\s+", "", (sub or "").strip(), flags=re.I)
        wl = re.sub(r"\s+models?$", "", wl, flags=re.I).strip().lower()
        m_lead = re.match(r"^(\d+)\s+(.+)$", wl)
        if m_lead:
            return int(m_lead.group(1))
        if not wl or wl in ("model", "models", "this model", "unit"):
            return start_models
        if wl in role_counts:
            return role_counts[wl]
        strip_s = lambda x: re.sub(r"s\b", "", x)
        wls = strip_s(wl)
        is_lead_phrase = bool(re.search(r"\b(?:sergeant|champion|nob|sybarite|exarch|alpha|superior|justicar|commander|underseer|miraculist|salvationist|leader)\b", wl))
        for rk, rv in role_counts.items():
            rks = strip_s(rk)
            rk_lead = bool(re.search(r"\b(?:sergeant|champion|nob|sybarite|exarch|alpha|superior|justicar|commander|underseer|miraculist|salvationist|leader)\b", rk))
            if rk_lead == is_lead_phrase and (rks == wls or rks in wls or wls in rks):
                return rv
        for rk, rv in role_counts.items():
            rks = strip_s(rk)
            if rks == wls or rks in wls or wls in rks:
                return rv
        return 1 if is_lead_phrase else (max(1, start_models - 1) if len(role_rows) > 1 else start_models)

    def _role_qty(who_str):
        # Handle compound subjects like "The Jakhal Pack Leader and every Jakhal"
        subs = re.split(r"\s+and\s+(?=(?:every|each|the|all|\d+)\s)", (who_str or "").strip(), flags=re.I)
        if len(subs) > 1:
            return min(start_models, sum(_single_role_qty(s) for s in subs))
        return _single_role_qty(who_str)

    def _norm_w(s):
        s = re.sub(r"\s*\([^)]*\)\s*$", "", (s or "")).strip()
        s = re.split(r"\s+[—–-]\s+", s, maxsplit=1)[0].strip().lower()
        s = s.replace("&", " and ").replace("’", "").replace("'", "")
        s = re.sub(r"[^a-z0-9]+", " ", s).strip()
        toks = []
        for t in s.split():
            if len(t) > 3 and t.endswith("s") and not t.endswith(("ss", "us", "is")):
                t = t[:-1]
            toks.append(t)
        return " ".join(toks)

    # Sum exact default weapon quantities from structured `def_blocks`
    structured_defaults = defaultdict(int)
    for blk in def_blocks:
        mult = start_models if blk.get("all") else _role_qty(blk.get("w"))
        for it in blk.get("i") or []:
            nk = _norm_w(it["n"])
            if nk:
                structured_defaults[nk] += int(it.get("q") or 1) * mult

    weapons = []
    used_ids = set()

    # Track profile groups (e.g. "Ghostglaive — strike" & "Ghostglaive — sweep")
    group_counts = defaultdict(int)
    parsed_names = []
    for r in wargear_rows:
        wname = strip_html(r.get("name") or "")
        if not wname:
            continue
        # Detect profile separator " — " or " - "
        base_name = wname
        sep_m = re.split(r"\s+[—–-]\s+", wname, maxsplit=1)
        if len(sep_m) == 2 and len(sep_m[0]) >= 3:
            base_name = sep_m[0].strip()
        parsed_names.append((r, wname, base_name))
        group_counts[(base_name.lower(), (r.get("type") or "").lower())] += 1

    group_first_seen = set()

    for r, wname, base_name in parsed_names:
        wtype = (r.get("type") or "Ranged").strip().lower()
        phase = "fighting" if "melee" in wtype else "shooting"
        rng_raw = (r.get("range") or "").strip()
        if phase == "fighting" or rng_raw.lower() == "melee":
            rng = "Melee"
        else:
            rng = f'{rng_raw}"' if rng_raw and not rng_raw.endswith('"') else (rng_raw or '24"')

        a_val = strip_html(r.get("A") or "1").upper()
        if not a_val or a_val == "-":
            a_val = "1"
        bs_ws_raw = (r.get("BS_WS") or "").strip()
        skill = None if (bs_ws_raw in ("", "-", "N/A", "n/a")) else parse_int(bs_ws_raw, 4)
        s_val = max(1, parse_int(r.get("S"), 4))
        ap_val = -abs(parse_int(r.get("AP"), 0))
        d_val = strip_html(r.get("D") or "1").upper()
        if not d_val or d_val == "-":
            d_val = "1"

        abilities = parse_wargear_abilities(r.get("description") or "")
        if any(a["id"] == "TORRENT" for a in abilities):
            skill = None

        gkey = (base_name.lower(), wtype)
        has_group = group_counts[gkey] > 1
        profile_group = slugify(base_name + "-" + phase) if has_group else None

        # Match weapon against structured default loadout first (exact per-role counts!)
        wnorm = _norm_w(base_name)
        struct_qty = structured_defaults.get(wnorm, 0)
        if struct_qty == 0 and wnorm:
            for dk, dv in structured_defaults.items():
                if dk == wnorm:
                    struct_qty += dv
                elif (len(wnorm) >= 5 and len(dk) >= 5 and ("heavy " in wnorm) == ("heavy " in dk) and ("twin " in wnorm) == ("twin " in dk)):
                    if f" {wnorm} " in f" {dk} " or f" {dk} " in f" {wnorm} ":
                        struct_qty += dv

        in_loadout = struct_qty > 0
        qty = struct_qty if in_loadout else (1 if start_models == 1 else start_models)

        if not def_blocks and not in_loadout:
            base_low = base_name.lower()
            if base_low and len(base_low) >= 3:
                esc_w = re.escape(base_low.rstrip("s"))
                mq = re.search(r"(\d+)\s+" + esc_w + r"s?\b", loadout_low)
                if mq:
                    in_loadout = True
                    qty = int(mq.group(1))
                elif re.search(r"\b" + esc_w + r"s?\b", loadout_low):
                    in_loadout = True
                    qty = start_models if "every model is equipped with" in loadout_low else 1

        # Only activate the first profile of a mutually-exclusive profileGroup by default
        active = False
        if in_loadout:
            if profile_group:
                if profile_group not in group_first_seen:
                    active = True
                    group_first_seen.add(profile_group)
            else:
                active = True

        wid = slugify(wname + "-" + phase)
        if wid in used_ids:
            k = 2
            while f"{wid}-{k}" in used_ids:
                k += 1
            wid = f"{wid}-{k}"
        used_ids.add(wid)

        wobj = {
            "id": wid,
            "name": wname,
            "phase": phase,
            "range": rng,
            "A": a_val,
            "skill": skill,
            "S": s_val,
            "AP": ap_val,
            "D": d_val,
            "count": max(1, min(30, qty)),
            "active": active,
            "abilities": abilities,
        }
        if profile_group:
            wobj["profileGroup"] = profile_group
        weapons.append(wobj)

    # Guarantee at least 1 active ranged weapon (if unit has ranged) and 1 active melee weapon (if unit has melee) ONLY if zero active across whole unit
    if weapons and not any(w["active"] for w in weapons):
        weapons[0]["active"] = True

    return weapons


def parse_unit_abilities(ds_ab_rows, abils_ref):
    """Extract functional 11th Ed defensive/core abilities (Stealth, FNP X+) + concise datasheet traits."""
    abilities = []
    seen = set()
    damaged_at = None

    for r in ds_ab_rows:
        atype = (r.get("type") or "").strip()
        ab_id = (r.get("ability_id") or "").strip()
        aname = strip_html(r.get("name") or abils_ref.get(ab_id, ""))
        param = strip_html(r.get("parameter") or "")
        desc = strip_html(r.get("description") or "")

        if not aname:
            continue
        low = aname.lower()

        if low == "damaged" and param:
            m = re.search(r"(\d+)", param)
            if m:
                damaged_at = int(m.group(1))
            continue

        if low == "stealth" and "stealth" not in seen:
            seen.add("stealth")
            abilities.append({
                "id": "core-stealth",
                "name": "Stealth",
                "role": "defender",
                "defaultActive": True,
                "description": "11th Ed Core Rule (24.18): Unit has Benefit of Cover (BS -1) and blocks [IGNORES COVER].",
                "effect": {"grantStealth": True},
            })
        elif low == "fights first" and "fights-first" not in seen:
            seen.add("fights-first")
            abilities.append({
                "id": "core-fights-first",
                "name": "Fights First",
                "role": "both",
                "defaultActive": True,
                "description": "11th Ed Core Rule (24.13): Unit fights in the Fights First step of the Fight phase.",
                "effect": {"fightsFirst": True},
            })
        elif low == "feel no pain" and param:
            m = re.search(r"(\d)", param)
            if m and "fnp" not in seen:
                val = int(m.group(1))
                seen.add("fnp")
                abilities.append({
                    "id": f"core-fnp-{val}",
                    "name": f"Feel No Pain {val}+",
                    "role": "defender",
                    "defaultActive": True,
                    "description": f"Each time this model would lose a wound, roll a D6: on a {val}+, that wound is not lost.",
                    "effect": {"grantFnp": val},
                })
        elif atype == "Datasheet" and len(abilities) < 5:
            key = low
            if key not in seen and desc:
                seen.add(key)
                # Detect common straightforward combat effects automatically where unambiguous
                eff = {}
                role = "both"
                dlow = desc.lower()
                if "subtract 1 from the damage characteristic" in dlow or "halve the damage characteristic" in dlow:
                    eff["defDamageMod"] = "half" if "halve the damage" in dlow else "minus1"
                    role = "defender"
                elif "subtract 1 from the wound roll" in dlow and "strength characteristic of that attack is greater" in dlow:
                    eff["defMinus1WoundIfSGreaterT"] = True
                    role = "defender"
                elif ("do not remove" in dlow or "destroyed by a melee attack" in dlow) and ("has not fought" in dlow or "fight after" in dlow or "can fight" in dlow):
                    mf = re.search(r"on a (\d)\+", dlow)
                    eff["fightOnDeathOn"] = int(mf.group(1)) if mf else 1
                    role = "both"
                elif ("do not remove" in dlow or "is destroyed" in dlow) and ("shoot after" in dlow or "can shoot" in dlow) and "has not fought" not in dlow:
                    ms = re.search(r"on a (\d)\+", dlow)
                    eff["shootOnDeathOn"] = int(ms.group(1)) if ms else 1
                    role = "both"
                abilities.append({
                    "id": "ds-" + slugify(aname)[:32],
                    "name": aname,
                    "role": role,
                    "defaultActive": bool(eff),
                    "description": desc[:260] + ("…" if len(desc) > 260 else ""),
                    "effect": eff,
                })

    return abilities, damaged_at


def extract_enhancement_restriction(desc):
    """Extract official bearer/unit eligibility restriction from the start of an enhancement description."""
    if not desc:
        return ""
    s = desc.strip()
    if "cannot be given enhancements" in s.lower():
        return "Cannot be given Enhancements"
    m = re.match(r"^([^.]{3,160}?\b(?:models?|units?)\s+only(?:\s*\([^)]*\))?)\.", s, re.I)
    if m:
        return re.sub(r"\s+", " ", m.group(1)).strip()
    return ""


def compile_enhancement_eligibility(cache_dir, factions_map, sources_map, ba_det_ids=None):
    """Build exact official 11th Edition Matched Play enhancement -> eligible unit names map from Datasheets_enhancements.csv."""
    ba_det_ids = ba_det_ids or set()
    # Index datasheet metadata + Epic Hero detection
    kw_by_ds = defaultdict(set)
    for kr in load_csv(cache_dir, "Datasheets_keywords.csv"):
        did = (kr.get("datasheet_id") or "").strip()
        k = strip_html(kr.get("keyword") or "").upper()
        if did and k:
            kw_by_ds[did].add(k)

    ds_info = {}
    for row in load_csv(cache_dir, "Datasheets.csv"):
        if row.get("virtual") == "true":
            continue
        src = sources_map.get(row.get("source_id"), {})
        sname = norm_faction(src.get("name") or "")
        if "legend" in sname.lower() or "legend" in (src.get("type") or "").lower():
            continue
        did = (row.get("id") or "").strip()
        name = polish_unit_name(strip_html(row.get("name") or ""))
        if not did or not name:
            continue
        role_low = (row.get("role") or "").lower()
        is_epic = ("EPIC HERO" in kw_by_ds[did]) or ("epic hero" in role_low)
        is_char = ("CHARACTER" in kw_by_ds[did]) or ("character" in role_low)
        ds_info[did] = {"name": name, "isEpic": is_epic, "isChar": is_char}

    # Index raw Wahapedia enhancement_id -> eligible datasheet_ids
    ds_ids_by_waha_enh = defaultdict(set)
    de_path = os.path.join(cache_dir, "Datasheets_enhancements.csv")
    if os.path.exists(de_path):
        for r in load_csv(cache_dir, "Datasheets_enhancements.csv"):
            did = (r.get("datasheet_id") or "").strip()
            eid = (r.get("enhancement_id") or "").strip()
            if did and eid and did in ds_info:
                ds_ids_by_waha_enh[eid].add(did)

    # Map each enhancement's app ID -> { isUpgrade, restriction, units } (Matched Play only!)
    elig_map = {}
    meta_by_waha_id = {}
    for r in load_csv(cache_dir, "Enhancements.csv"):
        waha_eid = (r.get("id") or "").strip()
        did_det = (r.get("detachment_id") or "").strip()
        det_name = strip_html(r.get("detachment") or "")
        fid = (r.get("faction_id") or "").strip()
        name = strip_html(r.get("name") or "")
        if not name or not fid:
            continue
        if did_det in ba_det_ids or det_name.lower().startswith("boarding "):
            continue
        desc = strip_html(r.get("description") or "")
        dlow = desc.lower()
        app_id = "waha-enh-" + slugify(fid + "-" + name)[:48]
        is_upgrade = str(r.get("upgrade") or "").strip().lower() == "true"
        restriction = extract_enhancement_restriction(desc)
        blocked = "cannot be given enhancements" in dlow

        allowed_names = set()
        if not blocked:
            for did in ds_ids_by_waha_enh.get(waha_eid, ()):
                info = ds_info[did]
                # Official 11th Ed Core Rules: Epic Heroes CANNOT take Enhancements
                # EXCEPT when the Enhancement explicitly names that specific Epic Hero!
                if info["isEpic"]:
                    n_low = info["name"].lower()
                    if n_low not in dlow:
                        continue
                allowed_names.add(info["name"])

        entry = {
            "isUpgrade": is_upgrade,
            "restriction": restriction,
            "blocked": blocked,
            "units": sorted(allowed_names),
        }
        meta_by_waha_id[waha_eid] = entry
        if app_id in elig_map:
            prev = elig_map[app_id]
            prev["isUpgrade"] = prev["isUpgrade"] or is_upgrade
            if restriction and not prev["restriction"]:
                prev["restriction"] = restriction
            prev["blocked"] = prev["blocked"] and blocked
            prev["units"] = sorted(set(prev["units"]) | allowed_names)
        else:
            elig_map[app_id] = entry

    # Compact output (omit blocked=False to keep JSON tiny)
    out_map = {}
    for eid, info in elig_map.items():
        obj = {"u": info["units"]}
        if info["isUpgrade"]:
            obj["up"] = True
        if info["restriction"]:
            obj["r"] = info["restriction"]
        if info["blocked"]:
            obj["blocked"] = True
        out_map[eid] = obj
    return out_map, meta_by_waha_id


def compile_enhancements(enh_rows, factions_map, elig_by_waha=None, ba_det_ids=None):
    """Compile official 11th Ed Matched Play Detachment Enhancements across all factions (excluding Boarding Actions)."""
    out = []
    seen = set()
    seen_ids = set()
    elig_by_waha = elig_by_waha or {}
    ba_det_ids = ba_det_ids or set()
    for r in enh_rows:
        name = strip_html(r.get("name") or "")
        fid = (r.get("faction_id") or "").strip()
        did_det = (r.get("detachment_id") or "").strip()
        if not name or not fid or fid not in factions_map:
            continue
        fname = norm_faction(factions_map[fid])
        det = strip_html(r.get("detachment") or "")
        if did_det in ba_det_ids or det.lower().startswith("boarding "):
            continue
        # Map Space Marine chapter detachments to their chapter faction so chapter enhancements filter accurately
        if fname == "Space Marines" and det in SM_CHAPTER_DETACHMENTS:
            fname = SM_CHAPTER_DETACHMENTS[det]
        desc = strip_html(r.get("description") or "")
        if "cannot be given enhancements" in desc.lower():
            continue
        pts = parse_int(r.get("cost"), 15)
        norm_enh_name = re.sub(r"[^a-z0-9]+", "", name.lower())
        sig = (fname.lower(), norm_enh_name)
        if sig in seen:
            continue
        seen.add(sig)
        app_id = "waha-enh-" + slugify(fid + "-" + name)[:48]
        if app_id in seen_ids:
            continue
        seen_ids.add(app_id)
        waha_eid = (r.get("id") or "").strip()
        emeta = elig_by_waha.get(waha_eid, {})
        is_upgrade = bool(emeta.get("isUpgrade")) or str(r.get("upgrade") or "").strip().lower() == "true"
        restriction = emeta.get("restriction") or extract_enhancement_restriction(desc)

        dlow = desc.lower()
        eff = {}
        role = "attacker"
        phase = "both"
        summary_parts = []

        # Heuristic extraction of explicit stat / weapon modifiers from official enhancement text
        if "melee weapons" in dlow and "ranged weapons" not in dlow:
            phase = "fighting"
        elif "ranged weapons" in dlow and "melee weapons" not in dlow:
            phase = "shooting"

        m_a = re.search(r"add (\d+) to the attacks characteristic", dlow)
        if m_a:
            eff["addA"] = int(m_a.group(1)); summary_parts.append(f"+{m_a.group(1)} A")
        m_s = re.search(r"add (\d+) to the strength characteristic", dlow)
        if m_s:
            eff["addS"] = int(m_s.group(1)); summary_parts.append(f"+{m_s.group(1)} S")
        m_ap = re.search(r"improve the armour penetration characteristic.*?by (\d+)", dlow)
        if m_ap:
            eff["apMod"] = -int(m_ap.group(1)); summary_parts.append(f"AP -{m_ap.group(1)}")
        m_d = re.search(r"add (\d+) to the damage characteristic", dlow)
        if m_d:
            eff["addD"] = int(m_d.group(1)); summary_parts.append(f"+{m_d.group(1)} D")
        if "[lethal hits]" in dlow:
            eff["grantLethalHits"] = True; summary_parts.append("[LETHAL HITS]")
        if "[sustained hits 1]" in dlow:
            eff["grantSustainedHits"] = 1; summary_parts.append("[SUSTAINED 1]")
        if "[devastating wounds]" in dlow:
            eff["grantDevastatingWounds"] = True; summary_parts.append("[DEV WOUNDS]")
        if "[precision]" in dlow:
            eff["grantPrecision"] = True; summary_parts.append("[PRECISION]")
        if "[lance]" in dlow:
            eff["grantLance"] = True; summary_parts.append("[LANCE]")
        if "add 1 to the hit roll" in dlow:
            eff["hitMod"] = 1; summary_parts.append("+1 Hit")
        if "add 1 to the wound roll" in dlow:
            eff["woundMod"] = 1; summary_parts.append("+1 Wound")

        # Defensive effects
        def_hit = False
        m_fnp = re.search(r"feel no pain (\d)\+", dlow)
        if m_fnp:
            eff["grantFnp"] = int(m_fnp.group(1)); summary_parts.append(f"FNP {m_fnp.group(1)}+"); def_hit = True
        m_inv = re.search(r"(\d)\+ invulnerable save", dlow)
        if m_inv:
            eff["grantInv"] = int(m_inv.group(1)); summary_parts.append(f"{m_inv.group(1)}++ Inv"); def_hit = True
        if "stealth ability" in dlow or "has the stealth" in dlow:
            eff["grantStealth"] = True; summary_parts.append("Stealth"); def_hit = True
        m_w = re.search(r"add (\d+) to the bearer'?s wounds characteristic", dlow)
        if m_w:
            eff["woundsMod"] = int(m_w.group(1)); summary_parts.append(f"+{m_w.group(1)}W"); def_hit = True
        m_t = re.search(r"add (\d+) to the bearer'?s toughness characteristic", dlow)
        if m_t:
            eff["toughnessMod"] = int(m_t.group(1)); summary_parts.append(f"+{m_t.group(1)}T"); def_hit = True
        if "save characteristic of 2+" in dlow:
            eff["setSv"] = 2; summary_parts.append("Sv 2+"); def_hit = True

        if def_hit and len(eff) == sum(1 for k in eff if k in ("grantFnp", "grantInv", "grantStealth", "woundsMod", "toughnessMod", "setSv")):
            role = "defender"
            phase = "both"
        elif def_hit:
            role = "both"

        # Only include enhancements that either have a parsed combat effect OR belong to an active detachment
        summary = ", ".join(summary_parts) if summary_parts else (det or "Detachment Ability")
        item = {
            "id": app_id,
            "name": name,
            "faction": fname,
            "detachment": det,
            "pts": pts,
            "role": role,
            "phase": phase,
            "summary": summary,
            "description": desc[:260] + ("…" if len(desc) > 260 else ""),
            "effect": eff,
        }
        if is_upgrade:
            item["isUpgrade"] = True
        if restriction:
            item["restriction"] = restriction
        out.append(item)
    return out


SM_CHAPTER_DETACHMENTS = {
    "Angelic Inheritors": "Blood Angels",
    "Encarmine Speartip": "Blood Angels",
    "Wrath of the Doomed": "Blood Angels",
    "Inner Circle Task Force": "Dark Angels",
    "Wrath of the Rock": "Dark Angels",
    "Darkflight Pursuit": "Dark Angels",
    "Champions of Fenris": "Space Wolves",
    "Saga of the Beastslayer": "Space Wolves",
    "Saga of the Great Wolf": "Space Wolves",
    "Vow-sworn Crusaders": "Black Templars",
    "Marshal's Household": "Black Templars",
    "Fist of the God-Emperor": "Black Templars",
    "Black Spear Task Force": "Deathwatch",
    "Deathwatch Support": "Deathwatch",
}


def format_rich_text(text):
    """Convert Wahapedia HTML into crisp readable paragraphs and bullet points."""
    if not text:
        return ""
    s = text
    s = re.sub(r"<\s*li[^>]*>", "\n• ", s, flags=re.I)
    s = re.sub(r"</\s*(li|p|div|tr|ul|ol)\s*>", "\n", s, flags=re.I)
    s = re.sub(r"<\s*br\s*/?\s*>\s*<\s*br\s*/?\s*>", "\n\n", s, flags=re.I)
    s = re.sub(r"<\s*br\s*/?\s*>", "\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    s = s.replace("’", "'").replace("–", "—").replace("“", '"').replace("”", '"')
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in s.splitlines()]
    out = []
    blank = False
    for ln in lines:
        if not ln:
            if not blank and out:
                out.append("")
            blank = True
        else:
            out.append(ln)
            blank = False
    return "\n".join(out).strip()


def parse_stratagem_sections(raw_html):
    """Split official Warhammer 40K Stratagem HTML into WHEN / TARGET / EFFECT / RESTRICTIONS."""
    txt = format_rich_text(raw_html)
    sections = {"when": "", "target": "", "effect": "", "restrictions": ""}
    pattern = re.compile(r"\b(WHEN|TARGET|EFFECT|RESTRICTIONS?)\s*:\s*", re.I)
    matches = list(pattern.finditer(txt))
    if not matches:
        sections["effect"] = txt
        return sections
    for i, m in enumerate(matches):
        key = m.group(1).lower()
        if key.startswith("restriction"):
            key = "restrictions"
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(txt)
        val = txt[start:end].strip()
        if key in sections and val:
            sections[key] = (sections[key] + "\n" + val).strip() if sections[key] else val
    return sections


def parse_cost_tiers(cost_rows):
    """Extract all official Munitorum Field Manual model-count points tiers for a unit (strictly ignoring Wargear Option add-ons)."""
    tiers = {}
    in_wargear = False
    for r in cost_rows:
        desc = strip_html(r.get("description") or "")
        cost_s = (r.get("cost") or "").strip()
        dlow = desc.lower()
        if not cost_s or not re.search(r"\d", cost_s):
            if "wargear" in dlow:
                in_wargear = True
            elif "unit" in dlow or "cost" in dlow:
                in_wargear = False
            continue
        if in_wargear or dlow.startswith("per ") or dlow.startswith("+"):
            continue
        pts = parse_int(cost_s, 0)
        if pts <= 0:
            continue
        m = re.search(r"(\d+)\s*model", desc, re.I)
        cnt = int(m.group(1)) if m else None
        if cnt is None:
            nums = [int(x) for x in re.findall(r"\b(\d+)\b", desc)]
            if nums:
                cnt = sum(nums) if len(nums) <= 3 and sum(nums) <= 30 else nums[0]
            else:
                continue
        cnt = max(1, min(30, cnt))
        if cnt not in tiers or pts < tiers[cnt]:
            tiers[cnt] = pts
    return [{"models": k, "pts": v} for k, v in sorted(tiers.items())]


def parse_wargear_costs(cost_rows):
    """Extract official 11th Edition Munitorum Field Manual wargear option point costs (e.g. 'per Cyclone Missile Launcher' -> 10)."""
    out = {}
    in_wargear = False
    for r in cost_rows:
        desc = strip_html(r.get("description") or "")
        cost_s = (r.get("cost") or "").strip()
        dlow = desc.lower()
        if not cost_s or not re.search(r"\d", cost_s):
            if "wargear" in dlow:
                in_wargear = True
            elif "unit" in dlow or "cost" in dlow:
                in_wargear = False
            continue
        if not (in_wargear or dlow.startswith("per ") or dlow.startswith("+")):
            continue
        pts = parse_int(cost_s, 0)
        if pts <= 0:
            continue
        item_name = re.sub(r"^(?:per|\+)\s+", "", desc, flags=re.I).strip().rstrip(".")
        if item_name:
            k = item_name.lower()
            if k not in out or pts > out[k]:
                out[k] = pts
    return out


WG_WORD_NUMS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
}


def _wg_num(tok):
    t = (tok or "").strip().lower()
    if t.isdigit():
        return int(t)
    return WG_WORD_NUMS.get(t, 1)


def _clean_wg_items(phrase):
    """Parse '1 heavy bolter and 1 storm bolter (note)' -> ([{'n': 'heavy bolter', 'q': 1}, ...], note)."""
    p = strip_html(phrase)
    note = ""
    # Split trailing constraint sentences like ". This model's boltgun cannot be replaced."
    m_sent = re.search(r"\.\s+((?:this|that|each|you|models?|the)\b.+)$", p, flags=re.I)
    if m_sent:
        note = m_sent.group(1).strip().rstrip(".")
        p = p[:m_sent.start()].strip()
    m_par = re.search(r"\(([^)]+)\)\s*\.?$", p)
    if m_par:
        pnote = m_par.group(1).strip()
        note = f"{pnote}; {note}".strip("; ") if note else pnote
        p = p[:m_par.start()].strip()
    p = p.rstrip(".* ").strip()
    if not p:
        return [], note
    if re.search(r"\bknives and fists\b|\btooth and claw\b|\bclaws and teeth\b", p, flags=re.I):
        parts = [p]
    else:
        parts = re.split(
            r"\s*;\s*|\s*,\s+(?=(?:\d+|one|two|three|four|five|a|an)\s)|\s+and\s+(?=(?:\d+|one|two|three|four|five|a|an)\s)",
            p,
            flags=re.I,
        )
    items = []
    for part in parts:
        part = re.sub(r"^(?:up to\s+)?", "", part.strip(), flags=re.I).rstrip(".* ").strip()
        if not part:
            continue
        m = re.match(r"^(\d+|one|two|three|four|five|six|a|an)\s+(.+)$", part, flags=re.I)
        if m:
            qt = m.group(1).lower()
            qty = 1 if qt in ("a", "an") else _wg_num(qt)
            nm = m.group(2).strip().rstrip(".")
        else:
            qty = 1
            nm = part.rstrip(".")
        nm = re.sub(r"^(?:additional|extra|different)\s+", "", nm, flags=re.I).strip()
        if nm:
            items.append({"n": nm, "q": qty})
    return items, note


def _parse_wg_replaces(phrase):
    p = strip_html(phrase).strip().rstrip(".")
    p = re.sub(
        r"^(?:one of (?:its|their)|all of (?:its|their)|up to \d+ of (?:its|their)|its|their|this model's|the model's)\s+",
        "",
        p,
        flags=re.I,
    ).strip()
    if not p:
        return []
    if re.search(r"\bknives and fists\b|\btooth and claw\b|\bclaws and teeth\b|\bhammer and shield\b|\bsword and board\b|\bbonesword and lash whip\b|\bsamni'arius and spinegrinder\b", p, flags=re.I):
        parts = [p]
    else:
        parts = re.split(r"\s*;\s*|\s+and\s+", p, flags=re.I)
    out = []
    for part in parts:
        part = part.strip().rstrip(".")
        if not part:
            continue
        m = re.match(r"^(\d+|one|two|three|four|five|a|an)\s+(.+)$", part, flags=re.I)
        if m:
            qt = m.group(1).lower()
            qty = 1 if qt in ("a", "an") else _wg_num(qt)
            nm = m.group(2).strip()
        else:
            qty = 1
            nm = part
        if nm:
            out.append({"n": nm, "q": qty})
    return out


def parse_wargear_option(raw_html):
    """Parse one Wahapedia Datasheets_options.csv HTML row into a structured official 40K rule."""
    raw = (raw_html or "").strip()
    plain = strip_html(raw)
    if not plain or plain.lower() == "none":
        return None
    if plain.startswith("*"):
        return {"k": "note", "t": plain.lstrip("* ").strip()}

    li_matches = re.findall(r"<\s*li[^>]*>(.*?)<\s*/\s*li\s*>", raw, flags=re.I | re.S)
    head_html = re.split(r"<\s*ul\b", raw, maxsplit=1, flags=re.I)[0]
    head = strip_html(head_html)
    head_low = head.lower()

    # Determine scope (who & how many models/times)
    scope = {"t": "model", "m": 1, "l": "1 model"}
    m_per = re.search(r"for every (\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+models?\b", head_low)
    if m_per:
        per_n = _wg_num(m_per.group(1))
        rest = head_low[m_per.end():]
        m_upto = re.search(r"up to\s+(\d+|one|two|three|four|five)\b", rest)
        m_cnt = re.search(r",\s*(\d+|one|two|three|four|five)\s+", rest)
        cnt = _wg_num(m_upto.group(1)) if m_upto else (_wg_num(m_cnt.group(1)) if m_cnt else 1)
        scope = {"t": "perN", "p": per_n, "c": cnt, "l": f"{cnt} per {per_n} models"}
    elif re.search(r"^each of (?:this model's|its|their)\b", head_low):
        scope = {"t": "eachDefault", "l": "Each default copy"}
    elif re.search(r"^all\s+(?:of the\s+)?models?\b|^every\s+model\b", head_low):
        scope = {"t": "all", "l": "All models in unit"}
    elif re.search(r"^any number of\b", head_low):
        m_role = re.match(r"^any number of\s+(.+?)\s+(?:models?\s+)?(?:can|may)\b", head, flags=re.I)
        rlbl = m_role.group(1).strip() if m_role else "models"
        scope = {"t": "any", "r": rlbl, "l": f"Any number of {rlbl}"}
    elif re.search(r"^up to\s+(\d+|one|two|three|four|five)\b", head_low):
        m_u = re.search(r"^up to\s+(\d+|one|two|three|four|five)\b", head_low)
        mx = _wg_num(m_u.group(1))
        scope = {"t": "upTo", "m": mx, "l": f"Up to {mx} model{'s' if mx > 1 else ''}"}
    elif re.search(r"^(?:this model|the\s+|if this model)", head_low):
        m_who = re.match(r"^(?:if\s+)?(this model|the\s+[^']+?)(?:'s|\s+can|\s+may|\s+is)\b", head, flags=re.I)
        who = m_who.group(1).strip() if m_who else "1 model"
        m_eq_upto = re.search(r"equipped with up to\s+(\d+|one|two|three|four|five)\s+(.+?)\.?$", head, flags=re.I)
        if m_eq_upto and not li_matches:
            mx = _wg_num(m_eq_upto.group(1))
            scope = {"t": "upTo", "m": mx, "l": f"{who} (up to {mx})"}
        else:
            scope = {"t": "model", "m": 1, "l": who}
    else:
        m_lead = re.match(r"^(\d+|one|two|three|four|five)\s+([^']+?)(?:'s|\s+can|\s+may)\b", head, flags=re.I)
        if m_lead:
            cnt = _wg_num(m_lead.group(1))
            who = m_lead.group(2).strip()
            scope = {"t": "model", "m": cnt, "l": f"{cnt} {who}"}

    pick_max = 1
    m_pick = re.search(r"up to\s+(\d+|one|two|three|four|five)\s+of the following", head_low)
    if m_pick:
        pick_max = _wg_num(m_pick.group(1))
    no_dups = bool("cannot take duplicates" in head_low or "cannot select the same" in head_low)

    kind = None
    replaces = []
    inline_rhs = ""

    m_r1 = re.search(r"have (?:their|its)\s+(.+?)\s+replaced with\s*(.*)$", head, flags=re.I)
    m_r2 = re.search(r"'s\s+(.+?)\s+(?:can|may)\s+be replaced with\s*(.*)$", head, flags=re.I)
    m_r3 = re.search(r"replace\s+(?:one of\s+)?(?:their|its)\s+(.+?)\s+with\s*(.*)$", head, flags=re.I)
    m_e1 = re.search(r"(?:can|may)\s+(?:each\s+)?be equipped with\s*(.*)$", head, flags=re.I)
    m_e2 = re.search(r"(?:can|may)\s+have\s+(\d+\s+.+)$", head, flags=re.I)

    if m_r1:
        kind = "replace"
        replaces = _parse_wg_replaces(m_r1.group(1))
        inline_rhs = m_r1.group(2).strip()
    elif m_r2:
        kind = "replace"
        replaces = _parse_wg_replaces(m_r2.group(1))
        inline_rhs = m_r2.group(2).strip()
    elif m_r3:
        kind = "replace"
        replaces = _parse_wg_replaces(m_r3.group(1))
        inline_rhs = m_r3.group(2).strip()
    elif m_e1:
        kind = "equip"
        inline_rhs = m_e1.group(1).strip()
    elif m_e2:
        kind = "equip"
        inline_rhs = m_e2.group(1).strip()
    else:
        return {"k": "note", "t": plain}

    choices = []
    if li_matches:
        for li in li_matches:
            items, note = _clean_wg_items(li)
            if items:
                c = {"l": strip_html(li).rstrip("."), "i": items}
                if note:
                    c["n"] = note
                choices.append(c)
    else:
        # Handle inline comma-separated "one of the following: 1 Big Choppa, 1 Power Klaw"
        m_inline_list = re.match(r"^(?:one|up to \w+)\s+of the following[^:]*:\s*(.+)$", inline_rhs, flags=re.I)
        if m_inline_list:
            raw_parts = re.split(r"\s*,\s*(?=(?:\d+|one|two|three|four|five|a|an)\s)|\s*;\s*", m_inline_list.group(1).strip(), flags=re.I)
            for rp in raw_parts:
                items, note = _clean_wg_items(rp)
                if items:
                    c = {"l": strip_html(rp).rstrip("."), "i": items}
                    if note:
                        c["n"] = note
                    choices.append(c)
        else:
            rhs = re.sub(r"^one of the following.*?:?\s*$", "", inline_rhs, flags=re.I).strip()
            rhs = re.sub(r"\s+in addition to any other.*$", "", rhs, flags=re.I).strip()
            rhs = re.sub(r"^up to\s+(\d+|one|two|three|four|five)\s+", "1 ", rhs, flags=re.I)
            items, note = _clean_wg_items(rhs)
            if items:
                lbl = strip_html(inline_rhs).rstrip(".")
                lbl = re.sub(r"\.\s+(?:this|that|each|you|models?|the)\b.+$", "", lbl, flags=re.I).strip()
                c = {"l": lbl, "i": items}
                if note:
                    c["n"] = note
                choices.append(c)

    if not choices:
        return {"k": "note", "t": plain}

    full_text = head
    if li_matches:
        full_text = head.rstrip(":") + ": " + "; ".join(strip_html(x).rstrip(".") for x in li_matches)

    res = {"k": kind, "s": scope, "c": choices, "t": full_text}
    if replaces:
        res["r"] = replaces
    if pick_max > 1:
        res["pm"] = pick_max
    if no_dups:
        res["nd"] = True
    return res


def parse_loadout_defaults(loadout_html):
    """Parse official Wahapedia `loadout` text into structured default equipment blocks."""
    txt = strip_html(loadout_html)
    if not txt:
        return []
    blocks = []
    # Match sentences like "Every model is equipped with: A; B; C." or "Every Nob is equipped with: A; B."
    for m in re.finditer(r"([^.:]+?)\s+(?:is|are)\s+equipped\s+with\s*:\s*([^.]+)\.?", txt, flags=re.I):
        who = m.group(1).strip()
        rhs = m.group(2).strip()
        items = []
        for seg in re.split(r"\s*;\s*|\s*,\s+(?=(?:\d+|one|two|three|four|five)\s)", rhs, flags=re.I):
            seg = seg.strip().rstrip(".")
            if not seg or seg.lower() == "nothing":
                continue
            mm = re.match(r"^(\d+|one|two|three|four|five|a|an)\s+(.+)$", seg, flags=re.I)
            if mm:
                qt = mm.group(1).lower()
                qty = 1 if qt in ("a", "an") else _wg_num(qt)
                nm = mm.group(2).strip()
            else:
                qty = 1
                nm = seg
            if nm:
                items.append({"n": nm, "q": qty})
        if items:
            wlow = who.lower()
            every_flag = wlow.startswith("every model") or wlow.startswith("each model") or wlow.startswith("all models") or wlow == "this model"
            blocks.append({"w": who, "all": every_flag, "i": items})
    return blocks


def compile_wargear_rules(cache_dir, factions_map, sources_map, costs_by_ds, comp_by_ds):
    """Compile official 11th Ed Default Loadout, Unit Composition, Wargear Options & Wargear Costs for ALL datasheets."""
    opts_by_ds = defaultdict(list)
    opt_path = os.path.join(cache_dir, "Datasheets_options.csv")
    if os.path.exists(opt_path):
        for r in load_csv(cache_dir, "Datasheets_options.csv"):
            did = (r.get("datasheet_id") or "").strip()
            if did:
                opts_by_ds[did].append(r)

    wargear_rules = {}
    for row in load_csv(cache_dir, "Datasheets.csv"):
        if row.get("virtual") == "true":
            continue
        src = sources_map.get(row.get("source_id"), {})
        sname = norm_faction(src.get("name") or "")
        if "legend" in sname.lower() or "legend" in (src.get("type") or "").lower():
            continue
        fid = row.get("faction_id") or ""
        fname = factions_map.get(fid, "")
        if not fname or fname == "Unbound Adversaries":
            continue
        display_faction = sname if (fid == "SM" and sname in SM_CHAPTER_SOURCES) else fname
        name = polish_unit_name(strip_html(row.get("name") or ""))
        if not name:
            continue

        did = row["id"]
        loadout_txt = strip_html(row.get("loadout") or "")
        defaults = parse_loadout_defaults(row.get("loadout") or "")
        comp_lines = [strip_html(c.get("description") or "") for c in comp_by_ds.get(did, []) if strip_html(c.get("description") or "")]
        raw_opts = sorted(opts_by_ds.get(did, []), key=lambda x: parse_int(x.get("line"), 0))
        parsed_opts = []
        for o in raw_opts:
            po = parse_wargear_option(o.get("description") or "")
            if po:
                parsed_opts.append(po)
        wg_costs = parse_wargear_costs(costs_by_ds.get(did, []))

        entry = {"l": loadout_txt, "d": defaults, "o": parsed_opts}
        if comp_lines:
            entry["c"] = comp_lines
        if wg_costs:
            entry["p"] = wg_costs

        key = f"{display_faction.lower()}|{re.sub(r'[^a-z0-9]+', '', name.lower())}"
        if key not in wargear_rules or len(parsed_opts) > len(wargear_rules[key].get("o", [])):
            wargear_rules[key] = entry

    # Mirror Wahapedia Wargear Rules onto our 4 aliased flagship names
    wg_aliases = [
        ("orks|boyz", "orks|orkboyz"),
        ("adeptus custodes|custodianguardsodality", "adeptus custodes|custodianguard"),
        ("grey knights|brotherhoodterminatorsquad", "grey knights|brotherhoodterminators"),
        ("space marines|eradicatorsquadwithmeltarifles", "space marines|eradicatorsquad"),
    ]
    for src_k, dst_k in wg_aliases:
        if src_k in wargear_rules and dst_k not in wargear_rules:
            wargear_rules[dst_k] = wargear_rules[src_k]

    return wargear_rules


def parse_transport_rule(transport_html, firing_deck_val):
    """Parse official 11th Edition Wahapedia Transport Capacity & Firing Deck X rules into structured enforcement data."""
    txt = strip_html(transport_html or "")
    fd = max(0, parse_int(firing_deck_val, 0)) if firing_deck_val else 0
    if not txt and fd <= 0:
        return None

    m_cap = re.search(r"transport capacity of (\d+)\s+([^.]+)", txt, flags=re.I)
    cap = int(m_cap.group(1)) if m_cap else (fd if fd > 0 else 0)
    if cap <= 0 and fd <= 0:
        return None
    cap_phrase = (m_cap.group(2) if m_cap else "").strip()
    cap_low = cap_phrase.lower()

    # Allowed explicit unit list (e.g. "models from the following units: The Visarch, Ynnari Archon, ...")
    allowed_units = []
    m_wl = re.search(r"models from the following units\s*:\s*([^.]+)", txt, flags=re.I)
    if m_wl:
        for seg in re.split(r"\s*,\s*|\s+and\s+", m_wl.group(1)):
            s = seg.strip().rstrip(".")
            if s:
                allowed_units.append(s)

    # Required keywords
    req_kws = []
    req_any_kws = []
    if not allowed_units:
        if "infantry" in cap_low:
            req_kws.append("INFANTRY")
        for sub_kw in ("BEAST SNAGGAS", "HARLEQUINS", "ANATHEMA PSYKANA", "HERNKYN YAEGIR", "TACTICUS", "PHOBOS"):
            if sub_kw.lower() in cap_low:
                req_kws.append(sub_kw)
        if "inquisitor" in cap_low and "inquisitorial agent" in cap_low:
            req_any_kws = ["INQUISITOR", "INQUISITORIAL AGENT"]

    # Excluded keywords / unit names
    excluded = []
    def _add_excl(raw_seg):
        s = re.sub(r"\bmodels?\b", "", raw_seg, flags=re.I)
        s = re.sub(r"^\s*the\s+", "", s, flags=re.I).strip(" .;:()")
        if not s:
            return
        for part in re.split(r"\s*/\s*|\s*,\s*|\s+or\s+|\s+and\s+", s, flags=re.I):
            p = re.sub(r"^\s*the\s+", "", part.strip(" .;:()"), flags=re.I).upper()
            if p and len(p) >= 3 and p not in excluded:
                excluded.append(p)

    for m_ex in re.finditer(r"cannot transport\s+([^.]+)", txt, flags=re.I):
        _add_excl(m_ex.group(1))
    for m_ex2 in re.finditer(r"\(\s*excluding\s+([^)]+)\)", txt, flags=re.I):
        _add_excl(m_ex2.group(1))

    # Multi-space models: "Each Mega Armour/Jump Pack model takes up the space of 2 models."
    space_costs = []
    seen_sc = set()
    for m_sc in re.finditer(r"each\s+([^.]+?)\s+models?\s+takes?\s+up\s+the\s+space\s+of\s+(\d+)\s+models?", txt, flags=re.I):
        raw_who = m_sc.group(1).strip()
        sp = int(m_sc.group(2))
        for part in re.split(r"\s*/\s*|\s*,\s*|\s+or\s+|\s+and\s+", raw_who, flags=re.I):
            kw = re.sub(r"\bmodels?\b", "", part, flags=re.I).strip(" .;:()").upper()
            if kw and len(kw) >= 3 and kw not in seen_sc:
                seen_sc.add(kw)
                space_costs.append({"kw": kw, "sp": sp})

    obj = {"fd": fd, "cap": cap, "t": txt}
    if req_kws:
        obj["req"] = req_kws
    if req_any_kws:
        obj["reqAny"] = req_any_kws
    if allowed_units:
        obj["allow"] = allowed_units
    if excluded:
        obj["excl"] = excluded
    if space_costs:
        obj["sc"] = space_costs
    return obj


def compile_transports(cache_dir, factions_map, sources_map):
    """Compile ALL official 11th Ed Transports, Firing Deck X capacities, restrictions & heavy-embark squads."""
    # Find Firing Deck ability IDs dynamically + heavy-embark (2 spaces & 2 Firing Deck slots) datasheets
    fd_ab_ids = set()
    for ar in load_csv(cache_dir, "Abilities.csv"):
        if "firing deck" in strip_html(ar.get("name") or "").lower():
            fd_ab_ids.add((ar.get("id") or "").strip())

    fd_by_ds = {}
    heavy_embark_ds = set()
    hunta_rig_ds = set()
    for r in load_csv(cache_dir, "Datasheets_abilities.csv"):
        did = (r.get("datasheet_id") or "").strip()
        aid = (r.get("ability_id") or "").strip()
        aname = strip_html(r.get("name") or "").lower()
        desc = strip_html(r.get("description") or "").lower()
        if aid in fd_ab_ids or aname == "firing deck":
            val = parse_int(r.get("parameter"), 0)
            if val > fd_by_ds.get(did, 0):
                fd_by_ds[did] = val
        if "firing deck" in desc and "2 models" in desc and "space of 2" in desc:
            heavy_embark_ds.add(did)
        if "fully loaded butchery" in aname:
            hunta_rig_ds.add(did)

    transports = {}
    heavy_embark_names = set()
    for row in load_csv(cache_dir, "Datasheets.csv"):
        if row.get("virtual") == "true":
            continue
        src = sources_map.get(row.get("source_id"), {})
        sname = norm_faction(src.get("name") or "")
        if "legend" in sname.lower() or "legend" in (src.get("type") or "").lower():
            continue
        fid = row.get("faction_id") or ""
        fname = factions_map.get(fid, "")
        if not fname or fname == "Unbound Adversaries":
            continue
        if fid == "SM" and sname in SM_CHAPTER_SOURCES:
            display_faction = sname
        else:
            display_faction = fname
            if sname:
                base_src = re.sub(r"\s*\(Forge World\)$", "", sname, flags=re.I).strip()
                if base_src.lower() != fname.lower() and base_src not in {"Death Korps of Krieg", "Games Workshop: Da Red Gobbo"}:
                    continue

        did = row["id"]
        name = polish_unit_name(strip_html(row.get("name") or ""))
        if not name:
            continue

        if did in heavy_embark_ds:
            heavy_embark_names.add(f"{display_faction.lower()}|{re.sub(r'[^a-z0-9]+', '', name.lower())}")

        fd_val = fd_by_ds.get(did, 0)
        tr_html = row.get("transport") or ""
        parsed = parse_transport_rule(tr_html, fd_val)
        if not parsed:
            continue
        if did in hunta_rig_ds:
            parsed["embarkAtkBonus"] = {"weapon": "Butcha Boyz", "perModel": 2, "max": 22}
        key = f"{display_faction.lower()}|{re.sub(r'[^a-z0-9]+', '', name.lower())}"
        if key not in transports or parsed["fd"] > transports[key].get("fd", 0):
            transports[key] = parsed

    if heavy_embark_names:
        transports["_heavyEmbark"] = sorted(heavy_embark_names)
    return transports, fd_by_ds


def compile_codex_data(cache_dir, factions_map, sources_map, costs_by_ds, comp_by_ds, last_updated, enh_elig_map=None, enh_elig_by_waha=None, transports_map=None):
    """Compile all 11th Ed Core Stratagems, Army Rules, Detachments, Detachment Stratagems, Enhancements & Unit Cost Tiers."""
    enh_elig_map = enh_elig_map or {}
    enh_elig_by_waha = enh_elig_by_waha or {}
    # 1. Core Stratagems (10 official 11th Edition Core Stratagems)
    raw_strats = load_csv(cache_dir, "Stratagems.csv")
    core_strats = []
    seen_core = set()
    for r in raw_strats:
        if r.get("faction_id"):
            continue
        stype = strip_html(r.get("type") or "")
        if stype != "Core Stratagem":
            continue
        name = strip_html(r.get("name") or "")
        if not name or name.lower() in seen_core:
            continue
        seen_core.add(name.lower())
        sec = parse_stratagem_sections(r.get("description") or "")
        core_strats.append({
            "id": "core-st-" + slugify(name),
            "name": name,
            "cp": max(0, parse_int(r.get("cp_cost"), 1)),
            "type": "Core Stratagem",
            "turn": strip_html(r.get("turn") or "Either player's turn"),
            "phase": strip_html(r.get("phase") or "Any phase"),
            "legend": strip_html(r.get("legend") or ""),
            **sec,
        })
    core_strats.sort(key=lambda x: (x["cp"], x["name"]))

    # 2. Stratagems & Enhancements indexed by detachment_id
    st_by_det = defaultdict(list)
    ba_det_ids = set()
    for r in raw_strats:
        did = (r.get("detachment_id") or "").strip()
        if not did:
            continue
        stype = strip_html(r.get("type") or "")
        if "boarding action" in stype.lower() or "challenger" in stype.lower():
            ba_det_ids.add(did)
            continue
        name = strip_html(r.get("name") or "")
        if not name:
            continue
        sec = parse_stratagem_sections(r.get("description") or "")
        st_by_det[did].append({
            "id": "st-" + slugify(did[-5:] + "-" + name)[:48],
            "name": name,
            "cp": max(0, parse_int(r.get("cp_cost"), 1)),
            "type": re.sub(r"^.*?[—–-]\s*", "", stype).strip() or "Stratagem",
            "turn": strip_html(r.get("turn") or "Either player's turn"),
            "phase": strip_html(r.get("phase") or "Any phase"),
            "legend": strip_html(r.get("legend") or ""),
            **sec,
        })

    en_by_det = defaultdict(list)
    for r in load_csv(cache_dir, "Enhancements.csv"):
        did = (r.get("detachment_id") or "").strip()
        fid = (r.get("faction_id") or "").strip()
        waha_eid = (r.get("id") or "").strip()
        if not did:
            continue
        name = strip_html(r.get("name") or "")
        if not name:
            continue
        raw_desc = format_rich_text(r.get("description") or "")
        if "cannot be given enhancements" in raw_desc.lower():
            continue
        emeta = enh_elig_by_waha.get(waha_eid, {})
        is_upgrade = bool(emeta.get("isUpgrade")) or str(r.get("upgrade") or "").strip().lower() == "true"
        restriction = emeta.get("restriction") or extract_enhancement_restriction(strip_html(r.get("description") or ""))
        eobj = {
            "id": "waha-enh-" + slugify(fid + "-" + name)[:48],
            "name": name,
            "pts": max(0, parse_int(r.get("cost"), 0)),
            "legend": strip_html(r.get("legend") or ""),
            "description": raw_desc,
        }
        if is_upgrade:
            eobj["isUpgrade"] = True
        if restriction:
            eobj["restriction"] = restriction
        en_by_det[did].append(eobj)

    # 3. Official Detachment Points (1-3 DP), Force Disposition & Type from Detachments.csv
    det_csv_info = {}
    for r in load_csv(cache_dir, "Detachments.csv"):
        did = (r.get("id") or "").strip()
        if not did:
            continue
        dtype = strip_html(r.get("type") or "")
        dp_raw = (r.get("dp") or "").strip()
        dp_val = parse_int(dp_raw, 0) if dp_raw else 0
        det_csv_info[did] = {
            "faction_id": (r.get("faction_id") or "").strip(),
            "name": strip_html(r.get("name") or ""),
            "legend": strip_html(r.get("legend") or ""),
            "type": dtype,
            "isBoarding": "boarding" in dtype.lower(),
            "dp": dp_val,
            "forceDisposition": strip_html(r.get("force_disposition") or ""),
        }
        if "boarding" in dtype.lower():
            ba_det_ids.add(did)

    # 3b. Detachments & Detachment Rules from Detachment_abilities.csv
    da_by_det = defaultdict(list)
    det_meta = {}
    for r in load_csv(cache_dir, "Detachment_abilities.csv"):
        did = (r.get("detachment_id") or "").strip()
        fid = (r.get("faction_id") or "").strip()
        dname = strip_html(r.get("detachment") or "")
        if not did or not fid or not dname:
            continue
        if did in ba_det_ids or dname.lower().startswith("boarding "):
            continue
        fname = factions_map.get(fid, "")
        if not fname or fname == "Unbound Adversaries":
            continue
        det_meta[did] = (fid, fname, dname)
        rname = strip_html(r.get("name") or "")
        rdesc = format_rich_text(r.get("description") or "")
        rleg = strip_html(r.get("legend") or "")
        if rname and rdesc:
            da_by_det[did].append({"name": rname, "legend": rleg, "description": rdesc})

    # Include any Matched Play detachments in Detachments.csv that might not have a row in Detachment_abilities.csv
    for did, info in det_csv_info.items():
        if info["isBoarding"] or did in det_meta:
            continue
        fid = info["faction_id"]
        fname = factions_map.get(fid, "")
        if fname and fname != "Unbound Adversaries" and info["name"]:
            det_meta[did] = (fid, fname, info["name"])

    detachments = []
    seen_det_key = set()
    total_strats = len(core_strats)
    for did, (fid, fname, dname) in det_meta.items():
        sts = st_by_det.get(did, [])
        ens = en_by_det.get(did, [])
        rules = da_by_det.get(did, [])
        csv_row = det_csv_info.get(did, {})
        if not rules and not sts:
            continue
        # Deduplicate duplicate Wahapedia detachment rows keeping the richest entry
        dkey = (fname, dname.lower())
        if dkey in seen_det_key:
            continue
        seen_det_key.add(dkey)

        chapter = SM_CHAPTER_DETACHMENTS.get(dname) if fname == "Space Marines" else None
        out_faction = chapter if chapter else fname
        sts.sort(key=lambda x: (x["cp"], x["name"]))
        ens.sort(key=lambda x: (x["pts"], x["name"]))
        total_strats += len(sts)

        dp_val = csv_row.get("dp") or (3 if len(sts) >= 6 else (2 if len(sts) >= 4 else 1))
        det_obj = {
            "id": "det-" + slugify(out_faction[:6] + "-" + dname)[:50],
            "wahaId": did,
            "name": dname,
            "faction": out_faction,
            "dp": dp_val,
            "forceDisposition": csv_row.get("forceDisposition") or "",
            "legend": csv_row.get("legend") or "",
            "isSpaceMarineCodex": bool(fname == "Space Marines" and not chapter),
            "rules": rules,
            "stratagems": sts,
            "enhancements": ens,
        }
        detachments.append(det_obj)

    detachments.sort(key=lambda x: (x["faction"], -x["dp"], -len(x["stratagems"]), x["name"]))

    # 4. Official Army Rules per Faction from Abilities.csv
    skip_ab = {
        "strategic commander", "special move types", "designer's note",
        "assigned agents", "transhuman strategist", "veteran recruits",
        "space marine chapters", "aquila commander",
    }
    raw_ab = load_csv(cache_dir, "Abilities.csv")
    ab_by_fid = defaultdict(list)
    seen_ab = set()
    for r in raw_ab:
        fid = (r.get("faction_id") or "").strip()
        if not fid:
            continue
        name = strip_html(r.get("name") or "")
        desc = format_rich_text(r.get("description") or "")
        leg = strip_html(r.get("legend") or "")
        if not name or not desc or name.lower() in skip_ab:
            continue
        key = (fid, name.lower())
        if key in seen_ab:
            continue
        seen_ab.add(key)
        ab_by_fid[fid].append({"name": name, "legend": leg, "description": desc})

    army_rules = {}
    for fid, fname in factions_map.items():
        if fname == "Unbound Adversaries":
            continue
        items = ab_by_fid.get(fid, [])
        if fid == "SM":
            # Core Space Marines rules (Combat Doctrines & doctrines)
            core_sm = [a for a in items if a["name"].lower() in ("combat doctrines", "assault doctrine", "devastator doctrine", "tactical doctrine")]
            army_rules["Space Marines"] = core_sm or items[:4]
            # Chapter-specific signature rules + Combat Doctrines
            chap_map = {
                "Dark Angels": ["the deathwing", "the ravenwing"],
                "Space Wolves": ["sons of russ", "curse of the wulfen"],
                "Black Templars": ["heirs of sigismund"],
                "Deathwatch": ["kill team"],
                "Blood Angels": [],
            }
            for cname, extra_names in chap_map.items():
                extras = [a for a in items if a["name"].lower() in extra_names]
                army_rules[cname] = extras + army_rules["Space Marines"]
        else:
            army_rules[fname] = items[:6]

    # 5. Exact official multi-size Cost Tiers for ALL datasheets (including the 58 flagships!)
    cost_tiers = {}
    for row in load_csv(cache_dir, "Datasheets.csv"):
        if row.get("virtual") == "true":
            continue
        src = sources_map.get(row.get("source_id"), {})
        sname = norm_faction(src.get("name") or "")
        if "legend" in sname.lower() or "legend" in (src.get("type") or "").lower():
            continue
        fid = row.get("faction_id") or ""
        fname = factions_map.get(fid, "")
        if not fname or fname == "Unbound Adversaries":
            continue
        display_faction = sname if (fid == "SM" and sname in SM_CHAPTER_SOURCES) else fname
        name = polish_unit_name(strip_html(row.get("name") or ""))
        if not name:
            continue
        tiers = parse_cost_tiers(costs_by_ds.get(row["id"], []))
        if tiers:
            key = f"{display_faction.lower()}|{re.sub(r'[^a-z0-9]+', '', name.lower())}"
            if key not in cost_tiers or len(tiers) > len(cost_tiers[key]):
                cost_tiers[key] = tiers

    # Mirror Wahapedia Cost Tiers onto our 4 aliased flagship names so Battle Forge shows exact multi-size pricing!
    cost_tier_aliases = [
        ("orks|boyz", "orks|orkboyz"),
        ("adeptus custodes|custodianguardsodality", "adeptus custodes|custodianguard"),
        ("grey knights|brotherhoodterminatorsquad", "grey knights|brotherhoodterminators"),
        ("space marines|eradicatorsquadwithmeltarifles", "space marines|eradicatorsquad"),
    ]
    for src_k, dst_k in cost_tier_aliases:
        if src_k in cost_tiers and dst_k not in cost_tiers:
            cost_tiers[dst_k] = cost_tiers[src_k]

    # 6. Official Leader -> Bodyguard Pairings & "While leading a unit" Combat Buffs!
    leaders_map = compile_leader_rules(cache_dir, factions_map, sources_map)

    # 7. Official 11th Edition Wargear Options, Default Loadout, Unit Composition & Wargear Point Costs!
    wargear_rules = compile_wargear_rules(cache_dir, factions_map, sources_map, costs_by_ds, comp_by_ds)

    return {
        "LAST_UPDATED": last_updated,
        "TOTAL_STRATAGEMS": total_strats,
        "CORE_STRATAGEMS": core_strats,
        "ARMY_RULES": army_rules,
        "DETACHMENTS": detachments,
        "COST_TIERS": cost_tiers,
        "LEADERS": leaders_map,
        "ENHANCEMENT_ELIGIBILITY": enh_elig_map,
        "WARGEAR_RULES": wargear_rules,
        "TRANSPORTS": transports_map or {},
    }


def parse_leading_buff_effect(name, desc):
    """Parse official 11th Ed unit-wide Leader buffs ('While leading a unit' & 11th Ed 'This unit's attacks / This unit has')."""
    dlow = desc.lower()
    # Scope: shooting, fighting, or both
    is_melee = ("melee weapon" in dlow or "melee attack" in dlow or "in the fight phase" in dlow) and "ranged" not in dlow
    is_ranged = ("ranged weapon" in dlow or "ranged attack" in dlow or "in your shooting phase" in dlow) and "melee" not in dlow
    phase = "fighting" if is_melee else ("shooting" if is_ranged else "both")

    eff = {}
    parts = []
    role = "attacker"

    # Offensive unit-wide leading buffs (supports both 10th-transition and verbatim 11th Ed syntax!)
    m_lh = re.search(r"\[lethal hits(?:\s*:\s*([^\]]+))?\]", dlow)
    if m_lh:
        eff["grantLethalHits"] = True
        cond = (m_lh.group(1) or "").strip()
        if cond:
            eff["lethalCondition"] = cond
            parts.append(f"[LETHAL HITS ({cond})]")
        else:
            parts.append("[LETHAL HITS]")
    m_sust = re.search(r"\[sustained hits\s+(\d)(?:\s*:\s*([^\]]+))?\]", dlow)
    if m_sust:
        eff["grantSustainedHits"] = int(m_sust.group(1))
        parts.append(f"[SUSTAINED HITS {m_sust.group(1)}]")
    if re.search(r"\[devastating wounds", dlow):
        eff["grantDevastatingWounds"] = True; parts.append("[DEVASTATING WOUNDS]")
    if re.search(r"\[ignores cover", dlow):
        eff["grantIgnoresCover"] = True; parts.append("[IGNORES COVER]")
    if re.search(r"\[lance", dlow):
        eff["grantLance"] = True; parts.append("[LANCE]")
    if re.search(r"\[precision", dlow):
        eff["grantPrecision"] = True; parts.append("[PRECISION]")
    if "fights first" in dlow:
        eff["fightsFirst"] = True; parts.append("Fights First"); role = "both"
    if re.search(r"(?:add 1 to|\+1 to)\s+(?:the\s+)?hit rolls?", dlow):
        eff["hitMod"] = 1; parts.append("+1 Hit")
    if re.search(r"(?:add 1 to|\+1 to)\s+(?:the\s+)?wound rolls?", dlow):
        eff["woundMod"] = 1; parts.append("+1 Wound")
    if re.search(r"(?:add 1 to the attacks characteristic|\+1\s+a\b)", dlow) and "purifying flame" not in dlow:
        eff["addA"] = 1; parts.append("+1 Attacks")
    if re.search(r"(?:add 1 to the strength characteristic|\+1\s+s\b)", dlow):
        eff["addS"] = 1; parts.append("+1 Strength")
    if re.search(r"improve the armour penetration characteristic.*?by 1", dlow):
        eff["apMod"] = -1; parts.append("AP -1")
    if re.search(r"re-roll (?:a |an )?hit rolls? of 1", dlow):
        eff["hitReroll"] = "ones"; parts.append("RR Hit 1s")
    elif re.search(r"re-roll (?:the |a )?hit rolls?", dlow):
        eff["hitReroll"] = "failed"; parts.append("RR Hits")
    if re.search(r"re-roll (?:a |an )?wound rolls? of 1", dlow):
        eff["woundReroll"] = "ones"; parts.append("RR Wound 1s")
    elif re.search(r"re-roll (?:the |a )?wound rolls?", dlow):
        eff["woundReroll"] = "failed"; parts.append("RR Wounds")
    if re.search(r"unmodifi?ed hit roll of 5\+.*?critical hit", dlow):
        eff["critHitOn"] = 5; parts.append("Crit Hit 5+")

    # Defensive unit-wide leading buffs
    def_only = True if not eff else False
    m_inv = re.search(r"have a (\d)\+\s*(?:invulnerable save|insv)", dlow)
    if m_inv:
        eff["grantInv"] = int(m_inv.group(1)); parts.append(f"{m_inv.group(1)}++ Inv"); role = "defender" if def_only else "both"
    m_fnp = re.search(r"feel no pain (\d)\+", dlow)
    if m_fnp and "mortal wound" not in dlow and "psychic" not in dlow:
        eff["grantFnp"] = int(m_fnp.group(1)); parts.append(f"FNP {m_fnp.group(1)}+"); role = "defender" if def_only else "both"
    if "stealth ability" in dlow or "has stealth" in dlow or "have stealth" in dlow:
        eff["grantStealth"] = True; parts.append("Stealth"); role = "defender" if def_only else "both"
    if re.search(r"(?:attacks that target (?:that|this) unit.*?(?:subtract 1 from|-1 to)\s+(?:the\s+)?hit roll)", dlow):
        eff["defHitPenalty"] = -1; parts.append("-1 Hit (Def)"); role = "defender" if def_only else "both"
    if re.search(r"(?:attacks that target (?:that|this) unit.*?(?:subtract 1 from|-1 to)\s+(?:the\s+)?wound roll)", dlow):
        eff["minusOneToWound"] = True; parts.append("-1 Wound (Def)"); role = "defender" if def_only else "both"
    if "benefit of cover" in dlow and "ignores cover" not in dlow:
        eff["grantCover"] = True; parts.append("Benefit of Cover"); role = "defender" if def_only else "both"

    return {
        "id": "lead-" + slugify(name)[:42],
        "name": name,
        "role": role,
        "phase": phase,
        "summary": ", ".join(parts) if parts else "Leader Ability",
        "description": desc[:260] + ("…" if len(desc) > 260 else ""),
        "effect": eff,
    }


def make_beginner_ability_tip(name, desc, eff):
    """Generate a plain-English beginner explanation for any Warhammer 40K Leader/Support ability."""
    dlow = (desc or "").lower()
    tips = []
    if re.search(r"(heals?|regains?|return up to|return .*? destroyed .*? model)", dlow):
        tips.append("🩹 Healing / Revive: Restores lost wounds or brings back slain Bodyguard models so your squad stays in the fight longer.")
    if eff.get("grantLethalHits"):
        cond = eff.get("lethalCondition")
        tips.append(f"🎯 Auto-Wounds on Hit 6s ([LETHAL HITS]{' vs ' + cond if cond else ''}): Rolling an unmodified 6 to Hit skips the Wound roll completely — awesome against high-Toughness enemies!")
    if eff.get("grantSustainedHits"):
        tips.append(f"💥 Bonus Hits on 6s ([SUSTAINED HITS {eff['grantSustainedHits']}]): Every Critical Hit creates {eff['grantSustainedHits']} extra automatic hit(s).")
    if eff.get("grantDevastatingWounds"):
        tips.append("⚡ Armor-Piercing Crits ([DEVASTATING WOUNDS]): Critical Wounds bypass Armor & Invulnerable saves (capped at 1 model per crit).")
    if eff.get("fightsFirst"):
        tips.append("⚔️ Strikes First in Melee: Your squad fights before normal enemy units even when the enemy charges you or combat continues into Round 2+!")
    if eff.get("grantFnp"):
        tips.append(f"🛡️ Extra Damage Save (Feel No Pain {eff['grantFnp']}+): Roll a D6 for each wound taken — on a {eff['grantFnp']}+, ignore that wound!")
    if eff.get("grantInv"):
        tips.append(f"✨ Invulnerable Save ({eff['grantInv']}++): Armor-piercing AP can never worsen your save past {eff['grantInv']}+.")
    if eff.get("grantStealth") or eff.get("grantCover"):
        tips.append("🌫️ Harder to Shoot: Worsens enemy ranged BS by 1 (and Stealth even blocks enemy [IGNORES COVER] guns!).")
    if eff.get("hitMod") or eff.get("woundMod") or eff.get("hitReroll") or eff.get("woundReroll") or eff.get("critHitOn"):
        boosts = []
        if eff.get("hitMod"): boosts.append("+1 to Hit")
        if eff.get("woundMod"): boosts.append("+1 to Wound")
        if eff.get("critHitOn") == 5: boosts.append("Critical Hits on 5+")
        if eff.get("hitReroll"): boosts.append("Re-roll Hits")
        if eff.get("woundReroll"): boosts.append("Re-roll Wounds")
        tips.append(f"🎲 Accuracy Boost ({', '.join(boosts)}): Makes your squad's attacks far more consistent and lethal.")
    if eff.get("addA") or eff.get("addS") or eff.get("apMod") or eff.get("grantLance"):
        pows = []
        if eff.get("addA"): pows.append("+1 Attack")
        if eff.get("addS"): pows.append("+1 Strength")
        if eff.get("apMod"): pows.append("better AP")
        if eff.get("grantLance"): pows.append("+1 Wound on Charge ([LANCE])")
        tips.append(f"💪 Harder-Hitting Attacks ({', '.join(pows)}): Directly ramps up how many wounds your squad deals.")
    if eff.get("defHitPenalty") or eff.get("minusOneToWound"):
        tips.append("🛡️ Harder to Kill: Weakens incoming enemy attack rolls targeting this squad.")
    if not tips:
        if re.search(r"(?:has|add)\s*\+\d+\s*w\b|add \d+ to (?:the )?wounds characteristic", dlow):
            tips.append("❤️ Extra Wounds: Boosts this character's Wounds characteristic so they can absorb more damage.")
        elif re.search(r"(\d)\+\s*(?:insv|invulnerable)", dlow):
            m_i = re.search(r"(\d)\+\s*(?:insv|invulnerable)", dlow)
            tips.append(f"✨ {m_i.group(1)}++ Invulnerable Save: Gives this character a {m_i.group(1)}+ save that enemy AP can never make worse.")
        elif "objective" in dlow and ("secured" in dlow or "remains under your control" in dlow):
            tips.append("🚩 Sticky Objectives: Keeps an objective under your control even after your squad moves away.")
        elif "objective control" in dlow or "+1 oc" in dlow or "add 1 to the oc" in dlow:
            tips.append("🚩 Objective Control Boost: Increases your squad's OC so you win control of contested objectives.")
        elif "command point" in dlow or "stratagem" in dlow or "combat doctrine" in dlow or "order" in dlow:
            tips.append("⚡ Tactical / Command Buff: Grants free Doctrines/Orders or saves Command Points (CP) when using Stratagems.")
        elif "battle-shock" in dlow or "leadership" in dlow:
            tips.append("🧠 Morale Protection: Helps prevent Battle-shock so your squad keeps holding objectives and using Stratagems.")
        elif any(k in dlow for k in ("advance", "fall back", "charge", "strategic reserves", "deep strike", "teleport", "move")):
            tips.append("🏃 Mobility & Positioning: Helps this unit move faster, redeploy, or still act after Advancing/Falling Back.")
        elif "mortal wound" in dlow:
            tips.append("🔥 Bonus Direct Damage: Inflicts extra Mortal Wounds that bypass enemy Armor & Invulnerable saves.")
        elif "miracle dice" in dlow or "fate dice" in dlow or "pain token" in dlow or "cabal" in dlow or "oath" in dlow:
            tips.append("✨ Faction Resource Synergy: Generates or enhances your army's special faction mechanic.")
        else:
            when = "Passive squad ability"
            if "command phase" in dlow: when = "Triggers in your Command phase"
            elif "movement phase" in dlow: when = "Triggers in the Movement phase"
            elif "shooting phase" in dlow: when = "Triggers in the Shooting phase"
            elif "charge phase" in dlow: when = "Triggers in the Charge phase"
            elif "fight phase" in dlow: when = "Triggers in the Fight phase"
            tips.append(f"💡 {when}: Read the official rule above to activate this character's special tabletop bonus.")
    return " ".join(tips[:2])


def compile_leader_rules(cache_dir, factions_map, sources_map):
    """Build official 11th Ed Leader (24.22) & Support (24.34) attachment table, abilities & beginner tips."""
    # Detect Support core ability ID dynamically from Abilities.csv
    support_ab_ids = set()
    for ar in load_csv(cache_dir, "Abilities.csv"):
        if strip_html(ar.get("name") or "").lower() == "support":
            support_ab_ids.add((ar.get("id") or "").strip())

    ds_has_support_ab = set()
    for r in load_csv(cache_dir, "Datasheets_abilities.csv"):
        if (r.get("ability_id") or "").strip() in support_ab_ids:
            ds_has_support_ab.add((r.get("datasheet_id") or "").strip())

    ds_info = {}
    for row in load_csv(cache_dir, "Datasheets.csv"):
        if row.get("virtual") == "true":
            continue
        src = sources_map.get(row.get("source_id"), {})
        sname = norm_faction(src.get("name") or "")
        if "legend" in sname.lower() or "legend" in (src.get("type") or "").lower():
            continue
        fid = row.get("faction_id") or ""
        fname = factions_map.get(fid, "")
        if not fname or fname == "Unbound Adversaries":
            continue
        display_faction = sname if (fid == "SM" and sname in SM_CHAPTER_SOURCES) else fname
        name = polish_unit_name(strip_html(row.get("name") or ""))
        if not name:
            continue
        footer = strip_html(row.get("leader_footer") or "")
        is_support = (str(row.get("is_support") or "").strip().lower() == "true") or (row["id"] in ds_has_support_ab)
        footer_colead = bool(footer and ("even if" in footer.lower() or "already been attached" in footer.lower() or "one other leader" in footer.lower()))
        can_colead = is_support or footer_colead
        if is_support:
            colead_note = "11th Ed Support (Rule 24.34): Can attach to a Bodyguard squad even if 1 primary Leader (like a Captain or Warboss) is ALREADY attached! (Max 1 Leader + 1 Support per squad.)"
        elif footer_colead:
            colead_note = f"Co-Leader Rule: {footer}"
        else:
            colead_note = "11th Ed Leader (Rule 24.22): Leads 1 eligible Bodyguard squad. You can ALSO attach 1 Support character (e.g. Apothecary, Lieutenant, Painboy) to the same squad!"
        ds_info[row["id"]] = {
            "name": name,
            "faction": display_faction,
            "baseFaction": fname,
            "footer": footer,
            "isSupport": is_support,
            "canCoLead": can_colead,
            "role": "support" if can_colead else "leader",
            "coLeadNote": colead_note,
        }

    # Build Leader -> CanLead list from Datasheets_leader.csv
    pairs_by_leader = defaultdict(set)
    leader_csv = os.path.join(cache_dir, "Datasheets_leader.csv")
    if os.path.exists(leader_csv):
        for r in load_csv(cache_dir, "Datasheets_leader.csv"):
            lid = (r.get("leader_id") or "").strip()
            aid = (r.get("attached_id") or "").strip()
            if lid in ds_info and aid in ds_info:
                pairs_by_leader[lid].add(ds_info[aid]["name"])

    # Index BOTH combat leadBuffs AND ALL official datasheet/psychic/wargear abilities with beginner guides!
    lead_buffs_by_ds = defaultdict(list)
    all_abilities_by_ds = defaultdict(list)
    seen_ab_by_ds = defaultdict(set)
    for r in load_csv(cache_dir, "Datasheets_abilities.csv"):
        did = r.get("datasheet_id")
        if did not in pairs_by_leader:
            continue
        aname = strip_html(r.get("name") or "")
        desc = strip_html(r.get("description") or "")
        atype = strip_html(r.get("type") or "Datasheet")
        if not aname or not desc:
            continue
        if aname.lower() in ("leader", "support", "lone operative", "deep strike", "scouts"):
            continue
        if aname.lower() in seen_ab_by_ds[did]:
            continue
        seen_ab_by_ds[did].add(aname.lower())

        dlow = desc.lower()
        parsed = parse_leading_buff_effect(aname, desc)
        clean_desc = desc[:480] + ("…" if len(desc) > 480 else "")
        parsed["description"] = clean_desc
        parsed["type"] = "Psychic" if "psychic" in atype.lower() else ("Wargear" if "wargear" in atype.lower() else "Datasheet")
        parsed["beginnerTip"] = make_beginner_ability_tip(aname, desc, parsed["effect"])
        all_abilities_by_ds[did].append(parsed)

        # Unit-wide combat buffs apply automatically to the Attached Unit in the Dice Engine!
        is_unit_wide = (
            "leading a unit" in dlow
            or "this unit's" in dlow
            or "this unit’s" in dlow
            or "this unit has" in dlow
            or "models in this unit" in dlow
            or "models in that unit" in dlow
        )
        if is_unit_wide and (parsed["effect"] or "leading a unit" in dlow):
            lead_buffs_by_ds[did].append(parsed)

    leaders_out = {}
    for lid, targets in pairs_by_leader.items():
        info = ds_info[lid]
        key = f"{info['faction'].lower()}|{re.sub(r'[^a-z0-9]+', '', info['name'].lower())}"
        sorted_targets = sorted(targets)
        if key in leaders_out:
            leaders_out[key]["canLead"] = sorted(set(leaders_out[key]["canLead"]) | set(sorted_targets))
            if info["isSupport"]:
                leaders_out[key]["isSupport"] = True
                leaders_out[key]["canCoLead"] = True
                leaders_out[key]["role"] = "support"
                leaders_out[key]["coLeadNote"] = info["coLeadNote"]
            continue
        leaders_out[key] = {
            "name": info["name"],
            "faction": info["faction"],
            "role": info["role"],
            "isSupport": info["isSupport"],
            "canCoLead": info["canCoLead"],
            "coLeadNote": info["coLeadNote"],
            "canLead": sorted_targets,
            "footer": info["footer"],
            "leadBuffs": lead_buffs_by_ds.get(lid, []),
            "abilities": all_abilities_by_ds.get(lid, [])[:6],
        }
    return leaders_out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--download", action="store_true", help="Fetch latest 11th Ed CSV exports from Wahapedia")
    parser.add_argument("--if-changed", action="store_true", help="With --download, skip full download if Wahapedia Last_update.csv matches data/sync-meta.json")
    parser.add_argument("--force", action="store_true", help="Force full download & recompile even if Last_update.csv is unchanged")
    parser.add_argument("--bump-sw", action="store_true", help="Bump sw.js cache key after compiling so phone PWAs refresh offline cache")
    parser.add_argument("--cache", default=DEFAULT_CACHE, help="Directory holding Wahapedia CSV files")
    args = parser.parse_args()

    pre_fetched_lu = None
    if args.download:
        existing_meta = load_existing_sync_meta()
        remote_ts, pre_fetched_lu = fetch_remote_last_update()
        prev_ts = existing_meta.get("wahapediaTimestamp", "")
        print(f"Wahapedia live Last_update: {remote_ts or '(empty)'} | Repo synced: {prev_ts or '(none)'}")
        if args.if_changed and not args.force and remote_ts and prev_ts == remote_ts:
            print("Already up to date with Wahapedia. Skipping full download & compile.")
            return
        download_csvs(args.cache, pre_fetched_last_update=pre_fetched_lu)

    last_upd_rows = load_csv(args.cache, "Last_update.csv")
    waha_timestamp = (last_upd_rows[0].get("last_update") or "2026-12-19").strip() if last_upd_rows else "2026-12-19"
    last_updated = waha_timestamp[:10]
    factions_map = {r["id"]: norm_faction(r["name"]) for r in load_csv(args.cache, "Factions.csv")}
    sources_map = {r["id"]: r for r in load_csv(args.cache, "Source.csv")}
    abils_ref = {r["id"]: strip_html(r["name"]) for r in load_csv(args.cache, "Abilities.csv")}

    models_by_ds = defaultdict(list)
    for r in load_csv(args.cache, "Datasheets_models.csv"):
        models_by_ds[r["datasheet_id"]].append(r)

    costs_by_ds = defaultdict(list)
    for r in load_csv(args.cache, "Datasheets_models_cost.csv"):
        costs_by_ds[r["datasheet_id"]].append(r)

    comp_by_ds = defaultdict(list)
    for r in load_csv(args.cache, "Datasheets_unit_composition.csv"):
        comp_by_ds[r["datasheet_id"]].append(r)

    wg_by_ds = defaultdict(list)
    for r in load_csv(args.cache, "Datasheets_wargear.csv"):
        wg_by_ds[r["datasheet_id"]].append(r)

    kw_by_ds = defaultdict(list)
    for r in load_csv(args.cache, "Datasheets_keywords.csv"):
        kw_by_ds[r["datasheet_id"]].append(r)

    ab_by_ds = defaultdict(list)
    for r in load_csv(args.cache, "Datasheets_abilities.csv"):
        ab_by_ds[r["datasheet_id"]].append(r)

    flagship_ids, flagship_fn_map, flagship_models = load_existing_flagship_units()
    flagship_sync = {}

    # Detect Boarding Actions detachment IDs up front so Boarding Actions 0-pt enhancements never pollute Matched Play!
    ba_det_ids = set()
    for r in load_csv(args.cache, "Detachments.csv"):
        did = (r.get("id") or "").strip()
        dtype = strip_html(r.get("type") or "")
        dname = strip_html(r.get("name") or "")
        if did and ("boarding" in dtype.lower() or dname.lower().startswith("boarding ")):
            ba_det_ids.add(did)
    for r in load_csv(args.cache, "Stratagems.csv"):
        did = (r.get("detachment_id") or "").strip()
        stype = strip_html(r.get("type") or "")
        if did and ("boarding action" in stype.lower() or "challenger" in stype.lower()):
            ba_det_ids.add(did)

    # Pre-compile official 11th Ed Transports & Firing Deck X capacities so roster datasheets also carry firingDeck / transportCap!
    transports_map, fd_by_ds = compile_transports(args.cache, factions_map, sources_map)

    compiled = []
    seen_ids = set(flagship_ids)
    seen_fn = set(flagship_fn_map.keys())

    for row in load_csv(args.cache, "Datasheets.csv"):
        if row.get("virtual") == "true":
            continue
        src = sources_map.get(row.get("source_id"), {})
        sname = norm_faction(src.get("name") or "")
        if "legend" in sname.lower() or "legend" in (src.get("type") or "").lower():
            continue

        fid = row.get("faction_id") or ""
        fname = factions_map.get(fid, "")
        if not fname or fname == "Unbound Adversaries":
            continue

        # Filter out cross-faction detachment allies (keep native units, FW native units, Death Korps, and SM chapters)
        if fid == "SM" and sname in SM_CHAPTER_SOURCES:
            display_faction = sname
        else:
            display_faction = fname
            # Check if source belongs to a different army (e.g. Astra Militarum inside GC Brood Brothers)
            if sname:
                base_src = re.sub(r"\s*\(Forge World\)$", "", sname, flags=re.I).strip()
                allowed_extra = {"Death Korps of Krieg", "Games Workshop: Da Red Gobbo"}
                if base_src.lower() != fname.lower() and base_src not in allowed_extra:
                    continue

        ds_id = row["id"]
        name = polish_unit_name(strip_html(row.get("name") or ""))
        if not name:
            continue

        norm_key = (display_faction.lower(), re.sub(r"[^a-z0-9]+", "", name.lower()))
        if norm_key in flagship_fn_map:
            # Keep flagship profile hand-crafted while syncing its exact model-count live Wahapedia MFM points!
            fid_match = flagship_fn_map[norm_key]
            want_models = flagship_models.get(fid_match, 1)
            tiers_match = parse_cost_tiers(costs_by_ds.get(ds_id, []))
            exact_tier = next((t for t in tiers_match if t["models"] == want_models), None)
            if exact_tier and exact_tier["pts"] > 0:
                live_pts = exact_tier["pts"]
            else:
                _, live_pts = parse_starting_models_and_pts(costs_by_ds.get(ds_id, []), comp_by_ds.get(ds_id, []))
            if live_pts > 0 and fid_match not in flagship_sync:
                flagship_sync[fid_match] = {"pts": live_pts, "editionTag": f"11th Ed ({last_updated})"}
            continue
        if norm_key in seen_fn:
            continue

        m_rows = models_by_ds.get(ds_id, [])
        if not m_rows:
            continue
        # Pick primary model line (prefer non-token/non-drone line with highest wounds or first line)
        m0 = m_rows[0]
        if len(m_rows) > 1:
            # For squads with Sergeant + Trooper, prefer the Trooper or matching unit name; for characters with companion token, prefer highest W
            non_tok = [m for m in m_rows if "token" not in (m.get("name") or "").lower()]
            if non_tok:
                m0 = max(non_tok, key=lambda x: parse_int(x.get("W"), 1))

        move_s = strip_html(m0.get("M") or '6"')
        if move_s and move_s != "-" and not move_s.endswith('"'):
            move_s += '"'
        t_val = max(1, parse_int(m0.get("T"), 4))
        sv_val = max(2, min(7, parse_int(m0.get("Sv"), 4)))
        inv_raw = (m0.get("inv_sv") or "").strip()
        inv_val = None if inv_raw in ("", "-", "N/A") else max(2, min(6, parse_int(inv_raw, 4)))
        inv_descr = strip_html(m0.get("inv_sv_descr") or "").lower()
        inv_ranged_only = bool(inv_val and "ranged" in inv_descr)
        w_val = max(1, parse_int(m0.get("W"), 1))
        ld_s = strip_html(m0.get("Ld") or "7+")
        if ld_s and not ld_s.endswith("+"):
            ld_s += "+"
        oc_val = max(0, parse_int(m0.get("OC"), 1))
        base_size = strip_html(m0.get("base_size") or "32mm")
        if base_size.lower() == "use model":
            base_size = "Hull / Model"

        # Keywords
        kws = []
        kw_seen = set()
        for kr in kw_by_ds.get(ds_id, []):
            k = strip_html(kr.get("keyword") or "").upper()
            if k and k not in kw_seen:
                kw_seen.add(k)
                kws.append(k)

        start_models, pts = parse_starting_models_and_pts(costs_by_ds.get(ds_id, []), comp_by_ds.get(ds_id, []))
        weapons = build_weapons_for_datasheet(wg_by_ds.get(ds_id, []), row.get("loadout") or "", start_models, comp_by_ds.get(ds_id, []))
        if not weapons:
            continue

        abilities, damaged_at = parse_unit_abilities(ab_by_ds.get(ds_id, []), abils_ref)
        if damaged_at is None and row.get("damaged_w"):
            m_dw = re.search(r"(\d+)\s*WOUND", row.get("damaged_w"), re.I)
            if m_dw:
                damaged_at = int(m_dw.group(1))

        uid = f"{slugify(display_faction)[:6]}-{slugify(name)}"
        if uid in seen_ids:
            uid = f"{uid}-{ds_id[-4:]}"
        seen_ids.add(uid)
        seen_fn.add(norm_key)

        model_key = assign_model_key(name, display_faction, kws, row.get("role") or "", w_val)
        height_mm = estimate_height_mm(name, display_faction, kws, base_size, w_val)

        entry = {
            "id": uid,
            "name": name,
            "faction": display_faction,
            "editionTag": f"11th Ed ({last_updated})",
            "pts": pts,
            "models": start_models,
            "baseSize": base_size,
            "heightMm": height_mm,
            "modelKey": model_key,
            "stats": {
                "M": move_s or '6"',
                "T": t_val,
                "Sv": sv_val,
                "Inv": inv_val,
                "W": w_val,
                "Ld": ld_s or "7+",
                "OC": oc_val,
            },
            "keywords": kws[:12],
            "weapons": weapons,
            "abilities": abilities,
        }
        if inv_ranged_only:
            entry["stats"]["invRangedOnly"] = True
        if damaged_at:
            entry["damagedAt"] = damaged_at
        fd_v = fd_by_ds.get(ds_id, 0)
        if fd_v > 0:
            entry["firingDeck"] = fd_v
        tr_key = f"{display_faction.lower()}|{re.sub(r'[^a-z0-9]+', '', name.lower())}"
        if tr_key in transports_map and transports_map[tr_key].get("cap", 0) > 0:
            entry["transportCap"] = transports_map[tr_key]["cap"]
        compiled.append(entry)

    # Sort cleanly by faction then name
    compiled.sort(key=lambda u: (u["faction"], u["name"]))

    # Write compact UMD module `data/datasheets-roster-11th.js` (also updates live flagship pts!)
    roster_js = (
        "/**\n"
        f" * Warhammer 40,000 — Official 11th Edition Complete Army Roster ({len(compiled)} additional datasheets)\n"
        f" * Compiled from Wahapedia 11th Edition CSV exports (Last Updated: {last_updated}).\n"
        " * Automatically merges into W40K_DATASHEETS.OFFICIAL_DATASHEETS alongside the 58 flagship profiles.\n"
        " */\n"
        "(function (root, factory) {\n"
        "  const extra = factory();\n"
        "  if (typeof module === 'object' && module.exports) {\n"
        "    module.exports = extra;\n"
        "  } else if (root.W40K_DATASHEETS && Array.isArray(root.W40K_DATASHEETS.OFFICIAL_DATASHEETS)) {\n"
        "    if (extra.FLAGSHIP_SYNC) {\n"
        "      for (const u of root.W40K_DATASHEETS.OFFICIAL_DATASHEETS) {\n"
        "        const up = extra.FLAGSHIP_SYNC[u.id];\n"
        "        if (up) {\n"
        "          if (up.pts) u.pts = up.pts;\n"
        "          if (up.editionTag) u.editionTag = up.editionTag;\n"
        "        }\n"
        "      }\n"
        "    }\n"
        "    root.W40K_DATASHEETS.OFFICIAL_DATASHEETS.push(...extra.ROSTER_DATASHEETS);\n"
        "    root.W40K_DATASHEETS.ROSTER_LAST_UPDATED = extra.LAST_UPDATED;\n"
        "    root.W40K_DATASHEETS.WAHAPEDIA_TIMESTAMP = extra.WAHAPEDIA_TIMESTAMP;\n"
        "  }\n"
        "}(typeof self !== 'undefined' ? self : this, function () {\n"
        f"  const LAST_UPDATED = {json.dumps(last_updated)};\n"
        f"  const WAHAPEDIA_TIMESTAMP = {json.dumps(waha_timestamp)};\n"
        "  const FLAGSHIP_SYNC = " + json.dumps(flagship_sync, separators=(",", ":"), ensure_ascii=False) + ";\n"
        "  const ROSTER_DATASHEETS = " + json.dumps(compiled, separators=(",", ":"), ensure_ascii=False) + ";\n"
        "  return { LAST_UPDATED, WAHAPEDIA_TIMESTAMP, FLAGSHIP_SYNC, ROSTER_DATASHEETS };\n"
        "}));\n"
    )
    with open(OUT_ROSTER_JS, "w", encoding="utf-8", newline="\n") as f:
        f.write(roster_js)

    # Compile official Wahapedia Enhancement -> Eligible Units table from Datasheets_enhancements.csv (Matched Play only)
    enh_elig_map, enh_elig_by_waha = compile_enhancement_eligibility(args.cache, factions_map, sources_map, ba_det_ids)

    # Compile official Wahapedia Matched Play detachment enhancements (excluding Boarding Actions)
    enh_compiled = compile_enhancements(load_csv(args.cache, "Enhancements.csv"), factions_map, enh_elig_by_waha, ba_det_ids)
    enh_js = (
        "/**\n"
        f" * Warhammer 40,000 — Official 11th Edition Detachment Enhancements ({len(enh_compiled)} entries)\n"
        f" * Compiled from Wahapedia 11th Edition CSV exports (Last Updated: {last_updated}).\n"
        " */\n"
        "(function (root, factory) {\n"
        "  const extra = factory();\n"
        "  if (typeof module === 'object' && module.exports) {\n"
        "    module.exports = extra;\n"
        "  } else if (root.W40K_ENHANCEMENTS && Array.isArray(root.W40K_ENHANCEMENTS.OFFICIAL_ENHANCEMENTS)) {\n"
        "    const enhKey = (e) => String(e.faction || '').toLowerCase() + '|' + String(e.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');\n"
        "    const existing = new Set(root.W40K_ENHANCEMENTS.OFFICIAL_ENHANCEMENTS.map(enhKey));\n"
        "    const existingIds = new Set(root.W40K_ENHANCEMENTS.OFFICIAL_ENHANCEMENTS.map((e) => e.id));\n"
        "    for (const en of extra.ROSTER_ENHANCEMENTS) {\n"
        "      const k = enhKey(en);\n"
        "      if (!existing.has(k) && !existingIds.has(en.id)) {\n"
        "        existing.add(k);\n"
        "        existingIds.add(en.id);\n"
        "        root.W40K_ENHANCEMENTS.OFFICIAL_ENHANCEMENTS.push(en);\n"
        "      }\n"
        "    }\n"
        "  }\n"
        "}(typeof self !== 'undefined' ? self : this, function () {\n"
        "  const ROSTER_ENHANCEMENTS = " + json.dumps(enh_compiled, separators=(",", ":"), ensure_ascii=False) + ";\n"
        "  return { ROSTER_ENHANCEMENTS };\n"
        "}));\n"
    )
    with open(OUT_ENH_JS, "w", encoding="utf-8", newline="\n") as f:
        f.write(enh_js)

    # Compile official 11th Edition Codex Data: Detachments, Detachment Rules, Stratagems, Army Rules, Exact Cost Tiers, Wargear Rules & Transports!
    codex_data = compile_codex_data(args.cache, factions_map, sources_map, costs_by_ds, comp_by_ds, last_updated, enh_elig_map, enh_elig_by_waha, transports_map)
    codex_js = (
        "/**\n"
        f" * Warhammer 40,000 — Official 11th Edition Codex Data ({len(codex_data['DETACHMENTS'])} Detachments, {codex_data['TOTAL_STRATAGEMS']} Stratagems)\n"
        f" * Compiled from Wahapedia 11th Edition CSV exports (Last Updated: {last_updated}).\n"
        " */\n"
        "(function (root, factory) {\n"
        "  if (typeof module === 'object' && module.exports) {\n"
        "    module.exports = factory();\n"
        "  } else {\n"
        "    root.W40K_CODEX = factory();\n"
        "  }\n"
        "}(typeof self !== 'undefined' ? self : this, function () {\n"
        "  return " + json.dumps(codex_data, separators=(",", ":"), ensure_ascii=False) + ";\n"
        "}));\n"
    )
    with open(OUT_CODEX_JS, "w", encoding="utf-8", newline="\n") as f:
        f.write(codex_js)

    # Write lightweight `data/sync-meta.json` so the live app & PWA detect new Wahapedia syncs immediately!
    all_factions_count = len(set(u["faction"].lower() for u in compiled) | set(k[0] for k in flagship_fn_map.keys()))
    sync_meta = {
        "wahapediaDate": last_updated,
        "wahapediaTimestamp": waha_timestamp,
        "lastSyncedUtc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "totalUnits": len(compiled) + len(flagship_ids),
        "totalFactions": all_factions_count,
        "totalDetachments": len(codex_data["DETACHMENTS"]),
        "totalStratagems": codex_data["TOTAL_STRATAGEMS"],
        "totalEnhancements": len(enh_compiled),
        "totalLeaders": len(codex_data["LEADERS"]),
        "totalWargearRules": len(codex_data["WARGEAR_RULES"]),
        "totalFiringDeckUnits": sum(1 for k, v in (codex_data.get("TRANSPORTS") or {}).items() if not k.startswith("_") and (v.get("fd") or 0) > 0),
        "flagshipPointsSynced": len(flagship_sync),
        "sourceUrl": WAHA_BASE_URL,
    }
    with open(OUT_SYNC_META, "w", encoding="utf-8", newline="\n") as f:
        json.dump(sync_meta, f, indent=2)
        f.write("\n")

    if args.bump_sw:
        slug = re.sub(r"[^0-9]+", "", waha_timestamp)[:12] or datetime.now(timezone.utc).strftime("%Y%m%d%H%M")
        bump_service_worker_cache(f"sync-{slug}")

    # Print summary per faction
    by_f = defaultdict(int)
    for u in compiled:
        by_f[u["faction"]] += 1
    print(f"Compiled {len(compiled)} additional datasheets (+ {len(flagship_ids)} flagship = {len(compiled) + len(flagship_ids)} TOTAL; synced pts on {len(flagship_sync)} flagships) -> {OUT_ROSTER_JS} ({os.path.getsize(OUT_ROSTER_JS)/1024:.1f} KB)")
    print(f"Compiled {len(enh_compiled)} official enhancements -> {OUT_ENH_JS} ({os.path.getsize(OUT_ENH_JS)/1024:.1f} KB)")
    print(f"Compiled {len(codex_data['DETACHMENTS'])} detachments, {codex_data['TOTAL_STRATAGEMS']} stratagems, {len(codex_data['LEADERS'])} leaders, {len(codex_data['COST_TIERS'])} cost-tier tables -> {OUT_CODEX_JS} ({os.path.getsize(OUT_CODEX_JS)/1024:.1f} KB)")
    print(f"Wrote sync metadata -> {OUT_SYNC_META} (Wahapedia: {waha_timestamp})")
    for f_name, cnt in sorted(by_f.items()):
        print(f"  {f_name:24s}: +{cnt}")


if __name__ == "__main__":
    main()
