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
from concurrent.futures import ThreadPoolExecutor
import csv
from datetime import datetime, timezone
import hashlib
import html
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import unicodedata
import urllib.request
from collections import defaultdict

PROJECT_DIR = str(Path(__file__).resolve().parent.parent)
DEFAULT_CACHE = os.path.join(tempfile.gettempdir(), "waha11_cache")
OUT_ROSTER_JS = os.path.join(PROJECT_DIR, "data", "datasheets-roster-11th.js")
OUT_LEGENDS_JS = os.path.join(PROJECT_DIR, "data", "datasheets-legends-11th.js")
OUT_ENH_JS = os.path.join(PROJECT_DIR, "data", "enhancements-roster-11th.js")
OUT_CODEX_JS = os.path.join(PROJECT_DIR, "data", "codex-11th.js")
OUT_ERRATA_JS = os.path.join(PROJECT_DIR, "data", "errata-live-11th.js")
OUT_GW_FAQS_JS = os.path.join(PROJECT_DIR, "data", "gw-faction-faqs-11th.js")
OUT_SYNC_META = os.path.join(PROJECT_DIR, "data", "sync-meta.json")
SW_JS_PATH = os.path.join(PROJECT_DIR, "sw.js")
WAHA_BASE_URL = "https://wahapedia.ru/wh40k11ed/"
GW_DOWNLOADS_API = "https://www.warhammer-community.com/api/search/downloads/"
GW_ASSETS_BASE = "https://assets.warhammer-community.com/"
GW_RULES_BASE = "https://40k-rules.warhammer-community.com"

GW_RULES_FACTIONS = [
    ("adepta-sororitas", "Adepta Sororitas"),
    ("adeptus-custodes", "Adeptus Custodes"),
    ("adeptus-mechanicus", "Adeptus Mechanicus"),
    ("aeldari", "Aeldari"),
    ("astra-militarum", "Astra Militarum"),
    ("black-templars", "Black Templars"),
    ("blood-angels", "Blood Angels"),
    ("chaos-daemons", "Chaos Daemons"),
    ("chaos-knights", "Chaos Knights"),
    ("chaos-titan-legions", "Chaos Knights"),
    ("chaos-space-marines", "Chaos Space Marines"),
    ("dark-angels", "Dark Angels"),
    ("death-guard", "Death Guard"),
    ("deathwatch", "Deathwatch"),
    ("drukhari", "Drukhari"),
    ("emperors-children", "Emperor's Children"),
    ("genestealer-cults", "Genestealer Cults"),
    ("grey-knights", "Grey Knights"),
    ("imperial-agents", "Imperial Agents"),
    ("imperial-knights", "Imperial Knights"),
    ("leagues-of-votann", "Leagues of Votann"),
    ("necrons", "Necrons"),
    ("orks", "Orks"),
    ("space-marines", "Space Marines"),
    ("space-wolves", "Space Wolves"),
    ("tau-empire", "T'au Empire"),
    ("thousand-sons", "Thousand Sons"),
    ("titan-legions", "Adeptus Titanicus"),
    ("tyranids", "Tyranids"),
    ("world-eaters", "World Eaters"),
]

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
    s = s.replace("’", "'").replace("–", "—").replace("“", '"').replace("”", '"').replace("\u2010", "-").replace("\u2011", "-").replace("\u2012", "-").replace("\u2212", "-")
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
    # 3. Preserve canonical apostrophe proper-noun & Battlesuit/Vehicle acronym casing (e.g. "Lion El'jonson" -> "Lion El'Jonson", "Tx42" -> "TX42", "Xv9" -> "XV9")
    s = re.sub(r"\bEl'jonson\b", "El'Jonson", s)
    s = re.sub(r"\b(Tx|Xv)(\d+)\b", lambda m: m.group(1).upper() + m.group(2), s)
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


def parse_dmy_to_iso(raw_date):
    """Convert '09/12/2026' or '09.12.2026 0:00:00' to '2026-12-09' (or '' if invalid/0001)."""
    s = (raw_date or "").strip()
    if not s or "0001" in s:
        return ""
    m = re.match(r"^(\d{2})[./-](\d{2})[./-](\d{4})", s)
    if m:
        dd, mm, yyyy = m.group(1), m.group(2), m.group(3)
        if int(yyyy) >= 2020:
            return f"{yyyy}-{mm}-{dd}"
    m2 = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
    return m2.group(0) if m2 else ""


def format_month_year_from_iso(iso_str):
    months = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", str(iso_str or ""))
    if not m:
        return "Dec 2026"
    mi = max(1, min(12, int(m.group(2))))
    return f"{months[mi]} {m.group(1)}"


def fetch_gw_official_downloads():
    """Fetch official Games Workshop Warhammer 40,000 Downloads/Errata/Faction Packs JSON (no CAPTCHA/auth)."""
    payload = json.dumps({
        "index": "downloads_v2",
        "searchTerm": "",
        "gameSystem": "warhammer-40000",
        "language": "english",
        "category": "",
        "collections": [],
        "period": "",
        "sortBy": "date_desc",
        "page": 0,
    }).encode("utf-8")
    req = urllib.request.Request(
        GW_DOWNLOADS_API,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "Mozilla/5.0 (compatible; W40K-Dice-Arena-AutoSync/1.0)",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=18) as resp:
        raw = json.loads(resp.read().decode("utf-8", errors="replace"))
    hits = raw.get("hits") or []
    docs = []
    seen_slugs = set()
    for h in hits:
        info = h.get("id") if isinstance(h.get("id"), dict) else {}
        title = strip_html(h.get("title") or info.get("title") or "")
        file_name = (info.get("file") or "").strip()
        if not title or not file_name:
            continue
        cats = [str(c).lower() for c in (h.get("download_categories") or [])]
        # Skip pure terrain footprints and assembly instructions; keep Core Rules, Event Companions, ALL Faction Packs & Official GW Legends!
        if any(c in ("terrain-area-footprints", "miscellaneous") for c in cats):
            continue
        # Use slugified title (GW's CMS occasionally assigns duplicate slugs like 'faction-pack-drukhari' on Votann!) and dedupe by file_name
        slug = slugify(title) or (info.get("slug") or "").strip()
        if file_name in seen_slugs or slug in seen_slugs:
            continue
        seen_slugs.add(file_name)
        seen_slugs.add(slug)
        if "core-rules-and-key-downloads" in cats or any(k in title.lower() for k in ("core rules", "balance dataslate", "universal rules", "munitorum", "errata", "commentary", "faq")):
            cat_norm = "core"
        elif "legends" in cats or "legends" in title.lower():
            cat_norm = "legends"
        elif "faction-packs" in cats or "faction pack" in title.lower():
            cat_norm = "faction-pack"
        elif "event-companions" in cats or "companion" in title.lower():
            cat_norm = "event"
        else:
            cat_norm = "other"
        upd_raw = info.get("last_updated") or info.get("created_at") or ""
        upd_iso = parse_dmy_to_iso(upd_raw)
        docs.append({
            "slug": slug,
            "title": title,
            "category": cat_norm,
            "updated": upd_iso or upd_raw,
            "fileSize": (info.get("file_size") or "").strip(),
            "isNew": bool(info.get("new")),
            "file": file_name,
            "url": GW_ASSETS_BASE + file_name,
        })
    cat_order = {"core": 0, "event": 1, "faction-pack": 2, "legends": 3, "other": 4}
    docs.sort(key=lambda d: (cat_order.get(d["category"], 9), -(int(d["updated"].replace("-", "")) if re.match(r"^\d{4}-\d{2}-\d{2}$", d["updated"]) else 0), d["title"].lower()))
    sig_str = "|".join(f"{d['slug']}:{d['updated']}:{d['file']}" for d in sorted(docs, key=lambda x: x["slug"]))
    gw_hash = hashlib.sha256(sig_str.encode("utf-8")).hexdigest()[:12] if docs else ""
    return docs, gw_hash


def _gw_norm_key(s):
    s = unicodedata.normalize("NFKD", html.unescape(str(s or ""))).encode("ascii", "ignore").decode("ascii").lower()
    s = re.sub(r"\((?:aura|upgrade|psychic)\)", "", s)
    return re.sub(r"[^a-z0-9]+", "", s)


def _parse_gw_copy_range(label):
    """Parse official GW 11th Ed copy bracket header like 'YOUR 1ST TO 2ND UNITS COST' or 'YOUR 3RD + UNIT COSTS'."""
    low = (label or "").lower()
    m_rng = re.search(r"(\d+)(?:st|nd|rd|th)?\s*to\s*(\d+)(?:st|nd|rd|th)?", low)
    if m_rng:
        return int(m_rng.group(1)), int(m_rng.group(2))
    m_plus = re.search(r"(\d+)(?:st|nd|rd|th)?\s*\+", low)
    if m_plus:
        return int(m_plus.group(1)), 99
    m_single = re.search(r"(\d+)(?:st|nd|rd|th)", low)
    if m_single:
        n = int(m_single.group(1))
        return n, n
    return 1, 99


def _parse_gw_month_date_to_iso(date_str):
    months = {
        "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
        "july": 7, "august": 8, "september": 9, "october": 10, "november": 11, "december": 12,
    }
    m = re.search(r"(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(\d{4})", str(date_str or ""), re.I)
    if m:
        return f"{int(m.group(3)):04d}-{months[m.group(1).lower()]:02d}-{int(m.group(2)):02d}"
    return ""


def fetch_gw_40k_rules_live():
    """Directly sync with Games Workshop's live official 11th Ed portal (https://40k-rules.warhammer-community.com/):
    fetches live MFM version, Update Log Core Rules/Mission Deck Errata, and all 30 faction points tables
    (including all ~430 progressive copy-pricing brackets & all 18 Assigned Agents allied prices)."""
    headers = {
        "User-Agent": "Mozilla/5.0 (compatible; W40K-Dice-Arena-AutoSync/2.0)",
        "Accept": "text/html,application/xhtml+xml",
    }

    def _fetch_html(url):
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=22) as resp:
            return resp.read().decode("utf-8", errors="replace")

    def _clean(s):
        return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()

    # 1. Fetch GW Official Update Log (version, release date, Core Rules & Event Companion errata highlights)
    upd_html = _fetch_html(f"{GW_RULES_BASE}/en/update-log")
    vm = re.search(r">(v\d+\.\d+)<", upd_html)
    gw_ver = vm.group(1) if vm else ""
    upd_body = re.sub(r"<script[^>]*>.*?</script>|<style[^>]*>.*?</style>", " ", upd_html, flags=re.S)
    upd_body = re.sub(r"</?(?:h[1-6]|p|li|div|tr|section)[^>]*>", "\n", upd_body, flags=re.I)
    upd_lines = [re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", l))).strip() for l in upd_body.splitlines()]
    upd_lines = [l for l in upd_lines if l]

    releases = []
    seen_rel = set()
    for l in upd_lines:
        rm = re.match(r"^(v\d+\.\d+)\s*[-–]\s*([A-Z][a-z]+\s+\d{1,2},?\s+\d{4})$", l)
        if rm and rm.group(1) not in seen_rel:
            seen_rel.add(rm.group(1))
            iso_d = _parse_gw_month_date_to_iso(rm.group(2))
            releases.append({"version": rm.group(1), "date": iso_d or rm.group(2), "label": l})
    releases.sort(key=lambda x: x["date"], reverse=True)
    if releases and not gw_ver:
        gw_ver = releases[0]["version"]
    gw_date = releases[0]["date"] if releases else ""

    # Extract concise Core Rules & Event Companion errata bullet headings from latest release!
    core_errata = []
    latest_lbl = releases[0]["label"] if releases else ""
    start_i = next((i for i, l in enumerate(upd_lines) if l == latest_lbl), -1)
    if start_i >= 0:
        cur_sec = "Core Rules"
        i = start_i + 1
        while i < min(len(upd_lines), start_i + 120):
            line = upd_lines[i]
            if re.match(r"^(?:FAQs|Adepta Sororitas|Adeptus Custodes|Codex:|Faction Pack:|v\d+\.\d+\s*[-–])", line) and i > start_i + 8:
                if line == "FAQs" and cur_sec == "Event Companion":
                    i += 1
                    continue
                if line != "FAQs":
                    break
                break
            if line in ("Event Companion", "Core Rules"):
                cur_sec = line
                i += 1
                continue
            if re.match(r"^(?:Chapter Approved Mission Deck|0?\d\.\d{2}|1\d\.\d{2}|2\d\.\d{2}|SOLID TERRAIN|CP Generated by a Warlord|Desperate Escape Test Updates)", line):
                summary = upd_lines[i + 1] if (i + 1 < len(upd_lines) and not re.match(r"^(?:0?\d\.\d{2}|1\d\.\d{2}|2\d\.\d{2}|SOLID TERRAIN|CP Generated)", upd_lines[i + 1])) else ""
                if summary in ("Change to:", "Add:") and i + 2 < len(upd_lines):
                    summary = upd_lines[i + 2]
                core_errata.append({
                    "section": cur_sec,
                    "title": line[:120],
                    "summary": summary[:220],
                })
            i += 1

    def _clean_multiline(s):
        if not s:
            return ""
        s = re.sub(r"<br\s*/?>", "\n", s, flags=re.I)
        s = re.sub(r"</?(?:li|p|div)[^>]*>", "\n", s, flags=re.I)
        s = html.unescape(re.sub(r"<[^>]+>", "", s))
        lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in s.splitlines()]
        lines = [ln for ln in lines if ln]
        return "\n".join(lines)

    def _parse_faction_updates(slug, fac):
        upd_url = f"{GW_RULES_BASE}/en/{slug}/updates"
        entries = []
        try:
            raw_u = _fetch_html(upd_url)
        except Exception:
            return entries
        body_u = re.sub(r"<script[^>]*>.*?</script>|<style[^>]*>.*?</style>", "", raw_u, flags=re.S)
        # Split by major version headers (<h2 ... text-4xl">v1.7 - December 9, 2026</h2>)
        ver_parts = re.split(r'<h2[^>]*text-4xl[^>]*>(.*?)</h2>', body_u, flags=re.S)
        for vi in range(1, len(ver_parts), 2):
            ver_hdr = _clean(ver_parts[vi])
            ver_block = ver_parts[vi + 1] if vi + 1 < len(ver_parts) else ""
            vm2 = re.match(r"^(v\d+\.\d+)\s*[-–]\s*(.+)$", ver_hdr)
            ver_tag = vm2.group(1) if vm2 else ver_hdr[:12]
            ver_date = _parse_gw_month_date_to_iso(vm2.group(2)) if vm2 else ""
            # Track book headings & Errata/FAQs sections in document order
            toks = re.split(r'(<h2[^>]*text-3xl[^>]*>.*?</h2>|<h3[^>]*text-2xl[^>]*>.*?</h3>|<div id="[^"]+" class="print:break-inside-avoid-page">)', ver_block, flags=re.S)
            cur_book = fac
            cur_kind = "errata"
            ti = 0
            while ti < len(toks):
                tk = toks[ti]
                bm = re.match(r'^<h2[^>]*text-3xl[^>]*>(.*?)</h2>$', tk, flags=re.S)
                if bm:
                    cur_book = _clean(bm.group(1)) or fac
                    ti += 1
                    continue
                km = re.match(r'^<h3[^>]*text-2xl[^>]*>(.*?)</h3>$', tk, flags=re.S)
                if km:
                    ktxt = _clean(km.group(1)).lower()
                    cur_kind = "faq" if "faq" in ktxt else "errata"
                    ti += 1
                    continue
                dm = re.match(r'^<div id="([^"]+)" class="print:break-inside-avoid-page">$', tk)
                if dm and ti + 1 < len(toks):
                    anchor_id = dm.group(1)
                    card_html = toks[ti + 1]
                    # Extract title before <button and body inside the following <span>...</span>
                    tm = re.search(r'<div id="' + re.escape(anchor_id) + r'"[^>]*class="anchor[^"]*">(.*?)<button\b', card_html, flags=re.S)
                    title_txt = _clean(tm.group(1)) if tm else ""
                    # Body is inside the <span> immediately after </span> of the header
                    bm_body = re.search(r'</div></span>\s*<span>(.*?)</span>\s*</div>', card_html, flags=re.S)
                    body_txt = _clean_multiline(bm_body.group(1)) if bm_body else ""
                    if title_txt and body_txt:
                        entries.append({
                            "id": anchor_id,
                            "version": ver_tag,
                            "date": ver_date,
                            "book": cur_book,
                            "kind": cur_kind,
                            "title": title_txt,
                            "text": body_txt,
                            "url": f"{upd_url}#{anchor_id}",
                        })
                    ti += 2
                    continue
                ti += 1
        return entries

    # 2. Fetch all 30 Official GW Faction MFM Pages + Official Faction /updates Errata & FAQs in parallel
    def _parse_faction(item):
        slug, fac = item
        url = f"{GW_RULES_BASE}/en/{slug}"
        raw = _fetch_html(url)
        body = re.sub(r"<script[^>]*>.*?</script>|<style[^>]*>.*?</style>", "", raw, flags=re.S)
        cards = re.split(r'<div class="m-1 flex flex-col space-y-1 print:break-inside-avoid-page">', body)[1:]
        dets = []
        units = []
        for c in cards:
            if ">ENHANCEMENTS<" in c or re.search(r">\d+DP<", c):
                tm = re.search(r"<span[^>]*text-xl[^>]*>(.*?)</span>", c, re.S)
                dm = re.search(r">(\d+)DP<", c)
                dname = _clean(tm.group(1)) if tm else ""
                dp = int(dm.group(1)) if dm else None
                enhs = []
                for em in re.finditer(r'<li><div class="flex flex-row justify-between"><span>(.*?)</span><span[^>]*>(.*?)</span></div></li>', c, re.S):
                    en = _clean(em.group(1))
                    pm = re.search(r"(\d[\d,]*)\s*pts", _clean(em.group(2)))
                    if en and pm:
                        enhs.append({"name": en, "pts": int(pm.group(1).replace(",", ""))})
                if dname:
                    dets.append({"name": dname, "dp": dp, "enhancements": enhs})
            elif any(tok in c for tok in ("UNIT COSTS", "UNITS COST", "MODEL COSTS", "MODELS COST")):
                hm = re.search(r'<div[^>]*bg-(?:slate-500|emerald-600|red-600|amber-600|blue-600)[^>]*>(.*?)</div>', c, re.S)
                if not hm:
                    continue
                uname = re.sub(r"\s*[▼▲]\s*$", "", _clean(hm.group(1))).strip()
                brackets = []
                for bm in re.finditer(r'<div class="space-y-1"><div[^>]*>(.*?)</div><ul class="leaders[^"]*">(.*?)</ul></div>', c, re.S):
                    blbl = _clean(bm.group(1))
                    rows = []
                    for rm in re.finditer(r"<li><span>(.*?)</span><span[^>]*>(.*?)</span></li>", bm.group(2), re.S):
                        mm = re.search(r"(\d+)\s*model", _clean(rm.group(1)), re.I)
                        pm = re.search(r"(\d[\d,]*)\s*pts", _clean(rm.group(2)), re.I)
                        if mm and pm:
                            rows.append({"models": int(mm.group(1)), "pts": int(pm.group(1).replace(",", ""))})
                    if rows:
                        min_c, max_c = _parse_gw_copy_range(blbl)
                        brackets.append({"minCopy": min_c, "maxCopy": max_c, "label": blbl, "tiers": rows})
                if uname and brackets:
                    units.append({"name": uname, "brackets": brackets})
        upd_entries = _parse_faction_updates(slug, fac)
        return {"slug": slug, "faction": fac, "pointsUrl": url, "updatesUrl": f"{url}/updates", "detachments": dets, "units": units, "updateEntries": upd_entries}

    with ThreadPoolExecutor(max_workers=8) as ex:
        pages = list(ex.map(_parse_faction, GW_RULES_FACTIONS))

    unit_points = {}
    progressive_costs = {}
    allied_cost_tiers = {}
    det_dp_map = {}
    det_enh_map = {}
    faction_updates = {}
    faction_faqs = {}
    total_gw_units = 0
    total_errata_entries = 0
    total_faq_entries = 0

    for p in pages:
        fac = p["faction"]
        u_entries = p.get("updateEntries") or []
        if u_entries:
            existing_ids = set(e["id"] for e in faction_faqs.get(fac, []))
            merged = list(faction_faqs.get(fac, []))
            for e in u_entries:
                if e["id"] not in existing_ids:
                    merged.append(e)
                    existing_ids.add(e["id"])
            faction_faqs[fac] = merged
        e_cnt = sum(1 for e in faction_faqs.get(fac, []) if e.get("kind") == "errata")
        f_cnt = sum(1 for e in faction_faqs.get(fac, []) if e.get("kind") == "faq")
        latest_u = faction_faqs[fac][0] if faction_faqs.get(fac) else None
        if fac not in faction_updates or p["slug"] != "chaos-titan-legions":
            faction_updates[fac] = {
                "slug": p["slug"],
                "pointsUrl": p["pointsUrl"],
                "updatesUrl": p["updatesUrl"],
                "errataCount": e_cnt,
                "faqCount": f_cnt,
                "latestVersion": latest_u["version"] if latest_u else "",
                "latestDate": latest_u["date"] if latest_u else "",
            }
        else:
            faction_updates[fac]["errataCount"] = e_cnt
            faction_updates[fac]["faqCount"] = f_cnt
            if latest_u and not faction_updates[fac].get("latestVersion"):
                faction_updates[fac]["latestVersion"] = latest_u["version"]
                faction_updates[fac]["latestDate"] = latest_u["date"]
        seen_in_page = set()
        for u in p["units"]:
            total_gw_units += 1
            uk = _gw_norm_key(u["name"])
            fk = f"{fac.lower()}|{uk}"
            first_tiers = u["brackets"][0]["tiers"]
            # Imperial Agents lists Assigned Agents (Allied) units a SECOND time on the same page with higher allied costs!
            if fac == "Imperial Agents" and uk in seen_in_page:
                allied_cost_tiers[fk] = first_tiers
                continue
            seen_in_page.add(uk)
            unit_points[(fac.lower(), uk)] = first_tiers
            if len(u["brackets"]) > 1:
                progressive_costs[fk] = u["brackets"]
        for d in p["detachments"]:
            dk = _gw_norm_key(d["name"])
            if d["dp"] is not None:
                det_dp_map[(fac.lower(), dk)] = d["dp"]
            for e in d["enhancements"]:
                det_enh_map[(fac.lower(), dk, _gw_norm_key(e["name"]))] = e["pts"]

    for flist in faction_faqs.values():
        total_errata_entries += sum(1 for e in flist if e.get("kind") == "errata")
        total_faq_entries += sum(1 for e in flist if e.get("kind") == "faq")

    # Mirror GW progressive brackets onto our aliased flagship & dual-kit unit names!
    prog_aliases = [
        ("orks|boyz", "orks|orkboyz"),
        ("adeptus custodes|custodianguardsodality", "adeptus custodes|custodianguard"),
        ("grey knights|brotherhoodterminatorsquad", "grey knights|brotherhoodterminators"),
        ("aeldari|vyper", "aeldari|vypers"),
        ("space marines|eradicatorsquadwithmeltarifles", "space marines|eradicatorsquad"),
        ("necrons|seraptekheavyconstruct", "necrons|seraptekheavyconstructwithsynapticobliterators"),
    ]
    for src_k, dst_k in prog_aliases:
        if src_k in progressive_costs and dst_k not in progressive_costs:
            progressive_costs[dst_k] = progressive_costs[src_k]

    sig_payload = json.dumps({
        "v": gw_ver, "d": gw_date,
        "u": sorted((k[0] + "|" + k[1], v) for k, v in unit_points.items()),
        "p": sorted(progressive_costs.items()),
        "a": sorted(allied_cost_tiers.items()),
        "e": sorted((k[0] + "|" + k[1] + "|" + k[2], v) for k, v in det_enh_map.items()),
        "c": [x["title"] for x in core_errata],
        "f": sorted((fac, [x["id"] + ":" + x["version"] for x in items]) for fac, items in faction_faqs.items()),
    }, separators=(",", ":"), sort_keys=True)
    gw_rules_hash = hashlib.sha256(sig_payload.encode("utf-8")).hexdigest()[:12]

    return {
        "version": gw_ver or "v1.7",
        "date": gw_date or "2026-12-09",
        "hash": gw_rules_hash,
        "portalUrl": GW_RULES_BASE + "/",
        "updateLogUrl": f"{GW_RULES_BASE}/en/update-log",
        "coreRulesUrl": f"{GW_RULES_BASE}/en/core-rules",
        "totalGwUnits": total_gw_units,
        "totalErrataEntries": total_errata_entries,
        "totalFaqEntries": total_faq_entries,
        "releases": releases[:6],
        "coreErrata": core_errata[:16],
        "factionUpdates": faction_updates,
        "factionFaqs": faction_faqs,
        "unitPoints": unit_points,
        "progressiveCosts": progressive_costs,
        "alliedCostTiers": allied_cost_tiers,
        "detDpMap": det_dp_map,
        "detEnhMap": det_enh_map,
    }


def extract_errata_sources(sources_map, gw_docs):
    """Merge Wahapedia Source.csv version numbers & errata dates with Official GW Downloads PDF links."""
    gw_by_file = {d["file"]: d for d in (gw_docs or []) if d.get("file")}
    gw_by_norm = {re.sub(r"[^a-z0-9]+", "", d["title"].lower()): d for d in (gw_docs or [])}
    sources_out = []
    mfm_version = ""
    dataslate_ver = ""
    for _, r in sources_map.items():
        name = norm_faction(strip_html(r.get("name") or ""))
        stype = strip_html(r.get("type") or "")
        ed = str(r.get("edition") or "").strip()
        ver = str(r.get("version") or "").strip()
        err_iso = parse_dmy_to_iso(r.get("errata_date") or "")
        link = (r.get("errata_link") or "").strip()
        if not name or "legend" in name.lower() or "boarding" in name.lower() or "500 worlds" in name.lower():
            continue
        if "munitorum field manual" in name.lower() and ver:
            mfm_version = f"v{ver}" if not ver.lower().startswith("v") else ver
        if "balance dataslate" in name.lower() and ver:
            dataslate_ver = f"v{ver}" if not ver.lower().startswith("v") else ver
        if ed != "11" and "balance dataslate" not in name.lower():
            continue
        # Attach Source.csv version number onto matching GW Download doc!
        if ver:
            link_fn = link.rsplit("/", 1)[-1] if "/" in link else ""
            matched_gw = gw_by_file.get(link_fn)
            if not matched_gw:
                matched_gw = gw_by_norm.get(re.sub(r"[^a-z0-9]+", "", f"factionpack{name}".lower())) or gw_by_norm.get(re.sub(r"[^a-z0-9]+", "", name.lower()))
            if matched_gw and not matched_gw.get("version"):
                matched_gw["version"] = f"v{ver}" if not ver.lower().startswith("v") else ver
        sources_out.append({
            "name": name,
            "type": stype,
            "edition": ed or "11",
            "version": (f"v{ver}" if ver and not ver.lower().startswith("v") else ver),
            "errataDate": err_iso,
            "errataLink": link,
        })
    sources_out.sort(key=lambda s: (0 if s["type"] in ("Rulebook", "Expansion") else 1, -(int(s["errataDate"].replace("-", "")) if s["errataDate"] else 0), s["name"].lower()))
    return sources_out, mfm_version, dataslate_ver


def load_previous_snapshot():
    """Read current compiled datasheets, codex, enhancements & errata history before overwriting so we can compute a live Errata Diff Changelog."""
    node_code = r"""
const fs = require('fs');
const out = { units: {}, detachments: {}, stratagems: {}, enhancements: {}, prevErrata: null };
try {
  const base = require('./data/datasheets-11th.js').OFFICIAL_DATASHEETS || [];
  const rosterMod = fs.existsSync('./data/datasheets-roster-11th.js') ? require('./data/datasheets-roster-11th.js') : {};
  const fsync = rosterMod.FLAGSHIP_SYNC || {};
  const allU = base.map((u) => {
    const up = fsync[u.id] || {};
    const wpMap = new Map((up.weaponPatches || []).map((p) => [p.id, p]));
    const wpns = (u.weapons || []).map((w) => wpMap.has(w.id) ? Object.assign({}, w, wpMap.get(w.id)) : w);
    return {
      id: u.id, name: u.name, faction: u.faction,
      pts: up.pts || u.pts || 0,
      stats: Object.assign({}, u.stats || {}, up.stats || {}),
      wCount: wpns.length,
      wSig: wpns.map((w) => [w.name, w.A, w.skill === null ? '' : w.skill, w.S, w.AP, w.D].join('|')).sort().join(';')
    };
  }).concat((rosterMod.ROSTER_DATASHEETS || []).map((u) => ({
    id: u.id, name: u.name, faction: u.faction,
    pts: u.pts || 0,
    stats: u.stats || {},
    wCount: (u.weapons || []).length,
    wSig: (u.weapons || []).map((w) => [w.name, w.A, w.skill === null ? '' : w.skill, w.S, w.AP, w.D].join('|')).sort().join(';')
  })));
  for (const u of allU) out.units[u.id] = u;
} catch {}
try {
  const codex = fs.existsSync('./data/codex-11th.js') ? require('./data/codex-11th.js') : {};
  for (const d of (codex.DETACHMENTS || [])) {
    out.detachments[d.id] = { id: d.id, name: d.name, faction: d.faction };
    for (const s of (d.stratagems || [])) {
      out.stratagems[s.id] = { id: s.id, name: s.name, faction: d.faction, det: d.name, cp: s.cp, eff: String(s.effect || '').slice(0, 120) };
    }
  }
} catch {}
try {
  const enh = fs.existsSync('./data/enhancements-roster-11th.js') ? require('./data/enhancements-roster-11th.js') : {};
  for (const e of (enh.ROSTER_ENHANCEMENTS || [])) {
    out.enhancements[e.id] = { id: e.id, name: e.name, faction: e.faction, pts: e.pts || 0 };
  }
} catch {}
try {
  if (fs.existsSync('./data/errata-live-11th.js')) {
    out.prevErrata = require('./data/errata-live-11th.js');
  }
} catch {}
console.log(JSON.stringify(out));
"""
    try:
        raw = subprocess.check_output(["node", "-e", node_code], cwd=PROJECT_DIR, text=True)
        return json.loads(raw)
    except Exception as exc:
        print(f"[warn] Could not read previous snapshot for diff ({exc})")
        return {"units": {}, "detachments": {}, "stratagems": {}, "enhancements": {}, "prevErrata": None}


def compute_errata_diff(prev_snap, flagship_base_by_id, flagship_sync, flagship_weapon_notes, compiled_roster, codex_data, enh_compiled, gw_docs, waha_ts, last_updated, synced_utc, prev_md_hash="", new_md_hash="", md_meta=None):
    """Compare previous compiled snapshot vs newly synced 11th Ed data and return a structured live errata diff entry."""
    prev_units = (prev_snap or {}).get("units") or {}
    prev_dets = (prev_snap or {}).get("detachments") or {}
    prev_strats = (prev_snap or {}).get("stratagems") or {}
    prev_enhs = (prev_snap or {}).get("enhancements") or {}
    prev_errata = (prev_snap or {}).get("prevErrata") or {}
    prev_gw = {d.get("slug"): d for d in (prev_errata.get("OFFICIAL_DOWNLOADS") or []) if d.get("slug")}

    def _w_field(w, k):
        v = w.get(k)
        return "" if v is None else str(v)

    new_units = {}
    for fid, base_u in flagship_base_by_id.items():
        up = flagship_sync.get(fid) or {}
        st = dict(base_u.get("stats") or {})
        if up.get("stats"):
            st.update(up["stats"])
        wp_map = {p["id"]: p for p in (up.get("weaponPatches") or [])}
        merged_wpns = [dict(w, **wp_map[w["id"]]) if w.get("id") in wp_map else w for w in (base_u.get("weapons") or [])]
        wsig = ";".join(sorted(f"{_w_field(w,'name')}|{_w_field(w,'A')}|{_w_field(w,'skill')}|{_w_field(w,'S')}|{_w_field(w,'AP')}|{_w_field(w,'D')}" for w in merged_wpns))
        new_units[fid] = {
            "id": fid,
            "name": base_u["name"],
            "faction": base_u["faction"],
            "pts": up.get("pts") or base_u.get("pts") or 0,
            "stats": st,
            "wSig": wsig,
            "weaponNotes": flagship_weapon_notes.get(fid) or [],
        }
    for u in compiled_roster:
        wsig = ";".join(sorted(f"{_w_field(w,'name')}|{_w_field(w,'A')}|{_w_field(w,'skill')}|{_w_field(w,'S')}|{_w_field(w,'AP')}|{_w_field(w,'D')}" for w in (u.get("weapons") or [])))
        new_units[u["id"]] = {
            "id": u["id"],
            "name": u["name"],
            "faction": u["faction"],
            "pts": u.get("pts") or 0,
            "stats": u.get("stats") or {},
            "wSig": wsig,
            "weaponNotes": [],
        }

    points_changes = []
    stat_changes = []
    weapon_changes = []
    added_units = []
    removed_units = []

    if prev_units:
        for uid, nu in new_units.items():
            pu = prev_units.get(uid)
            if not pu:
                added_units.append({"id": uid, "name": nu["name"], "faction": nu["faction"], "pts": nu["pts"]})
                continue
            p_pts = int(pu.get("pts") or 0)
            n_pts = int(nu.get("pts") or 0)
            if p_pts > 0 and n_pts > 0 and p_pts != n_pts:
                points_changes.append({
                    "id": uid, "name": nu["name"], "faction": nu["faction"],
                    "from": p_pts, "to": n_pts, "delta": n_pts - p_pts,
                })
            pst = pu.get("stats") or {}
            nst = nu.get("stats") or {}
            diffs = []
            for k in ("M", "T", "Sv", "Inv", "W", "Ld", "OC"):
                ov, nv = pst.get(k), nst.get(k)
                if ov != nv and not (ov is None and nv is None):
                    fmt = lambda x: "—" if x is None else (f"{x}+" if k in ("Sv", "Inv") else str(x))
                    diffs.append(f"{k} {fmt(ov)}→{fmt(nv)}")
            if diffs:
                stat_changes.append({"id": uid, "name": nu["name"], "faction": nu["faction"], "changes": diffs})
            if pu.get("wSig") and nu.get("wSig") and pu["wSig"] != nu["wSig"]:
                wc_obj = {"id": uid, "name": nu["name"], "faction": nu["faction"]}
                if nu.get("weaponNotes"):
                    wc_obj["changes"] = nu["weaponNotes"][:4]
                weapon_changes.append(wc_obj)
        for uid, pu in prev_units.items():
            if uid not in new_units:
                removed_units.append({"id": uid, "name": pu["name"], "faction": pu["faction"]})

    added_dets = []
    added_strats = []
    updated_strats = []
    if prev_dets or prev_strats:
        for d in (codex_data.get("DETACHMENTS") or []):
            if d["id"] not in prev_dets:
                added_dets.append({"id": d["id"], "name": d["name"], "faction": d["faction"]})
            for s in (d.get("stratagems") or []):
                ps = prev_strats.get(s["id"])
                if not ps:
                    added_strats.append({"id": s["id"], "name": s["name"], "faction": d["faction"], "det": d["name"], "cp": s.get("cp", 1)})
                elif ps.get("cp") != s.get("cp") or ps.get("eff") != str(s.get("effect") or "")[:120]:
                    updated_strats.append({"id": s["id"], "name": s["name"], "faction": d["faction"], "det": d["name"], "cp": s.get("cp", 1)})

    added_enhs = []
    if prev_enhs:
        for e in (enh_compiled or []):
            if e["id"] not in prev_enhs:
                added_enhs.append({"id": e["id"], "name": e["name"], "faction": e["faction"], "pts": e.get("pts", 0)})

    gw_doc_updates = []
    if prev_gw and gw_docs:
        for d in gw_docs:
            pd = prev_gw.get(d["slug"])
            if not pd:
                gw_doc_updates.append({"title": d["title"], "prevDate": "New", "newDate": d["updated"], "url": d["url"]})
            elif pd.get("updated") != d.get("updated") or pd.get("file") != d.get("file"):
                gw_doc_updates.append({"title": d["title"], "prevDate": pd.get("updated") or "", "newDate": d["updated"], "url": d["url"]})

    mission_deck_update = None
    if prev_md_hash and new_md_hash and prev_md_hash != new_md_hash:
        mission_deck_update = {
            "name": (md_meta or {}).get("name") or "Chapter Approved 2026-27",
            "prevHash": prev_md_hash,
            "newHash": new_md_hash,
            "secondaryCards": (md_meta or {}).get("secondaryCards") or 18,
            "url": (md_meta or {}).get("sourceUrl") or "https://wahapedia.ru/wh40k11ed/the-rules/mission-deck-2026-27/",
        }

    points_changes.sort(key=lambda x: (-abs(x["delta"]), x["faction"], x["name"]))
    stat_changes.sort(key=lambda x: (x["faction"], x["name"]))
    weapon_changes.sort(key=lambda x: (x["faction"], x["name"]))

    parts = []
    if mission_deck_update:
        parts.append("Chapter Approved Mission Deck updated")
    if gw_doc_updates:
        parts.append(f"{len(gw_doc_updates)} GW PDF update{'s' if len(gw_doc_updates) != 1 else ''}")
    if points_changes:
        parts.append(f"{len(points_changes)} points change{'s' if len(points_changes) != 1 else ''}")
    if stat_changes:
        parts.append(f"{len(stat_changes)} statline errata{'s' if len(stat_changes) != 1 else ''}")
    if weapon_changes:
        parts.append(f"{len(weapon_changes)} weapon errata{'s' if len(weapon_changes) != 1 else ''}")
    if added_units:
        parts.append(f"+{len(added_units)} new unit{'s' if len(added_units) != 1 else ''}")
    if added_dets:
        parts.append(f"+{len(added_dets)} detachment{'s' if len(added_dets) != 1 else ''}")
    if added_strats or updated_strats:
        sc = len(added_strats) + len(updated_strats)
        parts.append(f"{sc} stratagem update{'s' if sc != 1 else ''}")
    if added_enhs:
        parts.append(f"+{len(added_enhs)} enhancement{'s' if len(added_enhs) != 1 else ''}")

    has_changes = bool(parts)
    summary = " · ".join(parts) if parts else "Verified full 11th Ed compendium & GW Downloads — zero drift"
    return {
        "date": last_updated,
        "wahapediaTimestamp": waha_ts,
        "syncedUtc": synced_utc,
        "hasChanges": has_changes,
        "summary": summary,
        "counts": {
            "points": len(points_changes),
            "stats": len(stat_changes),
            "weapons": len(weapon_changes),
            "addedUnits": len(added_units),
            "removedUnits": len(removed_units),
            "addedDetachments": len(added_dets),
            "stratagems": len(added_strats) + len(updated_strats),
            "enhancements": len(added_enhs),
            "gwDocs": len(gw_doc_updates),
            "missionDeck": 1 if mission_deck_update else 0,
        },
        "missionDeckUpdate": mission_deck_update,
        "gwDocUpdates": gw_doc_updates[:20],
        "pointsChanges": points_changes[:45],
        "statChanges": stat_changes[:45],
        "weaponChanges": weapon_changes[:50],
        "addedUnits": added_units[:30],
        "removedUnits": removed_units[:20],
        "addedDetachments": added_dets[:20],
        "updatedStratagems": (added_strats + updated_strats)[:30],
        "addedEnhancements": added_enhs[:25],
    }


