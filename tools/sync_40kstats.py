#!/usr/bin/env python3
"""
Warhammer 40,000 — 11th Edition Competitive Meta Stats & Top Finish Army Lists Auto-Sync
Fetches live public JSON tournament data from https://40kstats.tabletopbattles.com/#home
and compiles zero-build offline-ready UMD bundles for the Meta Stats tab & Battle Forge:
  - data/meta-stats-11th.js  (GT win rates, mirror-free win %, Top 4 finishes, TiWP, detachments, recent GTs)
  - data/meta-lists-11th.js  (Full tournament-winning army list texts for top finishes by faction)
  - data/meta-sync.json      (Lightweight sync manifest for in-app update checks & GitHub Actions)

Usage:
  python3 tools/sync_40kstats.py --bump-sw
  python3 tools/sync_40kstats.py --if-changed --bump-sw
  python3 tools/sync_40kstats.py --force --bump-sw
"""
import argparse
import concurrent.futures
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

BASE_URL = "https://40kstats.tabletopbattles.com"
SOURCE_HOME_URL = "https://40kstats.tabletopbattles.com/#home"
USER_AGENT = "Warhammer40K-DiceArena-MetaSync/1.0 (+https://github.com/Sil3ntAzn/warhammer-40k-dice-calculator)"

REPO_ROOT = Path(__file__).resolve().parent.parent
OUT_STATS_JS = REPO_ROOT / "data" / "meta-stats-11th.js"
OUT_LISTS_JS = REPO_ROOT / "data" / "meta-lists-11th.js"
OUT_META_JSON = REPO_ROOT / "data" / "meta-sync.json"
SW_JS_PATH = REPO_ROOT / "sw.js"

# Canonical 29 Warhammer 40K factions matching data/datasheets-11th.js & ui/army-builder.js
CANONICAL_FACTIONS = {
    "Space Marines": ("Imperium", "intercessor"),
    "Blood Angels": ("Imperium", "ba-sanguinary-guard"),
    "Dark Angels": ("Imperium", "da-deathwing-knight"),
    "Space Wolves": ("Imperium", "sw-thunderwolf"),
    "Black Templars": ("Imperium", "bt-crusader"),
    "Deathwatch": ("Imperium", "dw-veteran"),
    "Adeptus Custodes": ("Imperium", "custodian-guard"),
    "Adepta Sororitas": ("Imperium", "sister-of-battle"),
    "Adeptus Mechanicus": ("Imperium", "skitarii"),
    "Astra Militarum": ("Imperium", "guardsman"),
    "Grey Knights": ("Imperium", "grey-knight-term"),
    "Imperial Agents": ("Imperium", "ia-inquisitor"),
    "Imperial Knights": ("Imperium", "knight-paladin"),
    "Adeptus Titanicus": ("Imperium", "warhound-titan"),
    "Chaos Space Marines": ("Chaos", "csm-legionaries"),
    "Death Guard": ("Chaos", "plague-marine"),
    "Thousand Sons": ("Chaos", "rubric-marine"),
    "World Eaters": ("Chaos", "berzerker"),
    "Emperor's Children": ("Chaos", "ec-flawless-blade"),
    "Chaos Daemons": ("Chaos", "daemon-bloodletter"),
    "Chaos Knights": ("Chaos", "chaos-knight"),
    "Aeldari": ("Xenos", "aeldari-guardian"),
    "Drukhari": ("Xenos", "incubi"),
    "Tyranids": ("Xenos", "hive-tyrant"),
    "Necrons": ("Xenos", "necron-warriors"),
    "Orks": ("Xenos", "ork-boyz"),
    "T'au Empire": ("Xenos", "crisis-battlesuit"),
    "Leagues of Votann": ("Xenos", "votann-hearthguard"),
    "Genestealer Cults": ("Xenos", "aberrant"),
}

FACTION_ALIASES = {
    "space marines (astartes)": "Space Marines",
    "adeptus astartes": "Space Marines",
    "space marines": "Space Marines",
    "ultramarines": "Space Marines",
    "iron hands": "Space Marines",
    "imperial fists": "Space Marines",
    "salamanders": "Space Marines",
    "raven guard": "Space Marines",
    "white scars": "Space Marines",
    "blood angels": "Blood Angels",
    "dark angels": "Dark Angels",
    "space wolves": "Space Wolves",
    "black templars": "Black Templars",
    "deathwatch": "Deathwatch",
    "adeptus custodes": "Adeptus Custodes",
    "adepta sororitas": "Adepta Sororitas",
    "adeptus mechanicus": "Adeptus Mechanicus",
    "astra militarum": "Astra Militarum",
    "grey knights": "Grey Knights",
    "imperial agents": "Imperial Agents",
    "agents of the imperium": "Imperial Agents",
    "imperial knights": "Imperial Knights",
    "questor imperialis": "Imperial Knights",
    "adeptus titanicus": "Adeptus Titanicus",
    "chaos space marines": "Chaos Space Marines",
    "heretic astartes": "Chaos Space Marines",
    "iron warriors": "Chaos Space Marines",
    "night lords": "Chaos Space Marines",
    "death guard": "Death Guard",
    "thousand sons": "Thousand Sons",
    "world eaters": "World Eaters",
    "emperor's children": "Emperor's Children",
    "emperors children": "Emperor's Children",
    "chaos daemons": "Chaos Daemons",
    "chaos knights": "Chaos Knights",
    "questor traitoris": "Chaos Knights",
    "aeldari": "Aeldari",
    "asuryani": "Aeldari",
    "craftworlds": "Aeldari",
    "harlequins": "Aeldari",
    "ynnari": "Aeldari",
    "drukhari": "Drukhari",
    "tyranids": "Tyranids",
    "necrons": "Necrons",
    "orks": "Orks",
    "t'au empire": "T'au Empire",
    "tau empire": "T'au Empire",
    "t'au": "T'au Empire",
    "tau": "T'au Empire",
    "leagues of votann": "Leagues of Votann",
    "votann": "Leagues of Votann",
    "genestealer cults": "Genestealer Cults",
    "genestealer cult": "Genestealer Cults",
}


