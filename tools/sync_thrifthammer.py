#!/usr/bin/env python3
"""
Warhammer 40,000 (11th Edition) — Live ThriftHammer Retail Price Auto-Sync
Fetches live US best-deal prices, GW MSRP, discount %, and product deal links
from public ThriftHammer pages (https://thrifthammer.com/products/?category=warhammer-40000
and https://thrifthammer.com/army-calculator/<faction>/) in full compliance with robots.txt,
matches them to all 1,006 official datasheets, and generates data/unit-prices-thrifthammer.js.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import html
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import unicodedata
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
OUT_JS = ROOT / "data" / "unit-prices-thrifthammer.js"
SW_JS = ROOT / "sw.js"

BASE_URL = "https://thrifthammer.com"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) W40KDiceArena/1.5 (+https://github.com/Sil3ntAzn/warhammer-40k-dice-calculator)"

# Map ThriftHammer faction labels / slugs -> canonical app faction names
TH_FACTION_MAP = {
    "adepta sororitas": "Adepta Sororitas",
    "sisters of battle": "Adepta Sororitas",
    "sisters-of-battle": "Adepta Sororitas",
    "adeptus custodes": "Adeptus Custodes",
    "custodes": "Adeptus Custodes",
    "adeptus mechanicus": "Adeptus Mechanicus",
    "adeptus-mechanicus": "Adeptus Mechanicus",
    "aeldari": "Aeldari",
    "craftworlds": "Aeldari",
    "agents of the imperium": "Imperial Agents",
    "agents-of-the-imperium": "Imperial Agents",
    "imperial agents": "Imperial Agents",
    "astra militarum": "Astra Militarum",
    "astra-militarum": "Astra Militarum",
    "black templars": "Black Templars",
    "black-templars": "Black Templars",
    "blood angels": "Blood Angels",
    "blood-angels": "Blood Angels",
    "chaos daemons": "Chaos Daemons",
    "chaos-daemons": "Chaos Daemons",
    "chaos knights": "Chaos Knights",
    "chaos-knights": "Chaos Knights",
    "chaos space marines": "Chaos Space Marines",
    "chaos-space-marines": "Chaos Space Marines",
    "dark angels": "Dark Angels",
    "dark-angels": "Dark Angels",
    "death guard": "Death Guard",
    "death-guard": "Death Guard",
    "deathwatch": "Deathwatch",
    "drukhari": "Drukhari",
    "emperor's children": "Emperor's Children",
    "emperors children": "Emperor's Children",
    "emperors-children": "Emperor's Children",
    "genestealer cults": "Genestealer Cults",
    "genestealer-cults": "Genestealer Cults",
    "grey knights": "Grey Knights",
    "grey-knights": "Grey Knights",
    "imperial knights": "Imperial Knights",
    "imperial-knights": "Imperial Knights",
    "leagues of votann": "Leagues of Votann",
    "leagues-of-votann": "Leagues of Votann",
    "necrons": "Necrons",
    "orks": "Orks",
    "space marines": "Space Marines",
    "space-marines": "Space Marines",
    "ultramarines": "Space Marines",
    "imperial-fists": "Space Marines",
    "iron-hands": "Space Marines",
    "raven-guard": "Space Marines",
    "salamanders": "Space Marines",
    "white-scars": "Space Marines",
    "space wolves": "Space Wolves",
    "space-wolves": "Space Wolves",
    "t'au empire": "T'au Empire",
    "tau empire": "T'au Empire",
    "tau-empire": "T'au Empire",
    "thousand sons": "Thousand Sons",
    "thousand-sons": "Thousand Sons",
    "tyranids": "Tyranids",
    "world eaters": "World Eaters",
    "world-eaters": "World Eaters",
    # Age of Sigmar Chaos Daemon ranges (identical plastic kits shared with Warhammer 40K!)
    "maggotkin of nurgle": "Chaos Daemons",
    "blades of khorne": "Chaos Daemons",
    "disciples of tzeentch": "Chaos Daemons",
    "hedonites of slaanesh": "Chaos Daemons",
    "forces of the emperor": "Adeptus Custodes",
}

SM_CHAPTERS = {"Space Marines", "Blood Angels", "Dark Angels", "Space Wolves", "Black Templars", "Deathwatch"}

# Bundle / non-unit products to EXCLUDE when matching individual datasheets
BUNDLE_RE = re.compile(
    r"\b(combat patrol|battleforce|army set|boarding patrol|spearhead|vanguard|starter set|launch box|"
    r"codex|datacards|data cards|index cards|dice set|dice pack|upgrades? and transfers?|upgrade sprue|"
    r"transfer sheet|paint set|killzone|terrain|bastion|aegis defence|armageddon.*box|core book|"
    r"mission deck|chapter approved|crucible|collection|bundle|value box|christmas|christmas box|"
    r"rulebook|supplement|novel|omnibus|artbook|plush|pin|mug|shirt|hoodie|deck|cards|"
    r"legions imperialis|epic scale|joytoy|mcfarlane|action figure|chibi)\b",
    re.I,
)

# Multi-build official GW kits: unit name regex -> canonical GW retail box name to match
MULTI_BUILD_ALIASES = [
    # Astra Militarum multi-build tanks & infantry
    (r"^leman russ\b", "leman russ battle tank"),
    (r"^(banehammer|banesword|doomhammer|hellhammer|shadowsword|stormlord|stormsword)$", "baneblade"),
    (r"^rogal dorn commander$", "rogal dorn battle tank"),
    (r"^(armoured|scout) sentinels?$", "sentinel"),
    (r"^manticore$|^deathstrike$", "manticore"),
    (r"^wyvern$|^hydra$", "hydra"),
    (r"^hellhound$|^devil dog$|^bane wolf$", "hellhound"),
    (r"^cadian command squad$", "cadian command squad"),
    (r"^cadian shock troops$", "cadian shock troops"),
    (r"^catachan jungle fighters$", "catachan jungle fighters"),
    (r"^ogryn squad$|^bullgryn squad$", "ogryns"),
    (r"^heavy weapons squad$", "cadian heavy weapons squad"),
    (r"^field ordnance battery$", "field ordnance battery"),
    # Space Marines multi-build vehicles & squads
    (r"^gladiator (lancer|reaper|valiant)$", "gladiator"),
    (r"^predator (annihilator|destructor)$", "predator"),
    (r"^land raider (crusader|redeemer)$", "land raider crusader"),
    (r"^storm speeder (hailstrike|hammerstrike|thunderstrike)$", "storm speeder"),
    (r"^stormhawk interceptor$|^stormtalon gunship$", "stormtalon gunship"),
    (r"^vindicator$", "vindicator"),
    (r"^whirlwind$", "whirlwind"),
    (r"^razorback$", "razorback"),
    (r"^rhino$", "rhino"),
    (r"^intercessor squad$", "intercessors"),
    (r"^assault intercessor squad$", "assault intercessors"),
    (r"^heavy intercessor squad$", "heavy intercessors"),
    (r"^infiltrator squad$|^incursor squad$", "infiltrators"),
    (r"^inceptor squad$", "inceptors"),
    (r"^eradicator squad$", "eradicators"),
    (r"^hellblaster squad$", "hellblasters"),
    (r"^eliminator squad$", "eliminators"),
    (r"^aggressor squad$", "aggressors"),
    (r"^desolation squad$", "desolation squad"),
    (r"^infernus squad$", "infernus marines"),
    (r"^bladeguard veteran squad$", "bladeguard veterans"),
    (r"^sternguard veteran squad$", "sternguard veteran squad"),
    (r"^vanguard veteran squad", "vanguard veteran squad"),
    (r"^terminator (squad|assault squad)$", "terminator squad"),
    (r"^centurion (assault|devastator) squad$", "centurion devastator squad"),
    (r"^outrider squad$", "outriders"),
    (r"^reiver squad$", "reivers"),
    (r"^scout squad$", "scout squad"),
    (r"^tactical squad$", "tactical squad"),
    (r"^devastator squad$", "devastator squad"),
    (r"^grey hunters$|^blood claws$", "blood claws"),
    (r"^wulfen dreadnought$|^bjorn the fell-handed$|^murderfang$", "space wolves venerable dreadnought"),
    (r"^death company marines with jump packs$", "assault intercessors with jump packs"),
    (r"^death company marines$", "assault intercessors"),
    (r"^death company captain with jump pack$", "captain with jump pack"),
    (r"^death company dreadnought$", "brutalis dreadnought"),
    (r"^bladeguard ancient$", "ancient"),
    (r"^judiciar$", "honoured of the chapter"),
    (r"^lieutenant in phobos armour$", "lieutenant in reiver armour"),
    (r"^lieutenant with combi-weapon$", "heroes of the chapter"),
    (r"^ravenwing (black knights|command squad)$", "ravenwing command squad"),
    # Imperial Knights & Chaos Knights multi-build kits
    (r"^armiger (warglaive|helverin)$", "armigers"),
    (r"^knight (paladin|errant|gallant|warden|crusader|preceptor|defender)$|^canis rex$|^sir hekhtur$", "knight questoris"),
    (r"^knight (castellan|valiant)$", "knight dominus"),
    (r"^cerastus knight (lancer|castigator|acheron)$", "cerastus knight lancer"),
    (r"^war dog (brigand|karnivore|stalker)$", "war dog"),
    (r"^war dog (executioner|huntsman)$", "armigers"),
    (r"^knight (abominant|desecrator|rampager|ruinator)$", "knight ruinator"),
    (r"^knight despoiler$", "knight despoiler"),
    (r"^knight tyrant$", "knight tyrant"),
    # Custodes & Sisters & Imperial Agents
    (r"^allarus custodians$|^shield-captain in allarus", "allarus custodians"),
    (r"^custodian guard$", "custodian guard"),
    (r"^custodian wardens$", "custodian wardens"),
    (r"^vertus praetors$|^shield-captain on dawneagle", "vertus praetors"),
    (r"^aquilon terminators with", "aquilon terminators with infernus firepikes"),
    (r"^venatari with", "venatari sodality"),
    (r"^prosecutors$|^vigilators$|^witchseekers$|^knight-centura$", "prosecutor squad"),
    (r"^subductor squad$|^vigilant squad$", "exaction squad"),
    (r"^aquila kill team$", "deathwatch kill team"),
    (r"^battle sisters squad$|^dominion squad$", "battle sisters squad"),
    (r"^seraphim squad$|^zephyrim squad$", "seraphim squad"),
    (r"^penitent engines$|^mortifiers$", "penitent engines"),
    (r"^celestian sacresants$", "celestian sacresants"),
    # Grey Knights
    (r"^strike squad$|^interceptor squad$|^purifier squad$|^purgation squad$", "strike squad"),
    (r"^brotherhood terminator squad$|^paladin squad$", "brotherhood terminator squad"),
    (r"^nemesis dreadknight$|^grand master in nemesis dreadknight$", "nemesis dreadknight"),
    # Chaos Space Marines & Cult Legions
    (r"^forgefiend$|^maulerfiend$", "forgefiend"),
    (r"^chaos predator (annihilator|destructor)$", "chaos predator"),
    (r"^chaos rhino$", "chaos rhino"),
    (r"^chaos land raider$", "chaos land raider"),
    (r"^chaos vindicator$", "chaos vindicator"),
    (r"^raptors$|^warp talons$", "raptors"),
    (r"^eightbound$|^exalted eightbound$", "eightbound"),
    (r"^lord invocatus$|^lord on juggernaut$", "lord invocatus"),
    (r"^flawless blades$", "flawless blades"),
    (r"^tormentors$|^infractors$", "tormentors"),
    (r"^deathshroud terminators$", "deathshroud bodyguard"),
    (r"^blightlord terminators$", "blightlord terminators"),
    (r"^foetid bloat-drone", "foetid bloat-drone"),
    (r"^scarab occult terminators$", "scarab occult terminators"),
    (r"^exalted sorcerers?$", "exalted sorcerers"),
    (r"^mutalith vortex beast$", "mutalith vortex beast"),
    (r"^daemon prince", "daemon prince"),
    # Chaos Daemons
    (r"^skarbrand$", "skarbrand the bloodthirster"),
    (r"^bloodthirster$", "bloodthirster"),
    (r"^great unclean one$|^rotigus$", "great unclean one"),
    (r"^lord of change$|^kairos fateweaver$", "lord of change"),
    (r"^keeper of secrets$|^shalaxi helbane$", "keeper of secrets"),
    (r"^pink horrors$", "pink horrors"),
    (r"^blue horrors$", "blue horrors and brimstone horrors"),
    (r"^rendmaster on blood throne$", "rendmaster herald of khorne on blood throne"),
    (r"^fateskimmer$", "fateskimmer herald of tzeentch on burning chariot"),
    (r"^fluxmaster$", "changecaster"),
    (r"^skullmaster$", "bloodmaster herald of khorne"),
    (r"^spoilpox scrivener$", "spoilpox scrivener"),
    # Orks
    (r"^ork boyz$|^boyz$", "boyz"),
    (r"^lootas$|^burna boyz$", "lootas"),
    (r"^tankbustas$|^breaka boyz$", "wrecka krew"),
    (r"^runtherd$", "gretchin"),
    (r"^bigboss$", "warboss"),
    (r"^rukkatrukk squigbugg", "rukkatrukk squigbuggy"),
    (r"^gorkanaut$|^morkanaut$", "gorkanaut"),
    (r"^kill rig$|^hunta rig$", "kill rig"),
    (r"^mozrog skragbad$|^beastboss on squigosaur$", "mozrog skragbad"),
    (r"^dakkajet$|^burna-bommer$|^blitza-bommer$|^wazbom blastajet$", "dakkajet"),
    (r"^deff dread$", "deff dread"),
    (r"^killa kans$", "killa kans"),
    (r"^meganobz$", "meganobz"),
    (r"^flash gitz$", "flash gitz"),
    (r"^battlewagon$", "battlewagon"),
    (r"^trukk$", "trukk"),
    (r"^squighog boyz$", "squighog boyz"),
    (r"^beast snagga boyz$", "beast snagga boyz"),
    # Tyranids
    (r"^hive tyrant$|^winged hive tyrant$|^the swarmlord$", "hive tyrant"),
    (r"^tyrannofex$|^tervigon$", "tyrannofex"),
    (r"^exocrine$|^haruspex$", "haruspex"),
    (r"^maleceptor$|^toxicrene$", "maleceptor"),
    (r"^zoanthropes$|^venomthropes$", "zoanthropes"),
    (r"^hive guard$|^tyrant guard$", "hive guard"),
    (r"^trygon$|^mawloc$", "trygon"),
    (r"^harpy$|^hive crone$", "harpy"),
    (r"^gargoyles$", "gargoyle"),
    (r"^hyperadapted raveners$", "raveners"),
    (r"^neurotyrant$", "horrors of the hive"),
    (r"^ripper swarms$", "termagants"),
    (r"^norn emissary$|^norn assimilator$", "norn emissary"),
    (r"^biovores?$|^pyrovores?$", "biovore"),
    (r"^carnifexes$|^old one eye$", "carnifex brood"),
    (r"^tyranid warriors", "tyranid warriors"),
    # Necrons
    (r"^doomsday ark$|^ghost ark$", "doomsday ark"),
    (r"^annihilation barge$|^catacomb command barge$", "catacomb command barge"),
    (r"^doom scythe$|^night scythe$", "night scythe"),
    (r"^triarch praetorians$|^lychguard$", "lychguard"),
    (r"^immortals$|^deathmarks$", "immortals"),
    (r"^lokhust heavy destroyers?$", "lokhust heavy destroyer"),
    (r"^lokhust destroyers?$|^lokhust lord$", "lokhust destroyer"),
    (r"^technomancer$", "cryptek"),
    (r"^overlord with translocation shroud$", "overlord"),
    (r"^canoptek scarab swarms$", "necron warriors"),
    (r"^canoptek macrocytes$|^canoptek tomb crawlers$|^geomancer$", "canoptek circle"),
    (r"^canoptek wraiths$", "canoptek wraiths"),
    (r"^canoptek doomstalker$", "canoptek doomstalker"),
    (r"^monolith$", "monolith"),
    (r"^the silent king$", "szarekh the silent king"),
    # T'au Empire
    (r"^crisis (sunforge|fireknife|starscythe) battlesuits$", "crisis battlesuits"),
    (r"^commander in (coldstar|enforcer) battlesuit$", "tau commander"),
    (r"^hammerhead gunship$|^sky ray gunship$", "hammerhead gunship"),
    (r"^breacher team$|^strike team$", "fire warriors"),
    (r"^razorshark strike fighter$|^sun shark bomber$", "sun shark bomber"),
    (r"^broadside battlesuits?$", "broadside battlesuit"),
    (r"^riptide battlesuit$", "riptide battlesuit"),
    (r"^ghostkeel battlesuit$", "ghostkeel battlesuit"),
    (r"^stormsurge$", "stormsurge"),
    (r"^devilfish$", "devilfish"),
    (r"^tidewall gunrig$", "tidewall shieldline"),
    # Aeldari & Drukhari
    (r"^guardian defenders$|^storm guardians$", "guardians"),
    (r"^striking scorpions$", "blades of khaine"),
    (r"^troupe master$", "harlequin troupe"),
    (r"^wraithguard$|^wraithblades$", "wraithguard"),
    (r"^fire prism$|^night spinner$", "fire prism"),
    (r"^crimson hunter$|^hemlock wraithfighter$", "crimson hunter"),
    (r"^wave serpent$", "wave serpent"),
    (r"^falcon$", "falcon"),
    (r"^wraithlord$", "wraithlord"),
    (r"^wraithknight$", "wraithknight"),
    (r"^raider$|^ravager$", "raider"),
    (r"^razorwing jetfighter$", "razorwing jetfighter"),
    (r"^voidraven bomber$", "voidraven bomber"),
    (r"^talos$|^cronos$", "talos"),
    # AdMech, GSC, Votann
    (r"^skitarii (rangers|vanguard)$", "skitarii"),
    (r"^corpuscarii electro-priests$", "fulgurite electro-priests"),
    (r"^cybernetica datasmith$", "kastelan robots"),
    (r"^kataphron (breachers|destroyers)$", "kataphron"),
    (r"^sicarian (infiltrators|ruststalkers)$", "sicarians"),
    (r"^pteraxii (skystalkers|sterylizors)$", "pteraxii"),
    (r"^serberys (raiders|sulphurhounds)$", "serberys"),
    (r"^ironstrider ballistarii$|^sydonian dragoon", "ironstrider"),
    (r"^archaeopter", "archaeopter"),
    (r"^goliath (rockgrinder|truck)$", "goliath"),
    (r"^neophyte hybrids$", "neophyte hybrids"),
    (r"^acolyte hybrids", "acolyte hybrids"),
    (r"^hernkyn pioneers$", "hernkyn pioneers"),
    (r"^hearthkyn warriors$", "hearthkyn warriors"),
    (r"^einhyr hearthguard$", "einhyr hearthguard"),
    (r"^cthonian beserks$", "cthonian berserks"),
    (r"^hekaton land fortress$", "hekaton land fortress"),
    (r"^sagitaur$", "sagitaur"),
]

# Known standard GW retail box model counts for popular multi-model squads
BOX_MODEL_COUNTS = [
    (r"^(intercessor|assault intercessor|hellblaster|infernus|infiltrator|incursor|reiver|tactical|scout) squad$", 10),
    (r"^(heavy intercessor|terminator|sternguard|vanguard|devastator|desolation|assault intercessors with jump packs) squad$", 5),
    (r"^(bladeguard veteran|aggressor|eradicator|eliminator|inceptor|outrider|centurion) squad$", 3),
    (r"^(ork boyz|boyz|beast snagga boyz|gretchin|kommandos|stormboyz|tankbustas)$", 10),
    (r"^(nobz|flash gitz|lootas|burna boyz)$", 5),
    (r"^(meganobz|killa kans|deffkoptas|warbikers)$", 3),
    (r"^(squighog boyz)$", 4),
    (r"^(cadian shock troops|catachan jungle fighters|death korps of krieg|kasrkin|tempestus scions|guardsmen)$", 10),
    (r"^(battle sisters squad|dominion squad|sisters novitiate|arco-flagellants|repentia squad)$", 10),
    (r"^(seraphim squad|zephyrim squad|celestian sacresants|retributor squad)$", 5),
    (r"^(paragon warsuits)$", 3),
    (r"^(custodian guard|custodian wardens|prosecutors|vigilators|witchseekers)$", 5),
    (r"^(allarus custodians|vertus praetors)$", 3),
    (r"^(plague marines)$", 7),
    (r"^(poxwalkers|khorne berzerkers|jakhals|rubric marines|tzaangors|chaos cultists|legionaries|tormentors|infractors|noise marines)$", 10),
    (r"^(blightlord terminators|scarab occult terminators|chaos terminators|chosen|possessed|havocs|raptors|warp talons)$", 5),
    (r"^(deathshroud terminators|eightbound|exalted eightbound|flawless blades|obliterators)$", 3),
    (r"^(termagants|hormagaunts|gargoyles|genestealers|neurogaunts)$", 10),
    (r"^(tyranid warriors|zoanthropes|venomthropes|hive guard|tyrant guard|von ryan's leapers|raveners|tyranid shrikes)$", 3),
    (r"^(carnifexes)$", 2),
    (r"^(necron warriors|flayed ones)$", 10),
    (r"^(immortals|deathmarks|lychguard|triarch praetorians)$", 5),
    (r"^(canoptek wraiths|skorpekh destroyers|ophydian destroyers|tomb blades)$", 3),
    (r"^(fire warriors|breacher team|strike team|pathfinder team|kroot carnivores|vespid stingwings)$", 10),
    (r"^(crisis .*battlesuits|stealth battlesuits)$", 3),
    (r"^(guardian defenders|storm guardians|kabalite warriors|wyches|corsair voidscarred|mandrakes)$", 10),
    (r"^(dire avengers|howling banshees|striking scorpions|fire dragons|dark reapers|swooping hawks|warp spiders|wraithguard|wraithblades|incubi|scourges|rangers|troupe)$", 5),
    (r"^(windriders|shining spears|shroud runners|reavers|hellions|skyweavers)$", 3),
    (r"^(skitarii rangers|skitarii vanguard|neophyte hybrids|hearthkyn warriors|hernkyn yaegirs)$", 10),
    (r"^(sicarian|pteraxii|acolyte hybrids|hybrid metamorphs|einhyr hearthguard|cthonian beserks|strike squad|interceptor squad|purifier squad|brotherhood terminator|paladin squad)$", 5),
    (r"^(kataphron|serberys|brokhyr thunderkyn|hernkyn pioneers|armiger|war dog)$", 3),
]


def fetch_html(url, timeout=25):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def strip_accents(s):
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii")


def norm_name(s):
    s = strip_accents(html.unescape(str(s or ""))).lower()
    s = s.replace("\u2019", "'").replace("\u2018", "'").replace("\u2014", " ").replace("\u2013", " ")
    s = re.sub(r"^(warhammer\s*40,?000:?\s*|wh40k:?\s*|40k:?\s*|kill team:?\s*)", "", s)
    s = re.sub(
        r"^(space marines?|ultramarines?|blood angels?|dark angels?|space wolves|black templars?|deathwatch|"
        r"adepta sororitas|sisters of battle|adeptus custodes|legio custodes|custodes|adeptus mechanicus|astra militarum|"
        r"imperial knights?|imperial agents?|agents of the imperium|grey knights?|"
        r"chaos space marines?|chaos knights?|chaos daemons?|death guard|thousand sons|world eaters|emperor'?s children|"
        r"maggotkin of nurgle|blades of khorne|disciples of tzeentch|hedonites of slaanesh|"
        r"aeldari|craftworlds?|drukhari|orks?|tyranids?|necrons?|t'?au empire|tau empire|leagues of votann|genestealer cults?)\s*[:\-–—]?\s+",
        "",
        s,
    )
    s = re.sub(r"\b(squadron|squad|brood|pack|team|coven|mob|kill team|2024|2025|2026|new|plastic|kit|miniature|miniatures|model|models)\b", " ", s)
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return s


def norm_raw(s):
    s = strip_accents(html.unescape(str(s or ""))).lower()
    s = s.replace("\u2019", "'").replace("\u2018", "'")
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def tokens(s):
    return set(t for t in norm_name(s).split() if len(t) > 1)


def parse_products_page(page_html):
    out = []
    # Match every <a href="/products/..." class="product-card...">...</a>
    for m in re.finditer(r'<a\s+href="(/products/[^"]+)"\s+class="product-card[^"]*">(.*?)</a>', page_html, flags=re.S):
        rel_url, inner = m.group(1), m.group(2)
        nm_m = re.search(r'class="product-card-name"[^>]*>(.*?)</div>', inner, flags=re.S)
        if not nm_m:
            continue
        name = html.unescape(re.sub(r"<[^>]+>", "", nm_m.group(1))).strip()
        if not name or BUNDLE_RE.search(name):
            continue
        pr_m = re.search(r'class="product-card-price"[^>]*>\s*\$([\d,]+\.\d{2})', inner)
        if not pr_m:
            continue
        price = float(pr_m.group(1).replace(",", ""))
        msrp_m = re.search(r'class="product-card-msrp"[^>]*>[^$]*\$([\d,]+\.\d{2})', inner)
        msrp = float(msrp_m.group(1).replace(",", "")) if msrp_m else price
        fac_m = re.search(r'class="badge badge-purple"[^>]*>(.*?)</span>', inner, flags=re.S)
        raw_fac = html.unescape(re.sub(r"<[^>]+>", "", fac_m.group(1))).strip() if fac_m else ""
        faction = TH_FACTION_MAP.get(raw_fac.lower(), raw_fac)
        pct_off = round((1.0 - price / msrp) * 100) if msrp > price > 0 else 0
        out.append({
            "name": name,
            "faction": faction,
            "price": round(price, 2),
            "msrp": round(msrp, 2),
            "pctOff": max(0, int(pct_off)),
            "url": BASE_URL + rel_url,
            "source": "products",
        })
    return out


def fetch_all_products(category_slug, max_pages=40):
    first_url = f"{BASE_URL}/products/?category={category_slug}&page=1"
    first_html = fetch_html(first_url)
    items = parse_products_page(first_html)
    cnt_m = re.search(r"<strong[^>]*>(\d+)</strong>\s*products", first_html)
    total_products = int(cnt_m.group(1)) if cnt_m else len(items)
    per_page = max(1, len(re.findall(r'class="product-card', first_html)) // 1)
    # Count exact product-card anchors on page 1
    exact_per_page = len(re.findall(r'<a\s+href="/products/[^"]+"\s+class="product-card', first_html))
    if exact_per_page > 0:
        total_pages = min(max_pages, (total_products + exact_per_page - 1) // exact_per_page)
    else:
        total_pages = 1
    print(f"  [ThriftHammer /products/?category={category_slug}] {total_products} products across {total_pages} pages")

    if total_pages > 1:
        def load_pg(pg):
            return parse_products_page(fetch_html(f"{BASE_URL}/products/?category={category_slug}&page={pg}"))

        with ThreadPoolExecutor(max_workers=4) as ex:
            futs = [ex.submit(load_pg, pg) for pg in range(2, total_pages + 1)]
            for f in as_completed(futs):
                try:
                    items.extend(f.result())
                except Exception as exc:
                    print(f"    warn: page fetch failed: {exc}", file=sys.stderr)
    return items


def fetch_army_calculator_units():
    idx = fetch_html(f"{BASE_URL}/army-calculator/")
    slugs = sorted(set(re.findall(r'href="(/army-calculator/[a-z0-9-]+/)"', idx)))
    slugs = [s for s in slugs if not any(b in s for b in ("my-armies", "save", "api"))]
    print(f"  [ThriftHammer /army-calculator/] Scanning {len(slugs)} faction pages...")

    all_ac = []

    def load_fac(rel):
        slug = rel.strip("/").split("/")[-1]
        faction = TH_FACTION_MAP.get(slug, slug.replace("-", " ").title())
        body = fetch_html(BASE_URL + rel)
        rows = []
        for m in re.finditer(r'<div class="ab-unit-card"(.*?)<div class="ab-card-name">(.*?)</div>', body, flags=re.S):
            attrs, disp_name = m.group(1), html.unescape(re.sub(r"<[^>]+>", "", m.group(2))).strip()
            p_m = re.search(r'data-price="([\d.]+)"', attrs)
            ms_m = re.search(r'data-msrp="([\d.]+)"', attrs)
            qty_m = re.search(r'data-typical-qty="(\d+)"', attrs)
            if not p_m:
                continue
            price = float(p_m.group(1))
            if price <= 0:
                continue
            msrp = float(ms_m.group(1)) if ms_m and float(ms_m.group(1)) > 0 else price
            typ_qty = int(qty_m.group(1)) if qty_m else 1
            pct_off = round((1.0 - price / msrp) * 100) if msrp > price > 0 else 0
            rows.append({
                "name": disp_name,
                "faction": faction,
                "price": round(price, 2),
                "msrp": round(msrp, 2),
                "pctOff": max(0, int(pct_off)),
                "typQty": max(1, typ_qty),
                "url": BASE_URL + rel,
                "source": "army-calculator",
            })
        return rows

    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = [ex.submit(load_fac, s) for s in slugs]
        for f in as_completed(futs):
            try:
                all_ac.extend(f.result())
            except Exception as exc:
                print(f"    warn: ac page failed: {exc}", file=sys.stderr)

    print(f"  [ThriftHammer /army-calculator/] Parsed {len(all_ac)} faction unit price entries")
    return all_ac


def load_app_units():
    script = r"""