def build_unit_errata_index(changelog):
    """Build O(1) unitId -> latest errata summary map from recent changelog entries so Arena & Battle Forge can show instant Errata badges & saved-army drift alerts."""
    by_uid = {}
    for entry in (changelog or [])[:3]:
        if not entry or not entry.get("hasChanges"):
            continue
        edate = entry.get("date") or ""
        ets = entry.get("wahapediaTimestamp") or edate
        for pc in (entry.get("pointsChanges") or []):
            uid = pc.get("id")
            if not uid:
                continue
            rec = by_uid.setdefault(uid, {"id": uid, "name": pc.get("name", ""), "faction": pc.get("faction", ""), "date": edate, "stamp": ets, "statChanges": [], "weaponChanges": []})
            if "ptsDelta" not in rec:
                rec["ptsFrom"] = pc.get("from")
                rec["ptsTo"] = pc.get("to")
                rec["ptsDelta"] = pc.get("delta")
        for sc in (entry.get("statChanges") or []):
            uid = sc.get("id")
            if not uid:
                continue
            rec = by_uid.setdefault(uid, {"id": uid, "name": sc.get("name", ""), "faction": sc.get("faction", ""), "date": edate, "stamp": ets, "statChanges": [], "weaponChanges": []})
            if not rec["statChanges"]:
                rec["statChanges"] = list(sc.get("changes") or [])[:6]
        for wc in (entry.get("weaponChanges") or []):
            uid = wc.get("id")
            if not uid:
                continue
            rec = by_uid.setdefault(uid, {"id": uid, "name": wc.get("name", ""), "faction": wc.get("faction", ""), "date": edate, "stamp": ets, "statChanges": [], "weaponChanges": []})
            if not rec["weaponChanges"]:
                rec["weaponChanges"] = list(wc.get("changes") or ["Weapon profile updated"])[:4]
    for uid, rec in by_uid.items():
        bits = []
        if rec.get("ptsDelta"):
            d = rec["ptsDelta"]
            bits.append(f"Pts {rec.get('ptsFrom')}→{rec.get('ptsTo')} ({'+' if d > 0 else ''}{d})")
        if rec.get("statChanges"):
            bits.append(", ".join(rec["statChanges"][:3]))
        if rec.get("weaponChanges"):
            bits.append(rec["weaponChanges"][0] if len(rec["weaponChanges"]) == 1 else f"{len(rec['weaponChanges'])} weapons updated")
        rec["summary"] = " · ".join(bits) if bits else "Errata updated"
    return by_uid


def write_live_errata_module(errata_payload):
    """Write UMD module data/errata-live-11th.js and live-patch W40K_RULES.RULES_VERSION in the browser."""
    js = (
        "/**\n"
        " * Warhammer 40,000 — Live 11th Edition Rules, Official GW Downloads & Auto-Sync Errata Feed\n"
        f" * Auto-compiled from Wahapedia 11th Ed ({errata_payload['WAHAPEDIA_TIMESTAMP']}) & Warhammer Community Official Downloads.\n"
        " * Loaded right after data/rules-11th.js to keep RULES_VERSION & Day-0 Core Rule overrides live.\n"
        " */\n"
        "(function (root, factory) {\n"
        "  const live = factory();\n"
        "  if (typeof module === 'object' && module.exports) {\n"
        "    module.exports = live;\n"
        "  } else {\n"
        "    root.W40K_LIVE_ERRATA = live;\n"
        "    if (root.W40K_RULES && root.W40K_RULES.RULES_VERSION) {\n"
        "      const rv = root.W40K_RULES.RULES_VERSION;\n"
        "      if (live.DATASLATE_LABEL) rv.dataslate = live.DATASLATE_LABEL;\n"
        "      if (live.WAHAPEDIA_DATE) rv.updated = live.WAHAPEDIA_DATE;\n"
        "      if (live.WAHAPEDIA_TIMESTAMP) rv.wahapediaTimestamp = live.WAHAPEDIA_TIMESTAMP;\n"
        "      if (live.MFM_VERSION) rv.mfmVersion = live.MFM_VERSION;\n"
        "      if (live.LATEST_GW_DATE) rv.latestGwDate = live.LATEST_GW_DATE;\n"
        "      if (live.GW_DOWNLOADS_HASH) rv.gwDownloadsHash = live.GW_DOWNLOADS_HASH;\n"
        "      rv.officialDocsCount = Array.isArray(live.OFFICIAL_DOWNLOADS) ? live.OFFICIAL_DOWNLOADS.length : 0;\n"
        "    }\n"
        "  }\n"
        "}(typeof self !== 'undefined' ? self : this, function () {\n"
        "  return " + json.dumps(errata_payload, separators=(",", ":"), ensure_ascii=False) + ";\n"
        "}));\n"
    )
    with open(OUT_ERRATA_JS, "w", encoding="utf-8", newline="\n") as f:
        f.write(js)


def write_gw_faction_faqs_module(gw_live, synced_utc):
    """Write offline-cached UMD module data/gw-faction-faqs-11th.js containing Official GW Per-Faction Errata & FAQs."""
    by_fac = (gw_live or {}).get("factionFaqs") or {}
    if not by_fac and os.path.exists(OUT_GW_FAQS_JS):
        return  # Keep existing offline cache if GW portal was unreachable during a run
    payload = {
        "VERSION": (gw_live or {}).get("version") or "v1.7",
        "DATE": (gw_live or {}).get("date") or "",
        "SYNCED_UTC": synced_utc,
        "TOTAL_ERRATA": sum(sum(1 for e in lst if e.get("kind") == "errata") for lst in by_fac.values()),
        "TOTAL_FAQS": sum(sum(1 for e in lst if e.get("kind") == "faq") for lst in by_fac.values()),
        "BY_FACTION": by_fac,
    }
    js = (
        "/**\n"
        " * Warhammer 40,000 — Offline Official GW 11th Edition Per-Faction Rules Updates & FAQs\n"
        f" * Auto-synced directly from https://40k-rules.warhammer-community.com/ ({payload['VERSION']} · {payload['DATE']}).\n"
        " */\n"
        "(function (root, factory) {\n"
        "  const mod = factory();\n"
        "  if (typeof module === 'object' && module.exports) {\n"
        "    module.exports = mod;\n"
        "  } else {\n"
        "    root.W40K_GW_FAQS = mod;\n"
        "  }\n"
        "}(typeof self !== 'undefined' ? self : this, function () {\n"
        "  return " + json.dumps(payload, separators=(",", ":"), ensure_ascii=False) + ";\n"
        "}));\n"
    )
    with open(OUT_GW_FAQS_JS, "w", encoding="utf-8", newline="\n") as f:
        f.write(js)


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
    """Update sw.js CACHE_NAME whenever Wahapedia data updates while preserving app version token (v4xx+)."""
    if not os.path.exists(SW_JS_PATH):
        return
    with open(SW_JS_PATH, encoding="utf-8") as f:
        text = f.read()
    m = re.search(r"const\s+CACHE_NAME\s*=\s*['\"]([^'\"]+)['\"]\s*;", text)
    ver_m = re.search(r"(v\d{3,})", m.group(1)) if m else None
    ver_tok = ver_m.group(1) if ver_m else "v423"
    new_name = f"w40k-arena-hd2d-{ver_tok}-{date_slug}"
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

# Non-suppressing mirrors: keep the Wahapedia roster datasheet intact AND mirror live pts/stats/weapons onto our generic quick-duel flagship!
FLAGSHIP_SYNC_MIRRORS = {
    ("t'au empire", "crisissunforgebattlesuits"): "tau-crisis-suits",
}


def norm_weapon_match_key(name):
    s = strip_html(name or "").lower()
    s = re.sub(r"\s*\([^)]*\)", "", s)
    s = s.replace("—", " ").replace("–", " ").replace("-", " ")
    return re.sub(r"[^a-z0-9]+", "", s)


def find_unmatched_flagship_weapons(flagship_weapons, source_rows):
    """Report source profiles that have no named match in the curated sheet."""
    known = {(w.get("phase"), norm_weapon_match_key(w.get("name"))) for w in flagship_weapons}
    missing = set()
    for row in source_rows:
        name = strip_html(row.get("name") or "").strip()
        phase = "fighting" if strip_html(row.get("range") or "").lower() == "melee" else "shooting"
        if name and (phase, norm_weapon_match_key(name)) not in known:
            missing.add(name)
    return sorted(missing)


def build_flagship_weapon_patches(flagship_weapons, waha_wargear_rows):
    """Match flagship hand-crafted weapons to live Wahapedia Datasheets_wargear.csv rows and emit compact stat/ability patches."""
    if not flagship_weapons or not waha_wargear_rows:
        return [], []
    waha_by_key = {}
    for wr in waha_wargear_rows:
        wn = strip_html(wr.get("name") or "")
        if not wn:
            continue
        rng_raw = strip_html(wr.get("range") or "")
        w_phase = "fighting" if rng_raw.lower() == "melee" else "shooting"
        k_exact = (w_phase, re.sub(r"[^a-z0-9]+", "", wn.lower()))
        k_loose = (w_phase, norm_weapon_match_key(wn))
        if k_exact not in waha_by_key:
            waha_by_key[k_exact] = wr
        if k_loose not in waha_by_key:
            waha_by_key[k_loose] = wr

    patches = []
    change_notes = []
    for fw in flagship_weapons:
        f_phase = fw.get("phase") or "shooting"
        fn = fw.get("name") or ""
        wr = waha_by_key.get((f_phase, re.sub(r"[^a-z0-9]+", "", fn.lower()))) or waha_by_key.get((f_phase, norm_weapon_match_key(fn)))
        if not wr:
            continue
        rng_raw = strip_html(wr.get("range") or "")
        w_range = "Melee" if f_phase == "fighting" else (rng_raw if rng_raw.endswith('"') else (f'{rng_raw}"' if re.search(r"\d", rng_raw) else fw.get("range", '24"')))
        w_a = strip_html(wr.get("A") or "").upper() or str(fw.get("A", "1"))
        sk_raw = strip_html(wr.get("BS_WS") or "")
        abs_parsed = parse_wargear_abilities(wr.get("description") or "")
        is_torrent = any(a.get("id") == "TORRENT" for a in abs_parsed)
        w_skill = None if (is_torrent or sk_raw.upper() in ("N/A", "-", "")) else max(2, min(6, parse_int(sk_raw, fw.get("skill") or 4)))
        s_raw = strip_html(wr.get("S") or "")
        w_s = max(1, parse_int(s_raw, fw.get("S") or 4)) if re.search(r"\d", s_raw) else (fw.get("S") or 4)
        ap_raw = strip_html(wr.get("AP") or "")
        w_ap = min(0, parse_int(ap_raw, fw.get("AP") or 0)) if re.search(r"\d", ap_raw) else 0
        w_d = strip_html(wr.get("D") or "").upper() or str(fw.get("D", "1"))

        diffs = []
        if str(fw.get("A", "")).upper() != w_a:
            diffs.append(f"A {fw.get('A')}→{w_a}")
        if fw.get("skill") != w_skill and not (fw.get("skill") is None and w_skill is None):
            f_sk = "Auto" if fw.get("skill") is None else f"{fw.get('skill')}+"
            n_sk = "Auto" if w_skill is None else f"{w_skill}+"
            diffs.append(f"{'WS' if f_phase == 'fighting' else 'BS'} {f_sk}→{n_sk}")
        if int(fw.get("S") or 0) != w_s:
            diffs.append(f"S {fw.get('S')}→{w_s}")
        if int(fw.get("AP") or 0) != w_ap:
            diffs.append(f"AP {fw.get('AP')}→{w_ap}")
        if str(fw.get("D", "")).upper() != w_d:
            diffs.append(f"D {fw.get('D')}→{w_d}")
        if f_phase == "shooting" and (fw.get("range") or "") != w_range:
            diffs.append(f"Rng {fw.get('range')}→{w_range}")

        old_ab_sig = json.dumps(sorted(fw.get("abilities") or [], key=lambda x: (x.get("id", ""), str(x.get("value", "")))), sort_keys=True)
        new_ab_sig = json.dumps(sorted(abs_parsed, key=lambda x: (x.get("id", ""), str(x.get("value", "")))), sort_keys=True)
        ab_changed = old_ab_sig != new_ab_sig

        if diffs or ab_changed:
            patch = {
                "id": fw["id"],
                "range": w_range,
                "A": w_a,
                "skill": w_skill,
                "S": w_s,
                "AP": w_ap,
                "D": w_d,
                "abilities": abs_parsed,
            }
            patches.append(patch)
            if diffs:
                change_notes.append(f"{fn}: {', '.join(diffs)}")
            elif ab_changed:
                change_notes.append(f"{fn}: weapon abilities updated")
    return patches, change_notes


def load_existing_flagship_units():
    """Query Node.js to get our 58 hand-verified flagship units so we never duplicate them, while still syncing their live MFM points, statline & weapon erratas."""
    cmd = [
        "node", "-e",
        "const d = require('./data/datasheets-11th.js').OFFICIAL_DATASHEETS;"
        "console.log(JSON.stringify(d.map(u => ({ id: u.id, faction: u.faction, name: u.name, pts: u.pts || 0, models: u.models || 1, stats: u.stats || {}, weapons: (u.weapons || []).map(w => ({ id: w.id, name: w.name, phase: w.phase, range: w.range, A: w.A, skill: w.skill, S: w.S, AP: w.AP, D: w.D, abilities: w.abilities || [] })), wSig: (u.weapons || []).map(w => [w.name, w.A, w.skill === null ? '' : w.skill, w.S, w.AP, w.D].join('|')).sort().join(';') }))));"
    ]
    out = subprocess.check_output(cmd, cwd=PROJECT_DIR, text=True)
    items = json.loads(out)
    by_fn = {}
    by_id = set()
    by_models = {}
    by_base = {}
    for it in items:
        by_id.add(it["id"])
        by_models[it["id"]] = int(it.get("models") or 1)
        by_base[it["id"]] = it
        by_fn[(norm_faction(it["faction"]).lower(), re.sub(r"[^a-z0-9]+", "", it["name"].lower()))] = it["id"]
    for alias_key, fid in FLAGSHIP_WAHA_ALIASES.items():
        if fid in by_id:
            by_fn[alias_key] = fid
    return by_id, by_fn, by_models, by_base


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
        if any(x in n for x in ("baneblade", "shadowsword", "stormlord", "banehammer", "banesword", "doomhammer", "hellhammer", "stormsword")):
            return 125
        if "monolith" in n or "obelisk" in n or "tesseract" in n:
            return 165
        if "stompa" in n or "gorkanaut" in n or "morkanaut" in n:
            return 185
        return 175

    # Primarchs, Greater Daemons & 2026 Defiler
    if "defiler" in n or "soul grinder" in n:
        return 150
    if "triumph of saint katherine" in n:
        return 82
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