def normalize_faction(raw_name):
    if not raw_name:
        return None
    cleaned = re.sub(r"\s+", " ", str(raw_name).replace("\u2019", "'")).strip()
    if cleaned in CANONICAL_FACTIONS:
        return cleaned
    return FACTION_ALIASES.get(cleaned.lower())


def fetch_text(path, retries=3, timeout=25):
    url = path if path.startswith("http") else f"{BASE_URL}{path}"
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read().decode("utf-8", errors="replace")
        except Exception as err:
            last_err = err
            if attempt < retries - 1:
                time.sleep(0.8 * (attempt + 1))
    raise last_err


def fetch_json(path, retries=3, timeout=25):
    return json.loads(fetch_text(path, retries=retries, timeout=timeout))


def parse_date_ymd(raw):
    if not raw:
        return None
    s = str(raw).strip()
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m2 = re.match(r"^(\d{2})-(\d{2})-(\d{4})$", s)
    if m2:
        return f"{m2.group(3)}-{m2.group(1)}-{m2.group(2)}"
    return None


def parse_existing_meta():
    if not OUT_META_JSON.exists():
        return {}
    try:
        return json.loads(OUT_META_JSON.read_text(encoding="utf-8"))
    except Exception:
        return {}


def load_existing_bundled_lists():
    """Reuse already-fetched list texts from data/meta-lists-11th.js so daily syncs stay fast and polite."""
    if not OUT_LISTS_JS.exists():
        return {}
    try:
        raw = OUT_LISTS_JS.read_text(encoding="utf-8")
        m = re.search(r"const LISTS = (\{.*\});", raw, re.S)
        if not m:
            return {}
        data = json.loads(m.group(1))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def bump_service_worker_cache(tag):
    if not SW_JS_PATH.exists():
        return
    txt = SW_JS_PATH.read_text(encoding="utf-8")
    m = re.search(r"const\s+CACHE_NAME\s*=\s*['\"]([^'\"]+)['\"]\s*;", txt)
    ver_m = re.search(r"(v\d{3,})", m.group(1)) if m else None
    ver_tok = ver_m.group(1) if ver_m else "v423"
    new_name = f"w40k-arena-hd2d-{ver_tok}-{tag}"
    new_txt, count = re.subn(
        r"const\s+CACHE_NAME\s*=\s*['\"][^'\"]+['\"]\s*;",
        f"const CACHE_NAME = '{new_name}';",
        txt,
        count=1,
    )
    if count and new_txt != txt:
        SW_JS_PATH.write_text(new_txt, encoding="utf-8", newline="\n")
        print(f"Bumped Service Worker cache -> {new_name}")