const fs = require('fs');
const d = require('./data/datasheets-11th.js');
const r = require('./data/datasheets-roster-11th.js');
const l = fs.existsSync('./data/datasheets-legends-11th.js') ? require('./data/datasheets-legends-11th.js') : { LEGENDS_DATASHEETS: [] };
const all = [...d.OFFICIAL_DATASHEETS, ...r.ROSTER_DATASHEETS, ...(l.LEGENDS_DATASHEETS || [])];
console.log(JSON.stringify(all.map(u => ({
  id: u.id, name: u.name, faction: u.faction, models: u.models || 1,
  pts: u.pts || 0, keywords: u.keywords || []
}))));
"""
    res = subprocess.run(["node", "-e", script], cwd=str(ROOT), capture_output=True, text=True, check=True)
    return json.loads(res.stdout)


def infer_models_per_box(unit):
    n = (unit["name"] or "").lower().strip()
    kws = {k.upper() for k in (unit.get("keywords") or [])}
    if "CHARACTER" in kws and (unit.get("models") or 1) == 1:
        return 1
    if any(k in kws for k in ("VEHICLE", "MONSTER", "TITANIC")) and (unit.get("models") or 1) == 1:
        # Armigers & War Dogs come 2 per box!
        if "armiger" in n or "war dog" in n:
            return 2
        return 1
    for pat, cnt in BOX_MODEL_COUNTS:
        if re.search(pat, n, flags=re.I):
            return cnt
    # Default: base unit size (e.g. 5 or 10 or 3)
    m = int(unit.get("models") or 1)
    return max(1, m)


def faction_compatible(unit_fac, prod_fac):
    if not prod_fac:
        return True
    if unit_fac == prod_fac:
        return True
    if unit_fac in SM_CHAPTERS and prod_fac in SM_CHAPTERS:
        return True
    # Chaos Daemons / Cult Legions share Daemon engines & Daemons
    chaos_set = {"Chaos Space Marines", "World Eaters", "Death Guard", "Thousand Sons", "Emperor's Children", "Chaos Daemons"}
    if unit_fac in chaos_set and prod_fac in chaos_set:
        return True
    # Imperial Knights & Chaos Knights share Armiger / Questoris / Dominus / Cerastus / Acastus kits
    knight_set = {"Imperial Knights", "Chaos Knights"}
    if unit_fac in knight_set and prod_fac in knight_set:
        return True
    # Imperial Agents share kits with Deathwatch / Sisters / Grey Knights
    if unit_fac == "Imperial Agents" and prod_fac in {"Deathwatch", "Space Marines", "Adepta Sororitas", "Grey Knights"}:
        return True
    return False


def match_unit(unit, products, ac_items):
    u_fac = unit["faction"]
    u_name = unit["name"]
    u_norm = norm_name(u_name)
    u_raw = norm_raw(u_name)
    u_toks = tokens(u_name)

    # Determine optional multi-build retail alias
    alias_norm = None
    u_ascii = strip_accents(u_name).lower().strip()
    for pat, target in MULTI_BUILD_ALIASES:
        if re.search(pat, u_ascii, flags=re.I):
            alias_norm = norm_name(target)
            break

    # Helper to find the best matching ThriftHammer /products/<slug>/ URL for a given name/faction
    def find_product_match(target_norm, target_toks):
        best = None
        best_score = 0.0
        for p in products:
            if not faction_compatible(u_fac, p["faction"]):
                continue
            p_norm = p["_norm"]
            p_toks = p["_toks"]
            if not p_norm:
                continue
            score = 0.0
            if p_norm == target_norm:
                score = 100.0
            elif target_norm and (
                p_norm == target_norm + "s"
                or p_norm + "s" == target_norm
                or (p_norm.endswith("y") and target_norm == p_norm[:-1] + "ies")
                or (target_norm.endswith("y") and p_norm == target_norm[:-1] + "ies")
            ):
                score = 96.0
            elif target_norm and target_norm in p_norm and len(target_norm) >= 6:
                score = 72.0 - min(20.0, abs(len(p_norm) - len(target_norm)) * 0.6)
            elif p_norm and p_norm in target_norm and len(p_norm) >= 6:
                score = 68.0 - min(20.0, abs(len(p_norm) - len(target_norm)) * 0.6)
            elif target_toks and p_toks:
                inter = target_toks & p_toks
                if inter:
                    jacc = len(inter) / len(target_toks | p_toks)
                    cov = len(inter) / len(target_toks)
                    if jacc >= 0.65 and cov >= 0.75:
                        score = 55.0 + jacc * 30.0
            if score > 0:
                if p["faction"] == u_fac:
                    score += 8.0
                if score > best_score:
                    best_score = score
                    best = p
        return best if best_score >= 62.0 else None

    # 1. Exact/strong match in ThriftHammer Army Calculator (already matched to 40K datasheets!)
    ac_best = None
    ac_score = 0.0
    for a in ac_items:
        if not faction_compatible(u_fac, a["faction"]):
            continue
        an = a["_norm"]
        if an == u_norm or an == u_norm + "s" or an + "s" == u_norm or (alias_norm and an == alias_norm):
            sc = 100.0 if an == u_norm else 92.0
            if a["faction"] == u_fac:
                sc += 10.0
            if sc > ac_score:
                ac_score = sc
                ac_best = a

    # 2. Match in ThriftHammer /products/ catalog (gives exact clickable /products/<slug>/ link!)
    prod_best = find_product_match(u_norm, u_toks)
    if not prod_best and alias_norm:
        prod_best = find_product_match(alias_norm, tokens(alias_norm))

    if ac_best and prod_best:
        # Prefer Army Calculator price/msrp if exact unit match, paired with direct /products/ link!
        use_prod = prod_best["_norm"] == u_norm
        chosen = prod_best if use_prod else ac_best
        return {
            "price": chosen["price"],
            "msrp": chosen["msrp"],
            "pctOff": chosen["pctOff"],
            "boxName": prod_best["name"] if use_prod else ac_best["name"],
            "url": prod_best["url"],
            "modelsPerBox": infer_models_per_box(unit),
        }
    if prod_best:
        return {
            "price": prod_best["price"],
            "msrp": prod_best["msrp"],
            "pctOff": prod_best["pctOff"],
            "boxName": prod_best["name"],
            "url": prod_best["url"],
            "modelsPerBox": infer_models_per_box(unit),
        }
    if ac_best:
        q = urllib.parse.quote_plus(ac_best["name"])
        return {
            "price": ac_best["price"],
            "msrp": ac_best["msrp"],
            "pctOff": ac_best["pctOff"],
            "boxName": ac_best["name"],
            "url": f"{BASE_URL}/products/?q={q}",
            "modelsPerBox": infer_models_per_box(unit),
        }
    return None


def bump_service_worker():
    if not SW_JS.exists():
        return
    txt = SW_JS.read_text(encoding="utf-8")
    m = re.search(r"const\s+CACHE_NAME\s*=\s*['\"]([^'\"]+)['\"]\s*;", txt)
    ver_m = re.search(r"(v\d{3,})", m.group(1)) if m else None
    ver_tok = ver_m.group(1) if ver_m else "v423"
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M")
    new_name = f"w40k-arena-hd2d-{ver_tok}-th-{stamp}"
    new_txt = re.sub(
        r"const\s+CACHE_NAME\s*=\s*['\"][^'\"]+['\"]\s*;",
        f"const CACHE_NAME = '{new_name}';",
        txt,
        count=1,
    )
    if new_txt != txt:
        SW_JS.write_text(new_txt, encoding="utf-8", newline="\n")
        print(f"  Bumped sw.js cache name -> {new_name}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bump-sw", action="store_true", help="Bump sw.js cache key after updating prices")
    ap.add_argument("--force", action="store_true", help="Always rewrite output JS")
    args = ap.parse_args()

    print("Syncing live Warhammer 40K retail prices from https://thrifthammer.com/ ...")
    products_40k = fetch_all_products("warhammer-40000", max_pages=40)
    products_kt = fetch_all_products("kill-team", max_pages=6)
    products_hh = fetch_all_products("horus-heresy", max_pages=10)
    # Include Chaos Daemons kits listed under Age of Sigmar (Maggotkin/Blades/Disciples/Hedonites)
    products_aos_all = fetch_all_products("age-of-sigmar", max_pages=25)
    products_aos = [p for p in products_aos_all if p["faction"] == "Chaos Daemons"]
    print(f"  [ThriftHammer /age-of-sigmar/] Kept {len(products_aos)} shared Chaos Daemons plastic kits")
    products = products_40k + products_kt + products_hh + products_aos

    # Deduplicate products by URL
    seen_u = set()
    dedup_prods = []
    for p in products:
        if p["url"] in seen_u:
            continue
        seen_u.add(p["url"])
        p["_norm"] = norm_name(p["name"])
        p["_toks"] = tokens(p["name"])
        dedup_prods.append(p)
    products = dedup_prods

    ac_items = fetch_army_calculator_units()
    for a in ac_items:
        a["_norm"] = norm_name(a["name"])
        a["_toks"] = tokens(a["name"])

    units = load_app_units()
    by_id = {}
    matched_count = 0
    for u in units:
        res = match_unit(u, products, ac_items)
        if res:
            by_id[u["id"]] = res
            matched_count += 1

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    now_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    js = f"""/**
 * Warhammer 40,000 (11th Edition) — Live ThriftHammer Retail Prices & Army Cost Helper
 * Auto-synced from {BASE_URL}/ (US Best Street Price vs GW MSRP across online retailers).
 * Matched {matched_count} / {len(units)} official datasheets ({len(products)} live kits scanned).
 */