# Exact unit-name overrides for bespoke HD-2D Sheets 65-68 & accurate chassis remaps (v4.8.0)
EXACT_MODEL_KEY_OVERRIDES = {
    ("Astra Militarum", "ogryn squad"): "am-ogryn-squad",
    ("Astra Militarum", "ogryn bodyguard"): "am-ogryn-bodyguard",
    ("Astra Militarum", "nork deddog"): "am-nork-deddog",
    ("Astra Militarum", "bullgryn squad"): "am-ogryn",
    ("Astra Militarum", "ratlings"): "am-ratlings",
    ("Astra Militarum", "primaris psyker"): "am-primaris-psyker",
    ("Astra Militarum", "basilisk"): "am-basilisk",
    ("Astra Militarum", "death riders"): "am-death-riders",
    ("Astra Militarum", "lord marshal dreir"): "am-lord-marshal-dreir",
    ("Astra Militarum", "tempestus aquilons"): "am-tempestus-aquilons",
    ("Orks", "stormboyz"): "ork-stormboyz",
    ("Orks", "kommandos"): "ork-kommandos",
    ("Orks", "beast snagga boyz"): "ork-beast-snagga-boyz",
    ("Orks", "breaka boyz"): "ork-breaka-boyz",
    ("Orks", "runtherd"): "ork-runtherd",
    ("Orks", "deffkilla wartrike"): "ork-deffkilla-wartrike",
    ("Orks", "rukkatrukk squigbuggies"): "ork-squigbuggy",
    ("Orks", "mek gunz"): "ork-mek-gunz",
    ("Orks", "big'ed bossbunka"): "ork-bossbunka",
    ("Tyranids", "gargoyles"): "tyr-gargoyles",
    ("Tyranids", "ripper swarms"): "tyr-ripper-swarms",
    ("Tyranids", "barbgaunts"): "tyr-barbgaunts",
    ("Tyranids", "neurogaunts"): "tyr-neurogaunts",
    ("Tyranids", "the swarmlord"): "tyr-swarmlord",
    ("Tyranids", "winged hive tyrant"): "tyr-winged-hive-tyrant",
    ("Tyranids", "old one eye"): "tyr-old-one-eye",
    ("Tyranids", "neurotyrant"): "tyr-neurotyrant",
    ("Tyranids", "pyrovores"): "tyr-pyrovore",
    ("Space Marines", "infernus squad"): "sm-infernus-squad",
    ("Space Marines", "desolation squad"): "sm-desolation-squad",
    ("Space Marines", "sternguard veteran squad"): "sm-sternguard",
    ("Space Marines", "firestrike servo-turrets"): "sm-firestrike-turret",
    ("Chaos Space Marines", "noctilith crown"): "csm-noctilith-crown",
    ("Death Guard", "miasmic malignifier"): "dg-miasmic-malignifier",
    ("Death Guard", "chaos rhino"): "chaos-tank",
    ("Emperor's Children", "chaos terminators"): "csm-terminator",
    ("Black Templars", "gladiator lancer"): "gladiator-tank",
    ("Black Templars", "gladiator valiant"): "sm-gladiator-valiant",
    ("Black Templars", "impulsor"): "sm-impulsor",
    ("Black Templars", "repulsor"): "sm-repulsor",
    ("Black Templars", "repulsor executioner"): "sm-repulsor-exec",
    ("Necrons", "canoptek scarab swarms"): "nec-scarab-swarms",
    ("Necrons", "canoptek spyders"): "nec-canoptek-spyder",
    ("T'au Empire", "breacher team"): "tau-breacher-team",

    # v5.0.0 Zero-Duplicate Complete Roster Overhaul (305 exact overrides across all 27 armies)
    ("Black Templars", "emperor's champion"): "bt-emperors-champion",
    ("Black Templars", "sword brethren squad"): "bt-sword-brethren",
    ("Blood Angels", "death company captain"): "ba-dc-captain",
    ("Blood Angels", "death company captain with jump pack"): "ba-dc-captain-jump",
    ("Dark Angels", "deathwing terminator squad"): "da-dw-terminators",
    ("Dark Angels", "nephilim jetfighter"): "da-nephilim",
    ("Dark Angels", "ravenwing command squad"): "da-rw-command",
    ("Deathwatch", "watch captain artemis"): "dw-watch-artemis",
    ("Deathwatch", "fortis kill team"): "dw-fortis-kt",
    ("Deathwatch", "decimus kill team"): "dw-decimus-kt",
    ("Space Wolves", "grey hunters"): "sw-grey-hunters",
    ("Space Wolves", "wulfen"): "sw-wulfen",
    ("Space Wolves", "wulfen with storm shields"): "sw-wulfen-shields",
    ("Space Wolves", "venerable dreadnought"): "sw-venerable-dread",
    ("Space Wolves", "wolf guard headtakers"): "sw-wg-headtakers",
    ("Adeptus Titanicus", "warbringer nemesis titan"): "titan-warbringer",
    ("World Eaters", "lord on juggernaut"): "we-lord-juggernaut",
    ("World Eaters", "daemon prince of khorne with wings"): "we-dp-wings",
    ("World Eaters", "exalted eightbound"): "we-exalted-eightbound",
    ("World Eaters", "slaughterbound"): "we-slaughterbound",
    ("World Eaters", "goremongers"): "we-goremongers",
    ("Death Guard", "icon bearer"): "dg-icon-bearer",
    ("Death Guard", "tallyman"): "dg-tallyman",
    ("Death Guard", "lord of contagion"): "dg-lord-contagion",
    ("Death Guard", "lord of virulence"): "dg-lord-virulence",
    ("Death Guard", "daemon prince of nurgle with wings"): "dg-dp-wings",
    ("Death Guard", "foetid bloat-drone with heavy blight launcher"): "dg-bloat-drone-hbl",
    ("Death Guard", "noxious blightbringer"): "dg-noxious-blightbringer",
    ("Emperor's Children", "daemon prince of slaanesh with wings"): "ec-dp-wings",
    ("Emperor's Children", "infractors"): "ec-infractors",
    ("Emperor's Children", "lord exultant"): "ec-lord-exultant",
    ("Emperor's Children", "sorcerer"): "ec-sorcerer",
    ("Emperor's Children", "lord kakophonist"): "ec-lord-kakophonist",
    ("Emperor's Children", "tormentors"): "ec-tormentors",
    ("Thousand Sons", "scarab occult terminators"): "ts-scarab-occult",
    ("Thousand Sons", "daemon prince of tzeentch with wings"): "ts-dp-wings",
    ("Thousand Sons", "exalted sorcerer on disc of tzeentch"): "ts-exalted-disc",
    ("Thousand Sons", "infernal master"): "ts-infernal-master",
    ("Thousand Sons", "sorcerer"): "ts-sorcerer-foot",
    ("Thousand Sons", "sorcerer in terminator armour"): "ts-sorcerer-term",
    ("Thousand Sons", "tzaangors"): "ts-tzaangors",
    ("Thousand Sons", "tzaangor enlightened with fatecaster greatbows"): "ts-tzaangor-bows",
    ("Thousand Sons", "tzaangor shaman"): "ts-tzaangor-shaman",
    ("Grey Knights", "brother-captain"): "gk-brother-captain",
    ("Grey Knights", "brotherhood chaplain"): "gk-chaplain",
    ("Grey Knights", "paladin squad"): "gk-paladin",
    ("Grey Knights", "grand master in nemesis dreadknight"): "gk-gm-dreadknight",
    ("Grey Knights", "brotherhood champion"): "gk-champion",
    ("Grey Knights", "brotherhood techmarine"): "gk-techmarine",
    ("Grey Knights", "interceptor squad"): "gk-interceptor",
    ("Grey Knights", "purgation squad"): "gk-purgation",
    ("Grey Knights", "purifier squad"): "gk-purifier",
    ("Grey Knights", "grand master"): "gk-grand-master",
    ("Leagues of Votann", "cthonian earthshakers"): "lov-earthshakers",
    ("Leagues of Votann", "arkanyst evaluator"): "lov-arkanyst",
    ("Leagues of Votann", "berehk stornbröw"): "lov-berehk",
    ("Leagues of Votann", "memnyr strategist"): "lov-memnyr",
    ("Leagues of Votann", "hernkyn yaegirs"): "lov-yaegirs",
    ("Leagues of Votann", "kapricus carrier"): "lov-kapricus-carrier",
    ("Leagues of Votann", "kapricus defenders"): "lov-kapricus-defenders",
    ("Leagues of Votann", "ironkin steeljacks with melee weapons"): "lov-steeljack-melee",
    ("Imperial Agents", "aquila kill team"): "ia-aquila-kt",
    ("Imperial Agents", "inquisitor kroyle"): "ia-kroyle",
    ("Imperial Agents", "navigator"): "ia-navigator",
    ("Imperial Agents", "sanctifiers"): "ia-sanctifiers",
    ("Imperial Agents", "subductor squad"): "ia-subductor",
    ("Imperial Agents", "vigilant squad"): "ia-vigilant",
    ("Imperial Agents", "rogue trader entourage"): "ia-rogue-trader",
    ("Imperial Agents", "voidsmen-at-arms"): "ia-voidsmen",
    ("Imperial Agents", "watch captain artemis"): "dw-watch-artemis",
    ("Drukhari", "lady malys"): "dru-lady-malys",
    ("Drukhari", "wracks"): "dru-wracks",
    ("Drukhari", "archon"): "dru-archon",
    ("Drukhari", "hand of the archon"): "dru-hand-archon",
    ("Drukhari", "cronos"): "dru-cronos",
    ("Drukhari", "hellions"): "dru-hellions",
    ("Drukhari", "ravager"): "dru-ravager",
    ("Drukhari", "voidraven bomber"): "dru-voidraven",
    ("Drukhari", "scourges with shardcarbines"): "dru-scourges-carbine",
    ("Drukhari", "succubus"): "dru-succubus",
    ("Chaos Space Marines", "red corsairs raiders"): "csm-rc-raiders",
    ("Chaos Space Marines", "red corsairs reave-captain"): "csm-rc-reave-cap",
    ("Chaos Space Marines", "masters of the maelstrom"): "csm-maelstrom-masters",
    ("Chaos Space Marines", "huron blackheart"): "csm-huron",
    ("Chaos Space Marines", "sorcerer in terminator armour"): "csm-sorcerer-term",
    ("Chaos Space Marines", "chaos lord with jump pack"): "csm-lord-jump",
    ("Chaos Space Marines", "warp talons"): "csm-warp-talons",
    ("Chaos Space Marines", "kravek morne"): "csm-kravek-morne",
    ("Chaos Space Marines", "sorcerer"): "csm-sorcerer",
    ("Chaos Space Marines", "mutilators"): "csm-mutilators",
    ("Chaos Space Marines", "traitor enforcer"): "csm-traitor-enforcer",
    ("Adepta Sororitas", "celestian insidiants"): "as-celestian-insidiants",
    ("Adepta Sororitas", "dominion squad"): "as-dominion",
    ("Adepta Sororitas", "sisters novitiate squad"): "as-novitiates",
    ("Adepta Sororitas", "intranzia fraye"): "as-intranzia",
    ("Adepta Sororitas", "canoness with jump pack"): "as-canoness-jump",
    ("Adepta Sororitas", "zephyrim squad"): "as-zephyrim",
    ("Adepta Sororitas", "sororitas rhino"): "as-rhino",
    ("Adepta Sororitas", "dialogus"): "as-dialogus",
    ("Adepta Sororitas", "dogmata"): "as-dogmata",
    ("Adepta Sororitas", "imagifier"): "as-imagifier",
    ("Adepta Sororitas", "sanctifiers"): "ia-sanctifiers",
    ("Adepta Sororitas", "mortifiers"): "as-mortifiers",
    ("T'au Empire", "crisis starscythe battlesuits"): "tau-crisis-starscythe",
    ("T'au Empire", "the twin lance"): "tau-twin-lance",
    ("T'au Empire", "ax-1-0 tiger shark"): "tau-ax10-tigershark",
    ("T'au Empire", "sun shark bomber"): "tau-sun-shark",
    ("T'au Empire", "tiger shark"): "tau-tigershark",
    ("T'au Empire", "tidewall droneport"): "tau-tidewall-droneport",
    ("T'au Empire", "tidewall gunrig"): "tau-tidewall-gunrig",
    ("T'au Empire", "firesight team"): "tau-firesight-team",
    ("T'au Empire", "pathfinder team"): "tau-pathfinders",
    ("T'au Empire", "kroot farstalkers"): "tau-kroot-farstalkers",
    ("T'au Empire", "kroot trail shaper"): "tau-kroot-trail-shaper",
    ("T'au Empire", "kroot war shaper"): "tau-kroot-war-shaper",
    ("T'au Empire", "krootox riders"): "tau-krootox-riders",
    ("Genestealer Cults", "abominant"): "gsc-abominant",
    ("Genestealer Cults", "benefictus"): "gsc-benefictus",
    ("Genestealer Cults", "clamavus"): "gsc-clamavus",
    ("Genestealer Cults", "acolyte hybrids with hand flamers"): "gsc-acolyte-flamers",
    ("Genestealer Cults", "locus"): "gsc-locus",
    ("Genestealer Cults", "acolyte iconward"): "gsc-acolyte-iconward",
    ("Genestealer Cults", "jackal alphus"): "gsc-jackal-alphus",
    ("Genestealer Cults", "goliath truck"): "gsc-goliath-truck",
    ("Genestealer Cults", "primus"): "gsc-primus",
    ("Genestealer Cults", "nexos"): "gsc-nexos",
    ("Genestealer Cults", "reductus saboteur"): "gsc-reductus-saboteur",
    ("Genestealer Cults", "sanctus"): "gsc-sanctus",
    ("Genestealer Cults", "purestrain genestealers"): "gsc-purestrains",
    ("Tyranids", "the red terror"): "tyr-red-terror",
    ("Tyranids", "sporocyst"): "tyr-sporocyst",
    ("Tyranids", "toxicrene"): "tyr-toxicrene",
    ("Tyranids", "tyrannocyte"): "tyr-tyrannocyte",
    ("Tyranids", "tervigon"): "tyr-tervigon",
    ("Tyranids", "hive guard"): "tyr-hive-guard",
    ("Tyranids", "tyrant guard"): "tyr-tyrant-guard",
    ("Tyranids", "hyperadapted raveners"): "tyr-hyperadapted-raveners",
    ("Tyranids", "neurolictor"): "tyr-neurolictor",
    ("Tyranids", "parasite of mortrex"): "tyr-parasite-mortrex",
    ("Tyranids", "von ryan's leapers"): "tyr-von-ryans",
    ("Tyranids", "tyranid prime with lash whip"): "tyr-prime-foot",
    ("Tyranids", "tyranid warriors with ranged bio-weapons"): "tyr-warriors-ranged",
    ("Tyranids", "venomthropes"): "tyr-venomthropes",
    ("Chaos Daemons", "skullmaster"): "daemon-skullmaster",
    ("Chaos Daemons", "bloodmaster"): "daemon-bloodmaster",
    ("Chaos Daemons", "skulltaker"): "daemon-skulltaker",
    ("Chaos Daemons", "fateskimmer"): "daemon-fateskimmer",
    ("Chaos Daemons", "changecaster"): "daemon-changecaster",
    ("Chaos Daemons", "fluxmaster"): "daemon-fluxmaster",
    ("Chaos Daemons", "the blue scribes"): "daemon-blue-scribes",
    ("Chaos Daemons", "hellflayers"): "daemon-hellflayers",
    ("Chaos Daemons", "tormentbringer"): "daemon-tormentbringer",
    ("Chaos Daemons", "tranceweaver"): "daemon-tranceweaver",
    ("Chaos Daemons", "exalted flamer"): "daemon-exalted-flamer",
    ("Chaos Daemons", "karanak"): "daemon-karanak",
    ("Chaos Daemons", "poxbringer"): "daemon-poxbringer",
    ("Chaos Daemons", "sloppity bilepiper"): "daemon-sloppity-bilepiper",
    ("Chaos Daemons", "spoilpox scrivener"): "daemon-spoilpox-scrivener",
    ("Chaos Daemons", "rendmaster on blood throne"): "daemon-rendmaster",
    ("Adeptus Custodes", "sentinel guard sodality"): "custodes-sentinel-guard",
    ("Adeptus Custodes", "aquilon terminators with solarite power gauntlets"): "custodes-aquilon-gauntlet",
    ("Adeptus Custodes", "aquilon terminators with solarite power talons"): "custodes-aquilon-talons",
    ("Adeptus Custodes", "custodian wardens"): "custodes-wardens",
    ("Adeptus Custodes", "ares gunship"): "custodes-ares-gunship",
    ("Adeptus Custodes", "caladius annihilator grav-tank"): "custodes-caladius-annihilator",
    ("Adeptus Custodes", "coronus grav-carrier"): "custodes-coronus",
    ("Adeptus Custodes", "pallas grav-attack"): "custodes-pallas",
    ("Adeptus Custodes", "gyrfalcon jetbike sodality"): "custodes-gyrfalcon",
    ("Adeptus Custodes", "shield-captain on dawneagle jetbike"): "custodes-sc-jetbike",
    ("Adeptus Custodes", "knight-centura"): "custodes-knight-centura",
    ("Adeptus Custodes", "vigilator squad"): "custodes-vigilators",
    ("Adeptus Custodes", "witchseeker squad"): "custodes-witchseekers",
    ("Adeptus Custodes", "shield-captain"): "custodes-shield-captain",
    ("Adeptus Custodes", "shield-captain in allarus terminator armour"): "custodes-sc-allarus",
    ("Adeptus Custodes", "venatari with verutum lances"): "custodes-venatari-lances",
    ("Adeptus Mechanicus", "hastarii exterminators"): "admech-hastarii-exterm",
    ("Adeptus Mechanicus", "hastarii fusiliers"): "admech-hastarii-fusil",
    ("Adeptus Mechanicus", "skitarii vanguard"): "admech-vanguard",
    ("Adeptus Mechanicus", "thulia ghuld"): "admech-thulia-ghuld",
    ("Adeptus Mechanicus", "kataphron destroyers"): "admech-kataphron-dest",
    ("Adeptus Mechanicus", "archaeopter fusilave"): "admech-archaeopter-fusilave",
    ("Adeptus Mechanicus", "archaeopter transvector"): "admech-archaeopter-transvector",
    ("Adeptus Mechanicus", "fulgurite electro-priests"): "admech-fulgurite",
    ("Adeptus Mechanicus", "cybernetica datasmith"): "admech-datasmith",
    ("Adeptus Mechanicus", "technoarcheologist"): "admech-technoarcheologist",
    ("Adeptus Mechanicus", "sydonian dragoons with radium jezzails"): "admech-dragoon-jezzail",
    ("Adeptus Mechanicus", "sydonian dragoons with taser lances"): "admech-dragoon-lance",
    ("Adeptus Mechanicus", "skorpius disintegrator"): "admech-skorpius-disint",
    ("Adeptus Mechanicus", "skorpius dunerider"): "admech-skorpius-dunerider",
    ("Adeptus Mechanicus", "pteraxii skystalkers"): "admech-pteraxii-sky",
    ("Adeptus Mechanicus", "pteraxii sterylizors"): "admech-pteraxii-steryl",
    ("Adeptus Mechanicus", "sicarian infiltrators"): "admech-sicarian-infilt",
    ("Adeptus Mechanicus", "serberys sulphurhounds"): "admech-sulphurhounds",
    ("Astra Militarum", "cadian heavy weapons squad"): "am-cadian-hwt",
    ("Astra Militarum", "cadian recon squad"): "am-cadian-recon",
    ("Astra Militarum", "rogal dorn commander"): "am-rogal-dorn-cmd",
    ("Astra Militarum", "scout sentinels"): "am-scout-sentinel",
    ("Astra Militarum", "field ordnance battery"): "am-fob",
    ("Astra Militarum", "avenger strike fighter"): "am-avenger",
    ("Astra Militarum", "cadian castellan"): "am-castellan",
    ("Astra Militarum", "commissar graves on foot"): "am-commissar-graves-foot",
    ("Astra Militarum", "catachan command squad"): "am-catachan-cmd",
    ("Astra Militarum", "krieg command squad"): "am-krieg-cmd",
    ("Astra Militarum", "catachan heavy weapons squad"): "am-catachan-hwt",
    ("Astra Militarum", "centaur rsv"): "am-centaur",
    ("Astra Militarum", "hippogriff afv"): "am-hippogriff",
    ("Astra Militarum", "commissar graves"): "am-commissar-graves-tank",
    ("Astra Militarum", "krieg combat engineers"): "am-krieg-engineers",
    ("Astra Militarum", "krieg heavy weapons squad"): "am-krieg-hwt",
    ("Astra Militarum", "militarum tempestus command squad"): "am-tempestus-cmd",
    ("Astra Militarum", "taurox prime"): "am-taurox-prime",
    ("Orks", "bannernob"): "ork-bannernob",
    ("Orks", "nazdreg"): "ork-nazdreg",
    ("Orks", "big mek in mega armour"): "ork-big-mek-mega",
    ("Orks", "warboss in mega armour"): "ork-warboss-mega",
    ("Orks", "mek"): "ork-mek",
    ("Orks", "big mek dakkarig"): "ork-dakkarig",
    ("Orks", "bigboss"): "ork-bigboss",
    ("Orks", "zodgrod wortsnagga"): "ork-zodgrod",
    ("Orks", "gunwagon"): "ork-gunwagon",
    ("Orks", "warbuggies"): "ork-warbuggy",
    ("Orks", "beastboss on squigosaur"): "ork-beastboss-squig",
    ("Orks", "big mek"): "ork-big-mek",
    ("Orks", "blitza-bommer"): "ork-blitza-bommer",
    ("Orks", "burna-bommer"): "ork-burna-bommer",
    ("Orks", "wazbom blastajet"): "ork-wazbom-blastajet",
    ("Orks", "da red gobbo's squigmobile"): "ork-red-gobbo-squigmobile",
    ("Orks", "wartrakks"): "ork-wartrakk",
    ("Orks", "wazdakka gutsmek"): "ork-wazdakka",
    ("Orks", "painboss"): "ork-painboss",
    ("Necrons", "canoptek macrocytes"): "nec-macrocytes",
    ("Necrons", "canoptek tomb crawlers"): "nec-tomb-crawlers",
    ("Necrons", "nekrosor ammentar"): "nec-nekrosor-ammentar",
    ("Necrons", "flayed ones"): "nec-flayed-ones",
    ("Necrons", "skorpekh lord"): "nec-skorpekh-lord",
    ("Necrons", "annihilation barge"): "nec-annihilation-barge",
    ("Necrons", "canoptek reanimator"): "nec-reanimator",
    ("Necrons", "triarch stalker"): "nec-triarch-stalker",
    ("Necrons", "ophydian destroyers"): "nec-ophydian",
    ("Necrons", "convergence of dominion"): "nec-convergence",
    ("Necrons", "obelisk"): "nec-obelisk",
    ("Necrons", "tesseract vault"): "nec-tesseract-vault",
    ("Necrons", "night scythe"): "nec-night-scythe",
    ("Necrons", "geomancer"): "nec-geomancer",
    ("Necrons", "psychomancer"): "nec-psychomancer",
    ("Necrons", "lokhust destroyers"): "nec-lokhust-dest",
    ("Necrons", "lokhust lord"): "nec-lokhust-lord",
    ("Necrons", "tomb blades"): "nec-tomb-blades",
    ("Necrons", "lychguard"): "nec-lychguard",
    ("Necrons", "overlord with translocation shroud"): "nec-overlord-shroud",
    ("Necrons", "royal warden"): "nec-royal-warden",
    ("Necrons", "triarch praetorians"): "nec-praetorians",
    ("Space Marines", "company heroes"): "sm-company-heroes",
    ("Space Marines", "damned legionnaires"): "sm-damned-legion",
    ("Space Marines", "wardens of ultramar"): "sm-wardens-ultramar",
    ("Space Marines", "eradicator squad with heavy bolters"): "sm-eradicator-hb",
    ("Space Marines", "invictor tactical warsuit"): "sm-invictor",
    ("Space Marines", "aethon shaan"): "sm-aethon-shaan",
    ("Space Marines", "heavy intercessor squad"): "sm-heavy-intercessor",
    ("Space Marines", "bladeguard ancient"): "sm-bladeguard-ancient",
    ("Space Marines", "caanok var"): "sm-caanok-var",
    ("Space Marines", "apothecary biologis"): "sm-apothecary-biologis",
    ("Space Marines", "vanguard veteran squad with jump packs"): "sm-vanguard-vets",
    ("Space Marines", "cato sicarius"): "sm-cato-sicarius",
    ("Space Marines", "captain on bike"): "sm-captain-bike",
    ("Space Marines", "chaplain with jump pack"): "sm-chaplain-jump",
    ("Space Marines", "judiciar"): "sm-judiciar",
    ("Space Marines", "incursor squad"): "sm-incursors",
    ("Space Marines", "infiltrator squad"): "sm-infiltrators",
    ("Space Marines", "iron father feirros"): "sm-feirros",
    ("Space Marines", "librarian in phobos armour"): "sm-librarian-phobos",
    ("Space Marines", "librarian in terminator armour"): "sm-librarian-term",
    ("Space Marines", "lieutenant in phobos armour"): "sm-lieutenant-phobos",
    ("Space Marines", "lieutenant with combi-weapon"): "sm-lieutenant-combi",
    ("Space Marines", "suboden khan"): "sm-suboden-khan",
    ("Aeldari", "war walkers"): "ael-war-walker",
    ("Aeldari", "wraithblades"): "ael-wraithblades",
    ("Aeldari", "kharseth"): "ael-kharseth",
    ("Aeldari", "prince yriel"): "ael-prince-yriel",
    ("Aeldari", "storm guardians"): "ael-storm-guardians",
    ("Aeldari", "the visarch"): "ael-visarch",
    ("Aeldari", "asurmen"): "ael-asurmen",
    ("Aeldari", "autarch wayleaper"): "ael-autarch-wayleaper",
    ("Aeldari", "corsair skyreavers"): "ael-skyreavers",
    ("Aeldari", "clanblade"): "ael-clanblade",
    ("Aeldari", "dragon knights"): "ael-dragon-knights",
    ("Aeldari", "leystalker"): "ael-leystalker",
    ("Aeldari", "stonesinger"): "ael-stonesinger",
    ("Aeldari", "corsair voidreavers"): "ael-voidreavers",
    ("Aeldari", "hemlock wraithfighter"): "ael-hemlock",
    ("Aeldari", "shadow weaver platform"): "ael-shadow-weaver",
    ("Aeldari", "vibro cannon platform"): "ael-vibro-cannon",
    ("Aeldari", "starfangs"): "ael-starfangs",
    ("Aeldari", "vypers"): "ael-vyper",
    ("Aeldari", "spiritseer"): "ael-spiritseer",
    ("Aeldari", "warlock"): "ael-warlock",
    ("Aeldari", "warlock conclave"): "ael-warlock-conclave",
    ("Aeldari", "warlock skyrunners"): "ael-warlock-skyrunner",
    ("Aeldari", "lhykhis"): "ael-lhykhis",
    ("Aeldari", "phantom titan"): "ael-phantom-titan",
    ("Aeldari", "revenant titan"): "ael-revenant-titan",
    ("Aeldari", "wraithknight with ghostglaive"): "ael-wraithknight-glaive",
    ("Aeldari", "voidweaver"): "ael-voidweaver",
    ("Aeldari", "troupe master"): "ael-troupe-master",
    ("Aeldari", "ynnari succubus"): "dru-succubus",
    # v5.0.1 Cross-faction bespoke sprite accuracy upgrades (0 intra-faction duplicates)
    ("Aeldari", "ynnari archon"): "dru-archon",
    ("Blood Angels", "blood angels chaplain with jump pack"): "sm-chaplain-jump",
    ("Space Wolves", "ulrik the slayer"): "sm-chaplain",
    # v5.1.0 Restored Unarmed Matched Play Units, Seraptek Synaptic Obliterators & Key Legends Bespoke Sprites
    ("Necrons", "seraptek heavy construct with synaptic obliterators"): "nec-seraptek-synaptic",
    ("Space Marines", "drop pod"): "sm-drop-pod",
    ("Astra Militarum", "aegis defence line"): "am-aegis-defence-line",
    ("Astra Militarum", "cyclops demolition vehicle"): "am-cyclops",
    ("Chaos Daemons", "feculent gnarlmaw"): "daemon-feculent-gnarlmaw",
    ("Chaos Daemons", "skull altar"): "daemon-skull-altar",
    ("T'au Empire", "tidewall shieldline"): "tau-tidewall-shieldline",
    ("Tyranids", "mucolid spores"): "tyr-mucolid-spores",
    ("Tyranids", "spore mines"): "tyr-spore-mines",
    ("Space Marines", "kratos"): "sm-kratos",
    ("Space Marines", "predator annihilator"): "sm-predator",
    ("Space Marines", "predator destructor"): "sm-predator",
    ("Space Marines", "vindicator"): "sm-vindicator",
    ("Space Marines", "whirlwind"): "sm-whirlwind",
    ("Space Marines", "razorback"): "sm-razorback",
    ("Space Marines", "relic razorback"): "sm-razorback",
    ("Space Marines", "stormraven gunship"): "sm-gunship",
    ("Space Marines", "stormtalon gunship"): "sm-stormtalon",
    ("Space Marines", "stormhawk interceptor"): "sm-stormhawk",
    ("Space Marines", "centurion devastator squad"): "sm-centurion-devastator",
    ("Space Marines", "centurion assault squad"): "sm-centurion-assault",
    ("Space Marines", "hammerfall bunker"): "sm-firestrike-turret",
    ("Adeptus Custodes", "venerable contemptor dreadnought"): "custodes-dreadnought",
    ("Adeptus Custodes", "venerable land raider"): "sm-land-raider",
    ("Grey Knights", "kaldor draigo"): "gk-draigo",
    ("Grey Knights", "grey knights relic razorback"): "sm-razorback",
    ("Grey Knights", "grey knights dreadnought"): "gk-venerable-dread",
    # v5.3.0 Iconic Warhammer Legends Bespoke HD-2D Sprites (18 new PNGs -> 934 total)
    ("Adeptus Custodes", "valerian"): "custodes-valerian",
    ("Adeptus Custodes", "aleya"): "custodes-aleya",
    ("Aeldari", "karandras"): "ael-karandras",
    ("Drukhari", "tantalus"): "dru-tantalus",
    ("Astra Militarum", "malcador"): "am-malcador",
    ("Astra Militarum", "malcador annihilator"): "am-malcador",
    ("Astra Militarum", "malcador defender"): "am-malcador",
    ("Astra Militarum", "malcador infernus"): "am-malcador",
    ("Astra Militarum", "macharius"): "am-macharius",
    ("Astra Militarum", "macharius omega"): "am-macharius",
    ("Astra Militarum", "macharius vanquisher"): "am-macharius",
    ("Astra Militarum", "macharius vulcan"): "am-macharius",
    ("Space Marines", "sicaran"): "sm-sicaran",
    ("Space Marines", "sicaran battle tank"): "sm-sicaran",
    ("Space Marines", "sicaran arcus"): "sm-sicaran",
    ("Space Marines", "sicaran omega"): "sm-sicaran",
    ("Space Marines", "sicaran punisher"): "sm-sicaran",
    ("Space Marines", "sicaran venator"): "sm-sicaran",
    ("T'au Empire", "y'vahra battlesuit"): "tau-yvahra",
    ("T'au Empire", "r'varna battlesuit"): "tau-rvarna",
    ("Necrons", "tesseract ark"): "necron-tesseract-ark",
    ("Necrons", "canoptek tomb stalker"): "necron-tomb-stalker",
    ("Necrons", "canoptek tomb sentinel"): "necron-tomb-stalker",
    ("Tyranids", "barbed hierodule"): "tyr-barbed-hierodule",
    ("Tyranids", "scythed hierodule"): "tyr-scythed-hierodule",
    ("Chaos Space Marines", "greater brass scorpion"): "csm-brass-scorpion",
    ("World Eaters", "greater brass scorpion"): "csm-brass-scorpion",
    ("Orks", "burna boyz"): "ork-burna-boyz",
    ("Orks", "lootas"): "ork-lootas",
    # v5.4.0 Iconic Warhammer Legends Bespoke HD-2D Sprites (18 new PNGs -> 952 total)
    ("Space Marines", "mastodon"): "sm-mastodon",
    ("Space Marines", "falchion"): "sm-falchion",
    ("Space Marines", "cerberus"): "sm-cerberus",
    ("Space Marines", "typhon"): "sm-typhon",
    ("Space Marines", "terrax-pattern termite"): "sm-terrax-termite",
    ("Adeptus Mechanicus", "terrax-pattern termite"): "sm-terrax-termite",
    ("Adepta Sororitas", "repressor"): "as-repressor",
    ("Adeptus Custodes", "sagittarum custodians sodality"): "cust-sagittarum",
    ("Astra Militarum", "earthshaker carriage battery"): "am-earthshaker-carriage",
    ("Astra Militarum", "marauder bomber"): "am-marauder-bomber",
    ("Chaos Space Marines", "kytan ravager"): "csm-kytan-ravager",
    ("World Eaters", "kytan ravager"): "csm-kytan-ravager",
    ("Chaos Space Marines", "decimator"): "csm-decimator",
    ("Chaos Space Marines", "blood slaughterer"): "csm-blood-slaughterer",
    ("World Eaters", "blood slaughterer"): "csm-blood-slaughterer",
    ("Necrons", "gauss pylon"): "nec-gauss-pylon",
    ("Orks", "grot mega-tank"): "ork-grot-megatank",
    ("Tyranids", "dimachaeron"): "tyr-dimachaeron",
    ("Tyranids", "malanthrope"): "tyr-malanthrope",
    ("Aeldari", "scorpion"): "ael-scorpion",
    ("Aeldari", "cobra"): "ael-cobra",
    # v5.5.0 Complete Warhammer Legends Bespoke HD-2D Sprites (210 new PNGs -> 1,162 total!)
    ("Adepta Sororitas", "battle sanctum"): "leg-as-battle-sanctum",
    ("Adepta Sororitas", "celestian sacresant aveline"): "leg-as-celestian-sacresant-aveline",
    ("Adepta Sororitas", "crusaders"): "leg-as-crusaders",
    ("Adepta Sororitas", "death cult assassins"): "leg-as-death-cult-assassins",
    ("Adeptus Custodes", "custodian guard sodality with adrasite spears"): "leg-cust-custodian-guard-sodality-with-adr",
    ("Adeptus Custodes", "custodian guard sodality with pyrithite spears"): "leg-cust-custodian-guard-sodality-with-pyr",
    ("Adeptus Custodes", "venerable land raider"): "leg-cust-venerable-land-raider",
    ("Adeptus Mechanicus", "secutarii hoplites"): "leg-adm-secutarii-hoplites",
    ("Adeptus Mechanicus", "secutarii peltasts"): "leg-adm-secutarii-peltasts",
    ("Adeptus Mechanicus", "x-101"): "leg-adm-x-101",
    ("Aeldari", "amallyn shadowguide"): "leg-ael-amallyn-shadowguide",
    ("Aeldari", "autarch skyrunner"): "leg-ael-autarch-skyrunner",
    ("Aeldari", "bonesinger"): "leg-ael-bonesinger",
    ("Aeldari", "corsair cloud dancer band"): "leg-ael-corsair-cloud-dancer-band",
    ("Aeldari", "corsair reaver band"): "leg-ael-corsair-reaver-band",
    ("Aeldari", "firestorm"): "leg-ael-firestorm",
    ("Aeldari", "hornet"): "leg-ael-hornet",
    ("Aeldari", "illic nightspear"): "leg-ael-illic-nightspear",
    ("Aeldari", "irillyth"): "leg-ael-irillyth",
    ("Aeldari", "nightwing"): "leg-ael-nightwing",
    ("Aeldari", "phoenix"): "leg-ael-phoenix",
    ("Aeldari", "lynx"): "leg-ael-lynx",
    ("Aeldari", "shadow spectres"): "leg-ael-shadow-spectres",
    ("Aeldari", "skathach wraithknight"): "leg-ael-skathach-wraithknight",
    ("Aeldari", "vampire hunter"): "leg-ael-vampire-hunter",
    ("Aeldari", "vampire raider"): "leg-ael-vampire-raider",
    ("Aeldari", "warp hunter"): "leg-ael-warp-hunter",
    ("Aeldari", "wasp assault walker"): "leg-ael-wasp-assault-walker",
    ("Aeldari", "webway gate"): "leg-ael-webway-gate",
    ("Aeldari", "wraithseer"): "leg-ael-wraithseer",
    ("Astra Militarum", "aquila lander"): "leg-am-aquila-lander",
    ("Astra Militarum", "arkurian stormhammer"): "leg-am-arkurian-stormhammer",
    ("Astra Militarum", "armageddon-pattern medusa"): "leg-am-armageddon-pattern-medusa",
    ("Astra Militarum", "arvus lighter"): "leg-am-arvus-lighter",
    ("Astra Militarum", "atlas recovery vehicle"): "leg-am-atlas-recovery-vehicle",
    ("Astra Militarum", "carnodon"): "leg-am-carnodon",
    ("Astra Militarum", "centaur light carrier"): "leg-am-centaur-light-carrier",
    ("Astra Militarum", "ciaphas cain"): "leg-am-ciaphas-cain",
    ("Astra Militarum", "colossus"): "leg-am-colossus",
    ("Astra Militarum", "crassus"): "leg-am-crassus",
    ("Astra Militarum", "death korps grenadier squad"): "leg-am-death-korps-grenadier-squad",
    ("Astra Militarum", "death rider commissar"): "leg-am-death-rider-commissar",
    ("Astra Militarum", "dominus armoured siege bombard"): "leg-am-dominus-armoured-siege-bombard",
    ("Astra Militarum", "earthshaker platform"): "leg-am-earthshaker-platform",
    ("Astra Militarum", "elysian drop sentinel"): "leg-am-elysian-drop-sentinel",
    ("Astra Militarum", "elysian sniper squad"): "leg-am-elysian-sniper-squad",
    ("Astra Militarum", "gorgon heavy transport"): "leg-am-gorgon-heavy-transport",
    ("Astra Militarum", "griffon mortar carrier"): "leg-am-griffon-mortar-carrier",
    ("Astra Militarum", "hades breaching drill"): "leg-am-hades-breaching-drill",
    ("Astra Militarum", "heavy mortar team"): "leg-am-heavy-mortar-team",
    ("Astra Militarum", "heavy quad launcher team"): "leg-am-heavy-quad-launcher-team",
    ("Astra Militarum", "hell's last"): "leg-am-hells-last",
    ("Astra Militarum", "hydra platform"): "leg-am-hydra-platform",
    ("Astra Militarum", "macharius omega"): "leg-am-macharius-omega",
    ("Astra Militarum", "macharius vanquisher"): "leg-am-macharius-vanquisher",
    ("Astra Militarum", "macharius vulcan"): "leg-am-macharius-vulcan",
    ("Astra Militarum", "malcador annihilator"): "leg-am-malcador-annihilator",
    ("Astra Militarum", "malcador defender"): "leg-am-malcador-defender",
    ("Astra Militarum", "malcador infernus"): "leg-am-malcador-infernus",
    ("Astra Militarum", "manticore platform"): "leg-am-manticore-platform",
    ("Astra Militarum", "marauder destroyer"): "leg-am-marauder-destroyer",
    ("Astra Militarum", "medusa carriage battery"): "leg-am-medusa-carriage-battery",
    ("Astra Militarum", "minotaur"): "leg-am-minotaur",
    ("Astra Militarum", "mukaali riders"): "leg-am-mukaali-riders",
    ("Astra Militarum", "munitorum servitors"): "leg-am-munitorum-servitors",
    ("Astra Militarum", "praetor"): "leg-am-praetor",
    ("Astra Militarum", "provisionally prepared"): "leg-am-provisionally-prepared",
    ("Astra Militarum", "quartermaster cadre squad"): "leg-am-quartermaster-cadre-squad",
    ("Astra Militarum", "rapier laser destroyer battery"): "leg-am-rapier-laser-destroyer-battery",
    ("Astra Militarum", "regimental attachés"): "leg-am-regimental-attach-s",
    ("Astra Militarum", "rein and raus"): "leg-am-rein-and-raus",
    ("Astra Militarum", "sabre weapons battery"): "leg-am-sabre-weapons-battery",
    ("Astra Militarum", "salamander command vehicle"): "leg-am-salamander-command-vehicle",
    ("Astra Militarum", "salamander scout vehicle"): "leg-am-salamander-scout-vehicle",
    ("Astra Militarum", "sentinel powerlifter"): "leg-am-sentinel-powerlifter",
    ("Astra Militarum", "sergeant harker"): "leg-am-sergeant-harker",
    ("Astra Militarum", "storm chimera"): "leg-am-storm-chimera",
    ("Astra Militarum", "stormblade"): "leg-am-stormblade",
    ("Astra Militarum", "stygies destroyer tank hunter"): "leg-am-stygies-destroyer-tank-hunter",
    ("Astra Militarum", "tarantula battery"): "leg-am-tarantula-battery",
    ("Astra Militarum", "tauros assault vehicle"): "leg-am-tauros-assault-vehicle",
    ("Astra Militarum", "tauros venator"): "leg-am-tauros-venator",
    ("Astra Militarum", "trojan support vehicle"): "leg-am-trojan-support-vehicle",
    ("Astra Militarum", "valdor"): "leg-am-valdor",
    ("Astra Militarum", "valkyrie sky talon"): "leg-am-valkyrie-sky-talon",
    ("Astra Militarum", "vendetta gunship"): "leg-am-vendetta-gunship",
    ("Astra Militarum", "voss-pattern lightning"): "leg-am-voss-pattern-lightning",
    ("Astra Militarum", "vulture gunship"): "leg-am-vulture-gunship",
    ("Astra Militarum", "‘iron hand' straken"): "leg-am-iron-hand-straken",
    ("Chaos Daemons", "aetaos'rau'keres"): "leg-cd-aetaosraukeres",
    ("Chaos Daemons", "an'ggrath the unbound"): "leg-cd-anggrath-the-unbound",
    ("Chaos Daemons", "furies"): "leg-cd-furies",
    ("Chaos Daemons", "giant chaos spawn"): "leg-cd-giant-chaos-spawn",
    ("Chaos Daemons", "herald of slaanesh on steed of slaanesh"): "leg-cd-herald-of-slaanesh-on-steed-of-slaa",
    ("Chaos Daemons", "plague toads"): "leg-cd-plague-toads",
    ("Chaos Daemons", "pox riders"): "leg-cd-pox-riders",
    ("Chaos Daemons", "scabeiathrax the bloated"): "leg-cd-scabeiathrax-the-bloated",
    ("Chaos Daemons", "spined chaos beast"): "leg-cd-spined-chaos-beast",
    ("Chaos Daemons", "zarakynel"): "leg-cd-zarakynel",
    ("Chaos Space Marines", "chaos deimos predator"): "leg-csm-chaos-deimos-predator",
    ("Chaos Space Marines", "chaos lord on bike"): "leg-csm-chaos-lord-on-bike",
    ("Chaos Space Marines", "chaos lord on disc of tzeentch"): "leg-csm-chaos-lord-on-disc-of-tzeentch",
    ("Chaos Space Marines", "chaos lord on juggernaut"): "leg-csm-chaos-lord-on-juggernaut",
    ("Chaos Space Marines", "chaos lord on palanquin of nurgle"): "leg-csm-chaos-lord-on-palanquin-of-nurgle",
    ("Chaos Space Marines", "chaos lord on steed of slaanesh"): "leg-csm-chaos-lord-on-steed-of-slaanesh",
    ("Chaos Space Marines", "chaos thunderhawk"): "leg-csm-chaos-thunderhawk",
    ("Chaos Space Marines", "cultist mob with firearms"): "leg-csm-cultist-mob-with-firearms",
    ("Chaos Space Marines", "dreadclaw drop pod"): "leg-csm-dreadclaw-drop-pod",
    ("Chaos Space Marines", "exalted champion"): "leg-csm-exalted-champion",
    ("Chaos Space Marines", "gellerpox infected"): "leg-csm-gellerpox-infected",
    ("Chaos Space Marines", "greater blight drone"): "leg-csm-greater-blight-drone",
    ("Chaos Space Marines", "hell blade"): "leg-csm-hell-blade",
    ("Chaos Space Marines", "hell talon"): "leg-csm-hell-talon",
    ("Chaos Space Marines", "kharybdis assault claw"): "leg-csm-kharybdis-assault-claw",
    ("Chaos Space Marines", "mutoid vermin"): "leg-csm-mutoid-vermin",
    ("Chaos Space Marines", "negavolt cultists"): "leg-csm-negavolt-cultists",
    ("Chaos Space Marines", "renegade enforcer"): "leg-csm-renegade-enforcer",
    ("Chaos Space Marines", "renegade heavy weapons squad"): "leg-csm-renegade-heavy-weapons-squad",
    ("Chaos Space Marines", "renegade ogryn beast handler"): "leg-csm-renegade-ogryn-beast-handler",
    ("Chaos Space Marines", "renegade ogryn brutes"): "leg-csm-renegade-ogryn-brutes",
    ("Chaos Space Marines", "renegade plague ogryns"): "leg-csm-renegade-plague-ogryns",
    ("Chaos Space Marines", "rogue psyker"): "leg-csm-rogue-psyker",
    ("Chaos Space Marines", "sorcerer on bike"): "leg-csm-sorcerer-on-bike",
    ("Chaos Space Marines", "sorcerer on disc of tzeentch"): "leg-csm-sorcerer-on-disc-of-tzeentch",
    ("Chaos Space Marines", "sorcerer on palanquin of nurgle"): "leg-csm-sorcerer-on-palanquin-of-nurgle",
    ("Chaos Space Marines", "sorcerer on steed of slaanesh"): "leg-csm-sorcerer-on-steed-of-slaanesh",
    ("Death Guard", "death guard chaos lord"): "leg-dg-death-guard-chaos-lord",
    ("Death Guard", "death guard chaos lord in terminator armour"): "leg-dg-death-guard-chaos-lord-in-terminato",
    ("Death Guard", "death guard cultists"): "leg-dg-death-guard-cultists",
    ("Death Guard", "death guard possessed"): "leg-dg-death-guard-possessed",
    ("Death Guard", "death guard sorcerer in terminator armour"): "leg-dg-death-guard-sorcerer-in-terminator",
    ("Drukhari", "beastmaster"): "leg-dru-beastmaster",
    ("Drukhari", "court of the archon"): "leg-dru-court-of-the-archon",
    ("Drukhari", "grotesques"): "leg-dru-grotesques",
    ("Drukhari", "raven strike fighter"): "leg-dru-raven-strike-fighter",
    ("Drukhari", "reaper"): "leg-dru-reaper",
    ("Drukhari", "urien rakarth"): "leg-dru-urien-rakarth",
    ("Genestealer Cults", "tectonic fragdrill"): "leg-gsc-tectonic-fragdrill",
    ("Grey Knights", "brother-captain stern"): "leg-gk-brother-captain-stern",
    ("Grey Knights", "grey knights dreadnought"): "leg-gk-grey-knights-dreadnought",
    ("Grey Knights", "grey knights relic razorback"): "leg-gk-grey-knights-relic-razorback",
    ("Grey Knights", "kaldor draigo"): "leg-gk-kaldor-draigo",
    ("Grey Knights", "servitors"): "leg-gk-servitors",
    ("Imperial Agents", "daemonhost"): "leg-ia-daemonhost",
    ("Imperial Agents", "damned legionnaires"): "leg-ia-damned-legionnaires",
    ("Imperial Agents", "deathwatch terminator squad"): "leg-ia-deathwatch-terminator-squad",
    ("Imperial Agents", "fortis kill team"): "leg-ia-fortis-kill-team",
    ("Imperial Agents", "indomitor kill team"): "leg-ia-indomitor-kill-team",
    ("Imperial Agents", "inquisitor eisenhorn"): "leg-ia-inquisitor-eisenhorn",
    ("Imperial Agents", "inquisitor karamazov"): "leg-ia-inquisitor-karamazov",
    ("Imperial Agents", "inquisitor ostromandeus"): "leg-ia-inquisitor-ostromandeus",
    ("Imperial Agents", "inquisitor in terminator armour"): "leg-ia-inquisitor-in-terminator-armour",
    ("Imperial Agents", "janus draik"): "leg-ia-janus-draik",
    ("Imperial Agents", "jokaero weaponsmith"): "leg-ia-jokaero-weaponsmith",
    ("Imperial Agents", "kill team cassius"): "leg-ia-kill-team-cassius",
    ("Imperial Agents", "neyam shai murad"): "leg-ia-neyam-shai-murad",
    ("Imperial Agents", "proteus kill team"): "leg-ia-proteus-kill-team",
    ("Imperial Agents", "spectrus kill team"): "leg-ia-spectrus-kill-team",
    ("Imperial Agents", "ur-025"): "leg-ia-ur-025",
    ("Imperial Agents", "veteran bike squad"): "leg-ia-veteran-bike-squad",
    ("Necrons", "anrakyr the traveller"): "leg-nec-anrakyr-the-traveller",
    ("Necrons", "canoptek acanthrites"): "leg-nec-canoptek-acanthrites",
    ("Necrons", "canoptek tomb stalker"): "leg-nec-canoptek-tomb-stalker",
    ("Necrons", "lord"): "leg-nec-lord",
    ("Necrons", "nemesor zahndrekh"): "leg-nec-nemesor-zahndrekh",
    ("Necrons", "night shroud"): "leg-nec-night-shroud",
    ("Necrons", "sentry pylon"): "leg-nec-sentry-pylon",
    ("Necrons", "tomb citadel walls"): "leg-nec-tomb-citadel-walls",
    ("Necrons", "vargard obyron"): "leg-nec-vargard-obyron",
    ("Orks", "big trakk"): "leg-ork-big-trakk",
    ("Orks", "boss zagstruk"): "leg-ork-boss-zagstruk",
    ("Orks", "grot tanks"): "leg-ork-grot-tanks",
    ("Orks", "kaptin badrukk"): "leg-ork-kaptin-badrukk",
    ("Orks", "kill tank"): "leg-ork-kill-tank",
    ("Orks", "lifta wagon"): "leg-ork-lifta-wagon",
    ("Orks", "mad dok grotsnik"): "leg-ork-mad-dok-grotsnik",
    ("Orks", "mekboy workshop"): "leg-ork-mekboy-workshop",
    ("Orks", "warboss on warbike"): "leg-ork-warboss-on-warbike",
    ("Space Marines", "dreadnought"): "leg-sm-dreadnought",
    ("Space Marines", "hammerfall bunker"): "leg-sm-hammerfall-bunker",
    ("Space Marines", "land raider excelsior"): "leg-sm-land-raider-excelsior",
    ("Space Marines", "predator destructor"): "leg-sm-predator-destructor",
    ("Space Marines", "rapier carrier"): "leg-sm-rapier-carrier",
    ("Space Marines", "razorback"): "leg-sm-razorback",
    ("Space Marines", "relic razorback"): "leg-sm-relic-razorback",
    ("Space Marines", "rhino primaris"): "leg-sm-rhino-primaris",
    ("Space Marines", "scout bike squad"): "leg-sm-scout-bike-squad",
    ("Space Marines", "stormhawk interceptor"): "leg-sm-stormhawk-interceptor",
    ("Space Marines", "stormraven gunship"): "leg-sm-stormraven-gunship",
    ("Space Marines", "stormtalon gunship"): "leg-sm-stormtalon-gunship",
    ("Space Marines", "tarantula air defence battery"): "leg-sm-tarantula-air-defence-battery",
    ("Space Marines", "tarantula sentry battery"): "leg-sm-tarantula-sentry-battery",
    ("Space Marines", "vanguard veteran squad"): "leg-sm-vanguard-veteran-squad",
    ("Space Marines", "venerable dreadnought"): "leg-sm-venerable-dreadnought",
    ("T'au Empire", "aun'shi"): "leg-tau-aunshi",
    ("T'au Empire", "aun'va"): "leg-tau-aunva",
    ("T'au Empire", "barracuda"): "leg-tau-barracuda",
    ("T'au Empire", "drone sentry turret"): "leg-tau-drone-sentry-turret",
    ("T'au Empire", "great knarloc"): "leg-tau-great-knarloc",
    ("T'au Empire", "heavy gun drones"): "leg-tau-heavy-gun-drones",
    ("T'au Empire", "knarloc riders"): "leg-tau-knarloc-riders",
    ("T'au Empire", "longstrike"): "leg-tau-longstrike",
    ("T'au Empire", "orca dropship"): "leg-tau-orca-dropship",
    ("T'au Empire", "remora stealth drones"): "leg-tau-remora-stealth-drones",
    ("T'au Empire", "remote sensor tower"): "leg-tau-remote-sensor-tower",
    ("T'au Empire", "shas'o r'alai"): "leg-tau-shaso-ralai",
    ("T'au Empire", "tx42 piranha"): "leg-tau-tx42-piranha",
    ("T'au Empire", "tetras"): "leg-tau-tetras",
    ("T'au Empire", "xv9 hazard battlesuits"): "leg-tau-xv9-hazard-battlesuits",
    ("Tyranids", "sky-slasher swarms"): "leg-tyr-sky-slasher-swarms",
}