def parse_gt_weeks(weekly_stats, widget_fallback):
    """Parse weeklyStats.json (both new yearWeek.faction_game_stats and legacy schemas) cleanly."""
    weeks = []

    def empty_row(faction):
        return {
            "faction": faction,
            "players": 0,
            "games": 0,
            "wins": 0,
            "trueWins": 0,
            "nonMirrorGames": 0,
            "eventWins": 0,
            "undefeated": 0,
            "sumFirstLoss": 0.0,
            "tiwpShareSum": 0.0,
            "tiwpRatioWeight": 0,
        }

    def finalize_week(week_id, label, start_date, end_date, rows_by_faction):
        tot_players = sum(r["players"] for r in rows_by_faction.values())
        tot_games = sum(r["games"] for r in rows_by_faction.values())
        tot_wins1 = sum(r["eventWins"] for r in rows_by_faction.values())
        factions_out = {}
        for fac, r in rows_by_faction.items():
            g = r["games"]
            nmg = r["nonMirrorGames"] or g
            p = r["players"]
            wr = round((r["wins"] / g) * 100.0, 2) if g > 0 else 0.0
            twr = round((r["trueWins"] / nmg) * 100.0, 2) if nmg > 0 else wr
            pshare = round((p / tot_players) * 100.0, 2) if tot_players > 0 else 0.0
            afl = round(r["sumFirstLoss"] / p, 2) if p > 0 else 0.0
            factions_out[fac] = {
                "players": int(p),
                "games": int(g),
                "wins": int(r["wins"]),
                "losses": max(0, int(g - r["wins"])),
                "trueWins": int(r["trueWins"]),
                "nonMirrorGames": int(nmg),
                "winRate": wr,
                "trueWinRate": twr,
                "playShare": pshare,
                "eventWins": int(r["eventWins"]),
                "undefeated": int(r["undefeated"]),
                "avgFirstLoss": afl,
            }
        return {
            "id": str(week_id),
            "label": label,
            "startDate": start_date,
            "endDate": end_date,
            "totalPlayers": int(tot_players),
            "totalGames": int(tot_games),
            "eventWins": int(tot_wins1),
            "factions": factions_out,
        }

    if isinstance(weekly_stats, list):
        for item in weekly_stats:
            if not isinstance(item, dict):
                continue
            if "yearWeek" in item and isinstance(item["yearWeek"], dict):
                yw = item["yearWeek"]
                wid = str(yw.get("year_week") or "")
                sdate = parse_date_ymd(yw.get("start_date")) or str(yw.get("start_date") or "")
                edate = parse_date_ymd(yw.get("end_date")) or str(yw.get("end_date") or "")
                rows = {}
                for fg in yw.get("faction_game_stats") or []:
                    fac = normalize_faction(fg.get("faction_name"))
                    if not fac:
                        continue
                    r = rows.setdefault(fac, empty_row(fac))
                    pc = int(fg.get("player_count") or 0)
                    r["players"] += pc
                    r["games"] += int(fg.get("game_count") or 0)
                    r["wins"] += int(fg.get("win_count") or 0)
                    r["trueWins"] += int(fg.get("true_win_count") or 0)
                    r["nonMirrorGames"] += int(fg.get("non_mirror_game_count") or 0)
                    r["eventWins"] += int(fg.get("event_winner_count") or 0)
                    r["undefeated"] += int(fg.get("undefeated_count") or 0)
                    r["sumFirstLoss"] += float(fg.get("avg_first_loss") or 0.0) * pc
                if rows:
                    label = f"Week {wid} ({sdate} → {edate})" if wid else f"{sdate} → {edate}"
                    weeks.append(finalize_week(wid or sdate, label, sdate, edate, rows))
            elif "factions" in item and isinstance(item["factions"], dict):
                sdate = parse_date_ymd(item.get("startDate")) or ""
                edate = parse_date_ymd(item.get("endDate")) or ""
                rows = {}
                for raw_fac, fg in item["factions"].items():
                    fac = normalize_faction(raw_fac)
                    if not fac or not isinstance(fg, dict):
                        continue
                    r = rows.setdefault(fac, empty_row(fac))
                    r["players"] += int(fg.get("playerCount") or 0)
                    r["games"] += int(fg.get("gameCount") or 0)
                    r["wins"] += int(fg.get("winCount") or 0)
                    r["trueWins"] += int(fg.get("trueWinCount") or 0)
                    r["nonMirrorGames"] += int(fg.get("nonMirrorGameCount") or 0)
                    r["sumFirstLoss"] += float(fg.get("sumFirstLoss") or 0.0)
                if rows:
                    wid = sdate or f"wk-{len(weeks)}"
                    weeks.append(finalize_week(wid, f"{sdate} → {edate}", sdate, edate, rows))

    # Fallback to widget.json only if weeklyStats.json returned nothing
    if not weeks and isinstance(widget_fallback, list) and widget_fallback:
        rows = {}
        for fg in widget_fallback:
            fac = normalize_faction(fg.get("faction_name"))
            if not fac:
                continue
            r = rows.setdefault(fac, empty_row(fac))
            pc = int(fg.get("player_count") or 0)
            r["players"] += pc
            r["games"] += int(fg.get("game_count") or 0)
            r["wins"] += int(fg.get("win_count") or 0)
            r["trueWins"] += int(fg.get("true_win_count") or 0)
            r["nonMirrorGames"] += int(fg.get("non_mirror_game_count") or 0)
            r["eventWins"] += int(fg.get("event_winner_count") or 0)
            r["undefeated"] += int(fg.get("undefeated_count") or 0)
            r["sumFirstLoss"] += float(fg.get("avg_first_loss") or 0.0) * pc
        if rows:
            weeks.append(finalize_week("latest", "Latest GT Week", "", "", rows))

    # Sort weeks newest first
    weeks.sort(key=lambda w: (w.get("endDate") or "", w.get("id") or ""), reverse=True)

    # Build combined aggregate across all available recent GT weeks (reduces small-sample noise!)
    if len(weeks) >= 2:
        comb_rows = {}
        for wk in weeks:
            for fac, fdata in wk["factions"].items():
                r = comb_rows.setdefault(fac, empty_row(fac))
                r["players"] += fdata["players"]
                r["games"] += fdata["games"]
                r["wins"] += fdata["wins"]
                r["trueWins"] += fdata["trueWins"]
                r["nonMirrorGames"] += fdata["nonMirrorGames"]
                r["eventWins"] += fdata["eventWins"]
                r["undefeated"] += fdata["undefeated"]
                r["sumFirstLoss"] += fdata["avgFirstLoss"] * fdata["players"]
        start_min = min((w["startDate"] for w in weeks if w["startDate"]), default="")
        end_max = max((w["endDate"] for w in weeks if w["endDate"]), default="")
        combined = finalize_week(
            "combined",
            f"Combined Recent GTs ({start_min} → {end_max})",
            start_min,
            end_max,
            comb_rows,
        )
        return [combined] + weeks

    return weeks