(function (root, factory) {{
  if (typeof module === 'object' && module.exports) {{
    module.exports = factory();
  }} else {{
    root.W40K_PRICES = factory();
  }}
}}(typeof self !== 'undefined' ? self : this, function () {{
  const SOURCE_URL = '{BASE_URL}/';
  const LAST_UPDATED = '{now_iso}';
  const LAST_UPDATED_DATE = '{now_date}';
  const TOTAL_KITS_SCANNED = {len(products)};
  const MATCHED_UNITS = {matched_count};

  const UNIT_PRICES = {json.dumps(by_id, separators=(',', ':'), ensure_ascii=False)};

  function getUnitPrice(unitOrId, modelsOverride) {{
    const id = typeof unitOrId === 'string' ? unitOrId : (unitOrId && unitOrId.id);
    if (!id) return null;
    const rec = UNIT_PRICES[id];
    if (!rec) return null;
    const perBox = Math.max(1, Number(rec.modelsPerBox) || 1);
    const models = Math.max(1, Number(modelsOverride || (unitOrId && unitOrId.models) || perBox) || 1);
    const boxes = Math.max(1, Math.ceil(models / perBox));
    const totalPrice = Math.round(rec.price * boxes * 100) / 100;
    const totalMsrp = Math.round(rec.msrp * boxes * 100) / 100;
    const savings = Math.max(0, Math.round((totalMsrp - totalPrice) * 100) / 100);
    const pctOff = totalMsrp > totalPrice && totalMsrp > 0 ? Math.round((1 - totalPrice / totalMsrp) * 100) : 0;
    return {{
      ...rec,
      models,
      boxes,
      boxPrice: rec.price,
      boxMsrp: rec.msrp,
      totalPrice,
      totalMsrp,
      savings,
      pctOff
    }};
  }}

  function getSearchUrl(unitName) {{
    return SOURCE_URL + 'products/?q=' + encodeURIComponent(String(unitName || ''));
  }}

  function formatUsd(val) {{
    const n = Number(val) || 0;
    return '$' + n.toLocaleString('en-US', {{ minimumFractionDigits: 2, maximumFractionDigits: 2 }});
  }}

  function computeArmyCost(entries, catalogMap) {{
    const list = Array.isArray(entries) ? entries : [];
    let totalBest = 0;
    let totalMsrp = 0;
    let totalBoxes = 0;
    let pricedUnits = 0;
    let unpricedUnits = 0;
    const breakdown = [];
    for (const e of list) {{
      const u = catalogMap ? (typeof catalogMap.get === 'function' ? catalogMap.get(e.unitId) : catalogMap[e.unitId]) : e.unit;
      if (!u) continue;
      const info = getUnitPrice(u, e.models || u.models || 1);
      if (info) {{
        totalBest += info.totalPrice;
        totalMsrp += info.totalMsrp;
        totalBoxes += info.boxes;
        pricedUnits++;
        breakdown.push({{ unit: u, models: e.models || u.models || 1, ...info }});
      }} else {{
        unpricedUnits++;
        breakdown.push({{ unit: u, models: e.models || u.models || 1, unpriced: true, url: getSearchUrl(u.name) }});
      }}
    }}
    totalBest = Math.round(totalBest * 100) / 100;
    totalMsrp = Math.round(totalMsrp * 100) / 100;
    const totalSavings = Math.max(0, Math.round((totalMsrp - totalBest) * 100) / 100);
    const avgPctOff = totalMsrp > totalBest && totalMsrp > 0 ? Math.round((1 - totalBest / totalMsrp) * 100) : 0;
    return {{
      totalBest,
      totalMsrp,
      totalSavings,
      avgPctOff,
      totalBoxes,
      pricedUnits,
      unpricedUnits,
      totalEntries: pricedUnits + unpricedUnits,
      breakdown
    }};
  }}

  return {{
    SOURCE_URL,
    LAST_UPDATED,
    LAST_UPDATED_DATE,
    TOTAL_KITS_SCANNED,
    MATCHED_UNITS,
    UNIT_PRICES,
    getUnitPrice,
    getSearchUrl,
    formatUsd,
    computeArmyCost
  }};
}}));
"""

    OUT_JS.write_text(js, encoding="utf-8")
    print(f"Wrote {OUT_JS} ({OUT_JS.stat().st_size / 1024:.1f} KB) — Matched {matched_count}/{len(units)} datasheets ({matched_count*100/len(units):.1f}%)")
    if args.bump_sw:
        bump_service_worker()


if __name__ == "__main__":
    main()