def assign_model_key(name, faction, keywords, role, wounds):
    """Map every official 11th Ed datasheet to its exact matching HD-2D painted miniature sprite by strict archetype priority."""
    n = name.lower()
    exact_ov = EXACT_MODEL_KEY_OVERRIDES.get((faction, n))
    if exact_ov:
        return exact_ov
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
        if "warlord" in n:
            return "titan-warlord"
        if "reaver" in n or "warbringer" in n:
            return "titan-reaver"
        return "warhound-titan"

    # Chaos Daemons
    if faction == "Chaos Daemons":
        if "soul grinder" in n:
            return "csm-soul-grinder"
        if "daemon prince" in n:
            return "daemon-prince-wings" if "wing" in n else "daemon-prince"
        if "be'lakor" in n:
            return "daemon-belakor"
        if "skarbrand" in n:
            return "daemon-skarbrand"
        if "bloodthirster" in n or ("KHORNE" in kw and is_mon and wounds >= 12):
            return "daemon-bloodthirster"
        if "rotigus" in n:
            return "daemon-rotigus"
        if "great unclean" in n or ("NURGLE" in kw and is_mon and wounds >= 12):
            return "daemon-great-unclean"
        if "kairos" in n:
            return "daemon-kairos"
        if "lord of change" in n or ("TZEENTCH" in kw and is_mon and wounds >= 12):
            return "daemon-lord-of-change"
        if "shalaxi" in n:
            return "daemon-shalaxi"
        if "keeper of secrets" in n or ("SLAANESH" in kw and is_mon and wounds >= 12):
            return "daemon-keeper-of-secrets"
        if "flesh hound" in n or "karanak" in n:
            return "daemon-flesh-hound"
        if "skull cannon" in n or "blood throne" in n or "rendmaster" in n:
            return "daemon-skull-cannon"
        if "bloodcrusher" in n or "skullmaster" in n:
            return "chaos-juggernaut"
        if "flamer" in n:
            return "daemon-flamer"
        if "changeling" in n:
            return "daemon-changeling"
        if "blue horror" in n:
            return "daemon-blue-horror"
        if "burning chariot" in n or "fateskimmer" in n:
            return "daemon-burning-chariot"
        if "screamer" in n:
            return "daemon-screamer"
        if "TZEENTCH" in kw or any(x in n for x in ("horror", "screamer", "chariot", "fateskimmer", "fluxmaster", "scribes")):
            return "daemon-pink-horror"
        if "nurgling" in n:
            return "daemon-nurglings"
        if "beast of nurgle" in n or "beasts of nurgle" in n:
            return "daemon-beast-nurgle"
        if "plague drone" in n:
            return "daemon-plague-drone"
        if "horticulous" in n:
            return "daemon-horticulous"
        if "epidemius" in n or "poxbringer" in n or "bilepiper" in n:
            return "daemon-epidemius"
        if "NURGLE" in kw or any(x in n for x in ("plaguebearer", "poxbringer", "epidemius", "horticulous")):
            return "daemon-plaguebearer"
        if "masque" in n:
            return "daemon-masque"
        if "fiend" in n:
            return "daemon-fiend"
        if "syll" in n:
            return "daemon-syllesske"
        if "enrapturess" in n:
            return "daemon-enrapturess"
        if "epitome" in n:
            return "daemon-contorted-epitome"
        if "seeker" in n:
            return "daemon-seeker"
        if "SLAANESH" in kw or any(x in n for x in ("daemonette", "seeker", "hellflayer", "epitome", "enrapturess", "tormentbringer", "tranceweaver", "syll")):
            return "daemon-daemonette"
        return "daemon-bloodletter"

    # Emperor's Children
    if faction == "Emperor's Children":
        if is_air or "heldrake" in n:
            return "chaos-heldrake"
        if "shalaxi" in n:
            return "daemon-shalaxi"
        if "keeper of secrets" in n:
            return "daemon-keeper-of-secrets"
        if "daemon prince" in n:
            return "daemon-prince-slaanesh"
        if "fulgrim" in n or (is_mon and "spawn" not in n):
            return "ec-fulgrim"
        if "defiler" in n:
            return "csm-defiler"
        if "spawn" in n:
            return "csm-chaos-spawn"
        if "maulerfiend" in n:
            return "csm-maulerfiend"
        if "land raider" in n:
            return "csm-land-raider"
        if "predator destructor" in n:
            return "csm-predator-destructor"
        if "predator" in n:
            return "csm-predator"
        if "vindicator" in n:
            return "csm-vindicator"
        if "rhino" in n:
            return "chaos-tank"
        if "sekhetar" in n:
            return "ts-sekhetar-robot"
        if is_veh or is_walk:
            return "forgefiend"
        if "fiend" in n:
            return "daemon-fiend"
        if "seeker" in n:
            return "daemon-seeker"
        if any(x in n for x in ("daemonette", "seeker")):
            return "daemon-daemonette"
        if "lucius" in n:
            return "ec-lucius"
        if any(x in n for x in ("noise", "kakophonist", "tormentor")):
            return "ec-noise-marine"
        return "ec-flawless-blade"

    # Imperial Agents
    if faction == "Imperial Agents":
        if "corvus blackstar" in n:
            return "dw-corvus-blackstar"
        if is_air:
            return "am-valkyrie" if "valkyrie" in n else "sm-gunship"
        if "immolator" in n:
            return "as-immolator"
        if "sororitas rhino" in n:
            return "sororitas-tank"
        if "chimera" in n:
            return "am-chimera"
        if "razorback" in n:
            return "sm-razorback"
        if "rhino" in n:
            return "sm-rhino"
        if is_veh:
            return "gladiator-tank"
        if "vindicare" in n:
            return "ia-vindicare"
        if "eversor" in n:
            return "ia-eversor"
        if "callidus" in n:
            return "ia-callidus"
        if "culexus" in n:
            return "ia-culexus"
        if "assassin" in n:
            return "ia-assassin"
        if "grey knight" in n:
            return "grey-knight-term"
        if "sisters of battle" in n:
            return "sister-of-battle"
        if "watch master" in n or "watch captain" in n:
            return "dw-watch-master"
        if "deathwatch" in n:
            return "dw-veteran"
        if any(x in n for x in ("navy breacher", "voidsmen", "rogue trader")):
            return "ia-navy-breacher"
        if any(x in n for x in ("exaction", "subductor", "vigilant", "arbites")):
            return "ia-arbites"
        if "draxus" in n:
            return "ia-inquisitor-draxus"
        if "coteaz" in n:
            return "ia-inquisitor-coteaz"
        if "greyfax" in n:
            return "ia-inquisitor-greyfax"
        if "inquisitorial agents" in n:
            return "ia-inquisitorial-agents"
        if "ministorum priest" in n:
            return "as-ministorum-priest"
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
        if "rhino" in n:
            return "sm-rhino"
        if is_veh or any(x in n for x in ("caladius", "coronus", "pallas", "grav-tank", "grav-carrier")):
            return "custodes-grav-tank"
        if is_mounted or any(x in n for x in ("jetbike", "vertus", "dawneagle", "gyrfalcon")):
            return "custodes-jetbike"
        if "ANATHEMA PSYKANA" in kw or any(x in n for x in ("prosecutor", "witchseeker", "vigilator", "knight-centura", "aleya")):
            return "custodes-sister-silence"
        if "blade champion" in n:
            return "custodes-blade-champion"
        if "venatari" in n or is_jump:
            return "custodes-venatari"
        if any(x in n for x in ("trajann", "valerian", "shield-captain")):
            return "custodes-trajann"
        if is_term or any(x in n for x in ("allarus", "aquilon", "warden")):
            return "allarus-custodian"
        return "custodian-guard"

    # Grey Knights
    if faction == "Grey Knights":
        if "thunderhawk" in n:
            return "sm-thunderhawk"
        if "stormhawk" in n:
            return "sm-stormhawk"
        if "stormtalon" in n:
            return "sm-stormtalon"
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
            if "razorback" in n:
                return "sm-razorback"
            if "rhino" in n:
                return "sm-rhino"
            return "sm-land-raider"
        if "draigo" in n or ("grand master" in n and "dreadknight" not in n):
            return "gk-draigo"
        if "crowe" in n or "purifier" in n:
            return "gk-crowe"
        if "librarian" in n:
            return "gk-brotherhood-librarian"
        if is_term or any(x in n for x in ("terminator", "paladin", "grand master", "voldus", "brother-captain", "chaplain", "librarian")):
            return "grey-knight-term"
        return "gk-strike-marine"

    # Space Marine Chapters & Core Space Marines
    if faction in ("Space Marines", "Blood Angels", "Dark Angels", "Space Wolves", "Black Templars", "Deathwatch"):
        if "thunderhawk" in n:
            return "sm-thunderhawk"
        if "corvus blackstar" in n:
            return "dw-corvus-blackstar"
        if "stormhawk" in n:
            return "sm-stormhawk"
        if "stormtalon" in n:
            return "sm-stormtalon"
        if is_air:
            return "sm-gunship"
        if "drop pod" in n:
            return "sm-drop-pod"
        if "guilliman" in n:
            return "sm-guilliman"
        if "lion el" in n:
            return "da-lion"
        if "calgar" in n:
            return "sm-calgar"
        if "victrix" in n:
            return "sm-victrix-guard"
        if "azrael" in n:
            return "da-azrael"
        if "dante" in n:
            return "ba-dante"
        if "sanguinor" in n:
            return "ba-sanguinor"
        if "mephiston" in n:
            return "ba-mephiston"
        if "helbrecht" in n:
            return "bt-helbrecht"
        if "grimaldus" in n:
            return "bt-grimaldus"
        if "logan grimnar" in n or "grimnar" in n:
            return "sw-logan-grimnar"
        if "ragnar" in n:
            return "sm-ragnar"
        if "arjac" in n:
            return "sw-arjac-rockfist"
        if "vulkan" in n or "he'stan" in n or "he’stan" in n:
            return "sm-vulkan-hestan"
        if "kor'sarro" in n or "kor’sarro" in n or "korsarro" in n:
            return "sm-korsarro-khan"
        if "tor garadon" in n:
            return "sm-tor-garadon"
        if "pedro kantor" in n or "kaius konorius" in n:
            return "sm-pedro-kantor"
        if "darnath lysander" in n or "lysander" in n:
            return "sm-darnath-lysander"
        if "kayvaan shrike" in n or "shrike" in n:
            return "sm-kayvaan-shrike"
        if "adrax agatone" in n or "adrax" in n:
            return "sm-adrax-agatone"
        if "uriel ventris" in n or "captain titus" in n:
            return "sm-uriel-ventris"
        if "tigurius" in n:
            return "sm-tigurius"
        if "belial" in n:
            return "da-belial"
        if "asmodai" in n:
            return "da-asmodai"
        if "lemartes" in n:
            return "ba-lemartes"
        if "astorath" in n:
            return "ba-astorath"
        if "watch master" in n or "artemis" in n:
            return "dw-watch-master"
        if "lazarus" in n:
            return "da-lazarus"
        if "wolf priest" in n:
            return "sw-wolf-priest"
        if "execrator" in n:
            return "bt-execrator"
        if "marshal" in n and "helbrecht" not in n:
            return "bt-marshal"
        if faction == "Blood Angels" and "captain" in n and "jump" not in n and "terminator" not in n and "gravis" not in n and "phobos" not in n:
            return "ba-captain"
        if ("captain with jump" in n and faction != "Blood Angels") or "aethon shaan" in n:
            return "sm-captain-jump"
        if "captain in gravis" in n:
            return "sm-captain-gravis"
        if "captain in terminator" in n:
            return "sm-captain-terminator"
        if "captain in phobos" in n:
            return "sm-captain-phobos"
        if is_walk or "dreadnought" in n or "invictor" in n or "bjorn" in n:
            if "bjorn" in n:
                return "sw-bjorn"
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
        if "razorback" in n:
            return "sm-razorback"
        if "rhino" in n:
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
        if "darkshroud" in n:
            return "da-darkshroud"
        if "hailstrike" in n:
            return "sm-storm-speeder-hailstrike"
        if "hammerstrike" in n:
            return "sm-storm-speeder-hammerstrike"
        if "thunderstrike" in n:
            return "sm-storm-speeder-thunderstrike"
        if "storm speeder" in n or "land speeder" in n or "vengeance" in n:
            return "sm-storm-speeder"
        if "astraeus" in n:
            return "sm-astraeus"
        if any(x in n for x in ("spartan", "kratos", "sicaran", "fellblade", "falchion", "mastodon")):
            return "sm-land-raider"
        if "invader atv" in n:
            return "sm-invader-atv"
        if "sammael" in n:
            return "da-sammael"
        if "ravenwing" in n and ("black knight" in n or "command squad" in n):
            return "da-ravenwing-knight"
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
            if "thunderwolf" in n:
                return "sw-thunderwolf"
            if "chaplain" in n or "captain" in n:
                return "sm-chaplain-bike"
            return "sm-outrider-bike"
        # Iconic Space Marine Leader & Support Character sprites (never clone plain Intercessors!)
        if "techmarine" in n or "iron father" in n or "iron priest" in n:
            return "sm-techmarine"
        if "apothecary" in n or "sanguinary priest" in n:
            return "sm-apothecary"
        if "chaplain in terminator" in n:
            return "sm-chaplain-term"
        if "chaplain" in n or "judiciar" in n or "asmodai" in n or "grimaldus" in n or "astorath" in n or "lemartes" in n:
            return "sm-chaplain"
        if "librarian" in n or "tigurius" in n or "ezekiel" in n or "mephiston" in n or "njal" in n:
            return "sm-librarian"
        if "lieutenant" in n or "castellan" in n:
            return "sm-lieutenant"
        if faction == "Blood Angels" and "death company" in n and not is_jump and "dreadnought" not in n:
            return "ba-marine"
        if faction == "Blood Angels" and "death company" in n and is_jump and "dreadnought" not in n:
            return "ba-death-company-jump"
        if faction == "Blood Angels" and (is_jump or any(x in n for x in ("sanguin", "dante", "death company"))):
            return "ba-sanguinary-guard"
        if faction == "Dark Angels" and "inner circle" in n:
            return "da-marine"
        if faction == "Dark Angels" and (is_term or any(x in n for x in ("deathwing", "lion", "belial"))):
            return "da-deathwing-knight"
        if "inceptor" in n:
            return "sm-inceptor"
        if is_jump or "suppressor" in n or "shrike" in n:
            return "sm-jump-marine"
        if any(x in n for x in ("aggressor", "centurion", "heavy intercessor", "indomitor")):
            return "sm-aggressor"
        if "ancient in terminator" in n or "caanok var" in n:
            return "sm-terminator-ancient"
        if "terminator assault" in n or "assault terminator" in n:
            return "sm-assault-terminator"
        if is_term:
            return "eradicator" if any(x in n for x in ("eradicator", "gravis")) else "terminator"
        if "eliminator" in n:
            return "sm-eliminator"
        if "reiver" in n:
            return "sm-reiver"
        if any(x in n for x in ("scout", "infiltrator", "incursor", "eliminator", "reiver", "phobos", "spectrus")):
            return "sm-scout"
        if "ancient" in n and not is_term:
            return "sm-ancient"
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
        if "fenrisian wolv" in n or "fenrisian wolf" in n:
            return "sw-fenrisian-wolf"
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
        if "squiggoth" in n:
            return "ork-squiggoth"
        if "hunta rig" in n:
            return "ork-hunta-rig"
        if "kill rig" in n:
            return "ork-kill-rig"
        if "morkanaut" in n:
            return "ork-morkanaut"
        if "gorkanaut" in n:
            return "ork-gorkanaut"
        if "stompa" in n:
            return "ork-stompa"
        if "killa kan" in n:
            return "ork-killa-kan"
        if is_walk or any(x in n for x in ("deff dread", "mega dread", "meka-dread")):
            return "deff-dread"
        if "mozrog" in n or "beastboss on squigosaur" in n:
            return "ork-mozrog"
        if any(x in n for x in ("squighog", "squigosaur")):
            return "ork-squighog"
        if "deffkopta" in n:
            return "ork-deffkopta"
        if is_mounted or any(x in n for x in ("warbiker", "wartrike", "wartrakk", "squigmobile", "wazdakka")):
            return "ork-warbiker"
        if any(x in n for x in ("trukk", "buggy", "squigbugg", "snazzwagon", "dragsta", "scrapjet", "boosta-blasta")):
            return "ork-trukk"
        if is_veh or any(x in n for x in ("battlewagon", "gunwagon", "mek gun", "bossbunka")):
            return "ork-battlewagon"
        if "ghazghkull" in n:
            return "ghazghkull"
        if ("gretchin" in n or "grot" in n) and "zodgrod" not in n:
            return "ork-gretchin"
        if "meganob" in n or "mega armour" in n:
            return "meganob"
        if "shokk attack" in n or "big mek" in n:
            return "ork-big-mek-sag"
        if "tankbusta" in n:
            return "ork-tankbustas"
        if any(x in n for x in ("flash git", "loota", "burna", "mek")):
            return "flash-git"
        if "painboy" in n or "painboss" in n:
            return "ork-painboy"
        if "weirdboy" in n or "wurrboy" in n:
            return "ork-weirdboy"
        if "beastboss" in n:
            return "ork-beastboss"
        if "snikrot" in n:
            return "ork-snikrot"
        if any(x in n for x in ("warboss", "boss", "zodgrod")):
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
        if "vashtorr" in n:
            return "csm-vashtorr"
        if "lord of skulls" in n:
            return "csm-lord-of-skulls"
        if "defiler" in n:
            return "csm-defiler"
        if "helbrute" in n:
            return "csm-helbrute"
        if "maulerfiend" in n:
            return "csm-maulerfiend"
        if "land raider" in n:
            return "csm-land-raider"
        if "predator destructor" in n:
            return "csm-predator-destructor"
        if "predator" in n:
            return "csm-predator"
        if "vindicator" in n:
            return "csm-vindicator"
        if any(x in n for x in ("rhino", "spartan", "kratos", "sicaran")):
            return "chaos-tank"
        if "daemon prince" in n:
            return "daemon-prince-wings" if "wing" in n else "daemon-prince"
        if "discordant" in n:
            return "csm-lord-discordant"
        if is_mounted or "biker" in n:
            return "csm-biker"
        if "venomcrawler" in n:
            return "csm-venomcrawler"
        if is_veh or is_mon or is_walk or "fiend" in n:
            return "forgefiend"
        if "haarken" in n:
            return "csm-haarken"
        if is_jump or any(x in n for x in ("raptor", "warp talon")):
            return "csm-raptor"
        if "obliterator" in n:
            return "csm-obliterator"
        if "chaos lord in terminator" in n or "sorcerer in terminator" in n:
            return "csm-chaos-lord-term"
        if is_term or "terminator" in n:
            return "csm-terminator"
        if "fabius" in n:
            return "csm-fabius-bile"
        if "cypher" in n:
            return "csm-cypher"
        if "dark apostle" in n:
            return "csm-dark-apostle"
        if "spawn" in n:
            return "csm-chaos-spawn"
        if "accursed cultist" in n:
            return "csm-accursed-cultist"
        if "dark commune" in n or "commune" in n:
            return "csm-dark-commune"
        if "fellgor" in n:
            return "csm-fellgor-beastman"
        if "havoc" in n:
            return "csm-havoc"
        if "cultist firebrand" in n:
            return "csm-cultist-firebrand"
        if "traitor guardsmen" in n or "traitor enforcer" in n:
            return "csm-traitor-guard"
        if any(x in n for x in ("cultist", "traitor", "fellgor", "commune")):
            return "csm-cultist"
        if "chaos lord" in n or "huron" in n:
            return "csm-chaos-lord"
        if "master of possession" in n or "sorcerer" in n:
            return "csm-master-possession"
        if "master of executions" in n:
            return "csm-master-executions"
        if "possessed" in n or "mutilator" in n:
            return "csm-possessed"
        if "nemesis claw" in n:
            return "csm-nemesis-claw"
        if any(x in n for x in ("chosen", "possessed", "lord", "master", "sorcerer")):
            return "csm-chosen"
        if "warpsmith" in n:
            return "csm-warpsmith"
        return "csm-legionaries"

    # World Eaters
    if faction == "World Eaters":
        if is_air or "heldrake" in n:
            return "chaos-heldrake"
        if "skarbrand" in n:
            return "daemon-skarbrand"
        if "bloodthirster" in n:
            return "daemon-bloodthirster"
        if "lord of skulls" in n:
            return "csm-lord-of-skulls"
        if "daemon prince" in n:
            return "daemon-prince-khorne"
        if "angron" in n or (is_mon and "spawn" not in n):
            return "daemon-primarch-red"
        if "defiler" in n:
            return "csm-defiler"
        if "helbrute" in n:
            return "csm-helbrute"
        if "maulerfiend" in n:
            return "csm-maulerfiend"
        if "land raider" in n:
            return "csm-land-raider"
        if "predator destructor" in n:
            return "csm-predator-destructor"
        if "predator" in n:
            return "csm-predator"
        if "vindicator" in n:
            return "csm-vindicator"
        if "rhino" in n:
            return "chaos-tank"
        if "invocatus" in n:
            return "we-lord-invocatus"
        if is_mounted or any(x in n for x in ("bloodcrusher", "juggernaut")):
            return "chaos-juggernaut"
        if "sekhetar" in n:
            return "ts-sekhetar-robot"
        if is_veh or is_walk:
            return "forgefiend"
        if is_term or "terminator" in n:
            return "csm-terminator"
        if "kharn" in n or "khârn" in n:
            return "we-kharn"
        if "master of executions" in n:
            return "csm-master-executions"
        if any(x in n for x in ("eightbound", "slaughterbound", "master of executions")):
            return "we-eightbound"
        if "spawn" in n:
            return "csm-chaos-spawn"
        if any(x in n for x in ("jakhal", "goremonger")):
            return "csm-cultist"
        if "flesh hound" in n:
            return "daemon-flesh-hound"
        if "bloodletter" in n:
            return "daemon-bloodletter"
        return "berzerker"

    # Death Guard
    if faction == "Death Guard":
        if "rotigus" in n:
            return "daemon-rotigus"
        if "great unclean" in n:
            return "daemon-great-unclean"
        if "daemon prince" in n:
            return "daemon-prince-nurgle"
        if "mortarion" in n or (is_mon and "spawn" not in n):
            return "daemon-primarch-green"
        if "defiler" in n:
            return "csm-defiler"
        if "helbrute" in n:
            return "csm-helbrute"
        if "blight-hauler" in n:
            return "dg-blight-hauler"
        if "bloat-drone" in n:
            return "dg-bloat-drone"
        if is_walk:
            return "forgefiend"
        if "land raider" in n:
            return "csm-land-raider"
        if "predator destructor" in n:
            return "csm-predator-destructor"
        if "predator" in n:
            return "csm-predator"
        if is_veh or any(x in n for x in ("plagueburst", "rhino")):
            return "dg-plagueburst"
        if "typhus" in n:
            return "dg-typhus"
        if "deathshroud" in n:
            return "dg-deathshroud"
        if is_term or any(x in n for x in ("blightlord", "lord of contagion", "lord of virulence")):
            return "dg-blightlord"
        if "poxwalker" in n:
            return "dg-poxwalker"
        if "blightspawn" in n:
            return "dg-foul-blightspawn"
        if "biologus" in n or "putrifier" in n:
            return "dg-biologus-putrifier"
        if "malignant plaguecaster" in n or "plaguecaster" in n:
            return "dg-malignant-plaguecaster"
        if "lord of poxes" in n:
            return "dg-lord-of-poxes"
        if "plague surgeon" in n or "blightbringer" in n:
            return "dg-plague-surgeon"
        if "spawn" in n:
            return "csm-chaos-spawn"
        if "nurgling" in n:
            return "daemon-nurglings"
        if "beast of nurgle" in n or "beasts of nurgle" in n:
            return "daemon-beast-nurgle"
        if "plague drone" in n:
            return "daemon-plague-drone"
        if "plaguebearer" in n:
            return "daemon-plaguebearer"
        return "plague-marine"

    # Thousand Sons
    if faction == "Thousand Sons":
        if is_air or "heldrake" in n:
            return "chaos-heldrake"
        if "kairos" in n:
            return "daemon-kairos"
        if "lord of change" in n:
            return "daemon-lord-of-change"
        if "mutalith" in n:
            return "ts-mutalith"
        if "daemon prince" in n:
            return "daemon-prince-tzeentch"
        if "magnus" in n or (is_mon and "spawn" not in n):
            return "daemon-primarch-blue"
        if "defiler" in n:
            return "csm-defiler"
        if "helbrute" in n:
            return "csm-helbrute"
        if "maulerfiend" in n:
            return "csm-maulerfiend"
        if "land raider" in n:
            return "csm-land-raider"
        if "predator destructor" in n:
            return "csm-predator-destructor"
        if "predator" in n:
            return "csm-predator"
        if "vindicator" in n:
            return "csm-vindicator"
        if "rhino" in n:
            return "chaos-tank"
        if "sekhetar" in n:
            return "ts-sekhetar-robot"
        if is_veh or is_walk:
            return "forgefiend"
        if "ahriman" in n:
            return "ts-ahriman"
        if any(x in n for x in ("sorcerer", "infernal master")):
            return "ts-sorcerer"
        if "spawn" in n:
            return "csm-chaos-spawn"
        if "tzaangor" in n:
            return "ts-tzaangor"
        if "cultist" in n:
            return "csm-cultist"
        if "flamer" in n:
            return "daemon-flamer"
        if "blue horror" in n:
            return "daemon-blue-horror"
        if "screamer" in n:
            return "daemon-screamer"
        if any(x in n for x in ("horror", "screamer")):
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
        if "yarrick" in n:
            return "am-yarrick"
        if "ursula creed" in n or "creed" in n:
            return "am-ursula-creed"
        if "gaunt's ghosts" in n or "gaunt’s ghosts" in n:
            return "am-gaunts-ghosts"
        if "sly marbo" in n or "marbo" in n:
            return "am-sly-marbo"
        if "tempestus" in n:
            return "am-tempestus-scion"
        if "kasrkin" in n:
            return "am-kasrkin"
        if "krieg" in n and "command" not in n:
            return "am-krieg"
        if "catachan" in n and "command" not in n:
            return "am-catachan"
        if "tech-priest" in n or "enginseer" in n:
            return "admech-tech-priest"
        if "command squad" in n:
            return "am-cadian-command"
        if "ministorum priest" in n or "preacher" in n:
            return "as-ministorum-priest"
        if "CHARACTER" in kw or any(x in n for x in ("commissar", "castellan", "command", "creed", "gaunt", "straken", "marbo", "tempestor", "preacher", "psyker")):
            return "am-commissar"
        return "guardsman"

    # Adepta Sororitas
    if faction == "Adepta Sororitas":
        if "morvenn" in n:
            return "as-morvenn-vahl"
        if any(x in n for x in ("penitent", "mortifier", "anchorite")):
            return "as-penitent-engine"
        if is_walk or "paragon" in n:
            return "paragon-warsuit"
        if "exorcist" in n:
            return "as-exorcist"
        if "immolator" in n:
            return "as-immolator"
        if is_veh or any(x in n for x in ("castigator", "rhino")):
            return "sororitas-tank"
        if "triumph" in n:
            return "as-triumph"
        if "celestine" in n:
            return "as-celestine"
        if "junith" in n:
            return "as-junith-eruita"
        if "daemonifuge" in n:
            return "as-daemonifuge"
        if "aestred" in n or "agathae" in n:
            return "as-aestred-thurga"
        if is_jump or any(x in n for x in ("seraphim", "zephyrim")):
            return "as-seraphim"
        if "canoness" in n:
            return "as-canoness"
        if "palatine" in n:
            return "as-palatine"
        if "retributor" in n:
            return "as-retributor"
        if "sacresant" in n:
            return "as-sacresants"
        if "repentia" in n:
            return "as-repentia"
        if "flagellant" in n:
            return "as-arco-flagellant"
        if any(x in n for x in ("hospitaller", "dialogus", "imagifier", "dogmata")):
            return "as-hospitaller"
        if "ministorum priest" in n or "sanctifier" in n:
            return "as-ministorum-priest"
        return "sister-of-battle"

    # Adeptus Mechanicus
    if faction == "Adeptus Mechanicus":
        if is_air or "archaeopter" in n:
            return "admech-archaeopter"
        if "cawl" in n:
            return "admech-cawl"
        if "skatros" in n:
            return "admech-skatros"
        if "dominus" in n:
            return "admech-dominus"
        if "manipulus" in n:
            return "admech-manipulus"
        if any(x in n for x in ("tech-priest", "enginseer", "technoarcheologist", "datasmith")):
            return "admech-tech-priest"
        if any(x in n for x in ("ironstrider", "sydonian dragoon", "dragoon")):
            return "admech-ironstrider"
        if "kastelan" in n:
            return "admech-kastelan"
        if is_walk or (not is_inf and any(x in n for x in ("onager", "dunecrawler"))):
            return "admech-dunecrawler"
        if is_veh or (not is_inf and any(x in n for x in ("skorpius", "disintegrator", "dunerider"))):
            return "admech-dunecrawler"
        if is_mounted or "serberys" in n:
            return "admech-serberys"
        if "kataphron" in n:
            return "kataphron"
        if "electro-priest" in n:
            return "admech-electro-priest"
        if any(x in n for x in ("sicarian", "ruststalker", "infiltrator", "pteraxii", "skystalker", "sterilizer", "sterylizor")):
            return "admech-sicarian"
        if "skitarii marshal" in n or "marshal" in n:
            return "admech-skitarii-marshal"
        if "servitor" in n:
            return "admech-servitor"
        return "skitarii"

    # Imperial Knights — 100% Unique 1-to-1 Bespoke Sprite for ALL 23 Imperial Knights!
    if faction == "Imperial Knights":
        if "hekhtur" in n or (is_inf and not is_veh):
            return "ik-sir-hekhtur"
        if "moirax" in n:
            return "ik-armiger-moirax"
        if "helverin" in n:
            return "ik-helverin"
        if "armiger" in n or wounds <= 14:
            return "armiger-warglaive"
        if "canis rex" in n:
            return "ik-canis-rex"
        if "preceptor" in n:
            return "ik-preceptor"
        if "errant" in n:
            return "ik-errant"
        if "gallant" in n:
            return "ik-gallant"
        if "warden" in n:
            return "ik-warden"
        if "crusader" in n:
            return "ik-crusader"
        if "defender" in n:
            return "ik-defender"
        if "destrier" in n:
            return "ik-destrier"
        if "magaera" in n:
            return "ik-magaera"
        if "styrix" in n:
            return "ik-styrix"
        if "lancer" in n:
            return "ik-cerastus-lancer"
        if "acheron" in n:
            return "ik-cerastus-acheron"
        if "castigator" in n:
            return "ik-cerastus-castigator"
        if "atrapos" in n:
            return "ik-cerastus-atrapos"
        if "porphyrion" in n:
            return "ik-acastus-porphyrion"
        if "asterius" in n:
            return "ik-acastus-asterius"
        if "castellan" in n:
            return "ik-castellan"
        if "valiant" in n:
            return "ik-valiant"
        return "knight-paladin"

    # Chaos Knights — 100% Unique 1-to-1 Bespoke Sprite for ALL 20 Chaos Knights!
    if faction == "Chaos Knights":
        if "karnivore" in n:
            return "ck-karnivore"
        if "executioner" in n:
            return "ck-wardog-executioner"
        if "huntsman" in n:
            return "ck-wardog-huntsman"
        if "stalker" in n:
            return "ck-wardog-stalker"
        if "moirax" in n:
            return "ck-wardog-moirax"
        if "war dog" in n or wounds <= 14:
            return "war-dog"
        if "tyrant" in n:
            return "ck-tyrant"
        if "abominant" in n:
            return "ck-abominant"
        if "rampager" in n:
            return "ck-rampager"
        if "desecrator" in n:
            return "ck-desecrator"
        if "ruinator" in n:
            return "ck-ruinator"
        if "magaera" in n:
            return "ck-magaera"
        if "styrix" in n:
            return "ck-styrix"
        if "lancer" in n:
            return "ck-cerastus-lancer"
        if "acheron" in n:
            return "ck-cerastus-acheron"
        if "castigator" in n:
            return "ck-cerastus-castigator"
        if "atrapos" in n:
            return "ck-cerastus-atrapos"
        if "porphyrion" in n:
            return "ck-acastus-porphyrion"
        if "asterius" in n:
            return "ck-acastus-asterius"
        return "chaos-knight"

    # Aeldari
    if faction == "Aeldari":
        if is_air:
            return "aeldari-jetfighter"
        if "yvraine" in n:
            return "ael-yvraine"
        if "yncarne" in n:
            return "ael-yncarne"
        if "avatar" in n:
            return "avatar-khaine"
        if any(x in n for x in ("wraithknight", "phantom titan", "revenant titan")):
            return "ael-wraithknight"
        if is_walk or any(x in n for x in ("wraithlord", "wraithseer")):
            return "wraithlord"
        if "ynnari venom" in n:
            return "dru-venom"
        if "ynnari raider" in n:
            return "dru-raider"
        if "ynnari kabalite" in n:
            return "dru-kabalite"
        if "ynnari incubi" in n:
            return "incubi"
        if "ynnari wych" in n or "ynnari succubus" in n:
            return "dru-wych"
        if "ynnari archon" in n:
            return "dru-drazhar"
        if "shining spear" in n:
            return "ael-shining-spears"
        if "farseer skyrunner" in n or "warlock skyrunner" in n:
            return "ael-farseer-skyrunner"
        if "shroud runner" in n:
            return "ael-shroud-runner"
        if "skyweaver" in n:
            return "ael-skyweaver"
        if "ynnari reaver" in n:
            return "dru-reaver"
        if is_mounted:
            return "aeldari-jetbike"
        if "fire prism" in n:
            return "ael-fire-prism"
        if "night spinner" in n:
            return "ael-night-spinner"
        if "wave serpent" in n:
            return "ael-wave-serpent"
        if "starweaver" in n or "voidweaver" in n:
            return "ael-starweaver"
        if is_veh or (not is_inf and any(x in n for x in ("falcon", "vyper", "hornet", "lynx", "scorpion", "cobra", "starfang"))):
            return "aeldari-grav-tank"
        if "solitaire" in n:
            return "ael-harlequin-solitaire"
        if "death jester" in n:
            return "ael-death-jester"
        if "shadowseer" in n:
            return "ael-shadowseer"
        if any(x in n for x in ("harlequin", "troupe")):
            return "aeldari-harlequin"
        if "eldrad" in n:
            return "ael-eldrad"
        if "jain zar" in n:
            return "ael-jain-zar"
        if "maugan" in n:
            return "ael-maugan-ra"
        if "fuegan" in n:
            return "ael-fuegan"
        if "baharroth" in n:
            return "ael-baharroth"
        if any(x in n for x in ("farseer", "warlock", "spiritseer")):
            return "aeldari-farseer"
        if "fire dragon" in n:
            return "ael-fire-dragon"
        if "dark reaper" in n:
            return "ael-dark-reaper"
        if any(x in n for x in ("striking scorpion", "karandras")):
            return "ael-striking-scorpion"
        if any(x in n for x in ("warp spider", "lhykhis")):
            return "ael-warp-spider"
        if "swooping hawk" in n:
            return "ael-swooping-hawk"
        if any(x in n for x in ("dire avenger", "asurmen")):
            return "ael-dire-avenger"
        if any(x in n for x in ("ranger", "illic")):
            return "ael-ranger"
        if is_jump or any(x in n for x in ("autarch", "skyreaver")):
            return "aeldari-autarch"
        if "banshee" in n:
            return "aeldari-banshee"
        if "wraith" in n:
            return "wraithguard"
        if "corsair" in n:
            return "ael-corsair-voidscarred"
        if any(x in n for x in ("d-cannon", "shadow weaver", "vibro cannon", "support weapon")):
            return "ael-dcannon-platform"
        return "aeldari-guardian"

    # Drukhari
    if faction == "Drukhari":
        if is_air:
            return "dru-jetfighter"
        if is_mounted:
            return "dru-reaver"
        if "talos" in n or "cronos" in n:
            return "dru-talos"
        if "venom" in n:
            return "dru-venom"
        if is_veh or is_mon or any(x in n for x in ("raider", "ravager", "tantalus")):
            return "dru-raider"
        if is_jump or "scourge" in n:
            return "dru-scourge"
        if "drazhar" in n:
            return "dru-drazhar"
        if "lelith" in n:
            return "dru-lelith-hesperax"
        if any(x in n for x in ("wych", "succubus", "hellion")):
            return "dru-wych"
        if any(x in n for x in ("kabalite", "archon", "hand of the archon")):
            return "dru-kabalite"
        if "haemonculus" in n:
            return "dru-haemonculus"
        if "mandrake" in n:
            return "dru-mandrake"
        return "incubi"

    # Tyranids
    if faction == "Tyranids":
        if "harridan" in n:
            return "tyr-harridan"
        if "hive crone" in n:
            return "tyr-hive-crone"
        if is_air or "gargoyle" in n:
            return "tyr-harpy"
        if "hierophant" in n:
            return "tyr-hierophant"
        if "norn assimilator" in n:
            return "tyr-norn-assimilator"
        if "norn " in n:
            return "tyr-norn-emissary"
        if "maleceptor" in n:
            return "tyr-maleceptor"
        if any(x in n for x in ("zoanthrope", "neurotyrant", "venomthrope", "neurothrope")):
            return "tyr-zoanthrope"
        if "deathleaper" in n:
            return "tyr-deathleaper"
        if any(x in n for x in ("lictor", "leaper", "parasite")):
            return "tyr-lictor"
        if any(x in n for x in ("tyrannofex", "tervigon")):
            return "tyrannofex"
        if any(x in n for x in ("biovore", "pyrovore")):
            return "tyr-biovore"
        if "haruspex" in n:
            return "tyr-haruspex"
        if "psychophage" in n:
            return "tyr-psychophage"
        if any(x in n for x in ("exocrine", "toxicrene", "sporocyst", "tyrannocyte")):
            return "exocrine"
        if "mawloc" in n:
            return "tyr-mawloc"
        if "trygon" in n:
            return "tyr-trygon"
        if "screamer-killer" in n:
            return "tyr-screamer-killer"
        if any(x in n for x in ("carnifex", "old one eye", "hive guard", "tyrant guard")):
            return "tyr-carnifex"
        if "winged tyranid prime" in n or "tyranid prime" in n:
            return "tyr-winged-prime"
        if is_mon or wounds >= 8:
            return "hive-tyrant"
        if "broodlord" in n:
            return "tyr-broodlord"
        if "hormagaunt" in n:
            return "tyr-hormagaunt"
        if "tyranid warrior" in n:
            return "tyr-warrior"
        if "ravener" in n:
            return "tyr-ravener"
        if any(x in n for x in ("genestealer", "broodlord", "hormagaunt", "ravener", "tyranid warrior")):
            return "tyr-genestealer"
        return "termagant"

    # Necrons
    if faction == "Necrons":
        if is_air or "scythe" in n or "night shroud" in n:
            return "necron-scythe"
        if "silent king" in n:
            return "nec-silent-king"
        if "void dragon" in n:
            return "nec-void-dragon"
        if "seraptek" in n:
            return "nec-seraptek"
        if any(x in n for x in ("monolith", "obelisk", "tesseract", "convergence")):
            return "necron-monolith"
        if "deceiver" in n:
            return "nec-ctan-deceiver"
        if "transcendent" in n:
            return "nec-ctan-transcendent"
        if "c'tan" in n or "c’tan" in n:
            return "ctan-nightbringer"
        if any(x in n for x in ("canoptek wraith", "canoptek spyder", "scarab", "ophydian")):
            return "necron-wraith"
        if is_walk or any(x in n for x in ("doomstalker", "reanimator", "triarch stalker")):
            return "necron-doomstalker"
        if is_mounted or "lokhust" in n or "tomb blade" in n:
            return "necron-lokhust"
        if "ghost ark" in n:
            return "nec-ghost-ark"
        if "catacomb" in n:
            return "nec-catacomb-barge"
        if is_veh or (not is_inf and any(x in n for x in ("doomsday ark", "barge"))):
            return "doomsday-ark"
        if "szeras" in n:
            return "necron-szeras"
        if "imotekh" in n:
            return "necron-imotekh"
        if "trazyn" in n:
            return "necron-trazyn"
        if "deathmark" in n:
            return "necron-deathmark"
        if "orikan" in n:
            return "nec-orikan"
        if "hexmark" in n:
            return "nec-hexmark"
        if "chronomancer" in n:
            return "nec-chronomancer"
        if "plasmancer" in n:
            return "nec-plasmancer"
        if any(x in n for x in ("plasmancer", "technomancer", "chronomancer", "psychomancer", "geomancer", "illuminor", "cryptek")):
            return "necron-cryptek"
        if any(x in n for x in ("skorpekh", "flayed")):
            return "skorpekh"
        if any(x in n for x in ("overlord", "royal warden", "lychguard", "praetorian")) or ("lord" in n and "destroyer" not in n):
            return "necron-overlord"
        if "immortals" in n:
            return "nec-immortal"
        if "cryptothrall" in n:
            return "nec-cryptothrall"
        return "necron-warriors"

    # T'au Empire — Distinct Gunships, Crisis Variants & Commanders!
    if faction == "T'au Empire":
        if "manta" in n:
            return "tau-manta"
        if "ta'unar" in n or "ta’unar" in n:
            return "tau-taunar"
        if "stormsurge" in n:
            return "tau-stormsurge"
        if "sky ray" in n:
            return "tau-sky-ray"
        if "piranha" in n:
            return "tau-piranha"
        if "devilfish" in n or "tetra" in n:
            return "tau-devilfish"
        if "hammerhead" in n:
            return "tau-hammerhead"
        if is_air:
            return "tau-aircraft"
        if "ghostkeel" in n:
            return "tau-ghostkeel"
        if any(x in n for x in ("riptide", "r'varna", "y'vahra")):
            return "riptide-battlesuit"
        if "broadside" in n:
            return "broadside-battlesuit"
        if is_veh and "BATTLESUIT" not in kw and not is_walk:
            return "tau-devilfish"
        if "farsight" in n:
            return "tau-farsight"
        if "shadowsun" in n:
            return "tau-shadowsun"
        if "coldstar" in n:
            return "tau-coldstar"
        if "enforcer" in n:
            return "tau-enforcer"
        if "commander" in n:
            return "tau-commander"
        if "sunforge" in n:
            return "tau-crisis-sunforge"
        if "fireknife" in n:
            return "tau-crisis-fireknife"
        if "stealth" in n:
            return "tau-stealth-suit"
        if "BATTLESUIT" in kw or "crisis" in n:
            return "crisis-battlesuit"
        if "krootox" in n:
            return "tau-krootox"
        if "lone-spear" in n:
            return "tau-kroot-lonespear"
        if "kroot hound" in n:
            return "tau-kroot-hound"
        if "shaper" in n:
            return "tau-kroot-shaper"
        if "kroot" in n:
            return "tau-kroot"
        if "vespid" in n:
            return "tau-vespid"
        if "cadre fireblade" in n:
            return "tau-cadre-fireblade"
        if "ethereal" in n:
            return "tau-ethereal"
        if "darkstrider" in n:
            return "tau-darkstrider"
        return "tau-fire-warrior"

    # Leagues of Votann
    if faction == "Leagues of Votann":
        if is_mounted or "pioneer" in n:
            return "lov-pioneer"
        if "sagitaur" in n:
            return "votann-sagitaur"
        if is_veh or any(x in n for x in ("hekaton", "kapricus")):
            return "votann-hekaton"
        if "iron-master" in n:
            return "lov-iron-master"
        if "thunderkyn" in n:
            return "lov-thunderkyn"
        if any(x in n for x in ("beserk", "cthonian")):
            return "lov-beserk"
        if "ûthar" in n or "uthar" in n or "destined" in n:
            return "lov-uthar"
        if "einhyr champion" in n:
            return "lov-einhyr-champ"
        if "grimnyr" in n:
            return "lov-grimnyr"
        if "steeljack" in n:
            return "lov-steeljack"
        if "buri" in n or "aegnirssen" in n:
            return "lov-buri"
        if any(x in n for x in ("hearthkyn", "yaegir")):
            return "lov-hearthkyn"
        if "kâhl" in n or "kahl" in n:
            return "lov-kahl"
        return "votann-hearthguard"

    # Genestealer Cults
    if faction == "Genestealer Cults":
        if is_mounted or "jackal" in n:
            return "gsc-atalan-jackal"
        if "ridgerunner" in n:
            return "gsc-ridgerunner"
        if is_veh or "goliath" in n:
            return "gsc-goliath"
        if "patriarch" in n or "genestealer" in n:
            return "gsc-patriarch"
        if "kelermorph" in n:
            return "gsc-kelermorph"
        if "magus" in n or "primus" in n:
            return "gsc-magus"
        if any(x in n for x in ("neophyte", "brood brother", "magus", "primus", "nexos", "kelermorph", "sanctus", "saboteur")):
            return "gsc-neophyte"
        if "metamorph" in n:
            return "gsc-metamorph"
        if "biophagus" in n or "iconward" in n:
            return "gsc-biophagus"
        if any(x in n for x in ("acolyte", "locus")):
            return "gsc-acolyte"
        return "aberrant"

    return "intercessor"


def build_weapons_for_datasheet(wargear_rows, loadout_html, start_models, comp_rows=None, option_rows=None):
    """Build clean 11th Ed weapon profiles with accurate per-role default active flags & profile groups."""
    loadout_low = strip_html(loadout_html).lower()
    options_low = " ".join(strip_html(o.get("description") or "") for o in (option_rows or [])).lower()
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
        is_ea = any(a["id"] == "EXTRA ATTACKS" for a in parse_wargear_abilities(r.get("description") or ""))
        parsed_names.append((r, wname, base_name, is_ea))
        group_counts[(base_name.lower(), (r.get("type") or "").strip().lower(), is_ea)] += 1

    group_first_seen = set()

    for r, wname, base_name, is_ea in parsed_names:
        wtype = (r.get("type") or "Ranged").strip().lower()
        phase = "fighting" if "melee" in wtype else "shooting"
        rng_raw = (r.get("range") or "").strip()
        if phase == "fighting" or rng_raw.lower() == "melee":
            rng = "Melee"
        elif rng_raw.upper() in ("N/A", "-", "UNLIMITED"):
            rng = "N/A"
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

        gkey = (base_name.lower(), wtype, is_ea)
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
        # For single-model units with twin/sponson optional weapons (e.g. "2 synaptic obliterators", "2 heavy bolters"),
        # read the exact multi-weapon count from Datasheets_options.csv instead of under-counting at 1!
        if not in_loadout and start_models == 1 and options_low and base_name:
            esc_opt = re.escape(base_name.lower().rstrip("s"))
            m_opt_q = re.search(r"\b([234])\s+" + esc_opt + r"s?\b", options_low)
            if m_opt_q:
                qty = int(m_opt_q.group(1))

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