def clean_list_text(raw_text):
    if not raw_text:
        return ""
    # Normalize CRLF, strip trailing whitespace per line, keep readable clean text
    text = raw_text.replace("\r\n", "\n").replace("\r", "\n").strip()
    # Guard against accidentally storing an HTML error page instead of a list
    if text.lower().startswith("<!doctype") or text.lower().startswith("<html"):
        return ""
    return text


def main():
    parser = argparse.ArgumentParser(description="Sync 40kstats.tabletopbattles.com tournament stats & top-finish lists")
    parser.add_argument("--if-changed", action="store_true", help="Skip full rebuild if 40kstats data is unchanged")
    parser.add_argument("--force", action="store_true", help="Force re-fetch of all stats & list files")
    parser.add_argument("--bump-sw", action="store_true", help="Bump sw.js CACHE_NAME after updating")
    parser.add_argument("--max-lists-per-faction", type=int, default=8, help="Target bundled top-finish army lists across distinct detachments per faction")
    parser.add_argument("--min-distinct-winning-dets", type=int, default=6, help="Prioritize at least this many most-recent distinct 1st-place winning detachments per faction (guarantees >=4)")
    args = parser.parse_args()

    print("Checking https://40kstats.tabletopbattles.com/data/reports/lastGame.json ...")
    last_game_obj = fetch_json("/data/reports/lastGame.json")
    last_game_unix = int(last_game_obj.get("updated") or 0)
    last_game_date = (
        datetime.fromtimestamp(last_game_unix, timezone.utc).strftime("%Y-%m-%d")
        if last_game_unix
        else datetime.now(timezone.utc).strftime("%Y-%m-%d")
    )

    topfour_raw = fetch_json("/data/reports/topfour.json")
    latest_event_date = max((parse_date_ymd(e.get("date")) or "" for e in topfour_raw), default=last_game_date)
    total_events = len(topfour_raw)

    existing_meta = parse_existing_meta()
    if (
        args.if_changed
        and not args.force
        and OUT_STATS_JS.exists()
        and OUT_LISTS_JS.exists()
        and existing_meta.get("lastGameUnix") == last_game_unix
        and existing_meta.get("totalEvents") == total_events
        and existing_meta.get("latestEventDate") == latest_event_date
    ):
        print(
            f"40kstats already up to date (lastGame={last_game_date}, events={total_events}, latestEvent={latest_event_date}). Skipping."
        )
        return

    print(f"Syncing 40kstats data (lastGame={last_game_date}, events={total_events}, latestEvent={latest_event_date})...")
    weekly_stats_raw = fetch_json("/data/reports/weeklyStats.json")
    widget_raw = fetch_json("/data/reports/widget.json")
    ft4_raw = fetch_json("/data/reports/factiontopfour.json")
    twip_raw = fetch_json("/data/reports/twip.json")

    gt_weeks = parse_gt_weeks(weekly_stats_raw, widget_raw)

    # Index listId -> detachment name from factiontopfour.json (exact 11th Ed multi-detachment combos!)
    det_by_list_id = {}
    ft4_records = []
    for raw_fac, det_map in (ft4_raw or {}).items():
        fac = normalize_faction(raw_fac)
        if not fac or not isinstance(det_map, dict):
            continue
        for det_name, entries in det_map.items():
            clean_det = re.sub(r"\s+", " ", str(det_name or "").replace("\u2019", "'")).strip()
            for row in entries or []:
                lid = str(row.get("list") or "").strip()
                if lid and clean_det:
                    det_by_list_id[lid] = clean_det
                ft4_records.append({
                    "faction": fac,
                    "detachment": clean_det or "Unspecified Detachment",
                    "player": str(row.get("name") or "Anonymous").strip(),
                    "ranking": int(row.get("ranking") or 4),
                    "date": parse_date_ymd(row.get("date")) or "",
                    "event": str(row.get("event") or "").strip(),
                    "listId": lid,
                })

    # Normalize all GT+ events from topfour.json and enrich each player with detachment from factiontopfour.json
    events_clean = []
    all_finishes = []
    for ev in topfour_raw or []:
        ev_date = parse_date_ymd(ev.get("date")) or ""
        ev_name = str(ev.get("name") or "GT Event").strip()
        ev_url = str(ev.get("url") or "").strip()
        ev_rounds = int(ev.get("rounds") or 5)
        ev_players_cnt = int(ev.get("player_count") or 0)
        ev_id = str(ev.get("eventId") or "").strip()
        players_clean = []
        for p in ev.get("players") or []:
            fac = normalize_faction(p.get("faction"))
            if not fac:
                continue
            lid = str(p.get("list") or "").strip()
            det = det_by_list_id.get(lid, "")
            ranking = int(p.get("ranking") or 4)
            rec = str(p.get("record") or "").strip()
            pname = str(p.get("name") or "Anonymous").strip()
            p_entry = {
                "ranking": ranking,
                "faction": fac,
                "player": pname,
                "record": rec,
                "detachment": det,
                "listId": lid,
            }
            players_clean.append(p_entry)
            all_finishes.append({
                "faction": fac,
                "player": pname,
                "ranking": ranking,
                "record": rec,
                "date": ev_date,
                "event": ev_name,
                "eventUrl": ev_url,
                "eventRounds": ev_rounds,
                "eventPlayers": ev_players_cnt,
                "detachment": det,
                "listId": lid,
            })
        if players_clean:
            players_clean.sort(key=lambda x: x["ranking"])
            events_clean.append({
                "id": ev_id,
                "name": ev_name,
                "date": ev_date,
                "rounds": ev_rounds,
                "playerCount": ev_players_cnt,
                "url": ev_url,
                "players": players_clean,
            })

    events_clean.sort(key=lambda e: (e["date"], e["playerCount"]), reverse=True)
    all_finishes.sort(key=lambda f: (f["date"], -f["ranking"], f["eventPlayers"]), reverse=True)

    # Parse clean 40K TiWP runs (dropping AoS entries like Lumineth Realm-Lords / Stormcast Eternals!)
    twip_runs = []
    for raw_fac, runs in (twip_raw or {}).items():
        fac = normalize_faction(raw_fac)
        if not fac:
            continue
        for r in runs or []:
            dt = parse_date_ymd(r.get("date")) or ""
            rec = str(r.get("record") or "")
            wpath = str(r.get("win_path") or "")
            undefeated = ("L0" in rec and "D0" in rec) or (bool(wpath) and set(wpath) == {"W"})
            twip_runs.append({
                "faction": fac,
                "date": dt,
                "gwip": int(r.get("gwip") or 0),
                "undefeated": undefeated,
            })

    # Select diverse, high-value tournament army lists to bundle for EVERY faction + latest 10 GT podiums!
    existing_lists = {} if args.force else load_existing_bundled_lists()
    selected_finish_by_id = {}

    # 1) Latest 10 GT Event podiums (top 4 each)
    for ev in events_clean[:10]:
        for p in ev["players"]:
            lid = p["listId"]
            if lid and lid not in selected_finish_by_id:
                selected_finish_by_id[lid] = {
                    "faction": p["faction"],
                    "player": p["player"],
                    "ranking": p["ranking"],
                    "record": p["record"],
                    "date": ev["date"],
                    "event": ev["name"],
                    "eventUrl": ev["url"],
                    "eventPlayers": ev["playerCount"],
                    "eventRounds": ev["rounds"],
                    "detachment": p["detachment"],
                }

    # 2) Merge topfour.json + factiontopfour.json so EVERY distinct winning & Top-4 detachment per faction is covered!
    finishes_by_id = {}
    for f in all_finishes:
        lid = f["listId"]
        if lid:
            finishes_by_id[lid] = f
    for r in ft4_records:
        lid = r["listId"]
        if not lid:
            continue
        if lid in finishes_by_id:
            if not finishes_by_id[lid].get("detachment") and r.get("detachment"):
                finishes_by_id[lid]["detachment"] = r["detachment"]
        else:
            finishes_by_id[lid] = {
                "faction": r["faction"],
                "player": r["player"],
                "ranking": r["ranking"],
                "record": "",
                "date": r["date"],
                "event": r["event"],
                "eventUrl": "",
                "eventRounds": 5,
                "eventPlayers": 0,
                "detachment": r["detachment"],
                "listId": lid,
            }

    finishes_by_fac = defaultdict(list)
    for f in finishes_by_id.values():
        finishes_by_fac[f["faction"]].append(f)

    def _norm_det_key(det_str):
        s = re.sub(r"\s+", " ", str(det_str or "").strip()).lower()
        return "" if s in ("", "unknown detachment", "unspecified detachment") else s

    def _add_candidate(cand):
        lid = cand["listId"]
        if not lid or lid in selected_finish_by_id:
            return False
        selected_finish_by_id[lid] = {
            "faction": cand["faction"],
            "player": cand["player"],
            "ranking": cand["ranking"],
            "record": cand["record"],
            "date": cand["date"],
            "event": cand["event"],
            "eventUrl": cand["eventUrl"],
            "eventPlayers": cand["eventPlayers"],
            "eventRounds": cand["eventRounds"],
            "detachment": cand["detachment"],
        }
        return True

    for fac, flist in finishes_by_fac.items():
        # Sort newest first (tie-break by best placement, then event size)
        flist_recent = sorted(flist, key=lambda x: (x["date"], -x["ranking"], x["eventPlayers"]), reverse=True)
        first_places = [x for x in flist_recent if x["ranking"] == 1]

        chosen_for_fac = [
            lid for lid, meta in selected_finish_by_id.items() if meta["faction"] == fac
        ]
        seen_dets = {
            _norm_det_key(selected_finish_by_id[lid]["detachment"])
            for lid in chosen_for_fac
            if _norm_det_key(selected_finish_by_id[lid]["detachment"])
        }
        seen_win_dets = {
            _norm_det_key(selected_finish_by_id[lid]["detachment"])
            for lid in chosen_for_fac
            if selected_finish_by_id[lid]["ranking"] == 1 and _norm_det_key(selected_finish_by_id[lid]["detachment"])
        }

        # Pass 1: Guarantee at least the 4..6 MOST RECENT 1st-place event wins across DIFFERENT detachments!
        target_win_dets = max(4, args.min_distinct_winning_dets)
        for cand in first_places:
            if len(seen_win_dets) >= target_win_dets:
                break
            dkey = _norm_det_key(cand["detachment"])
            if dkey and dkey in seen_win_dets:
                continue
            if _add_candidate(cand):
                chosen_for_fac.append(cand["listId"])
                if dkey:
                    seen_win_dets.add(dkey)
                    seen_dets.add(dkey)

        # Pass 2: Add MOST RECENT Top-4 finishes across additional DIFFERENT detachments up to max_lists_per_faction
        # (ensures rich variety of at least 4-8 different detachments even for factions with fewer 1st-place wins!)
        target_total_dets = max(args.max_lists_per_faction, len(seen_dets))
        for cand in flist_recent:
            if len(seen_dets) >= target_total_dets:
                break
            dkey = _norm_det_key(cand["detachment"])
            if not dkey or dkey in seen_dets:
                continue
            if _add_candidate(cand):
                chosen_for_fac.append(cand["listId"])
                seen_dets.add(dkey)

        # Pass 3: If a faction has fewer distinct detachments than 5, fill up to 5 with most recent podiums
        for cand in flist_recent:
            if len(chosen_for_fac) >= min(5, args.max_lists_per_faction):
                break
            if _add_candidate(cand):
                chosen_for_fac.append(cand["listId"])

    # Fetch any missing list texts politely in parallel
    bundled_lists = {}
    to_fetch = []
    for lid, meta in selected_finish_by_id.items():
        if lid in existing_lists and isinstance(existing_lists[lid], dict) and existing_lists[lid].get("text"):
            bundled_lists[lid] = {**meta, "text": existing_lists[lid]["text"]}
        else:
            to_fetch.append((lid, meta))

    print(f"Tournament lists: {len(selected_finish_by_id)} selected ({len(bundled_lists)} cached, {len(to_fetch)} to download)...")

    def _download_one(pair):
        lid, meta = pair
        try:
            txt = clean_list_text(fetch_text(f"/data/lists/{lid}.json", retries=2, timeout=18))
            if txt and len(txt) >= 40:
                return lid, {**meta, "text": txt}
        except Exception:
            pass
        return lid, None

    if to_fetch:
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            for lid, result in pool.map(_download_one, to_fetch):
                if result:
                    bundled_lists[lid] = result

    # Deduplicate identical player+faction+list-text submissions (e.g., same GT list uploaded under two list IDs)
    deduped_lists = {}
    seen_list_sigs = {}
    ranked_bundled = sorted(
        bundled_lists.items(),
        key=lambda kv: (
            int(kv[1].get("ranking") or 4),
            0 if kv[1].get("record") else 1,
            0 if kv[1].get("eventUrl") else 1,
            -(int(kv[1].get("eventPlayers") or 0)),
        ),
    )
    # Sort newest first after rank/richness check so we keep the richest, highest-ranked copy
    ranked_bundled.sort(
        key=lambda kv: (
            kv[1].get("date") or "",
            -(int(kv[1].get("ranking") or 4)),
            1 if kv[1].get("record") else 0,
            int(kv[1].get("eventPlayers") or 0),
        ),
        reverse=True,
    )
    dropped_dups = 0
    for lid, item in ranked_bundled:
        norm_txt = re.sub(r"\s+", " ", (item.get("text") or "").strip().lower())
        sig = (
            (item.get("faction") or "").lower(),
            (item.get("player") or "").strip().lower(),
            norm_txt[:180],
        )
        if sig in seen_list_sigs:
            dropped_dups += 1
            continue
        seen_list_sigs[sig] = lid
        deduped_lists[lid] = item
    bundled_lists = deduped_lists
    if dropped_dups:
        print(f"Deduplicated {dropped_dups} duplicate tournament list submission(s).")

    print(f"Successfully bundled {len(bundled_lists)} tournament army lists across {len({v['faction'] for v in bundled_lists.values()})} factions.")

    # Mark `hasList` on recent events
    recent_events_out = []
    for ev in events_clean[:25]:
        ev_copy = {**ev, "players": [{**p, "hasList": p["listId"] in bundled_lists} for p in ev["players"]]}
        recent_events_out.append(ev_copy)

    # Compute time windows (30d, 90d, full 11th Ed season) anchored at latest_event_date
    anchor_dt = datetime.strptime(latest_event_date or last_game_date, "%Y-%m-%d")
    min_season_date = min((e["date"] for e in events_clean if e["date"]), default=latest_event_date)
    window_defs = [
        ("30d", "Last 30 Days", (anchor_dt - timedelta(days=30)).strftime("%Y-%m-%d")),
        ("90d", "Last 90 Days", (anchor_dt - timedelta(days=90)).strftime("%Y-%m-%d")),
        ("season", "Full 11th Ed Season", min_season_date),
    ]

    # Active factions list (every faction that appears in GT stats or Top 4 finishes)
    active_factions = sorted(
        {f for f in CANONICAL_FACTIONS if f != "Adeptus Titanicus"}
        | {f for w in gt_weeks for f in w["factions"].keys()}
        | {f["faction"] for f in all_finishes}
    )

    windows_out = {}
    for wkey, wlabel, cutoff_ymd in window_defs:
        w_events = [e for e in events_clean if e["date"] >= cutoff_ymd]
        w_finishes = [f for f in all_finishes if f["date"] >= cutoff_ymd]
        w_twip = [t for t in twip_runs if t["date"] >= cutoff_ymd]

        tot_t4 = len(w_finishes)
        tot_1st = sum(1 for f in w_finishes if f["ranking"] == 1)
        tot_twip = len(w_twip)
        tot_ev_players = sum(e["playerCount"] for e in w_events)

        fac_stats = {}
        for fac in active_factions:
            flist = [f for f in w_finishes if f["faction"] == fac]
            tlist = [t for t in w_twip if t["faction"] == fac]
            c1 = sum(1 for x in flist if x["ranking"] == 1)
            c2 = sum(1 for x in flist if x["ranking"] == 2)
            c3 = sum(1 for x in flist if x["ranking"] == 3)
            c4 = sum(1 for x in flist if x["ranking"] >= 4)
            t4_cnt = len(flist)

            # Detachment breakdown for this faction in this window
            det_agg = defaultdict(lambda: {"top4s": 0, "wins1st": 0})
            for x in flist:
                dname = x["detachment"] or "Unspecified"
                det_agg[dname]["top4s"] += 1
                if x["ranking"] == 1:
                    det_agg[dname]["wins1st"] += 1
            top_dets = sorted(
                [{"name": k, "top4s": v["top4s"], "wins1st": v["wins1st"]} for k, v in det_agg.items() if k != "Unspecified"],
                key=lambda d: (-d["top4s"], -d["wins1st"], d["name"]),
            )[:8]

            # Top / recent finishes (prioritize bundled lists so user sees playable lists immediately!)
            ranked_finishes = sorted(
                flist,
                key=lambda x: (0 if x["listId"] in bundled_lists else 1, 0 if x["ranking"] == 1 else 1, x["date"]),
            )
            # Re-sort cleanly: bundled lists first (newest + highest rank), then unbundled newest
            bundled_f = sorted([x for x in flist if x["listId"] in bundled_lists], key=lambda x: (x["ranking"], x["date"]), reverse=False)
            bundled_f.sort(key=lambda x: (x["date"], -x["ranking"]), reverse=True)
            other_f = sorted([x for x in flist if x["listId"] not in bundled_lists], key=lambda x: (x["date"], -x["ranking"]), reverse=True)
            chosen_f = (bundled_f + other_f)[:8]

            alliance, sprite = CANONICAL_FACTIONS.get(fac, ("Xenos", "intercessor"))
            fac_stats[fac] = {
                "faction": fac,
                "alliance": alliance,
                "sprite": sprite,
                "top4s": t4_cnt,
                "wins1st": c1,
                "finishes2nd": c2,
                "finishes3rd": c3,
                "finishes4th": c4,
                "top4Share": round((t4_cnt / tot_t4) * 100.0, 2) if tot_t4 > 0 else 0.0,
                "win1stShare": round((c1 / tot_1st) * 100.0, 2) if tot_1st > 0 else 0.0,
                "tiwp": len(tlist),
                "gwip": sum(t["gwip"] for t in tlist),
                "tiwpUndefeated": sum(1 for t in tlist if t["undefeated"]),
                "tiwpShare": round((len(tlist) / tot_twip) * 100.0, 2) if tot_twip > 0 else 0.0,
                "topDetachments": top_dets,
                "recentFinishes": [
                    {
                        "listId": x["listId"],
                        "hasList": x["listId"] in bundled_lists,
                        "player": x["player"],
                        "ranking": x["ranking"],
                        "record": x["record"],
                        "date": x["date"],
                        "event": x["event"],
                        "eventUrl": x["eventUrl"],
                        "eventPlayers": x["eventPlayers"],
                        "eventRounds": x["eventRounds"],
                        "detachment": x["detachment"],
                    }
                    for x in chosen_f
                ],
            }

        windows_out[wkey] = {
            "id": wkey,
            "label": wlabel,
            "startDate": cutoff_ymd,
            "endDate": latest_event_date,
            "totalEvents": len(w_events),
            "totalEventPlayers": int(tot_ev_players),
            "totalTop4s": tot_t4,
            "totalEventWins": tot_1st,
            "totalTiwp": tot_twip,
            "factions": fac_stats,
        }

    synced_utc = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    stats_payload = {
        "SOURCE_URL": SOURCE_HOME_URL,
        "SOURCE_NAME": "40kstats.tabletopbattles.com (Tabletop Battles / Goonhammer)",
        "LAST_GAME_UNIX": last_game_unix,
        "LAST_GAME_DATE": last_game_date,
        "LATEST_EVENT_DATE": latest_event_date,
        "SYNCED_UTC": synced_utc,
        "FACTIONS": active_factions,
        "GT_WEEKS": gt_weeks,
        "WINDOWS": windows_out,
        "RECENT_EVENTS": recent_events_out,
        "BUNDLED_LIST_COUNT": len(bundled_lists),
    }

    stats_js = (
        "/**\n"
        f" * Warhammer 40,000 — 11th Edition Competitive Meta Stats (Win Rates & Top Finishes)\n"
        f" * Auto-synced from {SOURCE_HOME_URL} (Latest GT Data: {latest_event_date}, Synced: {synced_utc}).\n"
        " */\n"
        "(function (root, factory) {\n"
        "  if (typeof module === 'object' && module.exports) {\n"
        "    module.exports = factory();\n"
        "  } else {\n"
        "    root.W40K_META_STATS = factory();\n"
        "  }\n"
        "}(typeof self !== 'undefined' ? self : this, function () {\n"
        "  return " + json.dumps(stats_payload, separators=(",", ":"), ensure_ascii=False) + ";\n"
        "}));\n"
    )
    OUT_STATS_JS.write_text(stats_js, encoding="utf-8", newline="\n")

    lists_js = (
        "/**\n"
        f" * Warhammer 40,000 — 11th Edition Tournament Top-Finish Army Lists ({len(bundled_lists)} lists)\n"
        f" * Auto-synced from {SOURCE_HOME_URL} (Latest Event: {latest_event_date}, Synced: {synced_utc}).\n"
        " * Load any list straight into Battle Forge to play around, inspect stratagems, or duel units in the Arena!\n"
        " */\n"
        "(function (root, factory) {\n"
        "  if (typeof module === 'object' && module.exports) {\n"
        "    module.exports = factory();\n"
        "  } else {\n"
        "    root.W40K_META_LISTS = factory();\n"
        "  }\n"
        "}(typeof self !== 'undefined' ? self : this, function () {\n"
        f"  const UPDATED_UTC = {json.dumps(synced_utc)};\n"
        f"  const LATEST_EVENT_DATE = {json.dumps(latest_event_date)};\n"
        f"  const COUNT = {len(bundled_lists)};\n"
        "  const LISTS = " + json.dumps(bundled_lists, separators=(",", ":"), ensure_ascii=False) + ";\n"
        "  return { UPDATED_UTC, LATEST_EVENT_DATE, COUNT, LISTS };\n"
        "}));\n"
    )
    OUT_LISTS_JS.write_text(lists_js, encoding="utf-8", newline="\n")

    primary_gt_games = gt_weeks[0]["totalGames"] if gt_weeks else 0
    primary_gt_players = gt_weeks[0]["totalPlayers"] if gt_weeks else 0
    meta_manifest = {
        "sourceUrl": SOURCE_HOME_URL,
        "lastGameUnix": last_game_unix,
        "lastGameDate": last_game_date,
        "latestEventDate": latest_event_date,
        "lastSyncedUtc": synced_utc,
        "totalFactions": len(active_factions),
        "totalEvents": total_events,
        "totalTop4s": len(all_finishes),
        "recentGtGames": primary_gt_games,
        "recentGtPlayers": primary_gt_players,
        "bundledLists": len(bundled_lists),
    }
    OUT_META_JSON.write_text(json.dumps(meta_manifest, indent=2) + "\n", encoding="utf-8", newline="\n")

    if args.bump_sw:
        slug = datetime.now(timezone.utc).strftime("%Y%m%d%H%M")
        bump_service_worker_cache(f"meta-{slug}")

    print(
        f"Wrote {OUT_STATS_JS.name} ({OUT_STATS_JS.stat().st_size / 1024:.1f} KB), "
        f"{OUT_LISTS_JS.name} ({OUT_LISTS_JS.stat().st_size / 1024:.1f} KB), "
        f"{OUT_META_JSON.name}"
    )
    print(
        f"Summary: {len(active_factions)} factions | {primary_gt_games:,} recent GT games ({primary_gt_players:,} players) | "
        f"{total_events} GT+ events ({len(all_finishes):,} Top 4s) | {len(bundled_lists)} playable army lists bundled."
    )


if __name__ == "__main__":
    main()