def html_to_clauses(raw_html):
    """Split Wahapedia HTML into clean clause strings preserving <li> and <br> bullet boundaries."""
    if not raw_html:
        return []
    s = re.sub(r"<\s*li[^>]*>", "\n| ", raw_html, flags=re.I)
    s = re.sub(r"</\s*(?:li|p|div|tr|ul|ol)\s*>", "\n", s, flags=re.I)
    s = re.sub(r"<\s*br\s*/?\s*>", "\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    s = s.replace("’", "'").replace("–", "—").replace("“", '"').replace("”", '"').replace("\u2010", "-").replace("\u2011", "-").replace("\u2012", "-").replace("\u2212", "-")
    clauses = []
    for line in s.splitlines():
        line = re.sub(r"\s+", " ", line).strip()
        if line:
            clauses.append(line)
    return clauses


TARGET_KW_VOCAB = (
    "CHARACTER", "MONSTER", "VEHICLE", "INFANTRY", "PSYKER", "TITANIC",
    "FORTIFICATION", "MOUNTED", "BEAST", "SWARM", "FLY", "DAEMON",
    "WALKER", "PRIMARCH", "TERMINATOR", "BATTLESUIT",
)


def _extract_target_keywords(text):
    """Extract required or excluded target keywords from phrases like 'target an enemy MONSTER/VEHICLE unit'."""
    req = []
    excl = []
    # Excluded target keywords: MUST immediately follow an enemy/attack target phrase
    # (e.g. "targets a unit (excluding MONSTERS and VEHICLES)"), NEVER friendly-model exclusions
    # like "models in the bearer's unit (excluding CHARACTERS)" or "NECRONS model (excluding Monster models) from your army"!
    for m in re.finditer(r"excluding\s+([^).;]+)", text, flags=re.I):
        seg = m.group(1)
        # Skip non-target exclusions like "excluding [Psychic] attacks" or friendly-model exclusions
        if "attack" in seg.lower() or "weapon" in seg.lower() or "made by" in seg.lower():
            continue
        before_short = text[max(0, m.start() - 60):m.start()].lower().rstrip()
        after_short = text[m.end():m.end() + 95].lower()
        is_target_excl = bool(re.search(
            r"(?:targets?\s+(?:an?\s+)?(?:visible\s+|enemy\s+)?(?:units?|models?)|select\s+one\s+enemy\s+unit)\s*\($",
            before_short,
        ))
        if not is_target_excl:
            continue
        if "battle-shock" in after_short and not re.search(r"hit|wound|damage|attack|\+", after_short):
            continue
        for kw in TARGET_KW_VOCAB:
            if re.search(rf"\b{kw}S?\b", seg, flags=re.I) and kw not in excl:
                excl.append(kw)
    # Required target keywords: "target(s/ing) a(n) (enemy) CHARACTER/MONSTER/VEHICLE unit"
    for m in re.finditer(r"target(?:s|ing)?\s+(?:an?\s+)?(?:enemy\s+)?([A-Za-z0-9/,\-\s]{3,65}?)\s+(?:units?|models?)\b", text, flags=re.I):
        seg = m.group(1)
        seg_low = seg.lower()
        if "this " in seg_low or "friendly " in seg_low or "excluding" in seg_low:
            continue
        # Guard against "The target unit has FLY, ..., until your unit" spanning two "unit" tokens!
        if re.search(r"\b(?:unit|units|model|models|has|have|your)\b", seg_low):
            continue
        for kw in TARGET_KW_VOCAB:
            if re.search(rf"\b{kw}S?\b", seg, flags=re.I) and kw not in req and kw not in excl:
                req.append(kw)
    return req, excl


def _add_grant_ability(eff, ab_obj):
    """Append a weapon ability to eff['grantAbilities'] without duplicates."""
    lst = eff.setdefault("grantAbilities", [])
    for ex in lst:
        if ex.get("id") == ab_obj.get("id") and ex.get("keyword") == ab_obj.get("keyword") and ex.get("condition") == ab_obj.get("condition"):
            if ab_obj.get("value") and not ex.get("value"):
                ex["value"] = ab_obj["value"]
            return
    lst.append(ab_obj)


def _format_effect_summary(eff, phase):
    """Create a crisp human-readable combat badge summary from a parsed engine effect dict."""
    parts = []
    if eff.get("attacksMod"):
        v = eff["attacksMod"]
        parts.append(f"{'+' if v > 0 else ''}{v} A")
    if eff.get("strengthMod"):
        v = eff["strengthMod"]
        parts.append(f"{'+' if v > 0 else ''}{v} S")
    if eff.get("apMod"):
        v = eff["apMod"]
        parts.append(f"AP {v}" if v < 0 else f"AP +{v}")
    if eff.get("damageMod"):
        v = eff["damageMod"]
        parts.append(f"+{v} D")
    if eff.get("bsImprove"):
        parts.append(f"+{eff['bsImprove']} BS")
    if eff.get("wsImprove"):
        parts.append(f"+{eff['wsImprove']} WS")
    if eff.get("hitMod"):
        v = eff["hitMod"]
        parts.append(f"{'+' if v > 0 else ''}{v} Hit")
    if eff.get("woundMod"):
        v = eff["woundMod"]
        parts.append(f"{'+' if v > 0 else ''}{v} Wound")
    if eff.get("targetToughnessMod"):
        parts.append(f"{eff['targetToughnessMod']} Target T")
    if eff.get("critHitOn"):
        parts.append(f"Crit Hit {eff['critHitOn']}+")
    if eff.get("critWoundOn"):
        parts.append(f"Crit Wound {eff['critWoundOn']}+")
    if eff.get("hitReroll") == "ones":
        parts.append("RR Hit 1s")
    elif eff.get("hitReroll") == "failed":
        parts.append("RR Hits")
    if eff.get("woundReroll") == "ones":
        parts.append("RR Wound 1s")
    elif eff.get("woundReroll") == "failed":
        parts.append("RR Wounds")
    if eff.get("damageReroll"):
        parts.append("RR Dmg")
    for ga in eff.get("grantAbilities") or []:
        gid = ga.get("id", "")
        if gid == "ANTI":
            parts.append(f"[ANTI-{ga.get('keyword', '')} {ga.get('value', 4)}+]")
        elif ga.get("value"):
            parts.append(f"[{gid} {ga['value']}]")
        elif ga.get("condition"):
            parts.append(f"[{gid}: {ga['condition']}]")
        else:
            parts.append(f"[{gid}]")
    if eff.get("targetKeyword"):
        parts.append(f"vs {'/'.join(eff['targetKeyword'])}")
    elif eff.get("excludeTargetKeyword"):
        parts.append(f"vs non-{'/'.join(eff['excludeTargetKeyword'])}")
    if eff.get("condEffects"):
        for ce in eff["condEffects"]:
            ck = "/".join(ce.get("targetKeyword") or [])
            cp = []
            if ce.get("woundReroll") == "ones": cp.append("RR Wound 1s")
            elif ce.get("woundReroll"): cp.append("RR Wounds")
            if ce.get("hitReroll") == "ones": cp.append("RR Hit 1s")
            elif ce.get("hitReroll"): cp.append("RR Hits")
            if cp and ck:
                parts.append(f"+{'/'.join(cp)} vs {ck}")
    # Defensive parts
    if eff.get("toughnessMod"):
        parts.append(f"+{eff['toughnessMod']} T")
    if eff.get("woundsMod"):
        parts.append(f"+{eff['woundsMod']} W")
    if eff.get("setSv"):
        parts.append(f"{eff['setSv']}+ Sv")
    if eff.get("saveMod"):
        parts.append(f"+{eff['saveMod']} Save")
    if eff.get("grantInv"):
        parts.append(f"{eff['grantInv']}++ Inv")
    if eff.get("invRangedOnly"):
        parts.append(f"{eff['invRangedOnly']}++ Ranged Inv")
    if eff.get("grantFnp"):
        parts.append(f"FNP {eff['grantFnp']}+")
    if eff.get("grantLeaderFnp"):
        parts.append(f"Leader FNP {eff['grantLeaderFnp']}+ (vs Precision)")
    if eff.get("grantFnpMortal") and eff.get("grantFnpPsychic") and eff["grantFnpMortal"] == eff["grantFnpPsychic"]:
        parts.append(f"FNP {eff['grantFnpMortal']}+ vs Psychic/MW")
    else:
        if eff.get("grantFnpMortal"):
            parts.append(f"FNP {eff['grantFnpMortal']}+ vs MW")
        if eff.get("grantFnpPsychic"):
            parts.append(f"FNP {eff['grantFnpPsychic']}+ vs Psychic")
    if eff.get("grantStealth"):
        parts.append("Stealth")
    if eff.get("grantCover"):
        parts.append("Cover")
    if eff.get("loneOperativeRange"):
        parts.append(f'Lone Op {eff["loneOperativeRange"]}"')
    if eff.get("armorOfContempt"):
        parts.append("Worsen AP 1")
    if eff.get("defDamageMod") == "half":
        parts.append("Half Dmg")
    elif eff.get("defDamageMod") == "minus1":
        parts.append("-1 Dmg")
    if eff.get("defHitPenalty"):
        parts.append("-1 Hit (Def)")
    if eff.get("defHitPenaltyMelee"):
        parts.append("-1 Hit (Melee)")
    if eff.get("minusOneToWound"):
        parts.append("-1 Wound (Def)")
    if eff.get("woundModIfSGtT"):
        parts.append("-1 Wound if S>T")
    if eff.get("saveReroll") == "ones":
        parts.append("RR Save 1s")
    elif eff.get("saveReroll") == "failed":
        parts.append("RR Saves")
    if eff.get("fightsFirst"):
        parts.append("Fights First")
    if eff.get("ignoreEngagementForShooting"):
        parts.append("Shoot / [BLAST] in Engagement")
    elif eff.get("allowBlastInEngagement"):
        bw = eff.get("blastInEngagementWeapon")
        parts.append(f"{bw} [BLAST] OK in Engagement" if bw else "[BLAST] OK in Engagement")
    if eff.get("ignoreEngagedHitPenalty"):
        parts.append("No Engaged -1 Hit")
    if eff.get("blastSelfMwOn1"):
        parts.append("Hit 1 = 1 Self MW")
    if eff.get("fightOnDeathOn"):
        v = eff["fightOnDeathOn"]
        parts.append("Fight on Death" if v == 1 else f"Fight on Death {v}+")
    if eff.get("shootOnDeathOn"):
        v = eff["shootOnDeathOn"]
        parts.append("Shoot on Death" if v == 1 else f"Shoot on Death {v}+")

    if not parts:
        return ""
    if eff.get("psychicOnly") and not any("psychic" in p.lower() for p in parts):
        parts.append("(Psychic)")
    prefix = ""
    if phase == "shooting":
        prefix = "Ranged: "
    elif phase == "fighting":
        prefix = "Melee: "
    return prefix + ", ".join(parts)


OFF_KEYS = {
    "attacksMod", "strengthMod", "apMod", "damageMod", "hitMod", "woundMod",
    "bsImprove", "wsImprove", "critHitOn", "critWoundOn", "hitReroll",
    "woundReroll", "damageReroll", "grantAbilities", "targetToughnessMod",
    "allowBlastInEngagement", "blastInEngagementWeapon", "ignoreEngagedHitPenalty",
    "ignoreEngagementForShooting", "blastSelfMwOn1",
}
DEF_KEYS = {
    "toughnessMod", "woundsMod", "setSv", "saveMod", "grantInv", "invRangedOnly",
    "grantFnp", "grantLeaderFnp", "grantFnpMortal", "grantFnpPsychic", "grantStealth", "grantCover",
    "loneOperativeRange", "armorOfContempt", "defDamageMod", "defHitPenalty",
    "defHitPenaltyMelee", "minusOneToWound", "woundModIfSGtT", "saveReroll",
}


_NON_SELF_AURA_KWS = (
    "WAR DOG", "INFANTRY", "VEHICLE", "MONSTER", "BATTLELINE", "MOUNTED", "WALKER", "BEAST", "SWARM",
    "TERMAGANTS", "HORMAGAUNTS", "GARGOYLES", "GRETCHIN", "ARMIGER", "TERMINATOR", "DREADNOUGHT",
    "BATTLESUIT", "SKITARII", "KATAPHRON", "KASTELAN", "CANOPTEK", "RUBRIC", "TZAANGOR",
    "KHORNE BERZERKERS", "JAKHALS", "KROOT", "VESPID", "KABALITE", "WYCH", "WRACKS",
    "ASPECT WARRIOR", "WRAITH CONSTRUCT", "NEOPHYTE", "ACOLYTE", "POXWALKER", "PLAGUE MARINE",
)


def parse_11th_combat_effect(name, raw_html, is_enhancement=False, unit_keywords=None):
    """
    Unified 11th Edition Wahapedia Combat Effect Parser for Datasheet Abilities,
    Detachment Enhancements, and Leader Buffs.
    Parses clause-by-clause so enemy debuffs, Fire Overwatch, Advance/Charge rolls,
    and mortal/psychic-only FNP never cause false positives.
    """
    plain = strip_html(raw_html or "")
    clauses = html_to_clauses(raw_html or "")
    if not plain:
        return {
            "effect": {}, "role": "both", "phase": "both", "summary": "",
            "category": "reference", "defaultActive": False, "requiresCharge": False,
        }

    # For enhancements, strip the leading bearer restriction sentence ("ADEPTUS CUSTODES model only.")
    body_text = plain
    if is_enhancement:
        restr = extract_enhancement_restriction(plain)
        if restr and plain.startswith(restr):
            body_text = plain[len(restr):].lstrip(" .")
            if clauses and clauses[0].startswith(restr):
                c0 = clauses[0][len(restr):].lstrip(" .")
                clauses = ([c0] if c0 else []) + clauses[1:]

    blow = body_text.lower()
    nlow = (name or "").lower()

    # Early skip for pure non-combat tactical/stratagem/overwatch/fortification rules
    if (
        ("fire overwatch stratagem" in blow or "snap shooting" in blow)
        and "attacks that target this" not in blow
        and "feel no pain" not in blow
    ):
        return {
            "effect": {}, "role": "both", "phase": "both", "summary": "",
            "category": "reference", "defaultActive": False, "requiresCharge": False,
        }
    if "while an enemy unit is engaged with only fortification" in blow:
        return {
            "effect": {}, "role": "both", "phase": "both", "summary": "",
            "category": "reference", "defaultActive": False, "requiresCharge": False,
        }
    # Guard against "another friendly" / non-self keyword-mismatched friendly (Aura) buffs!
    if not is_enhancement and not re.search(r"while this (?:model|unit) is leading", blow):
        stripped_self_ref = re.sub(r"(?:within\s+\d+\"\s+of|visible\s+to)\s+this\s+(?:model|unit)", "", blow)
        if re.search(r"(?:while|when|each time)\s+another\s+friendly", blow) and not re.search(r"\b(?:this model|this unit|models? in this unit)\b", stripped_self_ref):
            return {
                "effect": {}, "role": "both", "phase": "both", "summary": "",
                "category": "reference", "defaultActive": False, "requiresCharge": False,
            }
        if unit_keywords:
            m_aura = re.search(r"while\s+a\s+friendly\s+([^,.]{2,70}?)\s+(?:unit|model)\s+is\s+(?:wholly\s+)?within\s+\d+\"", blow)
            if m_aura and not re.search(r"(?:and|or)\s+this\s+(?:model|unit)|this\s+unit'?s\s+attacks", blow):
                tgt_up = m_aura.group(1).upper()
                ukws_up = {str(k).upper() for k in unit_keywords if k}
                for rkw in _NON_SELF_AURA_KWS:
                    if re.search(rf"\b{re.escape(rkw)}\b", tgt_up):
                        if rkw not in ukws_up and not any(rkw in k for k in ukws_up):
                            return {
                                "effect": {}, "role": "both", "phase": "both", "summary": "",
                                "category": "reference", "defaultActive": False, "requiresCharge": False,
                            }
    # Pure enemy debuff after shooting/fighting ("select one enemy unit hit... that enemy unit has -1 to hit")
    if re.search(r"select one enemy unit.*?that (?:enemy )?unit (?:has|must|cannot|suffers)", blow) and not re.search(
        r"(?:this unit'?s|this model'?s|your unit'?s|that unit'?s|the bearer'?s|models in (?:this|that|your) unit'?s?)\s+(?:ranged |melee )?(?:attacks|weapons)"
        r"|each time (?:a model in (?:this|that|your|either of your) units?|the bearer|this model|your model) makes a(?:n)? (?:ranged |melee )?attack"
        r"|(?:ranged|melee) weapons equipped by (?:models in )?(?:this|that|your|the bearer'?s?)"
        r"|add \d+ to the (?:attacks|strength|damage|hit|wound)|improve the armour penetration",
        blow,
    ):
        # Allow debuffs that specifically buff OUR attacks targeting that marked enemy unit!
        if not re.search(r"(?:this unit's|your unit's|friendly .*? units'?)\s+(?:ranged |melee )?attacks that target that", blow):
            return {
                "effect": {}, "role": "both", "phase": "both", "summary": "",
                "category": "reference", "defaultActive": False, "requiresCharge": False,
            }

    # Detect phase from text
    has_melee = bool(re.search(r"\b(?:melee attacks?|melee weapons?|ranged and melee|weapon skill|in the fight phase|selected to fight|close combat)\b", blow))
    has_ranged = bool(re.search(r"\b(?:ranged attacks?|ranged weapons?|ranged and melee|ballistic skill|stealth|benefit of cover|in your shooting phase|selected to shoot|against ranged attacks)\b", blow))
    phase = "both"
    if has_melee and not has_ranged:
        phase = "fighting"
    elif has_ranged and not has_melee:
        phase = "shooting"

    eff = {}

    # Expand multi-sentence plain clauses into per-sentence sub-clauses so a trailing
    # enemy Battle-shock / Leadership / debuff sentence never poisons an earlier combat buff!
    expanded_clauses = []
    for raw_c in clauses:
        parts = re.split(r"(?<=[.!?])\s+(?=[A-Z•|])", raw_c.strip())
        for p in parts:
            if p.strip():
                expanded_clauses.append(p.strip())
    clauses = expanded_clauses

    # Track context across bullet lines ("This unit's melee attacks have:" -> "| +3 A." -> "| +2 S.")
    ctx_mode = "neutral"  # 'off' | 'def' | 'enemy_debuff' | 'neutral'
    ctx_once_clause = False
    has_unconditional_branch = False

    for raw_c in clauses:
        cl = raw_c.lstrip("|•- ").strip()
        clow = cl.lower()
        if not cl:
            continue

        # Skip secondary "Or:" upgrade clauses when we already parsed a base effect
        if clow.startswith("or:") and eff:
            continue
        # Skip "Once per battle" secondary clause inside a passive enhancement if passive effect already parsed
        # (e.g. Eagle's Eye: "+1 W" passive + once-per-battle 3++ -> keep +1 W passive, don't permanently grant 3++!)
        if "(once per battle" in clow and eff and is_enhancement:
            ctx_once_clause = True
            continue
        if ctx_once_clause and is_enhancement:
            continue

        # Update subject context when a new full sentence introduces a subject.
        # Check OUR attacks targeting a marked enemy ("Your unit's ranged attacks that target that unit") BEFORE def!
        is_our_attacks_on_marked = bool(re.search(
            r"(?:this unit'?s|this model'?s|the bearer'?s|your unit'?s|friendly [^.]{1,40} units'?)\s+(?:ranged |melee )?(?:attacks|weapons)\s+that\s+target\s+(?:that(?:\s+enemy|\s+marked)?|a\s+marked)\s+unit",
            clow,
        ))
        if is_our_attacks_on_marked or re.search(
            r"(?:this unit's|this model's|the bearer's|that unit's|that model's|your unit's|that weapon's|models in (?:this|that|your|the bearer's) unit'?s?)\s+(?:ranged |melee )?(?:attacks|weapons)"
            r"|each time (?:a model in (?:this|that|your|either of your) units?|the bearer|this model|your model|an? [^.]{1,40} model from your army) makes a(?:n)? (?:ranged |melee )?attack"
            r"|(?:ranged|melee) weapons equipped by",
            clow,
        ):
            ctx_mode = "off"
        elif re.search(
            r"(?:ranged |melee )?attacks? (?:that )?targets? (?:a model in )?(?:this|that|your|one of those|the bearer'?s?|friendly [^.]{1,40}) (?:units?|models?|bearer|psyker)"
            r"|(?:each time|when) (?:a |an )?(?:ranged |melee )?attacks? (?:is|are) allocated to (?:(?:a model in )?(?:this|that|your|the bearer'?s?) (?:unit|model|bearer|psyker)|the bearer\b)"
            r"|each time (?:a |an )?(?:ranged |melee )?attacks? (?:targets?|is made against) (?:(?:a model in )?(?:this|that|your|one of those|the bearer'?s?) (?:units?|models?|bearer|psyker|monster|vehicle)|the bearer\b)",
            clow,
        ):
            ctx_mode = "def"
        elif re.search(r"that enemy unit (?:has|suffers|must|is)|(?<!no other )enemy units within|enemy models within", clow) and not re.search(r"attacks that target that (?:enemy )?unit", clow):
            ctx_mode = "enemy_debuff"
        elif re.search(r"^(?:this unit|this model|the bearer|your unit|that unit|models in (?:this|that|your|the bearer's) unit)\s+(?:has|have|can|gains?)\b", clow):
            ctx_mode = "neutral"

        if ctx_mode == "enemy_debuff":
            continue

        # Skip pure roll-type clauses (advance, charge, battle-shock, leadership, desperate escape, hazard, CP)
        non_attack_roll = bool(
            re.search(r"\b(?:advance rolls?|charge rolls?|battle-shock|leadership|desperate escape|hazard rolls?|command points?|-1 cp|cp cost|heals?|regains?)\b", clow)
            and not re.search(r"\b(?:hit rolls?|wound rolls?|saving throws?|damage rolls?|insv|invulnerable|feel no pain|stealth|lone operative|improve the armour penetration|add \d+ to the (?:attacks|strength|damage)|\[)\b", clow)
        )
        if non_attack_roll:
            continue

        # --- A. DEFENSIVE PATTERNS (explicitly incoming attacks OR intrinsic defensive stats) ---
        is_def_clause = ctx_mode == "def" or (
            not is_our_attacks_on_marked
            and bool(re.search(r"(?:ranged |melee )?attacks? (?:that )?targets? (?:(?:a model in )?(?:this|that|your|one of those|the bearer'?s?) (?:units?|models?|bearer)|the bearer\b)|attacks? (?:is|are) allocated to (?:(?:a model in )?(?:this|that|your|the bearer'?s?) (?:unit|model|bearer)|the bearer\b)", clow))
        )

        if is_def_clause:
            if re.search(r"(?:s(?:trength)?\s+(?:characteristic\s+.*?is\s+)?greater than|higher than).*?(?:-1 to|subtract 1 from)\s+(?:the\s+)?wound rolls?", clow) or re.search(r"(?:-1 to|subtract 1 from)\s+(?:the\s+)?wound rolls?.*?strength.*?greater", clow):
                eff["woundModIfSGtT"] = -1
            elif re.search(r"(?:-1 to|subtract 1 from)\s+(?:the\s+)?wound rolls?", clow):
                eff["minusOneToWound"] = True
            if re.search(r"(?:-1 to|subtract 1 from)\s+(?:the\s+)?hit rolls?", clow):
                if re.search(r"\bmelee\s+attacks?\b", clow) and not re.search(r"\branged\s+attacks?\b", clow):
                    eff["defHitPenaltyMelee"] = -1
                else:
                    eff["defHitPenalty"] = -1
            if re.search(r"(?:-\d+\s+ap\b|worsen\s+(?:the\s+)?(?:armour penetration|ap)\b.*?by\s+\d+)", clow):
                eff["armorOfContempt"] = True
            if re.search(r"halve\s+the\s+damage", clow):
                eff["defDamageMod"] = "half"
            elif re.search(r"(?:-\d+\s+d\b|subtract\s+1\s+from\s+the\s+damage)", clow):
                if eff.get("defDamageMod") != "half":
                    eff["defDamageMod"] = "minus1"

        # Intrinsic defensive traits (valid in neutral or def clauses, NOT enemy debuffs)
        # Iterate EVERY FNP match in the clause so dual rules like "Feel No Pain 6+, and Feel No Pain 4+ against mortal wounds"
        # set BOTH grantFnp=6 AND grantFnpMortal=4 cleanly without mis-scoping the base 6+ FNP!
        for m_fnp_any in re.finditer(r"feel\s+no\s+pain\s+(\d)\+", clow):
            v = int(m_fnp_any.group(1))
            if 2 <= v <= 6:
                tail = clow[m_fnp_any.end():m_fnp_any.end() + 72]
                tail_clause = re.split(r"[.;]|,\s*(?:which\s+is\s+improved|and\s+(?:the\s+)?feel\s+no\s+pain)|\bwhich\s+is\s+improved\b|\band\s+(?:the\s+)?feel\s+no\s+pain\b", tail)[0]
                has_mw_scope = bool(re.search(r"\bagainst\b[^.]{0,65}\bmortal\s+wounds?", tail_clause))
                has_psy_scope = bool(re.search(r"\bagainst\b[^.]{0,65}\bpsychic\s+attacks?", tail_clause))
                if not (has_mw_scope or has_psy_scope):
                    # Also handle leading-scope phrasing like "against mortal wounds, models have Feel No Pain 4+"
                    head = clow[max(0, m_fnp_any.start() - 48):m_fnp_any.start()]
                    if re.search(r"\bagainst\b[^.]{0,45}\bmortal\s+wounds?", head) and "and the" not in head[-12:]:
                        has_mw_scope = True
                    if re.search(r"\bagainst\b[^.]{0,45}\bpsychic\s+attacks?", head) and "and the" not in head[-12:]:
                        has_psy_scope = True
                if has_mw_scope or has_psy_scope:
                    if has_mw_scope:
                        eff["grantFnpMortal"] = min(eff.get("grantFnpMortal", 7), v)
                    if has_psy_scope:
                        eff["grantFnpPsychic"] = min(eff.get("grantFnpPsychic", 7), v)
                elif re.search(r"(?:that\s+(?:character\s+)?model\s+has|that\s+character\s+has|other\s+character\s+models?\s+attached\s+to\s+that\s+unit\s+have)\s+the\s+feel\s+no\s+pain", clow):
                    eff["grantLeaderFnp"] = min(eff.get("grantLeaderFnp", 7), v)
                else:
                    eff["grantFnp"] = min(eff.get("grantFnp", 7), v)

        m_inv = re.search(r"\b(\d)\+\s*(?:insv|invulnerable\s+save)", clow)
        if m_inv and "cannot use" not in clow and "ignore" not in clow and "the target unit has" not in clow:
            v = int(m_inv.group(1))
            if 2 <= v <= 6:
                if "against ranged" in clow:
                    eff["invRangedOnly"] = min(eff.get("invRangedOnly", 7), v)
                else:
                    eff["grantInv"] = min(eff.get("grantInv", 7), v)

        m_sv = re.search(r"(?:\b([23])\+\s*sv\b|save\s+characteristic\s+of\s+([23])\+)", clow)
        if m_sv:
            v = int(m_sv.group(1) or m_sv.group(2))
            eff["setSv"] = min(eff.get("setSv", 7), v)

        if re.search(r"(?:\+1|add\s+1)\s+to\s+saving\s+throws?", clow) and "battle-shock" not in clow:
            eff["saveMod"] = 1

        if re.search(r"\bstealth\b", clow) and not re.search(r"(?:loses?|cannot|ignore|excluding)\s+(?:the\s+)?stealth", clow):
            eff["grantStealth"] = True

        if "benefit of cover" in clow and "ignores cover" not in clow and "not fully visible" not in clow and "cannot have" not in clow:
            eff["grantCover"] = True

        m_ranged_lim = re.search(r"only be selected as the target of a ranged attack if the attacking model is within\s+(\d+)\s*[\"\u201d\u2033]?", clow)
        if m_ranged_lim:
            eff["loneOperativeRange"] = max(eff.get("loneOperativeRange", 0), int(m_ranged_lim.group(1)))
        else:
            m_lo = re.search(r"\b(?:has|have|gains?)\s*:?\s*(?:stealth\s*)?(?:the\s+)?lone\s+operative(?:\s+(\d+)\s*[\"\u201d\u2033]?)?", clow)
            if (
                m_lo
                and not re.search(r"\bif\s+(?:this|that|your|the)\s+(?:unit|model|bearer)\s+has\s+(?:the\s+)?lone\s+operative\b", clow)
                and not re.search(r"(?:do\s+not|does\s+not|cannot|loses?|ignores?|excluding)\s+(?:have\s+)?(?:the\s+)?lone\s+operative", clow)
            ):
                eff["loneOperativeRange"] = max(eff.get("loneOperativeRange", 0), int(m_lo.group(1) or 12))

        if re.search(r"\bfights?\s+first\b", clow) and "loses" not in clow and "cannot" not in clow:
            eff["fightsFirst"] = True

        if re.search(r"re-roll\s+(?:a\s+|an\s+)?saving\s+throws?\s+of\s+1", clow):
            eff["saveReroll"] = "ones"
        elif re.search(r"re-roll\s+(?:a\s+|an\s+|the\s+)?saving\s+throws?", clow) and "cannot re-roll" not in clow:
            eff["saveReroll"] = "failed"

        # +N W / +N T on bearer/model/unit (exclude heals & mortal wounds!)
        if "heal" not in clow and "regain" not in clow and "mortal wound" not in clow:
            m_w = re.search(r"(?:\+(\d+)\s+w\b|add\s+(\d+)\s+to\s+(?:the\s+)?(?:bearer's\s+|this model's\s+|models in this unit's\s+)?wounds\s+characteristic)", clow)
            if m_w:
                v = int(m_w.group(1) or m_w.group(2))
                if 1 <= v <= 6:
                    eff["woundsMod"] = max(eff.get("woundsMod", 0), v)
            m_t = re.search(r"(?:\+(\d+)\s+t\b|add\s+(\d+)\s+to\s+(?:the\s+)?(?:bearer's\s+|this model's\s+|models in this unit's\s+)?toughness\s+characteristic)", clow)
            if m_t:
                v = int(m_t.group(1) or m_t.group(2))
                if 1 <= v <= 4:
                    eff["toughnessMod"] = max(eff.get("toughnessMod", 0), v)

        # Fight on Death / Shoot on Death (never on "another friendly" triggers; handle combined "shoot or fight"!)
        if not re.search(r"another\s+friendly", clow):
            if ("do not remove" in clow or "destroyed by a melee attack" in clow or "destroyed by an attack" in clow) and ("has not fought" in clow or "fight after" in clow or "can fight" in clow or "shoot or fight" in clow):
                mf = re.search(r"on a (\d)\+", clow)
                eff["fightOnDeathOn"] = int(mf.group(1)) if mf else 1
            if ("do not remove" in clow or "is destroyed" in clow) and ("shoot after" in clow or "can shoot" in clow or "shoot or fight" in clow or "shoot using normal shooting" in clow):
                ms = re.search(r"on a (\d)\+", clow)
                eff["shootOnDeathOn"] = int(ms.group(1)) if ms else 1

        # --- B. OFFENSIVE PATTERNS (skip when explicitly inside a defensive incoming-attack clause!) ---
        if is_def_clause:
            continue

        # 1. Compact 11th Ed multi-stat boosts: "+1 A, S and D", "+2 S, AP and D", "+1 A and S", "+3 A", "+1 AP"
        for ms in re.finditer(r"\+(\d+)\s+((?:(?:ap|[asd])\b(?:\s*,\s*|\s+and\s+)?)+)", clow):
            val = int(ms.group(1))
            if val <= 0 or val > 6:
                continue
            stat_tokens = re.findall(r"\b(?:ap|[asd])\b", ms.group(2))
            # Guard against "+1 A" matching inside "+1 advance" or "+1 S" inside "+1 saving"
            after_pos = ms.end()
            tail = clow[after_pos:after_pos + 16]
            if len(stat_tokens) == 1 and re.match(r"^\s*(?:to\s+|inch|\"|cp|oc|ld|m\b)", tail):
                continue
            for tok in stat_tokens:
                if tok == "a" and "purifying flame" not in blow:
                    eff["attacksMod"] = max(eff.get("attacksMod", 0), val)
                elif tok == "s":
                    eff["strengthMod"] = max(eff.get("strengthMod", 0), val)
                elif tok == "ap":
                    eff["apMod"] = min(eff.get("apMod", 0), -val)
                elif tok == "d":
                    eff["damageMod"] = max(eff.get("damageMod", 0), val)

        # 2. Classic prose stat boosts (single & multi-stat: "add N to the Attacks and Strength characteristics", "improve the Strength, Attacks, Armour Penetration and Damage characteristics ... by 1", "improve the Armour Penetration of that attack by 1")
        for mp in re.finditer(
            r"(?:add\s+(\d+)\s+to|improve)\s+(?:the\s+)?(?:bearer'?s\s+|this model'?s\s+)?((?:(?:attacks|strength|armour penetration|damage|ballistic skill|weapon skill|wounds|toughness|leadership|save)(?:\s*,\s*|\s+and\s+)?)+)(?:\s+characteristics?)?(?:[^.]{0,80}?by\s+(\d+))?",
            clow,
        ):
            val_s = mp.group(1) or mp.group(3)
            if not val_s:
                continue
            val = int(val_s)
            if val <= 0 or val > 6:
                continue
            stat_phrase = mp.group(2)
            if "attacks" in stat_phrase and "purifying flame" not in blow:
                eff["attacksMod"] = max(eff.get("attacksMod", 0), val)
            if "strength" in stat_phrase:
                eff["strengthMod"] = max(eff.get("strengthMod", 0), val)
            if "armour penetration" in stat_phrase:
                eff["apMod"] = min(eff.get("apMod", 0), -val)
            if "damage" in stat_phrase:
                eff["damageMod"] = max(eff.get("damageMod", 0), val)
            if "ballistic skill" in stat_phrase:
                eff["bsImprove"] = max(eff.get("bsImprove", 0), val)
            if "weapon skill" in stat_phrase:
                eff["wsImprove"] = max(eff.get("wsImprove", 0), val)
            if "wounds" in stat_phrase and "mortal" not in clow and "heal" not in clow:
                eff["woundsMod"] = max(eff.get("woundsMod", 0), val)
            if "toughness" in stat_phrase:
                eff["toughnessMod"] = max(eff.get("toughnessMod", 0), val)
            if "save" in stat_phrase and "invulnerable" not in stat_phrase:
                eff["saveMod"] = max(eff.get("saveMod", 0), val)
        m_bs = re.search(r"\+(\d+)\s+bs\b", clow)
        if m_bs:
            eff["bsImprove"] = max(eff.get("bsImprove", 0), int(m_bs.group(1)))
        m_ws = re.search(r"\+(\d+)\s+ws\b", clow)
        if m_ws:
            eff["wsImprove"] = max(eff.get("wsImprove", 0), int(m_ws.group(1)))

        # 3. Hit & Wound roll modifiers
        if re.search(r"(?:\+1|add\s+1)\s+to\s+(?:the\s+)?hit\s+rolls?(?:\s+and\s+(?:the\s+)?wound\s+rolls?)?", clow):
            eff["hitMod"] = 1
            if re.search(r"hit\s+rolls?\s+and\s+(?:the\s+)?wound\s+rolls?", clow):
                eff["woundMod"] = 1
        if re.search(r"(?:\+1|add\s+1)\s+to\s+(?:the\s+)?wound\s+rolls?", clow):
            eff["woundMod"] = 1

        # 4. Hit / Wound / Damage re-rolls (strictly ignore 'cannot re-roll')
        if "cannot re-roll" not in clow:
            if re.search(r"re-roll\s+(?:a\s+|an\s+)?hit\s+and\s+wound\s+rolls?\s+of\s+1", clow):
                eff["hitReroll"] = eff.get("hitReroll") or "ones"
                eff["woundReroll"] = eff.get("woundReroll") or "ones"
            elif re.search(r"re-roll\s+(?:the\s+|a\s+|an\s+)?hit\s+rolls?\s+and\s+(?:the\s+|a\s+|an\s+)?wound\s+rolls?", clow):
                eff["hitReroll"] = "failed"
                eff["woundReroll"] = "failed"
            if re.search(r"re-roll\s+(?:a\s+|an\s+)?hit\s+rolls?\s+of\s+1", clow):
                if eff.get("hitReroll") != "failed":
                    eff["hitReroll"] = "ones"
            elif re.search(r"re-roll\s+(?:a\s+|an\s+|the\s+)?hit\s+rolls?", clow):
                eff["hitReroll"] = "failed"
            if re.search(r"re-roll\s+(?:a\s+|an\s+)?wound\s+rolls?\s+of\s+1", clow):
                if eff.get("woundReroll") != "failed":
                    eff["woundReroll"] = "ones"
            elif re.search(r"re-roll\s+(?:a\s+|an\s+|the\s+)?wound\s+rolls?", clow):
                eff["woundReroll"] = "failed"
            if re.search(r"re-roll\s+(?:a\s+|an\s+|the\s+)?damage\s+rolls?(?:\s+of\s+1)?", clow):
                eff["damageReroll"] = True

        # 5. Critical Hit / Wound thresholds (5+)
        if re.search(r"(?:hit\s+rolls?\s+of\s+5\+.*?critical\s+hit|critical\s+hits?\s+on\s+(?:an\s+)?(?:unmodified\s+)?(?:hit\s+roll\s+of\s+)?5\+)", clow):
            eff["critHitOn"] = 5
        if re.search(r"(?:wound\s+rolls?\s+of\s+5\+.*?critical\s+wound|critical\s+wounds?\s+on\s+(?:an\s+)?(?:unmodified\s+)?(?:wound\s+roll\s+of\s+)?5\+)", clow):
            eff["critWoundOn"] = 5

        # 6. Bracketed Weapon Abilities ([LETHAL HITS], [SUSTAINED HITS X], [DEVASTATING WOUNDS], [IGNORES COVER], [LANCE], [PRECISION], [TWIN-LINKED], [CLEAVE X], [ANTI-X Y+], etc.)
        # Guard against defensive FNP clauses mentioning incoming "[DEVASTATING WOUNDS]" attacks (e.g. Seer Council Runes of Warding)!
        if "loses" not in clow and not is_def_clause and "feel no pain" not in clow and "caused by attacks with" not in clow:
            cl_for_tags = re.sub(r"\(\s*excluding\s+\[[^\]]+\][^)]*\)", "", cl, flags=re.IGNORECASE)
            for mb in re.finditer(r"\[([^\]]+)\]", cl_for_tags):
                tag_raw = mb.group(1).strip()
                tlow = tag_raw.lower()
                cond = None
                if ":" in tag_raw:
                    left, right = tag_raw.split(":", 1)
                    tag_raw = left.strip()
                    tlow = tag_raw.lower()
                    cond = right.strip().upper().replace("NON-", "non-")
                if tlow == "lethal hits":
                    ab = {"id": "LETHAL HITS"}
                    if cond: ab["condition"] = cond
                    _add_grant_ability(eff, ab)
                elif tlow == "devastating wounds":
                    ab = {"id": "DEVASTATING WOUNDS"}
                    if cond: ab["condition"] = cond
                    _add_grant_ability(eff, ab)
                elif tlow == "ignores cover":
                    _add_grant_ability(eff, {"id": "IGNORES COVER"})
                elif tlow == "lance":
                    _add_grant_ability(eff, {"id": "LANCE"})
                elif tlow == "precision":
                    _add_grant_ability(eff, {"id": "PRECISION"})
                elif tlow == "twin-linked":
                    _add_grant_ability(eff, {"id": "TWIN-LINKED"})
                elif tlow == "assault":
                    _add_grant_ability(eff, {"id": "ASSAULT"})
                elif tlow == "heavy":
                    _add_grant_ability(eff, {"id": "HEAVY"})
                elif tlow.startswith("sustained hits"):
                    msu = re.search(r"sustained\s+hits\s+([0-9d+]+)", tlow)
                    val = msu.group(1).upper() if msu else 1
                    if isinstance(val, str) and val.isdigit(): val = int(val)
                    ab = {"id": "SUSTAINED HITS", "value": val}
                    if cond: ab["condition"] = cond
                    _add_grant_ability(eff, ab)
                elif tlow.startswith("cleave"):
                    mcl = re.search(r"cleave\s+([0-9d+]+)", tlow)
                    val = mcl.group(1).upper() if mcl else 1
                    if isinstance(val, str) and val.isdigit(): val = int(val)
                    _add_grant_ability(eff, {"id": "CLEAVE", "value": val})
                elif tlow.startswith("rapid fire"):
                    mrf = re.search(r"rapid\s+fire\s+([0-9d+]+)", tlow)
                    val = mrf.group(1).upper() if mrf else 1
                    if isinstance(val, str) and val.isdigit(): val = int(val)
                    _add_grant_ability(eff, {"id": "RAPID FIRE", "value": val})
                elif tlow.startswith("melta"):
                    mml = re.search(r"melta\s+([0-9d+]+)", tlow)
                    val = mml.group(1).upper() if mml else 1
                    if isinstance(val, str) and val.isdigit(): val = int(val)
                    _add_grant_ability(eff, {"id": "MELTA", "value": val})
                elif tlow.startswith("anti-"):
                    man = re.match(r"^anti-(.+?)\s+(\d)\+?$", tlow)
                    if man:
                        _add_grant_ability(eff, {"id": "ANTI", "keyword": man.group(1).strip().upper(), "value": int(man.group(2))})

    # Official 11th Ed Engagement Range Shooting & [BLAST] Special-Ability Overrides
    # (Line-breaker, Siege Shield, Close-quarters Warfare, Point-Blank Barrage, Callous Sacrifice, Ficklefire, All Is Rot)
    if "engagement range" in blow:
        m_wep_blast = re.search(
            r"when making ranged attacks with its ([^,.;]+?),\s*this model can target enemy units within engagement range",
            blow,
        )
        if m_wep_blast:
            eff["allowBlastInEngagement"] = True
            eff["blastInEngagementWeapon"] = m_wep_blast.group(1).strip()
        if (
            re.search(r"when making ranged attacks with blast weapons[^.]*can target enemy units within engagement range", blow)
            or re.search(r"blast weapons[^.]*can target enemy units within engagement range", blow)
        ):
            eff["allowBlastInEngagement"] = True
            eff.pop("blastInEngagementWeapon", None)
        if re.search(r"not considered to be within engagement range[^.]*(?:selecting targets|resolving attacks)[^.]*ranged weapons", blow):
            eff["ignoreEngagementForShooting"] = True
            eff["allowBlastInEngagement"] = True
            eff.pop("blastInEngagementWeapon", None)
            if "and resolving attacks with" in blow:
                eff["ignoreEngagedHitPenalty"] = True
        if re.search(r"does not suffer the penalty to (?:its|their) hit rolls for (?:making ranged attacks while|being within engagement range)", blow):
            eff["ignoreEngagedHitPenalty"] = True
        if re.search(r"blast weapon[^.]*unmodified hit roll of 1[^.]*suffers 1 mortal wound", blow):
            eff["blastSelfMwOn1"] = True

    # Cross-sentence Fight-on-Death / Shoot-on-Death check (e.g. Leman Russ Commander & Krieg Heavy Weapons Squad
    # split "do not remove ... on a 2+/3+" and "can shoot" across two sentences!)
    if not re.search(r"another\s+friendly", blow):
        if "do not remove" in blow and ("has not fought" in blow or "fight after" in blow or "can fight" in blow or "shoot or fight" in blow) and "fightOnDeathOn" not in eff:
            mf = re.search(r"on\s+a\s+(\d)\+", blow)
            eff["fightOnDeathOn"] = int(mf.group(1)) if mf else 1
        if "do not remove" in blow and ("shoot after" in blow or "can shoot" in blow or "shoot or fight" in blow or "shoot using normal shooting" in blow) and "shootOnDeathOn" not in eff:
            ms = re.search(r"on\s+a\s+(\d)\+", blow)
            eff["shootOnDeathOn"] = int(ms.group(1)) if ms else 1

    if not eff:
        return {
            "effect": {}, "role": "both", "phase": "both", "summary": "",
            "category": "reference", "defaultActive": False, "requiresCharge": False,
        }

    # Check target keyword restriction (apply only if offensive effect exists & text doesn't have an unconditional base before 'Or:')
    has_off = any(k in eff for k in OFF_KEYS)
    has_def = any(k in eff for k in DEF_KEYS)
    has_both_spec = bool(eff.get("fightsFirst") or eff.get("fightOnDeathOn") or eff.get("shootOnDeathOn"))

    if has_off and not re.search(r"\bor\s*:", blow):
        req_kw, excl_kw = _extract_target_keywords(body_text)
        if req_kw:
            # Check if an unconditional base combat buff precedes a secondary "if (the target / that attack) ... <KW>" clause!
            m_cond = re.search(
                r"(?:and\s*,?\s*|\.\s+)if\s+(?:the\s+target\s+of\s+that\s+attack|that\s+attack\s+targets?)\b",
                blow,
            )
            if m_cond and re.search(r"(?:re-roll|add\s+1|improve|\+\d+|\[)", blow[:m_cond.start()]):
                cond_tail = blow[m_cond.start():]
                # If base is hitReroll and conditional tail adds woundReroll (e.g. Ordo Malleus Destroy the Daemonic), split cleanly into condEffects!
                if eff.get("hitReroll") and eff.get("woundReroll") and "wound roll" in cond_tail and "wound roll" not in blow[:m_cond.start()]:
                    cond_wr = eff.pop("woundReroll")
                    eff["condEffects"] = [{"targetKeyword": req_kw, "woundReroll": cond_wr}]
                # Otherwise keep base effect unconditional (e.g. D-Cannon Platform Structural Collapse: RR Dmg 1 base, full RR vs TITANIC)
            else:
                eff["targetKeyword"] = req_kw
        elif excl_kw:
            eff["excludeTargetKeyword"] = excl_kw

    # Tag Psychic-weapon-only offensive & defensive buffs
    if has_off and not eff.get("grantFnpPsychic") and not eff.get("grantFnpMortal"):
        if re.search(r"\b(?:psychic\s+weapons?\s+equipped\s+by|for\s+psychic\s+attacks?|makes?\s+a\s+psychic\s+attack|characteristic(?:s)?\s+of\s+(?:ranged\s+|melee\s+)?psychic\s+weapons?)\b", blow):
            if not re.search(r"hit\s+by\s+one\s+or\s+more\s+psychic\s+attacks|excluding\s+psychic", blow):
                eff["psychicOnly"] = True
    if has_def and (eff.get("defHitPenalty") or eff.get("defHitPenaltyMelee") or eff.get("minusOneToWound")) and not eff.get("grantFnpPsychic") and not eff.get("grantFnpMortal"):
        if re.search(r"\b(?:each\s+time\s+a\s+psychic\s+attack\s+targets|makes?\s+a\s+psychic\s+attack)\b", blow):
            eff["psychicOnly"] = True

    if has_both_spec or (has_off and has_def):
        role = "both"
    elif has_def:
        role = "defender"
    else:
        role = "attacker"

    # Special phase refinement for pure ranged-only Invuln or ranged-only Stealth/Cover
    if role == "defender" and eff.get("invRangedOnly") and not any(k in eff for k in ("grantInv", "grantFnp", "defDamageMod", "armorOfContempt", "setSv", "woundsMod", "toughnessMod", "defHitPenalty", "minusOneToWound", "woundModIfSGtT", "saveReroll")):
        phase = "shooting"

    # Determine requiresCharge & required vs optional classification!
    requires_charge = bool(re.search(r"made\s+a\s+charge\s+move|charge\s+bonus|charged\s+this\s+turn", blow))
    optional_reason = ""
    if re.search(r"once\s+per\s+battle|twice\s+per\s+battle|once\s+per\s+turn|once\s+per\s+phase|you\s+can\s+use\s+this\s+ability", blow) or "once per battle" in nlow:
        optional_reason = "Once per battle / Activate"
    elif "psychic roll" in blow or "psychic level" in nlow or re.search(r"roll\s+one\s+d6:\s*on\s+a\s+1", blow):
        optional_reason = "Psychic Power"
    elif "select one of the following" in blow or "choose one" in blow:
        optional_reason = "Choose Stance"
    elif "riled up" in blow:
        optional_reason = "While Riled Up (Waaagh!)"
    elif re.search(r"within\s+range\s+of\s+an\s+objective|objective\s+marker", blow):
        optional_reason = "On Objective"
    elif re.search(r"below\s+(?:half|starting)[\s-]strength|lost\s+one\s+or\s+more\s+wounds|damaged", blow):
        optional_reason = "Damaged / Below Strength"
    elif re.search(r"roll\s+one\s+d6\s+for\s+that\s+unit\.\s*on\s+a\s+\d\+|while\s+a\s+model\s+is\s+affected\s+by\s+this\s+ability", blow):
        optional_reason = "Situational"
    elif re.search(
        r"within\s+(?:3|6|9|12|18|24)\"|closest\s+eligible|hidden\s+unit|battle-shocked|ingress\s+move|disembarked|remained\s+stationary|advanced|fell\s+back|doctrine|oath\s+of\s+moment|afflicted|empowered|shadow\s+of\s+chaos",
        re.sub(r"if\s+the\s+attacking\s+model\s+is\s+within\s+\d+\s*[\"\u201d\u2033]?", "", blow),
    ):
        optional_reason = "Situational"
    elif requires_charge:
        optional_reason = "On Charge"

    # Classification:
    #  - 'required' (defaultActive=True): Always-on passive combat traits (Stealth, FNP, -1 D, +1 Hit, RR Hits, etc.)
    #    AND automatic charge-gated passive traits (they auto-apply ONLY when 'Charged This Turn' is toggled on!).
    #  - 'optional' (defaultActive=False): Once-per-battle, Psychic, Objective, Riled Up, Situational, Stance choices.
    if optional_reason and optional_reason != "On Charge":
        category = "optional"
        default_active = False
    else:
        category = "required"
        default_active = True

    res = {
        "effect": eff,
        "role": role,
        "phase": phase,
        "summary": _format_effect_summary(eff, phase),
        "category": category,
        "defaultActive": default_active,
        "requiresCharge": requires_charge,
    }
    if optional_reason:
        res["optionalReason"] = optional_reason
    return res


# Official 11th Edition Optional Faction Army Rule combat toggles (keyed by Wahapedia type=='Faction' ability name!)
FACTION_ARMY_RULE_TOGGLES = {
    "combat doctrines": [
        {
            "id": "oath-of-moment", "name": "Oath of Moment (Hit Re-roll)", "role": "attacker", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "RR Hits",
            "description": "Space Marines Army Rule: Re-roll Hit rolls targeting your Oath of Moment target.",
            "effect": {"hitReroll": "failed"},
        },
        {
            "id": "oath-codex-wound", "name": "Oath of Moment (+1 Wound)", "role": "attacker", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "+1 Wound",
            "description": "Space Marines Army Rule: +1 to Wound rolls against your Oath of Moment target.",
            "effect": {"woundMod": 1},
        },
        {
            "id": "sm-devastator-doctrine", "name": "Devastator Doctrine ([ASSAULT])", "role": "attacker", "phase": "shooting",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "Ranged: [ASSAULT]",
            "description": "11th Ed Combat Doctrines: This unit's ranged attacks gain [ASSAULT].",
            "effect": {"grantAbilities": [{"id": "ASSAULT"}]},
        },
    ],
    "dark pacts": [
        {
            "id": "dark-pacts-sustained", "name": "Dark Pacts — Sustained Hits 1", "role": "attacker", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "[SUSTAINED HITS 1]",
            "description": "Chaos Space Marines Army Rule: Weapons gain [SUSTAINED HITS 1] until end of phase (Leadership test).",
            "effect": {"grantAbilities": [{"id": "SUSTAINED HITS", "value": 1}]},
        },
        {
            "id": "dark-pacts-lethal", "name": "Dark Pacts — Lethal Hits", "role": "attacker", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "[LETHAL HITS]",
            "description": "Chaos Space Marines Army Rule: Weapons gain [LETHAL HITS] until end of phase (Leadership test).",
            "effect": {"grantAbilities": [{"id": "LETHAL HITS"}]},
        },
    ],
    "waaagh!": [
        {
            "id": "waaagh-riled-up", "name": "Waaagh! — Riled Up (5++ Inv)", "role": "both", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "5++ Inv, Ranged [ASSAULT]",
            "description": "11th Ed Orks Army Rule: While Riled Up, this unit has 5+ Invulnerable Save and ranged attacks have [ASSAULT].",
            "effect": {"grantInv": 5, "grantAbilities": [{"id": "ASSAULT"}]},
        },
    ],
    "martial ka'tah": [
        {
            "id": "katah-dacatarai", "name": "Martial Ka'tah — Dacatarai", "role": "attacker", "phase": "fighting",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "Melee: [SUSTAINED HITS 1]",
            "description": "Adeptus Custodes Army Rule: Melee weapons gain [SUSTAINED HITS 1] while in Dacatarai stance.",
            "effect": {"grantAbilities": [{"id": "SUSTAINED HITS", "value": 1}]},
        },
        {
            "id": "katah-rendax", "name": "Martial Ka'tah — Rendax", "role": "attacker", "phase": "fighting",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "Melee: [LETHAL HITS]",
            "description": "Adeptus Custodes Army Rule: Melee weapons gain [LETHAL HITS] while in Rendax stance.",
            "effect": {"grantAbilities": [{"id": "LETHAL HITS"}]},
        },
    ],
    "blessings of khorne": [
        {
            "id": "khorne-sustained", "name": "Blessings — Martial Excellence", "role": "attacker", "phase": "fighting",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "Melee: [SUSTAINED HITS 1]",
            "description": "World Eaters Army Rule: Melee weapons gain [SUSTAINED HITS 1].",
            "effect": {"grantAbilities": [{"id": "SUSTAINED HITS", "value": 1}]},
        },
        {
            "id": "khorne-lethal", "name": "Blessings — Warp Blades", "role": "attacker", "phase": "fighting",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "Melee: [LETHAL HITS]",
            "description": "World Eaters Army Rule: Melee weapons gain [LETHAL HITS].",
            "effect": {"grantAbilities": [{"id": "LETHAL HITS"}]},
        },
        {
            "id": "khorne-fod", "name": "Blessings — Total Carnage", "role": "both", "phase": "fighting",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "Fight on Death 4+",
            "description": "World Eaters Army Rule: Destroyed models that have not fought can Fight on Death on a 4+.",
            "effect": {"fightOnDeathOn": 4},
        },
    ],
    "nurgle's gift (aura)": [
        {
            "id": "nurgles-gift-afflicted", "name": "Nurgle's Gift — Afflicted (-1 T)", "role": "attacker", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "-1 Target T",
            "description": "Death Guard Army Rule: Afflicted enemy units within Contagion Range suffer -1 Toughness.",
            "effect": {"targetToughnessMod": -1},
        },
        {
            "id": "nurgles-gift-skullsquirm", "name": "Nurgle's Gift — Rattlejoint (+1 AP)", "role": "attacker", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "AP -1 vs Afflicted",
            "description": "Death Guard Army Rule (Rattlejoint Ague): Worsen Afflicted target's Save by 1 (equivalent to AP -1).",
            "effect": {"apMod": -1},
        },
    ],
    "synapse": [
        {
            "id": "tyranid-synapse", "name": "Synapse Range (+1 S Melee)", "role": "attacker", "phase": "fighting",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "Melee: +1 S",
            "description": "Tyranids Army Rule: While within 6\" of a friendly Synapse model, add 1 to melee Strength.",
            "effect": {"strengthMod": 1},
        },
    ],
    "for the greater good": [
        {
            "id": "tau-ftgg-guided", "name": "For the Greater Good — Guided", "role": "attacker", "phase": "shooting",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "Ranged: +1 BS, [IGNORES COVER]",
            "description": "T'au Empire Army Rule: Guided unit shooting a Spotted enemy improves BS by 1 and gains [IGNORES COVER].",
            "effect": {"bsImprove": 1, "grantAbilities": [{"id": "IGNORES COVER"}]},
        },
    ],
    "doctrina imperatives": [
        {
            "id": "adm-protector", "name": "Protector Imperative (+1 BS, Heavy)", "role": "attacker", "phase": "shooting",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "Ranged: +1 BS, [HEAVY]",
            "description": "Adeptus Mechanicus Army Rule: Ranged weapons improve BS by 1 and gain [HEAVY].",
            "effect": {"bsImprove": 1, "grantAbilities": [{"id": "HEAVY"}]},
        },
        {
            "id": "adm-conqueror", "name": "Conqueror Imperative (+1 WS, AP -1)", "role": "attacker", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "+1 WS, AP -1, [ASSAULT]",
            "description": "Adeptus Mechanicus Army Rule: Melee improves WS by 1, ranged gains [ASSAULT], and attacks improve AP by 1.",
            "effect": {"wsImprove": 1, "apMod": -1, "grantAbilities": [{"id": "ASSAULT"}]},
        },
    ],
    "voice of command": [
        {
            "id": "am-order-take-aim", "name": "Order: Take Aim! (+1 BS)", "role": "attacker", "phase": "shooting",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "Ranged: +1 BS",
            "description": "Astra Militarum Order: Improve Ballistic Skill of ranged weapons by 1.",
            "effect": {"bsImprove": 1},
        },
        {
            "id": "am-order-fix-bayonets", "name": "Order: Fix Bayonets! (+1 WS)", "role": "attacker", "phase": "fighting",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "Melee: +1 WS",
            "description": "Astra Militarum Order: Improve Weapon Skill of melee weapons by 1.",
            "effect": {"wsImprove": 1},
        },
    ],
    "power from pain": [
        {
            "id": "dru-pfp-empowered", "name": "Power from Pain — Empowered", "role": "attacker", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "RR Hits",
            "description": "Drukhari Army Rule: Spend a Pain Token to Empower this unit and re-roll Hit rolls.",
            "effect": {"hitReroll": "failed"},
        },
    ],
    "prioritised efficiency": [
        {
            "id": "lov-hostile-acq", "name": "Hostile Acquisition (+1 Hit)", "role": "attacker", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "+1 Hit",
            "description": "Leagues of Votann Army Rule (<7 YP): +1 to Hit rolls against enemy units within range of an objective.",
            "effect": {"hitMod": 1},
        },
        {
            "id": "lov-fortify-takeover", "name": "Fortify Takeover (-1 Wound if S>T)", "role": "defender", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "-1 Wound if S>T",
            "description": "Leagues of Votann Army Rule (7+ YP): Incoming attacks with S > T suffer -1 to Wound rolls.",
            "effect": {"woundModIfSGtT": -1},
        },
    ],
    "code chivalric": [
        {
            "id": "ik-lay-low", "name": "Code Chivalric — Lay Low the Tyrants", "role": "attacker", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "RR Hit 1s, RR Wound 1s",
            "description": "Imperial Knights Army Rule: Re-roll Hit rolls of 1 and Wound rolls of 1.",
            "effect": {"hitReroll": "ones", "woundReroll": "ones"},
        },
    ],
    "cabal of sorcerers": [
        {
            "id": "ts-twist-of-fate", "name": "Cabal Ritual — Twist of Fate (AP -1)", "role": "attacker", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "AP -1 (Ritual)",
            "description": "Thousand Sons Army Rule (Cabal of Sorcerers): Improve AP of attacks targeting the afflicted enemy unit by 1 (or 2 on high roll).",
            "effect": {"apMod": -1},
        },
        {
            "id": "ts-destinys-ruin", "name": "Cabal Ritual — Destiny's Ruin (RR Hit 1s)", "role": "attacker", "phase": "both",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "RR Hit 1s (Ritual)",
            "description": "Thousand Sons Army Rule (Cabal of Sorcerers): Re-roll Hit rolls of 1 against the targeted enemy unit.",
            "effect": {"hitReroll": "ones"},
        },
    ],
    "harbingers of dread": [
        {
            "id": "ck-harbingers-dread", "name": "Harbingers of Dread — Darkness", "role": "defender", "phase": "shooting",
            "category": "optional", "isArmyRule": True, "defaultActive": False, "optionalReason": "Army Rule",
            "summary": "Stealth vs enemy shooting beyond 12″",
            "description": "While Darkness is active, this unit gains Stealth against enemy units shooting from more than 12″ away in their Shooting phase.",
            "effect": {"stealthBeyond": 12},
        },
    ],
}


def parse_unit_abilities(ds_ab_rows, abils_ref, display_faction="", keywords=None):
    """
    Extract ALL functional 11th Ed combat abilities (Needed/Built-In vs Optional/Situational),
    official Core & Faction tags, official optional Faction Army Rules, and ALL Datasheet/Wargear abilities!
    """
    abilities = []
    seen = set()
    damaged_at = None
    faction_rule_keys = set()
    core_tags = []
    core_seen = set()
    faction_tags = []
    faction_seen = set()
    ref_count = 0

    for r in ds_ab_rows:
        atype = (r.get("type") or "").strip()
        ab_id = (r.get("ability_id") or "").strip()
        aname = strip_html(r.get("name") or abils_ref.get(ab_id, ""))
        param = strip_html(r.get("parameter") or "")
        raw_desc = r.get("description") or ""
        desc = strip_html(raw_desc)

        if not aname:
            continue
        low = aname.lower()

        if atype == "Faction":
            faction_rule_keys.add(low)
            flbl = f"{aname} {param}".strip() if param else aname
            if flbl.lower() not in faction_seen:
                faction_seen.add(flbl.lower())
                faction_tags.append(flbl)
            continue

        if atype == "Core":
            clbl = f"{aname} {param}".strip() if param else aname
            if clbl.lower() not in core_seen:
                core_seen.add(clbl.lower())
                core_tags.append(clbl)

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
                "phase": "shooting",
                "category": "required",
                "defaultActive": True,
                "summary": "Cover BS-1, blocks [IGNORES COVER]",
                "description": "11th Ed Core Rule (24.18): Unit has Benefit of Cover (BS -1) and blocks [IGNORES COVER].",
                "effect": {"grantStealth": True},
            })
        elif low == "fights first" and "fights-first" not in seen:
            seen.add("fights-first")
            abilities.append({
                "id": "core-fights-first",
                "name": "Fights First",
                "role": "both",
                "phase": "fighting",
                "category": "required",
                "defaultActive": True,
                "summary": "Fights First",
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
                    "phase": "both",
                    "category": "required",
                    "defaultActive": True,
                    "summary": f"FNP {val}+",
                    "description": f"Each time this model would lose a wound, roll a D6: on a {val}+, that wound is not lost.",
                    "effect": {"grantFnp": val},
                })
        elif atype in ("Datasheet", "Wargear", "Datasheet (Psychic)", "Psychic", "Primarch") and desc:
            if low in seen or low in ("leader", "support", "deep strike", "scouts", "infiltrators", "lone operative", "deadly demise", "firing deck", "hover"):
                continue
            seen.add(low)

            # Handle dual-stance "select one of the following" abilities (e.g. Bladeguard +1 Hit Melee OR -1 Hit Def)
            clauses = html_to_clauses(raw_desc)
            if "select one of the following" in desc.lower() and any(c.lstrip("|•- ").lower().startswith("or:") for c in clauses):
                bullet_opts = [c.lstrip("|•- ").strip() for c in clauses if c.startswith("|") or c.lstrip("|•- ").lower().startswith("or:")]
                emitted_any = False
                for bi, btxt in enumerate(bullet_opts[:3]):
                    clean_b = re.sub(r"^or:\s*", "", btxt, flags=re.I).strip()
                    p_opt = parse_11th_combat_effect(aname, clean_b, is_enhancement=False, unit_keywords=keywords)
                    if p_opt["effect"]:
                        emitted_any = True
                        short_lbl = p_opt["summary"] or f"Option {bi + 1}"
                        abilities.append({
                            "id": f"ds-{slugify(aname)[:26]}-{bi + 1}",
                            "name": f"{aname} ({short_lbl})",
                            "role": p_opt["role"],
                            "phase": p_opt["phase"],
                            "category": "optional",
                            "defaultActive": False,
                            "optionalReason": "Choose Stance",
                            "summary": p_opt["summary"],
                            "description": desc,
                            "effect": p_opt["effect"],
                        })
                if emitted_any:
                    continue

            parsed = parse_11th_combat_effect(aname, raw_desc, is_enhancement=False, unit_keywords=keywords)
            if not parsed["effect"]:
                if atype != "Primarch" and ref_count >= 8:
                    continue
                if atype != "Primarch":
                    ref_count += 1
            ab_obj = {
                "id": "ds-" + slugify(aname)[:32],
                "name": aname,
                "role": parsed["role"],
                "phase": parsed["phase"],
                "category": "optional" if (atype == "Primarch" and parsed["effect"]) else parsed["category"],
                "defaultActive": False if atype == "Primarch" else parsed["defaultActive"],
                "description": desc,
                "effect": parsed["effect"],
            }
            if parsed["summary"]:
                ab_obj["summary"] = parsed["summary"]
            if parsed["requiresCharge"]:
                ab_obj["requiresCharge"] = True
            if atype == "Primarch" and parsed["effect"]:
                ab_obj["optionalReason"] = "Psychic Power" if "psychic level" in low else "Primarch / Pick"
            elif parsed.get("optionalReason"):
                ab_obj["optionalReason"] = parsed["optionalReason"]
            abilities.append(ab_obj)

    # Attach official Optional Faction Army Rule toggles based on the datasheet's exact Wahapedia Faction rules
    kw_set = set((k or "").upper() for k in (keywords or []))
    if display_faction == "Astra Militarum" and ("REGIMENT" in kw_set or "SQUADRON" in kw_set):
        faction_rule_keys.add("voice of command")
    if display_faction in ("Space Marines", "Blood Angels", "Dark Angels", "Space Wolves", "Black Templars", "Deathwatch") and "ADEPTUS ASTARTES" in kw_set:
        faction_rule_keys.add("combat doctrines")

    added_ids = {a["id"] for a in abilities}
    for fkey in sorted(faction_rule_keys):
        for tmpl in FACTION_ARMY_RULE_TOGGLES.get(fkey, []):
            if tmpl["id"] not in added_ids:
                added_ids.add(tmpl["id"])
                abilities.append(json.loads(json.dumps(tmpl)))

    return abilities, damaged_at, core_tags, faction_tags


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

        raw_desc_html = r.get("description") or ""
        parsed = parse_11th_combat_effect(name, raw_desc_html, is_enhancement=True)
        eff = parsed["effect"]
        role = parsed["role"] if eff else "both"
        phase = parsed["phase"] if eff else "both"
        summary = parsed["summary"] if parsed["summary"] else (det or "Detachment Ability")
        item = {
            "id": app_id,
            "name": name,
            "faction": fname,
            "detachment": det,
            "pts": pts,
            "role": role,
            "phase": phase,
            "summary": summary,
            "description": desc,
            "effect": eff,
        }
        if parsed.get("requiresCharge"):
            item["requiresCharge"] = True
        if parsed.get("optionalReason"):
            item["optionalReason"] = parsed["optionalReason"]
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
    s = s.replace("’", "'").replace("–", "—").replace("“", '"').replace("”", '"').replace("\u2010", "-").replace("\u2011", "-").replace("\u2012", "-").replace("\u2212", "-")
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
        ("adeptus titanicus|warhoundtitan", "chaos knights|chaoswarhoundtitan"),
        ("adeptus titanicus|reavertitan", "chaos knights|chaosreavertitan"),
        ("adeptus titanicus|warbringernemesistitan", "chaos knights|chaoswarbringernemesistitan"),
        ("adeptus titanicus|warlordtitan", "chaos knights|chaoswarlordtitan"),
    ]
    for src_k, dst_k in wg_aliases:
        if src_k in wargear_rules and dst_k not in wargear_rules:
            wargear_rules[dst_k] = wargear_rules[src_k]

    # Dedicated dual-kit variant: Seraptek Heavy Construct with Synaptic Obliterators (2x Synaptic Obliterators + 2x Transdimensional Projectors default!)
    base_ser_wg = wargear_rules.get("necrons|seraptekheavyconstruct")
    if base_ser_wg:
        wargear_rules["necrons|seraptekheavyconstructwithsynapticobliterators"] = {
            "l": "This model is equipped with: 2 synaptic obliterators; 2 transdimensional projectors; titanic forelimbs.",
            "d": [{"all": True, "i": [
                {"n": "synaptic obliterator", "q": 2},
                {"n": "transdimensional projector", "q": 2},
                {"n": "titanic forelimbs", "q": 1},
            ]}],
            "o": [{
                "k": "replace",
                "t": "This model's 2 synaptic obliterators and 2 transdimensional projectors can be replaced with 2 singularity generators.",
                "s": {"t": "all", "l": "This model"},
                "r": [{"n": "synaptic obliterator", "q": 2}, {"n": "transdimensional projector", "q": 2}],
                "c": [{"l": "2 singularity generators", "i": [{"n": "singularity generator", "q": 2}]}],
            }],
            **({"c": base_ser_wg["c"]} if base_ser_wg.get("c") else {}),
        }

    return wargear_rules


def parse_transport_rule(transport_html, firing_deck_val):
    """Parse official 11th Edition Wahapedia Transport Capacity & Firing Deck X rules into structured enforcement data."""
    txt = strip_html(transport_html or "")
    fd = max(0, parse_int(firing_deck_val, 0)) if firing_deck_val else 0
    if not txt and fd <= 0:
        return None

    m_cap = re.search(r"transport capacity of[:\s]*(\d+)\s+([^.]+)", txt, flags=re.I)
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

    # Excluded keywords / unit names (and conditional exclusions like "cannot transport YNNARI models (excluding ASURYANI/YVRAINE/THE VISARCH)")
    excluded = []
    excluded_cond = []

    def _split_tokens(raw_seg):
        s = re.sub(r"\bmodels?\b", "", raw_seg, flags=re.I)
        s = re.sub(r"^\s*the\s+", "", s, flags=re.I).strip(" .;:()")
        out = []
        if not s:
            return out
        for part in re.split(r"\s*/\s*|\s*,\s*|\s+or\s+|\s+and\s+", s, flags=re.I):
            p = re.sub(r"^\s*the\s+", "", part.strip(" .;:()"), flags=re.I).upper()
            if p and len(p) >= 3 and p not in out:
                out.append(p)
        return out

    def _add_excl(raw_seg):
        for p in _split_tokens(raw_seg):
            if p not in excluded:
                excluded.append(p)

    # Split each sentence so nested "(excluding ...)" inside a "cannot transport ..." sentence
    # becomes an exception (exclCond.unless) instead of being wrongly added to `excl`!
    for sent in re.split(r"(?<=[.!?])\s+", txt):
        if re.search(r"cannot transport\b", sent, flags=re.I):
            for m_ct in re.finditer(r"cannot transport\s+(.+?)(?=(?:,?\s*(?:and\s+)?(?:it|this model)\s+cannot transport\b)|[.!?]|$)", sent, flags=re.I):
                seg = m_ct.group(1).strip().rstrip(".,;")
                if not seg:
                    continue
                if re.search(r"models?\s+that\s+can\s+fly\b", seg, flags=re.I):
                    if "FLY" not in excluded:
                        excluded.append("FLY")
                    continue
                m_cond = re.search(r"^(.*?)\(\s*excluding\s+([^)]+)\)", seg, flags=re.I)
                if m_cond:
                    pre_raw = m_cond.group(1).strip(" ,;.")
                    unless_toks = _split_tokens(m_cond.group(2))
                    # Split leading unconditional items (e.g. "Jump Pack models or Ynnari models")
                    parts_pre = re.split(r"\s*,\s*|\s+or\s+|\s+and\s+", pre_raw, flags=re.I)
                    parts_pre = [x.strip() for x in parts_pre if x.strip()]
                    if len(parts_pre) > 1:
                        for unc in parts_pre[:-1]:
                            _add_excl(unc)
                        cond_kw_list = _split_tokens(parts_pre[-1])
                    else:
                        cond_kw_list = _split_tokens(pre_raw)
                    for ckw in cond_kw_list:
                        excluded_cond.append({"kw": ckw, "unless": unless_toks})
                else:
                    _add_excl(seg)
        else:
            for m_ex2 in re.finditer(r"\(\s*excluding\s+([^)]+)\)", sent, flags=re.I):
                _add_excl(m_ex2.group(1))

    # Multi-space models: "Each Mega Armour/Jump Pack model takes [up] the space of 2 models."
    space_costs = []
    seen_sc = set()
    for m_sc in re.finditer(r"each\s+([^.]+?)\s+models?\s+takes?\s+(?:up\s+)?the\s+space\s+of\s+(\d+)\s+models?", txt, flags=re.I):
        raw_who = m_sc.group(1).strip()
        if re.search(r"wounds\s+characteristic", raw_who, flags=re.I):
            continue
        sp = int(m_sc.group(2))
        for part in re.split(r"\s*/\s*|\s*,\s*|\s+or\s+|\s+and\s+", raw_who, flags=re.I):
            kw = re.sub(r"\bmodels?\b", "", part, flags=re.I).strip(" .;:()").upper()
            if kw and len(kw) >= 3 and kw not in seen_sc:
                seen_sc.add(kw)
                space_costs.append({"kw": kw, "sp": sp})

    sc_wounds_gt = None
    m_wgt = re.search(r"wounds\s+characteristic\s+of\s+more\s+than\s+(\d+)\s+takes?\s+(?:up\s+)?the\s+space\s+of\s+(\d+)\s+models?", txt, flags=re.I)
    if m_wgt:
        sc_wounds_gt = {"gt": int(m_wgt.group(1)), "sp": int(m_wgt.group(2))}

    obj = {"fd": fd, "cap": cap, "t": txt}
    if req_kws:
        obj["req"] = req_kws
    if req_any_kws:
        obj["reqAny"] = req_any_kws
    if allowed_units:
        obj["allow"] = allowed_units
    if excluded:
        obj["excl"] = excluded
    if excluded_cond:
        obj["exclCond"] = excluded_cond
    if space_costs:
        obj["sc"] = space_costs
    if sc_wounds_gt:
        obj["scWoundsGt"] = sc_wounds_gt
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
    if "t'au empire|manta" not in transports or (transports["t'au empire|manta"].get("cap") or 0) < 200:
        transports["t'au empire|manta"] = {
            "fd": 0,
            "cap": 200,
            "t": "This model has a transport capacity of 200 T'AU EMPIRE INFANTRY models (plus up to 4 DEVILFISH, HAMMERHEAD or SKY RAY models and 8 BATTLESUIT models).",
            "req": ["INFANTRY"],
        }
    return transports, fd_by_ds


def _parse_stratagem_combat_effect(name, raw_html, sec, phase_str):
    """Extract live Dice Arena combat effect from a Core or Detachment Stratagem's EFFECT section."""
    eff_text = sec.get("effect") or ""
    if not eff_text:
        return None
    # Prefer raw HTML fragment after EFFECT: so <li> bullets survive clause splitting!
    m_eff = re.search(r"EFFECT\s*:\s*(.*)$", raw_html or "", flags=re.I | re.S)
    eff_src = m_eff.group(1) if m_eff else eff_text
    eff_src = re.split(r"RESTRICTIONS?\s*:", eff_src, maxsplit=1, flags=re.I)[0]
    parsed = parse_11th_combat_effect(name, eff_src, is_enhancement=False)
    # Explicit official Core Stratagem overrides where exact wording uses concise Core jargon
    nlow = (name or "").strip().lower()
    if nlow == "smokescreen":
        parsed = {
            "effect": {"grantStealth": True, "grantCover": True},
            "role": "defender", "phase": "shooting",
            "summary": "Ranged: Stealth & Benefit of Cover (BS -1)",
            "requiresCharge": False,
        }
    elif nlow == "epic challenge":
        parsed = {
            "effect": {"grantAbilities": [{"id": "PRECISION"}]},
            "role": "attacker", "phase": "fighting",
            "summary": "Melee: [PRECISION] (Snipe Enemy Leader)",
            "requiresCharge": False,
        }
    elif nlow == "go to ground":
        parsed = {
            "effect": {"grantInv": 6, "grantCover": True},
            "role": "defender", "phase": "shooting",
            "summary": "Ranged: 6++ Inv & Benefit of Cover",
            "requiresCharge": False,
        }
    elif nlow == "armour of contempt":
        parsed = {
            "effect": {"armorOfContempt": True},
            "role": "defender", "phase": "both",
            "summary": "Worsen Incoming AP by 1",
            "requiresCharge": False,
        }

    if not parsed.get("effect"):
        return None

    # Refine combatPhase using the Stratagem's official phase metadata when parser left 'both'
    plow = (phase_str or "").lower()
    cphase = parsed.get("phase") or "both"
    eff_chk = parsed.get("effect") or {}
    has_ranged_eff = bool(eff_chk.get("grantStealth") or eff_chk.get("grantCover") or eff_chk.get("invRangedOnly") or eff_chk.get("bsImprove"))
    has_melee_eff = bool(eff_chk.get("defHitPenaltyMelee") or eff_chk.get("wsImprove"))
    if cphase == "both" and not (has_ranged_eff and has_melee_eff):
        if "shooting" in plow and "fight" not in plow and not has_melee_eff:
            cphase = "shooting"
        elif "fight" in plow and "shooting" not in plow and not has_ranged_eff:
            cphase = "fighting"

    out = {
        "combatEffect": parsed["effect"],
        "combatRole": parsed["role"],
        "combatPhase": cphase,
        "combatSummary": parsed["summary"] or _format_effect_summary(parsed["effect"], cphase),
    }
    if parsed.get("requiresCharge"):
        out["requiresCharge"] = True
    return out


def extract_detachment_battleline_grants(rules):
    """Extract official 11th Ed Detachment Rules that grant the BATTLELINE keyword (expanding max copies from 3 -> 6)."""
    grants = []
    seen = set()

    def split_targets(raw):
        txt = re.sub(r"^[•\-\*\s]+", "", raw or "").strip()
        # Strip leading conditional / boilerplate clauses if they leaked into capture
        txt = re.sub(r"^.*?(?:if you select this detachment,?\s*|while using [^,]+,\s*)", "", txt, flags=re.I)
        txt = re.sub(r"^(?:friendly\s+)+", "", txt, flags=re.I).strip()
        parts = re.split(r"\s*/\s*|\s+\band\b\s+|\s*,\s*", txt, flags=re.I)
        out = []
        for p in parts:
            p = re.sub(r"^(?:friendly\s+)+", "", p.strip(), flags=re.I).strip(" .;:•-")
            if not p or len(p) < 3 or len(p) > 60:
                continue
            if re.match(r"^(?:when|while|each|if|your|that|this|in|at)\b", p, flags=re.I):
                continue
            out.append(p)
        return out

    def parse_warlord_req(cond_txt):
        if not cond_txt:
            return []
        m = re.search(r"if\s+(?:a\s+)?(?:friendly\s+)?([A-Za-z0-9'\-\s]+?)\s+model\s+is\s+your\s+warlord", cond_txt, flags=re.I)
        if not m:
            return []
        phrase = m.group(1).strip().upper()
        # Split composite requirement like "MILITARUM TEMPESTUS OFFICER" -> ["MILITARUM TEMPESTUS", "OFFICER"]
        reqs = []
        if phrase.endswith(" OFFICER"):
            reqs.append(phrase[:-len(" OFFICER")].strip())
            reqs.append("OFFICER")
        elif phrase.endswith(" CHARACTER"):
            reqs.append(phrase[:-len(" CHARACTER")].strip())
            reqs.append("CHARACTER")
        else:
            reqs.append(phrase)
        return [r for r in reqs if r]

    def clean_label(raw_t):
        low = raw_t.strip().lower()
        if low == "kroot carnivore":
            return "Kroot Carnivores"
        words = raw_t.strip().split()
        out_w = []
        for idx, w in enumerate(words):
            if idx > 0 and w.lower() in ("with", "of", "the", "and", "in", "on"):
                out_w.append(w.lower())
            elif "-" in w:
                out_w.append("-".join(seg.capitalize() for seg in w.split("-")))
            else:
                out_w.append(w.capitalize())
        return " ".join(out_w)

    for r in (rules or []):
        desc = r.get("description") or ""
        rname = r.get("name") or ""
        if "battleline" not in desc.lower():
            continue

        # Normalize bullet/line breaks for multi-bullet patterns (e.g., Bridgehead Strike & Warrior Bioform Onslaught)
        # 1. Multi-bullet form: "<Clause> <TARGETS> units have:\n• ...\n• BATTLELINE."
        for m in re.finditer(
            r"(?:^|[\n\.])([^\n\.]*?)\b([A-Za-z0-9'\-/\s]{3,110}?)\s+(?:units?|models?)\s+(?:from your army\s+)?(?:have|gain)\s*:\s*((?:\n+\s*[•\-]\s*[^\n]+)+)",
            desc,
            flags=re.I,
        ):
            prefix, raw_tgt, bullets = m.group(1), m.group(2), m.group(3)
            if not re.search(r"[•\-]\s*(?:the\s+)?battleline(?:\s+keyword)?\s*\.?(?:\n|$)", bullets, flags=re.I):
                continue
            wl_reqs = parse_warlord_req(prefix + " " + raw_tgt)
            # Clean raw_tgt after last comma if conditional clause preceded it
            clean_tgt = raw_tgt.split(",")[-1] if "," in raw_tgt else raw_tgt
            targets = split_targets(clean_tgt)
            if targets:
                norm_t = [t.lower() for t in targets]
                sig = (tuple(norm_t), tuple(wl_reqs))
                if sig not in seen:
                    seen.add(sig)
                    g = {
                        "targets": norm_t,
                        "labels": [clean_label(t) for t in targets],
                        "ruleName": rname,
                    }
                    if wl_reqs:
                        g["requiresWarlordKeywords"] = wl_reqs
                    grants.append(g)

        # 2. Inline form: "[Friendly] <TARGETS> units/models [from your army] have/gain [the] BATTLELINE [keyword]"
        for line in re.split(r"[\n]+", desc):
            if "battleline" not in line.lower():
                continue
            for m in re.finditer(
                r"(?:^|[.;•])\s*([^.;•\n]*?)\b([A-Za-z0-9'\-/\s]{3,110}?)\s+(?:units?|models?)\s+(?:from your army\s+)?(?:have|gain)\s+(?:the\s+)?battleline(?:\s+keyword)?\b",
                line,
                flags=re.I,
            ):
                prefix, raw_tgt = m.group(1), m.group(2)
                # Guard against false matches like "while a friendly BATTLELINE unit..."
                if re.search(r"\b(?:when|while|each time)\b", raw_tgt, flags=re.I):
                    continue
                wl_reqs = parse_warlord_req(prefix + " " + raw_tgt)
                clean_tgt = raw_tgt.split(",")[-1] if "," in raw_tgt else raw_tgt
                targets = split_targets(clean_tgt)
                if targets:
                    norm_t = [t.lower() for t in targets]
                    sig = (tuple(norm_t), tuple(wl_reqs))
                    if sig not in seen:
                        seen.add(sig)
                        g = {
                            "targets": norm_t,
                            "labels": [clean_label(t) for t in targets],
                            "ruleName": rname,
                        }
                        if wl_reqs:
                            g["requiresWarlordKeywords"] = wl_reqs
                        grants.append(g)

    return grants


def extract_detachment_mustering_rules(dname, faction, rules):
    """Extract 11th Ed Detachment mutual-exclusion tags, Chapter restrictions, Houndpack War Dogs, and Allied unit caps."""
    excl_tags = []
    chap_restrict = None
    allied = None
    special = {}

    full_txt = "\n".join((r.get("description") or "") for r in (rules or []))
    low = full_txt.lower()

    # 1. Exclusive tag (e.g., "This detachment has the MUTANT tag and cannot be taken with another MUTANT detachment.")
    for m in re.finditer(r"this detachment has the\s+([A-Z0-9\- ]+?)\s+tag and cannot be taken with another", full_txt, flags=re.I):
        tag = m.group(1).strip().upper()
        if tag and tag not in excl_tags:
            excl_tags.append(tag)

    # 2. Space Marine Chapter restriction (e.g., "Restrictions: Your army can include Blood Angels units, but it cannot include any ADEPTUS ASTARTES units drawn from any other Chapter.")
    cm = re.search(r"your army can include\s+([A-Za-z' ]+?)\s+units,\s*but it cannot include any\s+ADEPTUS ASTARTES\s+units drawn from any other chapter", full_txt, flags=re.I)
    if cm:
        chap_restrict = cm.group(1).strip().title()
        # Normalize official chapter keyword casing
        chap_map = {
            "Adeptus Astartes Deathwatch": "Deathwatch",
            "Blood Angels": "Blood Angels",
            "Dark Angels": "Dark Angels",
            "Space Wolves": "Space Wolves",
            "Black Templars": "Black Templars",
            "Ultramarines": "Ultramarines",
            "Imperial Fists": "Imperial Fists",
            "Salamanders": "Salamanders",
            "Iron Hands": "Iron Hands",
            "Raven Guard": "Raven Guard",
            "White Scars": "White Scars",
        }
        chap_restrict = chap_map.get(chap_restrict, chap_restrict)

    # 3. Houndpack Lance (Chaos Knights): Must include 3+ War Dogs; up to 3 War Dogs gain CHARACTER (Warlord + Enhancements!)
    if dname.lower() == "houndpack lance" or ("your army must include three or more war dog units" in low and "select three war dog units" in low):
        special["minWarDogs"] = 3
        special["maxCharWarDogs"] = 3

    # 4. Devoted of Ynnead (Aeldari): Yvraine and/or The Yncarne required + Warlord
    if dname.lower() == "devoted of ynnead" or "must include yvraine and/or the yncarne" in low:
        special["requireOneOfWarlord"] = ["Yvraine", "The Yncarne"]

    # 5. Shadow Legion (Chaos Daemons): No Daemon Prince or Epic Hero except Be'lakor + Allied Heretic Astartes
    if dname.lower() == "shadow legion":
        special["forbidNames"] = ["Daemon Prince", "Daemon Prince with Wings", "Daemon Prince of Chaos", "Daemon Prince of Chaos with Wings"]
        special["forbidEpicHeroesExcept"] = ["Be'lakor"]
        allied = {
            "label": "Heretic Astartes Allies (Shadow Legion)",
            "sourceFactions": ["Chaos Space Marines"],
            "allowedNames": [
                "Chaos Lord", "Chaos Lord in Terminator Armour", "Chaos Lord with Jump Pack",
                "Chaos Terminator Squad", "Chosen", "Dark Apostle", "Havocs", "Legionaries",
                "Master of Possession", "Possessed", "Raptors", "Sorcerer",
                "Sorcerer in Terminator Armour", "Warp Talons",
            ],
            "allowedKeywords": ["DAMNED"],
            "ptsCaps": {"incursion": 500, "strike-force": 1000, "onslaught": 1500},
            "forbidWarlord": True,
        }
    elif dname.lower() == "brood brother auxilia":
        allied = {
            "label": "Brood Brothers (Astra Militarum Allies)",
            "sourceFactions": ["Astra Militarum"],
            "excludedKeywords": ["AIRCRAFT", "COMMISSAR", "EPIC HERO", "MILITARUM TEMPESTUS", "OGRYN", "RATLING", "TECH-PRIEST ENGINSEER", "MINISTORUM PRIEST"],
            "ptsCaps": {"incursion": 500, "strike-force": 1000, "onslaught": 1500},
            "forbidWarlord": True,
        }
    elif dname.lower() == "final day":
        allied = {
            "label": "Tyranids Vanguard Invader Allies",
            "sourceFactions": ["Tyranids"],
            "requiredKeywords": ["VANGUARD INVADER"],
            "excludedKeywords": ["AIRCRAFT", "BROODLORD", "GENESTEALERS"],
            "ptsCaps": {"incursion": 500, "strike-force": 1000, "onslaught": 1500},
            "forbidWarlord": True,
        }
    elif dname.lower() == "iconoclast fiefdom":
        allied = {
            "label": "Damned Allies (Chaos Space Marines)",
            "sourceFactions": ["Chaos Space Marines"],
            "requiredKeywords": ["DAMNED"],
            "ptsCaps": {"incursion": 500, "strike-force": 500, "onslaught": 500},
            "forbidWarlord": True,
        }
    elif dname.lower() == "questor forgepact":
        allied = {
            "label": "Adeptus Mechanicus Allies",
            "sourceFactions": ["Adeptus Mechanicus"],
            "allowedNames": ["Tech-Priest Dominus", "Tech-Priest Manipulus", "Skitarii Marshal", "Skitarii Rangers", "Skitarii Vanguard"],
            "ptsCaps": {"incursion": 500, "strike-force": 500, "onslaught": 500},
            "forbidWarlord": True,
        }
    elif dname.lower() == "reaper's wager":
        allied = {
            "label": "Harlequins Allies (Aeldari)",
            "sourceFactions": ["Aeldari"],
            "requiredKeywords": ["HARLEQUINS"],
            "ptsCaps": {"incursion": 500, "strike-force": 1000, "onslaught": 1500},
            "forbidWarlord": True,
        }
    elif dname.lower() == "tallyband summoners":
        allied = {
            "label": "Plague Legions Allies (Nurgle Daemons)",
            "sourceFactions": ["Chaos Daemons", "Death Guard"],
            "requiredKeywords": ["PLAGUE LEGIONS"],
            "fallbackSourceKeywords": ["NURGLE", "DAEMON"],
            "ptsCaps": {"incursion": 500, "strike-force": 1000, "onslaught": 1500},
            "forbidWarlord": True,
        }
    elif dname.lower() == "carnival of excess":
        allied = {
            "label": "Legions of Excess Allies (Slaanesh Daemons)",
            "sourceFactions": ["Chaos Daemons", "Emperor's Children"],
            "requiredKeywords": ["LEGIONS OF EXCESS"],
            "fallbackSourceKeywords": ["SLAANESH", "DAEMON"],
            "ptsCaps": {"incursion": 500, "strike-force": 1000, "onslaught": 1500},
            "forbidWarlord": True,
        }
    elif dname.lower() == "changehost of deceit":
        allied = {
            "label": "Scintillating Legions Allies (Tzeentch Daemons)",
            "sourceFactions": ["Chaos Daemons", "Thousand Sons"],
            "requiredKeywords": ["SCINTILLATING LEGIONS"],
            "fallbackSourceKeywords": ["TZEENTCH", "DAEMON"],
            "ptsCaps": {"incursion": 500, "strike-force": 1000, "onslaught": 1500},
            "forbidWarlord": True,
        }
    elif dname.lower() == "khorne daemonkin":
        allied = {
            "label": "Blood Legions Allies (Khorne Daemons)",
            "sourceFactions": ["Chaos Daemons", "World Eaters"],
            "requiredKeywords": ["BLOOD LEGIONS"],
            "fallbackSourceKeywords": ["KHORNE", "DAEMON"],
            "ptsCaps": {"incursion": 500, "strike-force": 1000, "onslaught": 1500},
            "forbidWarlord": True,
        }
    elif dname.lower() == "deathwatch support":
        allied = {
            "label": "Deathwatch Allies (1 Kill Team + 1 Character)",
            "sourceFactions": ["Deathwatch"],
            "maxKillTeams": 1,
            "maxCharacters": 1,
            "forbidWarlord": True,
            "allowAnyChapter": True,
        }

    return excl_tags, chap_restrict, allied, special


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
        phase_str = strip_html(r.get("phase") or "Any phase")
        st_obj = {
            "id": "core-st-" + slugify(name),
            "name": name,
            "cp": max(0, parse_int(r.get("cp_cost"), 1)),
            "type": "Core Stratagem",
            "turn": strip_html(r.get("turn") or "Either player's turn"),
            "phase": phase_str,
            "legend": strip_html(r.get("legend") or ""),
            **sec,
        }
        ce = _parse_stratagem_combat_effect(name, r.get("description") or "", sec, phase_str)
        if ce:
            st_obj.update(ce)
        # Ensure all 4 tactical 11th Ed Core Stratagems wire cleanly into live Arena combat mechanics!
        nl = name.lower()
        if nl in ("explosives", "grenade", "grenades") and not st_obj.get("combatEffect"):
            st_obj.update({
                "combatEffect": {"useGrenades": True},
                "combatRole": "attacker",
                "combatPhase": "shooting",
                "combatSummary": "6D6 4+ MW (Explosives / Grenades)",
            })
        elif nl in ("crushing impact", "tank shock") and not st_obj.get("combatEffect"):
            st_obj.update({
                "combatEffect": {"useTankShock": True},
                "combatRole": "attacker",
                "combatPhase": "fighting",
                "combatSummary": "T D6 5+ MW max 6 (Crushing Impact)",
            })
        elif nl == "fire overwatch" and not st_obj.get("combatEffect"):
            st_obj.update({
                "combatEffect": {"useOverwatch": True},
                "combatRole": "defender",
                "combatPhase": "shooting",
                "combatSummary": "Pre-Charge Shoot 6+ (Torrent Auto)",
            })
        elif nl == "command re-roll" and not st_obj.get("combatEffect"):
            st_obj.update({
                "combatEffect": {"commandReroll": True},
                "combatRole": "both",
                "combatPhase": "both",
                "combatSummary": "1 Free CP Re-roll / Phase (Save/Dmg/Wound/Charge)",
            })
        core_strats.append(st_obj)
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
        phase_str = strip_html(r.get("phase") or "Any phase")
        st_obj = {
            "id": "st-" + slugify(did[-5:] + "-" + name)[:48],
            "name": name,
            "cp": max(0, parse_int(r.get("cp_cost"), 1)),
            "type": re.sub(r"^.*?[—–-]\s*", "", stype).strip() or "Stratagem",
            "turn": strip_html(r.get("turn") or "Either player's turn"),
            "phase": phase_str,
            "legend": strip_html(r.get("legend") or ""),
            **sec,
        }
        ce = _parse_stratagem_combat_effect(name, r.get("description") or "", sec, phase_str)
        if ce:
            st_obj.update(ce)
        st_by_det[did].append(st_obj)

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
        parsed_e = parse_11th_combat_effect(name, r.get("description") or "", is_enhancement=True)
        eobj = {
            "id": "waha-enh-" + slugify(fid + "-" + name)[:48],
            "name": name,
            "pts": max(0, parse_int(r.get("cost"), 0)),
            "legend": strip_html(r.get("legend") or ""),
            "description": raw_desc,
            "role": parsed_e["role"] if parsed_e["effect"] else "both",
            "phase": parsed_e["phase"] if parsed_e["effect"] else "both",
            "summary": parsed_e["summary"] or "Detachment Ability",
            "effect": parsed_e["effect"],
        }
        if parsed_e.get("requiresCharge"):
            eobj["requiresCharge"] = True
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
            parsed_dr = parse_11th_combat_effect(rname, r.get("description") or "", is_enhancement=False)
            rule_obj = {"name": rname, "legend": rleg, "description": rdesc}
            if parsed_dr.get("effect"):
                rule_obj["combatEffect"] = parsed_dr["effect"]
                rule_obj["combatRole"] = parsed_dr["role"]
                rule_obj["combatPhase"] = parsed_dr["phase"]
                rule_obj["combatSummary"] = parsed_dr["summary"]
                if parsed_dr.get("requiresCharge"):
                    rule_obj["requiresCharge"] = True
            da_by_det[did].append(rule_obj)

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
        bl_grants = extract_detachment_battleline_grants(rules)
        excl_tags, chap_restrict, allied_rule, special_muster = extract_detachment_mustering_rules(dname, out_faction, rules)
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
        if bl_grants:
            det_obj["battlelineGrants"] = bl_grants
        if excl_tags:
            det_obj["exclusiveTags"] = excl_tags
        if chap_restrict:
            det_obj["chapterRestriction"] = chap_restrict
        if allied_rule:
            det_obj["alliedRules"] = allied_rule
        if special_muster:
            det_obj["specialMustering"] = special_muster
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

    # Canonical signature Army Rule ordering & ally-rule exclusions so cross-faction
    # ally detachments (e.g. Questor Forgepact, Final Day, Chaos Cults) never hijack index 0
    CANONICAL_PRIMARY_RULES = {
        "Imperial Knights": ["code chivalric", "bondsman", "super-heavy walker", "freeblades"],
        "Genestealer Cults": ["cult ambush"],
        "Thousand Sons": ["cabal of sorcerers", "pact of sorcery"],
        "Death Guard": ["nurgle's gift (aura)", "pact of decay"],
        "World Eaters": ["blessings of khorne", "pact of blood"],
        "Chaos Knights": ["harbingers of dread", "super-heavy walker", "dreadblades"],
        "Chaos Daemons": ["the shadow of chaos", "daemonic pact"],
        "Aeldari": ["battle focus", "strands of fate", "agile manoeuvres", "disparate paths"],
    }
    EXCLUDED_ALLY_RULES = {
        "Imperial Knights": {"doctrina imperatives"},
        "Genestealer Cults": {"synapse", "shadow in the warp"},
        "Thousand Sons": {"dark pacts"},
        "Death Guard": {"dark pacts"},
        "World Eaters": {"dark pacts"},
        "Chaos Knights": {"dark pacts"},
        "Chaos Daemons": {"dark pacts"},
    }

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
            excl = EXCLUDED_ALLY_RULES.get(fname, set())
            cleaned = [a for a in items if a["name"].lower() not in excl]
            prio = CANONICAL_PRIMARY_RULES.get(fname, [])
            if prio:
                cleaned.sort(key=lambda a: (prio.index(a["name"].lower()) if a["name"].lower() in prio else 99))
            army_rules[fname] = cleaned[:6]

    # 5. Exact official multi-size Cost Tiers for ALL datasheets (Matched Play first, then Legends fill-in!)
    cost_tiers = {}
    all_ds_csv = load_csv(cache_dir, "Datasheets.csv")
    for is_leg_pass in (False, True):
        for row in all_ds_csv:
            if row.get("virtual") == "true":
                continue
            src = sources_map.get(row.get("source_id"), {})
            sname = norm_faction(src.get("name") or "")
            is_leg_row = ("legend" in sname.lower() or "legend" in (src.get("type") or "").lower())
            if is_leg_row != is_leg_pass:
                continue
            fid = row.get("faction_id") or ""
            fname = factions_map.get(fid, "")
            if not fname or fname == "Unbound Adversaries":
                continue
            base_src = re.sub(r"\s*\((?:Warhammer Legends|Forge World|Legends).*?\)$", "", sname, flags=re.I).strip()
            display_faction = base_src if (fid == "SM" and base_src in SM_CHAPTER_SOURCES) else fname
            name = polish_unit_name(strip_html(row.get("name") or ""))
            if not name:
                continue
            tiers = parse_cost_tiers(costs_by_ds.get(row["id"], []))
            if tiers:
                key = f"{display_faction.lower()}|{re.sub(r'[^a-z0-9]+', '', name.lower())}"
                if not is_leg_pass:
                    if key not in cost_tiers or len(tiers) > len(cost_tiers[key]):
                        cost_tiers[key] = tiers
                elif key not in cost_tiers:
                    cost_tiers[key] = tiers

    # Mirror Wahapedia Cost Tiers onto our aliased flagship & dual-kit variant names so Battle Forge shows exact pricing!
    cost_tier_aliases = [
        ("orks|boyz", "orks|orkboyz"),
        ("adeptus custodes|custodianguardsodality", "adeptus custodes|custodianguard"),
        ("grey knights|brotherhoodterminatorsquad", "grey knights|brotherhoodterminators"),
        ("space marines|eradicatorsquadwithmeltarifles", "space marines|eradicatorsquad"),
        ("necrons|seraptekheavyconstruct", "necrons|seraptekheavyconstructwithsynapticobliterators"),
        ("adeptus titanicus|warhoundtitan", "chaos knights|chaoswarhoundtitan"),
        ("adeptus titanicus|reavertitan", "chaos knights|chaosreavertitan"),
        ("adeptus titanicus|warbringernemesistitan", "chaos knights|chaoswarbringernemesistitan"),
        ("adeptus titanicus|warlordtitan", "chaos knights|chaoswarlordtitan"),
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


def parse_leading_buff_effect(name, raw_html_or_desc):
    """Parse official 11th Ed unit-wide Leader buffs using the unified 11th Ed combat effect parser."""
    desc = strip_html(raw_html_or_desc or "")
    parsed = parse_11th_combat_effect(name, raw_html_or_desc or "", is_enhancement=False)
    res = {
        "id": "lead-" + slugify(name)[:42],
        "name": name,
        "role": parsed["role"],
        "phase": parsed["phase"],
        "summary": parsed["summary"] or "Leader Ability",
        "description": desc,
        "effect": parsed["effect"],
        "category": parsed["category"],
        "defaultActive": parsed["defaultActive"],
    }
    if parsed.get("requiresCharge"):
        res["requiresCharge"] = True
    if parsed.get("optionalReason"):
        res["optionalReason"] = parsed["optionalReason"]
    return res


def make_beginner_ability_tip(name, desc, eff):
    """Generate a plain-English beginner explanation for any Warhammer 40K Leader/Support ability."""
    dlow = (desc or "").lower()
    tips = []
    ga_list = eff.get("grantAbilities") or []
    ga_by_id = {g.get("id"): g for g in ga_list if isinstance(g, dict)}
    if re.search(r"(heals?|regains?|return up to|return .*? destroyed .*? model)", dlow):
        tips.append("🩹 Healing / Revive: Restores lost wounds or brings back slain Bodyguard models so your squad stays in the fight longer.")
    if eff.get("grantLethalHits") or "LETHAL HITS" in ga_by_id:
        cond = eff.get("lethalCondition") or (ga_by_id.get("LETHAL HITS") or {}).get("condition")
        tips.append(f"🎯 Auto-Wounds on Hit 6s ([LETHAL HITS]{' vs ' + cond if cond else ''}): Rolling an unmodified 6 to Hit skips the Wound roll completely — awesome against high-Toughness enemies!")
    if eff.get("grantSustainedHits") or "SUSTAINED HITS" in ga_by_id:
        sv = eff.get("grantSustainedHits") or (ga_by_id.get("SUSTAINED HITS") or {}).get("value") or 1
        tips.append(f"💥 Bonus Hits on 6s ([SUSTAINED HITS {sv}]): Every Critical Hit creates {sv} extra automatic hit(s).")
    if eff.get("grantDevastatingWounds") or "DEVASTATING WOUNDS" in ga_by_id:
        tips.append("⚡ Armor-Piercing Crits ([DEVASTATING WOUNDS]): Critical Wounds bypass Armor & Invulnerable saves (capped at 1 model per crit).")
    if eff.get("fightsFirst"):
        tips.append("⚔️ Strikes First in Melee: Your squad fights before normal enemy units even when the enemy charges you or combat continues into Round 2+!")
    if eff.get("grantFnp"):
        tips.append(f"🛡️ Extra Damage Save (Feel No Pain {eff['grantFnp']}+): Roll a D6 for each wound taken — on a {eff['grantFnp']}+, ignore that wound!")
    if eff.get("grantInv") or eff.get("invRangedOnly"):
        iv = eff.get("grantInv") or eff.get("invRangedOnly")
        rtag = " vs ranged" if eff.get("invRangedOnly") and not eff.get("grantInv") else ""
        tips.append(f"✨ Invulnerable Save ({iv}++{rtag}): Armor-piercing AP can never worsen your save past {iv}+.")
    if eff.get("grantStealth") or eff.get("grantCover"):
        tips.append("🌫️ Harder to Shoot: Worsens enemy ranged BS by 1 (and Stealth even blocks enemy [IGNORES COVER] guns!).")
    if eff.get("hitMod") or eff.get("woundMod") or eff.get("bsImprove") or eff.get("wsImprove") or eff.get("hitReroll") or eff.get("woundReroll") or eff.get("critHitOn"):
        boosts = []
        if eff.get("hitMod"): boosts.append("+1 to Hit")
        if eff.get("bsImprove"): boosts.append(f"+{eff['bsImprove']} BS")
        if eff.get("wsImprove"): boosts.append(f"+{eff['wsImprove']} WS")
        if eff.get("woundMod"): boosts.append("+1 to Wound")
        if eff.get("critHitOn") == 5: boosts.append("Critical Hits on 5+")
        if eff.get("hitReroll"): boosts.append("Re-roll Hits")
        if eff.get("woundReroll"): boosts.append("Re-roll Wounds")
        tips.append(f"🎲 Accuracy Boost ({', '.join(boosts)}): Makes your squad's attacks far more consistent and lethal.")
    if eff.get("attacksMod") or eff.get("addA") or eff.get("strengthMod") or eff.get("addS") or eff.get("damageMod") or eff.get("addD") or eff.get("apMod") or eff.get("grantLance") or "LANCE" in ga_by_id:
        pows = []
        av = eff.get("attacksMod") or eff.get("addA")
        sv = eff.get("strengthMod") or eff.get("addS")
        dv = eff.get("damageMod") or eff.get("addD")
        if av: pows.append(f"+{av} Attack{'s' if av > 1 else ''}")
        if sv: pows.append(f"+{sv} Strength")
        if dv: pows.append(f"+{dv} Damage")
        if eff.get("apMod"): pows.append(f"AP {eff['apMod']}")
        if eff.get("grantLance") or "LANCE" in ga_by_id: pows.append("+1 Wound on Charge ([LANCE])")
        tips.append(f"💪 Harder-Hitting Attacks ({', '.join(pows)}): Directly ramps up how many wounds your squad deals.")
    if eff.get("defHitPenalty") or eff.get("defHitPenaltyMelee") or eff.get("minusOneToWound") or eff.get("woundModIfSGtT") or eff.get("defDamageMod") or eff.get("armorOfContempt"):
        defs = []
        if eff.get("defHitPenalty"): defs.append("-1 to Hit")
        if eff.get("defHitPenaltyMelee"): defs.append("-1 to Hit in Melee")
        if eff.get("minusOneToWound"): defs.append("-1 to Wound")
        if eff.get("woundModIfSGtT"): defs.append("-1 to Wound if S>T")
        if eff.get("defDamageMod") == "half": defs.append("Half Damage")
        elif eff.get("defDamageMod") == "minus1": defs.append("-1 Damage")
        if eff.get("armorOfContempt"): defs.append("Worsen AP by 1")
        tips.append(f"🛡️ Harder to Kill ({', '.join(defs)}): Directly reduces incoming enemy damage.")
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
        parsed = parse_leading_buff_effect(aname, r.get("description") or "")
        clean_desc = desc[:480] + ("…" if len(desc) > 480 else "")
        parsed["description"] = clean_desc
        parsed["type"] = "Psychic" if "psychic" in atype.lower() else ("Wargear" if "wargear" in atype.lower() else "Datasheet")
        parsed["beginnerTip"] = make_beginner_ability_tip(aname, desc, parsed["effect"])
        all_abilities_by_ds[did].append(parsed)

        # Unit-wide combat buffs apply automatically to the Attached Unit in the Dice Engine!
        is_unless_leading = bool(re.search(r"\b(?:unless|not|while\s+not)\s+(?:it\s+is\s+)?leading\s+a\s+unit", dlow))
        is_unit_wide = (
            not is_unless_leading
            and (
                "leading a unit" in dlow
                or "this unit's" in dlow
                or "this unit’s" in dlow
                or "this unit has" in dlow
                or "models in this unit" in dlow
                or "models in that unit" in dlow
            )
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

    # Curated official bodyguard attachment links omitted by Wahapedia's Datasheets_leader.csv
    # (e.g. Warlock Conclave Protect While Led by Farseer; Legends Servitor Retinues Mindlock While Led)
    curated_extra_can_lead = {
        "aeldari|farseer": ["Warlock Conclave"],
        "aeldari|eldradulthran": ["Warlock Conclave"],
        "astra militarum|techpriestenginseer": ["Munitorum Servitors"],
        "grey knights|brotherhoodtechmarine": ["Servitors"],
    }
    for lkey, extra_targets in curated_extra_can_lead.items():
        if lkey in leaders_out:
            leaders_out[lkey]["canLead"] = sorted(set(leaders_out[lkey].get("canLead") or []) | set(extra_targets))
    return leaders_out


def apply_curated_unit_overrides(units):
    """Apply curated 11th Ed unit ability fixes so 6-hourly Wahapedia syncs never regress hand-verified rules."""
    leader_only_fnp = {
        ("Deathshroud Terminators", "Silent Bodyguard"): 4,
        ("Kastelan Robots", "Robotic Bodyguard"): 4,
        ("Tyrant Guard", "Guardian Organism"): 5,
        ("Court of the Archon", "Court of the Archon"): 4,
        ("The Visarch", "Yvraine's Champion"): 4,
    }
    for u in (units or []):
        un = u.get("name", "")
        for ab in (u.get("abilities") or []):
            an = ab.get("name", "")
            if (un, an) in leader_only_fnp:
                fv = leader_only_fnp[(un, an)]
                ab["effect"] = {"grantLeaderFnp": fv}
                ab["summary"] = f"Leader FNP {fv}+ (vs Precision)"
            elif un == "Tech-Priest Dominus" and an == "Lord of the Machine Cult":
                ab["effect"] = {"grantFnp": 5}
                ab["summary"] = "FNP 5+ (4+ for Electro-Priests)"
            elif un == "Maleceptor" and an == "Encephalic Diffusion (Aura, Psychic)":
                ab.update({
                    "role": "defender", "phase": "both", "category": "optional", "defaultActive": False,
                    "optionalReason": 'Enemy ≤6"', "summary": "-1 Hit (or -1 Hit & -1 Wound vs Below Half)",
                    "effect": {"defHitPenalty": -1},
                    "choices": [
                        {"id": "hit", "label": 'Enemy ≤6" (−1 Hit)', "summary": "-1 Hit", "effect": {"defHitPenalty": -1}},
                        {"id": "below_half", "label": 'Enemy ≤6" & Below Half (−1 Hit & −1 Wound)', "summary": "-1 Hit, -1 Wound", "effect": {"defHitPenalty": -1, "minusOneToWound": True}},
                    ],
                })
            elif un == "Vashtorr the Arkifane" and an == "Reorder Reality":
                ab.update({
                    "role": "defender", "phase": "both", "category": "optional", "defaultActive": False,
                    "optionalReason": 'Enemy ≤18"', "summary": '-1 Hit (Enemy ≤18")', "effect": {"defHitPenalty": -1},
                })
            elif un == "Nurglings" and an == "Mischief Makers":
                ab.update({
                    "role": "defender", "phase": "fighting", "category": "optional", "defaultActive": False,
                    "optionalReason": "Non-Titanic Melee", "summary": "-1 Hit (Melee)", "effect": {"defHitPenaltyMelee": -1},
                })
            elif un == "Broodlord" and an == "Hypnotic Gaze (Psychic)":
                ab.update({
                    "role": "defender", "phase": "fighting", "category": "optional", "defaultActive": False,
                    "optionalReason": "Selected Enemy", "summary": "-1 Hit (Melee)", "effect": {"defHitPenaltyMelee": -1},
                })
            elif un == "Canoptek Macrocytes" and an == "Harassment Swarm (Aura)":
                ab.update({
                    "role": "defender", "phase": "both", "category": "optional", "defaultActive": False,
                    "optionalReason": 'Non-Monster/Veh ≤3"', "summary": "-1 Hit", "effect": {"defHitPenalty": -1},
                })
            elif un == "The Blue Scribes" and an == "P'tarix's Sorcerous Syphon (Aura)":
                ab.update({
                    "role": "defender", "phase": "both", "category": "optional", "defaultActive": False,
                    "optionalReason": 'Enemy ≤12"', "summary": "-1 Wound (vs Psychic)",
                    "effect": {"minusOneToWound": True, "psychicOnly": True},
                })
            elif un == "Inquisitor Ostromandeus" and an == "Ward Against the Malefic Arts":
                ab["effect"] = {"minusOneToWound": True, "defHitPenalty": -1, "psychicOnly": True}
                ab["summary"] = "-1 Hit, -1 Wound (vs Psychic)"


def apply_curated_enh_overrides(enhs):
    """Apply curated 11th Ed Enhancement fixes (non-self transport/vehicle buffs & merged Stealth+LoneOp)."""
    clear_enh = {"Sadistic Fulcrum", "Target Augury Web", "Stave of Kurnous", "Forge's Blessing", "Occulus Infernum"}
    for e in (enhs or []):
        en = e.get("name", "")
        if en in clear_enh:
            e["effect"] = {}
            e["role"] = "both"
            e["phase"] = "both"
            e["summary"] = "Friendly Unit Buff (Reference)"
        elif en == "Dreadherder":
            e["effect"] = {"loneOperativeRange": 12}
            e["role"] = "defender"
            e["phase"] = "shooting"
            e["summary"] = 'Lone Op 12" (Near Walker)'
        elif en == "Shroud of the Hidden Blade":
            e["effect"] = {"grantStealth": True, "loneOperativeRange": 12}
            e["role"] = "defender"
            e["phase"] = "shooting"
            e["summary"] = 'Stealth, Lone Op 12"'
        elif en == "Greyveil Hex":
            e["effect"] = {"grantStealth": True, "loneOperativeRange": 18}
            e["role"] = "defender"
            e["phase"] = "shooting"
            e["summary"] = 'Stealth, Lone Op 18"'


def apply_curated_codex_overrides(codex_data):
    """Apply curated 11th Ed Stratagem, Detachment Rule, and Leader Buff fixes inside codex_data."""
    for d in (codex_data.get("DETACHMENTS") or []):
        dname = d.get("name", "")
        for st in (d.get("stratagems") or []):
            sname = (st.get("name") or "").upper()
            if dname == "Lords of Dread" and sname == "TITANIC DUEL":
                st["combatEffect"] = {
                    "hitReroll": "ones", "woundReroll": "ones",
                    "targetKeyword": ["MONSTER", "VEHICLE"],
                    "condEffects": [{"targetKeyword": ["TITANIC"], "hitReroll": "failed", "woundReroll": "failed"}],
                }
                st["combatRole"] = "attacker"
                st["combatPhase"] = "both"
                st["combatSummary"] = "RR1 Hit/Wound vs M/V (Full RR vs TITANIC)"
            elif dname == "Hallowed Conclave" and sname == "UNENDING FIDELITY":
                st["combatEffect"] = {"fightOnDeathOn": 4, "shootOnDeathOn": 4}
                st["combatRole"] = "defender"
                st["combatPhase"] = "both"
                st["combatSummary"] = "Shoot/Fight on Death 4+"
        for r in (d.get("rules") or []):
            rname = r.get("name", "")
            if dname == "Biosanctic Broodsurge" and rname == "Hypermorphic Fury":
                r["combatEffect"] = {"grantAbilities": [{"id": "SUSTAINED HITS", "value": 1}]}
                r["combatRole"] = "attacker"
                r["combatPhase"] = "fighting"
                r["combatSummary"] = "Melee: [SUSTAINED HITS 1]"
                r["requiresCharge"] = True
            elif dname == "Designation Force" and rname == "Designated Targets":
                r["combatEffect"] = {"grantAbilities": [{"id": "IGNORES COVER"}]}
                r["combatRole"] = "attacker"
                r["combatPhase"] = "shooting"
                r["combatSummary"] = "Ranged: [IGNORES COVER]"

    leaders = codex_data.get("LEADERS") or {}
    for r in (leaders.values() if isinstance(leaders, dict) else leaders):
        if not isinstance(r, dict):
            continue
        rname = r.get("name") or r.get("leaderName") or ""
        for b in (r.get("leadBuffs") or []):
            bn = b.get("name", "")
            if rname == "Tech-Priest Dominus" and bn == "Lord of the Machine Cult":
                b["effect"] = {"grantFnp": 5}
                b["summary"] = "FNP 5+ (4+ for Electro-Priests)"
            elif rname == "The Visarch" and bn == "Yvraine's Champion":
                b["effect"] = {"grantLeaderFnp": 4}
                b["summary"] = "Leader FNP 4+ (vs Precision)"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--download", action="store_true", help="Fetch latest 11th Ed CSV exports from Wahapedia")
    parser.add_argument("--if-changed", action="store_true", help="With --download, skip full download if Wahapedia Last_update.csv matches data/sync-meta.json")
    parser.add_argument("--force", action="store_true", help="Force full download & recompile even if Last_update.csv is unchanged")
    parser.add_argument("--bump-sw", action="store_true", help="Bump sw.js cache key after compiling so phone PWAs refresh offline cache")
    parser.add_argument("--cache", default=DEFAULT_CACHE, help="Directory holding Wahapedia CSV files")
    args = parser.parse_args()

    pre_fetched_lu = None
    existing_meta = load_existing_sync_meta()
    prev_snap = load_previous_snapshot()
    prev_errata = (prev_snap or {}).get("prevErrata") or {}

    # Fetch Official Games Workshop Warhammer Community Downloads (Core Rules, Universal Rules Updates, Event Companions, ALL Faction Packs & Legends)
    gw_docs = list(prev_errata.get("OFFICIAL_DOWNLOADS") or [])
    gw_hash = existing_meta.get("gwDownloadsHash") or prev_errata.get("GW_DOWNLOADS_HASH") or ""
    gw_changed = False
    if args.download or not gw_docs or len(gw_docs) < 28:
        try:
            fresh_gw_docs, fresh_gw_hash = fetch_gw_official_downloads()
            if fresh_gw_docs:
                gw_changed = bool(gw_hash and fresh_gw_hash != gw_hash)
                gw_docs = fresh_gw_docs
                gw_hash = fresh_gw_hash
                print(f"Warhammer Community Official 40K Downloads: {len(gw_docs)} tracked docs (hash {gw_hash})")
        except Exception as exc:
            print(f"[warn] Official GW Downloads API probe skipped ({exc}); preserving cached list ({len(gw_docs)} docs)")

    # Fetch Games Workshop's LIVE Official 11th Edition Rules & MFM Portal (https://40k-rules.warhammer-community.com/)
    prev_gw_live = prev_errata.get("GW_LIVE_RULES") or {}
    prev_gw_rules_hash = existing_meta.get("gwRulesHash") or prev_errata.get("GW_RULES_HASH") or prev_gw_live.get("hash") or ""
    gw_live = None
    gw_rules_changed = False
    if args.download or not prev_gw_rules_hash:
        try:
            gw_live = fetch_gw_40k_rules_live()
            if gw_live:
                gw_rules_changed = bool(prev_gw_rules_hash and gw_live["hash"] != prev_gw_rules_hash)
                print(
                    f"Official GW 40k-rules.warhammer-community.com ({gw_live['version']} · {gw_live['date']}): "
                    f"{gw_live['totalGwUnits']} MFM units, {len(gw_live['progressiveCosts'])} progressive-cost units, "
                    f"{len(gw_live['alliedCostTiers'])} Assigned Agents allied tables (hash {gw_live['hash']})"
                )
        except Exception as exc:
            print(f"[warn] Official GW 40k-rules.warhammer-community.com probe skipped ({exc}); preserving cached GW live metadata")

    # Optional non-fatal probe of Wahapedia 11th Ed Chapter Approved 2026-27 Mission Deck (checked BEFORE --if-changed so Day-0 Mission Deck edits deploy!)
    prev_md_meta = existing_meta.get("missionDeck") or prev_errata.get("MISSION_DECK") or {}
    prev_md_hash = prev_md_meta.get("contentHash") or ""
    mission_deck_meta = {
        "name": "Chapter Approved 2026-27",
        "sourceUrl": "https://wahapedia.ru/wh40k11ed/the-rules/mission-deck-2026-27/",
        "secondaryCards": prev_md_meta.get("secondaryCards") or 18,
        "fixedSecondaryCards": 4,
        "primaryMissions": 25,
        "forceDispositions": 5,
        "twistCards": 6,
        "deployments": 6,
    }
    if prev_md_hash:
        mission_deck_meta["contentHash"] = prev_md_hash
    md_changed = False
    if args.download or not prev_md_hash:
        try:
            req_md = urllib.request.Request(
                mission_deck_meta["sourceUrl"],
                headers={"User-Agent": "Mozilla/5.0 (40K-Dice-Arena-Sync)"},
            )
            with urllib.request.urlopen(req_md, timeout=18) as resp_md:
                md_html = resp_md.read().decode("utf-8", errors="replace")
            sec_idx = md_html.find('id="Secondary-Mission-deck"')
            tw_idx = md_html.find('id="Twist-deck"')
            if sec_idx > 0 and tw_idx > sec_idx:
                sec_slice = md_html[sec_idx:tw_idx]
                mission_deck_meta["secondaryCards"] = max(1, sec_slice.count('class="cgCardCA7'))
                fresh_md_hash = hashlib.sha256(sec_slice.encode("utf-8")).hexdigest()[:12]
                md_changed = bool(prev_md_hash and fresh_md_hash != prev_md_hash)
                mission_deck_meta["contentHash"] = fresh_md_hash
        except Exception as exc:
            print(f"[warn] Mission deck probe skipped ({exc})")

    if args.download:
        remote_ts, pre_fetched_lu = fetch_remote_last_update()
        prev_ts = existing_meta.get("wahapediaTimestamp", "")
        print(f"Wahapedia live Last_update: {remote_ts or '(empty)'} | Repo synced: {prev_ts or '(none)'}")
        if args.if_changed and not args.force and remote_ts and prev_ts == remote_ts and not gw_changed and not gw_rules_changed and not md_changed and os.path.exists(OUT_ERRATA_JS):
            print("Already up to date with Official GW 40k-rules, GW Downloads, Wahapedia & Mission Deck. Skipping full download & compile.")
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

    opts_by_ds = defaultdict(list)
    for r in load_csv(args.cache, "Datasheets_options.csv"):
        opts_by_ds[r["datasheet_id"]].append(r)

    flagship_ids, flagship_fn_map, flagship_models, flagship_base_by_id = load_existing_flagship_units()
    flagship_sync = {}
    flagship_weapon_notes = {}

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

    # Load curated miniature heights from data/unit-models.js so roster scale stays synced with bespoke HD-2D sprites
    catalog_heights = {}
    um_path = os.path.join(PROJECT_DIR, "data", "unit-models.js")
    if os.path.exists(um_path):
        with open(um_path, encoding="utf-8") as _uf:
            for _mk, _hm in re.findall(r"'([a-z0-9-]+)':\s*\{[^}]*heightMm:\s*(\d+)", _uf.read()):
                catalog_heights[_mk] = int(_hm)

    compiled = []
    unmatched_flagship_weapons = {}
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
        is_direct_flagship = norm_key in flagship_fn_map
        mirror_fid = FLAGSHIP_SYNC_MIRRORS.get(norm_key)
        if is_direct_flagship or mirror_fid:
            # Keep flagship profile hand-crafted while syncing live Wahapedia MFM points,
            # official statline erratas (M/T/Sv/Inv/W/Ld/OC), matched weapon profile erratas (A/BS/S/AP/D/abilities),
            # AND Core/Faction/Datasheet abilities!
            fid_match = flagship_fn_map[norm_key] if is_direct_flagship else mirror_fid
            want_models = flagship_models.get(fid_match, 1)
            tiers_match = parse_cost_tiers(costs_by_ds.get(ds_id, []))
            exact_tier = next((t for t in tiers_match if t["models"] == want_models), None)
            if exact_tier and exact_tier["pts"] > 0:
                live_pts = exact_tier["pts"]
            else:
                _, live_pts = parse_starting_models_and_pts(costs_by_ds.get(ds_id, []), comp_by_ds.get(ds_id, []))
            flag_kws = [strip_html(kr.get("keyword") or "").upper() for kr in kw_by_ds.get(ds_id, []) if kr.get("keyword")]
            flag_abs, _, flag_core, flag_fac = parse_unit_abilities(ab_by_ds.get(ds_id, []), abils_ref, display_faction, flag_kws)
            extra_ds_abs = [a for a in flag_abs if not a.get("isArmyRule")]
            fm_rows = [m for m in models_by_ds.get(ds_id, []) if "token" not in (m.get("name") or "").lower()]
            live_stats = None
            if fm_rows:
                fm0 = fm_rows[0]
                if len(fm_rows) > 1:
                    fm0 = max(fm_rows, key=lambda x: parse_int(x.get("W"), 1)) if want_models <= 1 else min(fm_rows, key=lambda x: parse_int(x.get("W"), 1))
                f_move = strip_html(fm0.get("M") or '6"')
                if f_move and f_move != "-" and not f_move.endswith('"'):
                    f_move += '"'
                f_inv_raw = (fm0.get("inv_sv") or "").strip()
                f_inv = None if f_inv_raw in ("", "-", "N/A") else max(2, min(6, parse_int(f_inv_raw, 4)))
                f_inv_descr = strip_html(fm0.get("inv_sv_descr") or "").lower()
                f_ld = strip_html(fm0.get("Ld") or "7+")
                if f_ld and not f_ld.endswith("+"):
                    f_ld += "+"
                live_stats = {
                    "M": f_move or '6"',
                    "T": max(1, parse_int(fm0.get("T"), 4)),
                    "Sv": max(2, min(7, parse_int(fm0.get("Sv"), 4))),
                    "Inv": f_inv,
                    "W": max(1, parse_int(fm0.get("W"), 1)),
                    "Ld": f_ld or "7+",
                    "OC": max(0, parse_int(fm0.get("OC"), 1)),
                }
                if f_inv and "ranged" in f_inv_descr:
                    live_stats["invRangedOnly"] = True
            base_fw = (flagship_base_by_id.get(fid_match) or {}).get("weapons") or []
            wp_patches, wp_notes = build_flagship_weapon_patches(base_fw, wg_by_ds.get(ds_id, []))
            if fid_match not in flagship_sync:
                fs_obj = {"editionTag": f"11th Ed ({last_updated})"}
                missing_weapons = find_unmatched_flagship_weapons(base_fw, wg_by_ds.get(ds_id, []))
                if missing_weapons:
                    unmatched_flagship_weapons[fid_match] = missing_weapons
                if live_pts > 0:
                    fs_obj["pts"] = live_pts
                if live_stats:
                    fs_obj["stats"] = live_stats
                if wp_patches:
                    fs_obj["weaponPatches"] = wp_patches
                    flagship_weapon_notes[fid_match] = wp_notes
                if flag_core:
                    fs_obj["coreAbilities"] = flag_core
                if flag_fac:
                    fs_obj["factionAbilities"] = flag_fac
                if extra_ds_abs:
                    fs_obj["extraAbilities"] = extra_ds_abs
                flagship_sync[fid_match] = fs_obj
            if is_direct_flagship:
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
        weapons = build_weapons_for_datasheet(
            wg_by_ds.get(ds_id, []), row.get("loadout") or "", start_models, comp_by_ds.get(ds_id, []), opts_by_ds.get(ds_id, [])
        )
        is_unarmed = not weapons
        if is_unarmed and pts <= 0 and not (row.get("role") or "").strip():
            continue

        abilities, damaged_at, core_tags, faction_tags = parse_unit_abilities(ab_by_ds.get(ds_id, []), abils_ref, display_faction, kws)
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
        height_mm = catalog_heights.get(model_key) or estimate_height_mm(name, display_faction, kws, base_size, w_val)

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
        if is_unarmed:
            entry["unarmedUnit"] = True
        if inv_ranged_only:
            entry["stats"]["invRangedOnly"] = True
        if core_tags:
            entry["coreAbilities"] = core_tags
        if faction_tags:
            entry["factionAbilities"] = faction_tags
        if damaged_at:
            entry["damagedAt"] = damaged_at
        fd_v = fd_by_ds.get(ds_id, 0)
        if fd_v > 0:
            entry["firingDeck"] = fd_v
        tr_key = f"{display_faction.lower()}|{re.sub(r'[^a-z0-9]+', '', name.lower())}"
        if tr_key in transports_map and transports_map[tr_key].get("cap", 0) > 0:
            entry["transportCap"] = transports_map[tr_key]["cap"]
        compiled.append(entry)

    # Add iconic kit-split variant: Seraptek Heavy Construct with Synaptic Obliterators (pre-equipped with 2x Synaptic Obliterators & 2x Transdimensional Projectors!)
    base_seraptek = next((u for u in compiled if u["faction"] == "Necrons" and u["name"] == "Seraptek Heavy Construct"), None)
    if base_seraptek:
        base_seraptek["searchAliases"] = [
            "Seraptek Heavy Construct with Singularity Generators",
            "Singularity Generators",
            "Synaptic Obliterators",
            "Transdimensional Projectors",
        ]
        base_seraptek["ruleOfThreeGroup"] = "Seraptek Heavy Construct"
        syn_variant = json.loads(json.dumps(base_seraptek))
        syn_variant["id"] = "necron-seraptek-heavy-construct-synaptic-obliterators"
        syn_variant["name"] = "Seraptek Heavy Construct with Synaptic Obliterators"
        syn_variant["modelKey"] = "nec-seraptek-synaptic"
        syn_variant["heightMm"] = catalog_heights.get("nec-seraptek-synaptic", 210)
        syn_variant["ruleOfThreeGroup"] = "Seraptek Heavy Construct"
        syn_variant["searchAliases"] = [
            "Seraptek Heavy Construct",
            "Synaptic Obliterators",
            "Transdimensional Projectors",
        ]
        for w in syn_variant.get("weapons") or []:
            wn = (w.get("name") or "").lower()
            if "singularity" in wn:
                w["active"] = False
            elif "synaptic obliterator" in wn or "transdimensional projector" in wn:
                w["active"] = True
                w["count"] = 2
        compiled.append(syn_variant)
        seen_ids.add(syn_variant["id"])
        seen_fn.add(("necrons", re.sub(r"[^a-z0-9]+", "", syn_variant["name"].lower())))

    # Enforce Official GW v1.6 Titan Legions Errata (FRAME keyword) & compile all 4 Official GW Matched Play Chaos Titan Legions God-Machines!
    chaos_titan_specs = [
        ("Warhound Titan", "Chaos Warhound Titan", "chaos-warhound-titan", 1100, 165),
        ("Reaver Titan", "Chaos Reaver Titan", "chaos-reaver-titan", 2200, 215),
        ("Warbringer Nemesis Titan", "Chaos Warbringer Nemesis Titan", "chaos-warbringer-titan", 2600, 235),
        ("Warlord Titan", "Chaos Warlord Titan", "chaos-warlord-titan", 3500, 265),
    ]
    for imp_name, chaos_name, chaos_mk, default_pts, default_h in chaos_titan_specs:
        base_imp = next((u for u in compiled if u["faction"] == "Adeptus Titanicus" and u["name"] == imp_name), None)
        if not base_imp:
            continue
        if "FRAME" not in [str(k).upper() for k in (base_imp.get("keywords") or [])]:
            base_imp["keywords"] = list(base_imp.get("keywords") or []) + ["FRAME"]
        ck_norm = ("chaos knights", re.sub(r"[^a-z0-9]+", "", chaos_name.lower()))
        if ck_norm in seen_fn:
            continue
        ct = json.loads(json.dumps(base_imp))
        ct["id"] = f"chaos--{slugify(chaos_name)}"
        ct["name"] = chaos_name
        ct["faction"] = "Chaos Knights"
        ct["modelKey"] = chaos_mk
        ct["heightMm"] = catalog_heights.get(chaos_mk, default_h)
        ct["pts"] = default_pts
        ct["editionTag"] = f"11th Ed GW MFM ({gw_live['version'] if gw_live else 'v1.7'})"
        ct["searchAliases"] = ["Chaos Titan Legions", "Traitoris Titanicus", imp_name]
        # Replace IMPERIUM / ADEPTUS TITANICUS keywords with official CHAOS / CHAOS TITAN LEGIONS + FRAME!
        new_kws = []
        for k in (ct.get("keywords") or []):
            ku = str(k).upper()
            if ku in ("IMPERIUM", "ADEPTUS TITANICUS", imp_name.upper()):
                continue
            if ku not in new_kws:
                new_kws.append(ku)
        for extra_k in ("CHAOS", "CHAOS TITAN LEGIONS", "FRAME", chaos_name.upper()):
            if extra_k not in new_kws:
                new_kws.append(extra_k)
        ct["keywords"] = new_kws[:12]
        compiled.append(ct)
        seen_ids.add(ct["id"])
        seen_fn.add(ck_norm)

    # Direct Official GW 40k-rules.warhammer-community.com Authoritative Points Override on Compiled Units & Flagships!
    gw_pts_overrides = 0
    if gw_live and gw_live.get("unitPoints"):
        gw_up = gw_live["unitPoints"]
        for u in compiled:
            fk = (u["faction"].lower(), _gw_norm_key(u["name"]))
            gw_tiers = gw_up.get(fk)
            if not gw_tiers and u.get("ruleOfThreeGroup"):
                gw_tiers = gw_up.get((u["faction"].lower(), _gw_norm_key(u["ruleOfThreeGroup"])))
            if gw_tiers:
                matched = next((t for t in gw_tiers if t["models"] == u["models"]), gw_tiers[0])
                if matched and matched["pts"] > 0 and matched["pts"] != u["pts"]:
                    u["pts"] = matched["pts"]
                    gw_pts_overrides += 1
        # Also verify flagship units against Official GW MFM live points!
        fs_aliases = {
            ("adeptus custodes", "custodianguard"): ("adeptus custodes", "custodianguardsodality"),
            ("aeldari", "vypers"): ("aeldari", "vyper"),
            ("grey knights", "brotherhoodterminators"): ("grey knights", "brotherhoodterminatorsquad"),
            ("orks", "orkboyz"): ("orks", "boyz"),
        }
        for fid_key, base_u in flagship_base_by_id.items():
            fk = (base_u["faction"].lower(), _gw_norm_key(base_u["name"]))
            gw_tiers = gw_up.get(fk) or gw_up.get(fs_aliases.get(fk, fk))
            if gw_tiers:
                bm = base_u.get("models") or 1
                matched = next((t for t in gw_tiers if t["models"] == bm), gw_tiers[0])
                cur_pts = (flagship_sync.get(fid_key) or {}).get("pts") or base_u.get("pts")
                if matched and matched["pts"] > 0 and matched["pts"] != cur_pts:
                    flagship_sync.setdefault(fid_key, {})["pts"] = matched["pts"]
                    gw_pts_overrides += 1

    # Sort cleanly by faction then name
    compiled.sort(key=lambda u: (u["faction"], u["name"]))

    # Also compile ALL official native 11th Edition Warhammer Legends datasheets into `data/datasheets-legends-11th.js`!
    legends_compiled = []
    for row in load_csv(args.cache, "Datasheets.csv"):
        if row.get("virtual") == "true":
            continue
        src = sources_map.get(row.get("source_id"), {})
        sname = norm_faction(src.get("name") or "")
        stype = src.get("type") or ""
        if "legend" not in sname.lower() and "legend" not in stype.lower():
            continue
        fid = row.get("faction_id") or ""
        fname = factions_map.get(fid, "")
        if not fname or fname == "Unbound Adversaries":
            continue
        base_src = re.sub(r"\s*\((?:Warhammer Legends|Forge World|Legends).*?\)$", "", sname, flags=re.I).strip()
        if fid == "SM" and base_src in SM_CHAPTER_SOURCES:
            display_faction = base_src
        else:
            display_faction = fname
            if base_src and base_src.lower() != fname.lower() and "legend" not in base_src.lower():
                continue

        ds_id = row["id"]
        name = polish_unit_name(strip_html(row.get("name") or ""))
        if not name:
            continue
        norm_key = (display_faction.lower(), re.sub(r"[^a-z0-9]+", "", name.lower()))
        if norm_key in seen_fn:
            continue

        m_rows = models_by_ds.get(ds_id, [])
        if not m_rows:
            continue
        m0 = m_rows[0]
        if len(m_rows) > 1:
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

        kws = []
        kw_seen = set()
        for kr in kw_by_ds.get(ds_id, []):
            k = strip_html(kr.get("keyword") or "").upper()
            if k and k not in kw_seen:
                kw_seen.add(k)
                kws.append(k)

        start_models, pts = parse_starting_models_and_pts(costs_by_ds.get(ds_id, []), comp_by_ds.get(ds_id, []))
        weapons = build_weapons_for_datasheet(
            wg_by_ds.get(ds_id, []), row.get("loadout") or "", start_models, comp_by_ds.get(ds_id, []), opts_by_ds.get(ds_id, [])
        )
        is_unarmed = not weapons
        abilities, damaged_at, core_tags, faction_tags = parse_unit_abilities(ab_by_ds.get(ds_id, []), abils_ref, display_faction, kws)
        if damaged_at is None and row.get("damaged_w"):
            m_dw = re.search(r"(\d+)\s*WOUND", row.get("damaged_w"), re.I)
            if m_dw:
                damaged_at = int(m_dw.group(1))

        uid = f"leg-{slugify(display_faction)[:6]}-{slugify(name)}"
        if uid in seen_ids:
            uid = f"{uid}-{ds_id[-4:]}"
        seen_ids.add(uid)
        seen_fn.add(norm_key)

        model_key = assign_model_key(name, display_faction, kws, row.get("role") or "", w_val)
        height_mm = catalog_heights.get(model_key) or estimate_height_mm(name, display_faction, kws, base_size, w_val)
        entry = {
            "id": uid,
            "name": name,
            "faction": display_faction,
            "isLegends": True,
            "editionTag": f"11th Ed Legends ({last_updated})",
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
        if is_unarmed:
            entry["unarmedUnit"] = True
        if inv_ranged_only:
            entry["stats"]["invRangedOnly"] = True
        if core_tags:
            entry["coreAbilities"] = core_tags
        if faction_tags:
            entry["factionAbilities"] = faction_tags
        if damaged_at:
            entry["damagedAt"] = damaged_at
        fd_v = fd_by_ds.get(ds_id, 0)
        if fd_v > 0:
            entry["firingDeck"] = fd_v
        tr_key = f"{display_faction.lower()}|{re.sub(r'[^a-z0-9]+', '', name.lower())}"
        if tr_key in transports_map and transports_map[tr_key].get("cap", 0) > 0:
            entry["transportCap"] = transports_map[tr_key]["cap"]
        legends_compiled.append(entry)

    legends_compiled.sort(key=lambda u: (u["faction"], u["name"]))
    apply_curated_unit_overrides(compiled)
    apply_curated_unit_overrides(legends_compiled)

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
        "      const normAbStem = (s) => String(s || '').split('(')[0].split('—')[0].toLowerCase().replace(/[^a-z0-9]+/g, '');\n"
        "      for (const u of root.W40K_DATASHEETS.OFFICIAL_DATASHEETS) {\n"
        "        const up = extra.FLAGSHIP_SYNC[u.id];\n"
        "        if (up) {\n"
        "          if (up.pts) u.pts = up.pts;\n"
        "          if (up.editionTag) u.editionTag = up.editionTag;\n"
        "          if (up.stats && u.stats) {\n"
        "            const keepRangedOnly = Boolean(u.stats.invRangedOnly && up.stats.Inv && !('invRangedOnly' in up.stats));\n"
        "            Object.assign(u.stats, up.stats);\n"
        "            if (keepRangedOnly) u.stats.invRangedOnly = true;\n"
        "          }\n"
        "          if (up.weaponPatches && up.weaponPatches.length && Array.isArray(u.weapons)) {\n"
        "            const wpById = new Map(up.weaponPatches.map((p) => [p.id, p]));\n"
        "            for (const w of u.weapons) {\n"
        "              const p = wpById.get(w.id);\n"
        "              if (!p) continue;\n"
        "              if (p.range) w.range = p.range;\n"
        "              if (p.A !== undefined) w.A = p.A;\n"
        "              if ('skill' in p) w.skill = p.skill;\n"
        "              if (p.S !== undefined) w.S = p.S;\n"
        "              if (p.AP !== undefined) w.AP = p.AP;\n"
        "              if (p.D !== undefined) w.D = p.D;\n"
        "              if (Array.isArray(p.abilities)) w.abilities = JSON.parse(JSON.stringify(p.abilities));\n"
        "            }\n"
        "          }\n"
        "          if (up.coreAbilities && up.coreAbilities.length) u.coreAbilities = up.coreAbilities;\n"
        "          if (up.factionAbilities && up.factionAbilities.length) u.factionAbilities = up.factionAbilities;\n"
        "          if (up.extraAbilities && up.extraAbilities.length) {\n"
        "            u.abilities = u.abilities || [];\n"
        "            const existingStems = new Set(u.abilities.map((a) => normAbStem(a.name)));\n"
        "            const existingIds = new Set(u.abilities.map((a) => a.id));\n"
        "            for (const ab of up.extraAbilities) {\n"
        "              const st = normAbStem(ab.name);\n"
        "              if (existingIds.has(ab.id) || (st && existingStems.has(st))) continue;\n"
        "              if (ab.id && ab.id.startsWith('core-fnp-') && u.stats && Number(u.stats.Fnp) > 0 && ab.effect && Number(ab.effect.grantFnp) === Number(u.stats.Fnp)) continue;\n"
        "              const copy = JSON.parse(JSON.stringify(ab));\n"
        "              if (copy.effect && Object.keys(copy.effect).length > 0 && copy.defaultActive) {\n"
        "                copy.defaultActive = false;\n"
        "                copy.category = 'optional';\n"
        "                copy.optionalReason = copy.optionalReason || 'Datasheet';\n"
        "              }\n"
        "              u.abilities.push(copy);\n"
        "              existingIds.add(copy.id);\n"
        "              if (st) existingStems.add(st);\n"
        "            }\n"
        "          }\n"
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

    # Write compact UMD module `data/datasheets-legends-11th.js` (all official 11th Ed Warhammer Legends units!)
    legends_js = (
        "/**\n"
        f" * Warhammer 40,000 — Official 11th Edition Warhammer Legends Roster ({len(legends_compiled)} datasheets)\n"
        f" * Compiled from Wahapedia 11th Edition CSV exports (Last Updated: {last_updated}).\n"
        " * Automatically merges into W40K_DATASHEETS.OFFICIAL_DATASHEETS with isLegends: true.\n"
        " */\n"
        "(function (root, factory) {\n"
        "  const extra = factory();\n"
        "  if (typeof module === 'object' && module.exports) {\n"
        "    module.exports = extra;\n"
        "  } else if (root.W40K_DATASHEETS && Array.isArray(root.W40K_DATASHEETS.OFFICIAL_DATASHEETS)) {\n"
        "    const existingIds = new Set(root.W40K_DATASHEETS.OFFICIAL_DATASHEETS.map((u) => u.id));\n"
        "    const toAdd = extra.LEGENDS_DATASHEETS.filter((u) => !existingIds.has(u.id));\n"
        "    root.W40K_DATASHEETS.OFFICIAL_DATASHEETS.push(...toAdd);\n"
        "    root.W40K_DATASHEETS.LEGENDS_DATASHEETS = extra.LEGENDS_DATASHEETS;\n"
        "  }\n"
        "}(typeof self !== 'undefined' ? self : this, function () {\n"
        f"  const LAST_UPDATED = {json.dumps(last_updated)};\n"
        f"  const WAHAPEDIA_TIMESTAMP = {json.dumps(waha_timestamp)};\n"
        "  const LEGENDS_DATASHEETS = " + json.dumps(legends_compiled, separators=(",", ":"), ensure_ascii=False) + ";\n"
        "  return { LAST_UPDATED, WAHAPEDIA_TIMESTAMP, LEGENDS_DATASHEETS };\n"
        "}));\n"
    )
    with open(OUT_LEGENDS_JS, "w", encoding="utf-8", newline="\n") as f:
        f.write(legends_js)
    print(f"Wrote {len(legends_compiled)} official 11th Ed Warhammer Legends datasheets -> {OUT_LEGENDS_JS}")

    # Compile official Wahapedia Enhancement -> Eligible Units table from Datasheets_enhancements.csv (Matched Play only)
    enh_elig_map, enh_elig_by_waha = compile_enhancement_eligibility(args.cache, factions_map, sources_map, ba_det_ids)

    # Compile official Wahapedia Matched Play detachment enhancements (excluding Boarding Actions)
    enh_compiled = compile_enhancements(load_csv(args.cache, "Enhancements.csv"), factions_map, enh_elig_by_waha, ba_det_ids)
    apply_curated_enh_overrides(enh_compiled)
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

    # Apply Official GW 40k-rules.warhammer-community.com Live MFM Progressive Copy Pricing, Assigned Agents Allied Pricing & Authoritative Points Overrides!
    prev_codex_prog = {}
    prev_codex_allied = {}
    if not gw_live and os.path.exists(OUT_CODEX_JS):
        try:
            _prev_c = json.loads(subprocess.check_output(
                ["node", "-e", "const C=require('./data/codex-11th.js');console.log(JSON.stringify({p:C.PROGRESSIVE_COSTS||{},a:C.ALLIED_COST_TIERS||{}}));"],
                cwd=PROJECT_DIR, text=True, timeout=15
            ))
            prev_codex_prog = _prev_c.get("p") or {}
            prev_codex_allied = _prev_c.get("a") or {}
        except Exception:
            pass

    if gw_live:
        codex_data["GW_MFM_VERSION"] = gw_live["version"]
        codex_data["PROGRESSIVE_COSTS"] = gw_live["progressiveCosts"]
        codex_data["ALLIED_COST_TIERS"] = gw_live["alliedCostTiers"]
        # Authoritatively sync Codex COST_TIERS, Detachment DP & Detachment Enhancement Points with live GW 40k-rules.warhammer-community.com!
        gw_up = gw_live["unitPoints"]
        for (fl, uk), tiers in gw_up.items():
            ck = f"{fl}|{uk}"
            if ck in codex_data["COST_TIERS"] and tiers:
                # Preserve Wahapedia's extra intermediate model sizes only if matching GW base sizes; overwrite matching model-count points directly from GW!
                gw_by_m = {t["models"]: t["pts"] for t in tiers}
                updated_tiers = []
                for t in codex_data["COST_TIERS"][ck]:
                    updated_tiers.append({"models": t["models"], "pts": gw_by_m.get(t["models"], t["pts"])})
                for t in tiers:
                    if not any(x["models"] == t["models"] for x in updated_tiers):
                        updated_tiers.append({"models": t["models"], "pts": t["pts"]})
                updated_tiers.sort(key=lambda x: x["models"])
                codex_data["COST_TIERS"][ck] = updated_tiers
        gw_det_dp = gw_live.get("detDpMap") or {}
        gw_det_enh = gw_live.get("detEnhMap") or {}
        for det in codex_data["DETACHMENTS"]:
            fl = (det.get("faction") or "").lower()
            dk = _gw_norm_key(det.get("name"))
            if (fl, dk) in gw_det_dp:
                det["dp"] = gw_det_dp[(fl, dk)]
            for enh in (det.get("enhancements") or []):
                ek = _gw_norm_key(enh.get("name"))
                if (fl, dk, ek) in gw_det_enh:
                    enh["pts"] = gw_det_enh[(fl, dk, ek)]
    else:
        codex_data["GW_MFM_VERSION"] = prev_gw_live.get("version") or "v1.7"
        codex_data["PROGRESSIVE_COSTS"] = prev_codex_prog
        codex_data["ALLIED_COST_TIERS"] = prev_codex_allied

    apply_curated_codex_overrides(codex_data)

    codex_js = (
        "/**\n"
        f" * Warhammer 40,000 — Official 11th Edition Codex Data ({len(codex_data['DETACHMENTS'])} Detachments, {codex_data['TOTAL_STRATAGEMS']} Stratagems)\n"
        f" * Compiled from Wahapedia 11th Edition CSVs & Official GW 40k-rules MFM {codex_data['GW_MFM_VERSION']} (Last Updated: {last_updated}).\n"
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

    # Write live GW 40k-rules + GW Downloads + Source.csv Errata Tracker + Automatic Diff Changelog (`data/errata-live-11th.js`)
    synced_utc = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    errata_sources, waha_mfm_version, dataslate_ver = extract_errata_sources(sources_map, gw_docs)
    gw_live_export = {
        "version": (gw_live or prev_gw_live).get("version") or "v1.7",
        "date": (gw_live or prev_gw_live).get("date") or "2026-12-09",
        "hash": (gw_live or prev_gw_live).get("hash") or prev_gw_rules_hash,
        "portalUrl": GW_RULES_BASE + "/",
        "updateLogUrl": f"{GW_RULES_BASE}/en/update-log",
        "coreRulesUrl": f"{GW_RULES_BASE}/en/core-rules",
        "totalGwUnits": (gw_live or prev_gw_live).get("totalGwUnits") or 1149,
        "totalErrataEntries": (gw_live or prev_gw_live).get("totalErrataEntries") or 0,
        "totalFaqEntries": (gw_live or prev_gw_live).get("totalFaqEntries") or 0,
        "progressiveCostsCount": len(codex_data.get("PROGRESSIVE_COSTS") or {}),
        "alliedCostsCount": len(codex_data.get("ALLIED_COST_TIERS") or {}),
        "releases": (gw_live or prev_gw_live).get("releases") or [],
        "coreErrata": (gw_live or prev_gw_live).get("coreErrata") or [],
        "factionUpdates": (gw_live or prev_gw_live).get("factionUpdates") or {},
    }
    # Authoritative MFM version comes directly from Official GW 40k-rules.warhammer-community.com (e.g. v1.7)!
    mfm_version = gw_live_export["version"] or waha_mfm_version or "v1.7"
    iso_dates = [d["updated"] for d in gw_docs if re.match(r"^\d{4}-\d{2}-\d{2}$", str(d.get("updated") or ""))]
    iso_dates += [s["errataDate"] for s in errata_sources if re.match(r"^\d{4}-\d{2}-\d{2}$", str(s.get("errataDate") or ""))]
    if re.match(r"^\d{4}-\d{2}-\d{2}$", str(gw_live_export.get("date") or "")):
        iso_dates.append(gw_live_export["date"])
    latest_gw_date = max(iso_dates) if iso_dates else last_updated
    latest_gw_doc = next((d for d in gw_docs if d.get("updated") == latest_gw_date), (gw_docs[0] if gw_docs else None))
    mfm_label = f" · MFM {mfm_version}" if mfm_version else ""
    dataslate_label = f"11th Ed Live Errata ({format_month_year_from_iso(latest_gw_date)}{mfm_label})"

    diff_entry = compute_errata_diff(
        prev_snap, flagship_base_by_id, flagship_sync, flagship_weapon_notes, compiled, codex_data, enh_compiled, gw_docs,
        waha_timestamp, last_updated, synced_utc,
        prev_md_hash=prev_md_hash, new_md_hash=mission_deck_meta.get("contentHash", ""), md_meta=mission_deck_meta,
    )
    prev_changelog = list(prev_errata.get("CHANGELOG") or [])
    if prev_changelog and prev_changelog[0].get("wahapediaTimestamp") == waha_timestamp and prev_errata.get("GW_DOWNLOADS_HASH") == gw_hash and prev_errata.get("GW_RULES_HASH") == gw_live_export["hash"]:
        if diff_entry["hasChanges"] or not prev_changelog[0].get("hasChanges"):
            prev_changelog[0] = diff_entry
        changelog = prev_changelog[:15]
    else:
        changelog = [diff_entry] + prev_changelog[:14]

    unit_errata_map = build_unit_errata_index(changelog)
    if not unit_errata_map and isinstance(prev_errata.get("UNIT_ERRATA_MAP"), dict):
        unit_errata_map = dict(prev_errata["UNIT_ERRATA_MAP"])

    errata_payload = {
        "WAHAPEDIA_DATE": last_updated,
        "WAHAPEDIA_TIMESTAMP": waha_timestamp,
        "LAST_SYNCED_UTC": synced_utc,
        "MFM_VERSION": mfm_version,
        "DATASLATE_VERSION": dataslate_ver or "",
        "LATEST_GW_DATE": latest_gw_date,
        "GW_DOWNLOADS_HASH": gw_hash,
        "GW_RULES_VERSION": gw_live_export["version"],
        "GW_RULES_DATE": gw_live_export["date"],
        "GW_RULES_HASH": gw_live_export["hash"],
        "GW_LIVE_RULES": gw_live_export,
        "DATASLATE_LABEL": dataslate_label,
        "MISSION_DECK": mission_deck_meta,
        "CORE_RULE_OVERRIDES": dict(prev_errata.get("CORE_RULE_OVERRIDES") or {}),
        "OFFICIAL_DOWNLOADS": gw_docs,
        "ERRATA_SOURCES": errata_sources,
        "UNIT_ERRATA_MAP": unit_errata_map,
        "CHANGELOG": changelog,
    }
    write_live_errata_module(errata_payload)
    write_gw_faction_faqs_module(gw_live, synced_utc)

    # Write lightweight `data/sync-meta.json` so the live app & PWA detect new Official GW & Wahapedia syncs immediately!
    all_factions_count = len(set(u["faction"].lower() for u in compiled) | set(k[0] for k in flagship_fn_map.keys()))
    sync_meta = {
        "wahapediaDate": last_updated,
        "wahapediaTimestamp": waha_timestamp,
        "lastSyncedUtc": synced_utc,
        "dataslateLabel": dataslate_label,
        "mfmVersion": errata_payload["MFM_VERSION"],
        "latestGwDate": latest_gw_date,
        "latestGwDocTitle": (latest_gw_doc or {}).get("title") or "",
        "gwDownloadsHash": gw_hash,
        "gwRulesVersion": gw_live_export["version"],
        "gwRulesDate": gw_live_export["date"],
        "gwRulesHash": gw_live_export["hash"],
        "gwRulesPortalUrl": GW_RULES_BASE + "/",
        "officialDocsCount": len(gw_docs),
        "errataSourcesCount": len(errata_sources),
        "progressiveCostsCount": gw_live_export["progressiveCostsCount"],
        "alliedCostsCount": gw_live_export["alliedCostsCount"],
        "totalGwErrataEntries": gw_live_export["totalErrataEntries"],
        "totalGwFaqEntries": gw_live_export["totalFaqEntries"],
        "latestChangelogSummary": changelog[0]["summary"] if changelog else "",
        "totalUnits": len(compiled) + len(flagship_ids),
        "totalLegendsUnits": len(legends_compiled),
        "totalFactions": all_factions_count,
        "totalDetachments": len(codex_data["DETACHMENTS"]),
        "totalStratagems": codex_data["TOTAL_STRATAGEMS"],
        "totalEnhancements": len(enh_compiled),
        "totalLeaders": len(codex_data["LEADERS"]),
        "totalWargearRules": len(codex_data["WARGEAR_RULES"]),
        "totalFiringDeckUnits": sum(1 for k, v in (codex_data.get("TRANSPORTS") or {}).items() if not k.startswith("_") and (v.get("fd") or 0) > 0),
        "flagshipPointsSynced": len(flagship_sync),
        "unmatchedFlagshipWeaponProfiles": unmatched_flagship_weapons,
        "gwPointsOverrides": gw_pts_overrides,
        "missionDeck": mission_deck_meta,
        "sourceUrl": WAHA_BASE_URL,
        "gwDownloadsUrl": "https://www.warhammer-community.com/en-gb/downloads/warhammer-40000/",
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
    print(f"Compiled {len(compiled)} additional datasheets (+ {len(flagship_ids)} flagship = {len(compiled) + len(flagship_ids)} TOTAL; synced pts+stats on {len(flagship_sync)} flagships) -> {OUT_ROSTER_JS} ({os.path.getsize(OUT_ROSTER_JS)/1024:.1f} KB)")
    if unmatched_flagship_weapons:
        total_unmatched = sum(len(weapons) for weapons in unmatched_flagship_weapons.values())
        print(f"::warning title=Weapon coverage::{total_unmatched} source profiles need a catalog match across "
              f"{len(unmatched_flagship_weapons)} flagship datasheets. "
              "See unmatchedFlagshipWeaponProfiles in data/sync-meta.json for names and possible aliases.")
    print(f"Compiled {len(enh_compiled)} official enhancements -> {OUT_ENH_JS} ({os.path.getsize(OUT_ENH_JS)/1024:.1f} KB)")
    print(f"Compiled {len(codex_data['DETACHMENTS'])} detachments, {codex_data['TOTAL_STRATAGEMS']} stratagems, {len(codex_data['LEADERS'])} leaders, {len(codex_data['COST_TIERS'])} cost-tier tables -> {OUT_CODEX_JS} ({os.path.getsize(OUT_CODEX_JS)/1024:.1f} KB)")
    print(f"Compiled live errata & GW downloads ({len(gw_docs)} GW PDFs, {len(errata_sources)} Source.csv entries, diff: {diff_entry['summary']}) -> {OUT_ERRATA_JS} ({os.path.getsize(OUT_ERRATA_JS)/1024:.1f} KB)")
    print(f"Wrote sync metadata -> {OUT_SYNC_META} (Wahapedia: {waha_timestamp})")
    for f_name, cnt in sorted(by_f.items()):
        print(f"  {f_name:24s}: +{cnt}")


if __name__ == "__main__":
    main()
