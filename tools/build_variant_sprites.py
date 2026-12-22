#!/usr/bin/env python3
"""
Warhammer 40,000 HD-2D Weapon-Variant & Chapter-Livery Kitbash Builder
Builds pixel-crisp, weapon-accurate HD-2D miniature variants from our sliced
256px transparent RGBA sprites (completing all 8 Baneblade chassis variants,
Leman Russ Commander, Wyvern, Rhino/Predator/Repulsor, Space Marine Chapter
liveries, Imperial & Chaos Knight variants, and T'au Crisis/Sky Ray/Devilfish/Farsight),
and outputs a dark-background QA contact sheet for visual verification.
"""
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

PROJECT_DIR = r"d:\warhammer-40k-dice-calculator"
SPRITE_DIR = os.path.join(PROJECT_DIR, "assets", "sprites")
QA_SHEET = r"C:\Users\hermb\.gemini\antigravity\brain\e14a529d-8cf1-4903-90bb-0dbe4f0ff97a\scratch\variants_check.png"


def load_spr(name):
    return Image.open(os.path.join(SPRITE_DIR, f"{name}.png")).convert("RGBA")


def save_spr(img, name):
    # Re-normalize bottom-anchored 256px height cleanly
    arr = np.array(img)
    ys, xs = np.where(arr[:, :, 3] > 20)
    if len(xs) == 0:
        raise ValueError(f"Empty sprite produced for {name}")
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    cropped = img.crop((x0, y0, x1, y1))
    cw, ch = cropped.size
    target_h = 256
    inner_h = 240
    scale = inner_h / ch
    nw = max(1, int(round(cw * scale)))
    nh = inner_h
    max_w = int(round(inner_h * 2.2))
    if nw > max_w:
        scale = max_w / cw
        nw = max_w
        nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (nw + 16, target_h), (0, 0, 0, 0))
    canvas.paste(resized, (8, target_h - 8 - nh), resized)
    out = os.path.join(SPRITE_DIR, f"{name}.png")
    canvas.save(out, "PNG", optimize=True)
    return out


def rgb_to_hsv_np(rgb):
    """Vectorized RGB (0..255 float) -> HSV (H in [0,360), S in [0,1], V in [0,1])."""
    r, g, b = rgb[:, :, 0] / 255.0, rgb[:, :, 1] / 255.0, rgb[:, :, 2] / 255.0
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    df = mx - mn
    h = np.zeros_like(mx)
    nz = df > 1e-6
    mr = nz & (mx == r)
    mg = nz & (mx == g)
    mb = nz & (mx == b)
    h[mr] = (60.0 * ((g[mr] - b[mr]) / df[mr]) + 360.0) % 360.0
    h[mg] = (60.0 * ((b[mg] - r[mg]) / df[mg]) + 120.0) % 360.0
    h[mb] = (60.0 * ((r[mb] - g[mb]) / df[mb]) + 240.0) % 360.0
    s = np.where(mx > 1e-6, df / mx, 0.0)
    return h, s, mx


def hsv_to_rgb_np(h, s, v):
    """Vectorized HSV -> RGB (0..255 float)."""
    c = v * s
    x = c * (1.0 - np.abs(((h / 60.0) % 2.0) - 1.0))
    m = v - c
    r = np.zeros_like(h)
    g = np.zeros_like(h)
    b = np.zeros_like(h)
    i = (np.floor(h / 60.0).astype(np.int32)) % 6
    for idx, (rv, gv, bv) in enumerate([
        (c, x, 0), (x, c, 0), (0, c, x),
        (0, x, c), (x, 0, c), (c, 0, x),
    ]):
        mask = i == idx
        r[mask] = rv[mask] if isinstance(rv, np.ndarray) else rv
        g[mask] = gv[mask] if isinstance(gv, np.ndarray) else gv
        b[mask] = bv[mask] if isinstance(bv, np.ndarray) else bv
    return np.stack([(r + m) * 255.0, (g + m) * 255.0, (b + m) * 255.0], axis=-1)


def recolor_hue_band(img, src_h_min, src_h_max, dst_h, sat_scale=1.0, val_scale=1.0, min_sat=0.22, min_val=0.14, region_mask=None):
    """Recolor ONLY painted armor pixels inside [src_h_min, src_h_max] while preserving metallic steel, gold trim & dark outlines."""
    arr = np.array(img, dtype=np.float32)
    a = arr[:, :, 3]
    h, s, v = rgb_to_hsv_np(arr[:, :, :3])
    if src_h_min <= src_h_max:
        in_hue = (h >= src_h_min) & (h <= src_h_max)
    else:
        in_hue = (h >= src_h_min) | (h <= src_h_max)
    mask = (a > 20) & in_hue & (s >= min_sat) & (v >= min_val)
    if region_mask is not None:
        mask = mask & region_mask
    # Smoothly shift hue relative to band center so shading nuances remain natural
    mid = (src_h_min + src_h_max) / 2.0 if src_h_min <= src_h_max else ((src_h_min + src_h_max + 360.0) / 2.0) % 360.0
    h_new = h.copy()
    s_new = s.copy()
    v_new = v.copy()
    delta = ((h[mask] - mid + 180.0) % 360.0) - 180.0
    h_new[mask] = (dst_h + delta * 0.45) % 360.0
    s_new[mask] = np.clip(s[mask] * sat_scale, 0.0, 1.0)
    v_new[mask] = np.clip(v[mask] * val_scale, 0.0, 1.0)
    rgb_new = hsv_to_rgb_np(h_new, s_new, v_new)
    out = arr.copy()
    out[:, :, :3] = np.where(mask[:, :, None], rgb_new, arr[:, :, :3])
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")


def add_glow(img, centers, color, radius=10, strength=0.75):
    """Add crisp emissive plasma/melta/psychic glow spots onto weapon coils."""
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    dr = ImageDraw.Draw(overlay)
    r, g, b = color
    for cx, cy, rad in centers:
        dr.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=(r, g, b, int(255 * strength)))
    blurred = overlay.filter(ImageFilter.GaussianBlur(radius=radius))
    # Keep glow mostly over sprite + tight halo
    out = Image.alpha_composite(img, blurred)
    dr2 = ImageDraw.Draw(out)
    for cx, cy, rad in centers:
        cr = max(2, int(rad * 0.45))
        dr2.ellipse([cx - cr, cy - cr, cx + cr, cy + cr], fill=(min(255, r + 90), min(255, g + 90), min(255, b + 90), 215))
    return out


def fix_lord_solar_halo():
    """Cleanly remove enclosed white pockets inside Lord Solar Leontus' golden sunburst halo."""
    im = load_spr("am-lord-solar")
    arr = np.array(im)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    # Tight ellipse covering ONLY the golden sunburst halo behind his head (protects cape, plume & horse!)
    in_halo = (((xx - 116.0) / 54.0) ** 2 + ((yy - 60.0) / 48.0) ** 2) <= 1.0
    not_cloak = ~((xx < 94) & (yy > 74))
    not_face = ~((xx >= 100) & (xx <= 132) & (yy >= 48) & (yy <= 98))
    rgb = arr[:, :, :3].astype(np.int32)
    mn = rgb.min(axis=2)
    sat = rgb.max(axis=2) - mn
    # Knock out pure & slightly warm-white background pockets trapped between golden rays (rays have sat > 50!)
    white_bg = in_halo & not_cloak & not_face & (arr[:, :, 3] > 0) & (mn >= 210) & (sat <= 30)
    arr[white_bg, 3] = 0
    out = Image.fromarray(arr, "RGBA")
    out.save(os.path.join(SPRITE_DIR, "am-lord-solar.png"), "PNG", optimize=True)
    print(f"  [FIX] am-lord-solar.png: cleaned {int(white_bg.sum())} enclosed white halo pixels")


def recolor_white_armor(img, dst_rgb, min_val=0.52, max_sat=0.22):
    """Repaint crisp white/light-grey ceramic armor plates (like Vior'la T'au) to a rich lore armor color while keeping shadows & highlights."""
    arr = np.array(img, dtype=np.float32)
    a = arr[:, :, 3]
    _, s, v = rgb_to_hsv_np(arr[:, :, :3])
    mask = (a > 20) & (s <= max_sat) & (v >= min_val)
    # Preserve shading luminance smoothly
    lum = np.clip((v - 0.15) / 0.85, 0.25, 1.15)
    out = arr.copy()
    for ch in range(3):
        out[:, :, ch] = np.where(mask, np.clip(dst_rgb[ch] * lum, 0, 255), arr[:, :, ch])
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")


def erase_poly(img, poly_pts):
    """Cleanly zero-alpha pixels inside a polygon mask."""
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).polygon(poly_pts, fill=255)
    arr = np.array(img)
    arr[np.array(mask) > 128, 3] = 0
    return Image.fromarray(arr, "RGBA")


def draw_shaded_cylinder(draw, p0, p1, radius, base_col, dark_col, hi_col, muzzle_col=(24, 28, 32), outline=(22, 26, 22)):
    """Draw a crisp 3D-shaded metallic barrel segment with dark outline & muzzle bore."""
    x0, y0 = p0
    x1, y1 = p1
    dx, dy = x1 - x0, y1 - y0
    ln = max(1.0, math.hypot(dx, dy))
    nx, ny = -dy / ln, dx / ln  # unit normal pointing "up-right"

    # Outer outline body
    r = radius
    poly = [
        (x0 + nx * (r + 1.5), y0 + ny * (r + 1.5)),
        (x1 + nx * (r + 1.5), y1 + ny * (r + 1.5)),
        (x1 - nx * (r + 1.5), y1 - ny * (r + 1.5)),
        (x0 - nx * (r + 1.5), y0 - ny * (r + 1.5)),
    ]
    draw.polygon(poly, fill=outline)

    # Shaded stripes from dark bottom -> base -> specular highlight top
    bands = [
        (-1.0, -0.3, dark_col),
        (-0.35, 0.45, base_col),
        (0.35, 0.85, hi_col),
        (0.75, 1.0, base_col),
    ]
    for b0, b1, col in bands:
        bp = [
            (x0 + nx * (r * b0), y0 + ny * (r * b0)),
            (x1 + nx * (r * b0), y1 + ny * (r * b0)),
            (x1 + nx * (r * b1), y1 + ny * (r * b1)),
            (x0 + nx * (r * b1), y0 + ny * (r * b1)),
        ]
        draw.polygon(bp, fill=col)

    # End muzzle ellipse (dark gunmetal rim + black bore)
    mr_x = max(3, int(round(r * 0.65)))
    mr_y = max(4, int(round(r * 1.05)))
    draw.ellipse([x1 - mr_x - 1, y1 - mr_y - 1, x1 + mr_x + 1, y1 + mr_y + 1], fill=outline)
    draw.ellipse([x1 - mr_x, y1 - mr_y, x1 + mr_x, y1 + mr_y], fill=hi_col)
    br_x = max(2, int(round(mr_x * 0.65)))
    br_y = max(2, int(round(mr_y * 0.65)))
    draw.ellipse([x1 - br_x + 1, y1 - br_y, x1 + br_x + 1, y1 + br_y], fill=muzzle_col)


def build_all_variants():
    saved = []
    fix_lord_solar_halo()

    # Load base sprites once
    baneblade = load_spr("am-baneblade")
    shadowsword = load_spr("am-shadowsword")
    stormlord = load_spr("am-stormlord")
    hydra = load_spr("am-hydra")
    leman = load_spr("am-leman-russ")
    lr_demo = load_spr("am-lr-demolisher")
    lr_erad = load_spr("am-lr-eradicator")
    rogal = load_spr("am-rogal-dorn")
    whirlwind = load_spr("sm-whirlwind")
    rep_exec = load_spr("sm-repulsor-exec")
    glad_reap = load_spr("sm-gladiator-reaper")
    glad_val = load_spr("sm-gladiator-valiant")
    lr_crus = load_spr("sm-lr-crusader")
    bladeguard = load_spr("sm-bladeguard")
    intercessor = load_spr("sm-intercessor-squad")
    assault_int = load_spr("sm-assault-intercessors")
    paladin = load_spr("ik-knight-paladin")
    warglaive = load_spr("ik-armiger-warglaive")
    wardog = load_spr("ck-war-dog-brigand")
    chaos_kn = load_spr("chaos-knight")
    hammerhead = load_spr("tau-hammerhead")
    crisis = load_spr("tau-crisis-suits")
    tau_cmd = load_spr("tau-commander")

    # =========================================================================
    # 1. ASTRA MILITARUM: ALL REMAINING BANEBLADE VARIANTS + COMMANDERS + WYVERN
    # =========================================================================

    # 1a. am-hellhammer: Baneblade rotating turret + SHORT THICK stubby Hellhammer Cannon
    hh = baneblade.copy()
    hh = erase_poly(hh, [(212, 74), (305, 84), (305, 118), (206, 108)])
    # Graft Demolisher stubby siege cannon muzzle cleanly scaled!
    demo_muzzle = lr_demo.crop((242, 46, 304, 92)).resize((46, 34), Image.Resampling.LANCZOS)
    hh.paste(demo_muzzle, (194, 73), demo_muzzle)
    saved.append(("am-hellhammer", save_spr(hh, "am-hellhammer")))

    # 1b. am-stormsword: Shadowsword fixed casemate + COLOSSAL STUBBY Stormsword Siege Cannon
    ss = shadowsword.copy()
    ss = erase_poly(ss, [(286, 56), (450, 74), (450, 128), (282, 106)])
    huge_muzzle = lr_demo.crop((234, 44, 306, 94)).resize((88, 60), Image.Resampling.LANCZOS)
    ss.paste(huge_muzzle, (268, 52), huge_muzzle)
    # Give Stormsword darker urban-grey-green trim so silhouette + color pop immediately
    ss = recolor_hue_band(ss, 45, 130, 108, sat_scale=0.62, val_scale=0.92, min_sat=0.14)
    saved.append(("am-stormsword", save_spr(ss, "am-stormsword")))

    # 1c. am-banesword: Shadowsword fixed casemate + heavy ribbed Quake Cannon + desert khaki camo
    bs = shadowsword.copy()
    bs = erase_poly(bs, [(356, 70), (450, 82), (450, 126), (348, 114)])
    quake_tip = lr_erad.crop((278, 52, 376, 104)).resize((84, 45), Image.Resampling.LANCZOS)
    bs.paste(quake_tip, (336, 70), quake_tip)
    bs = recolor_hue_band(bs, 55, 135, 42, sat_scale=0.82, val_scale=1.06, min_sat=0.16)
    saved.append(("am-banesword", save_spr(bs, "am-banesword")))

    # 1d. am-doomhammer: Stormlord open-rear transport chassis + glowing MAGMA CANNON
    dh = stormlord.copy()
    dh = erase_poly(dh, [(282, 62), (356, 68), (356, 118), (278, 108)])
    dr = ImageDraw.Draw(dh)
    draw_shaded_cylinder(dr, (280, 80), (350, 96), 14, (105, 110, 98), (58, 62, 54), (156, 162, 148))
    # Glowing molten thermal cooling slots along Magma Cannon
    for k in range(4):
        gx = 294 + k * 12
        gy = 83 + k * 3
        dr.polygon([(gx, gy - 7), (gx + 7, gy - 5), (gx + 5, gy + 5), (gx - 2, gy + 3)], fill=(255, 115, 25))
    dh = add_glow(dh, [(310, 86, 12), (344, 95, 10)], (255, 120, 20), radius=6, strength=0.65)
    saved.append(("am-doomhammer", save_spr(dh, "am-doomhammer")))

    # 1e. am-banehammer: Stormlord open-rear transport + stubby TREMOR CANNON in dark forest camo
    bh = stormlord.copy()
    bh = erase_poly(bh, [(282, 62), (356, 68), (356, 118), (278, 108)])
    tremor_tip = lr_demo.crop((236, 45, 305, 93)).resize((72, 50), Image.Resampling.LANCZOS)
    bh.paste(tremor_tip, (272, 62), tremor_tip)
    bh = recolor_hue_band(bh, 25, 65, 92, sat_scale=0.88, val_scale=0.88, min_sat=0.18)
    saved.append(("am-banehammer", save_spr(bh, "am-banehammer")))

    # 1f. am-lr-commander: Leman Russ Battle Tank + tank commander & crimson regimental command pennant
    lrc = Image.new("RGBA", (leman.width, leman.height + 44), (0, 0, 0, 0))
    lrc.paste(leman, (0, 44), leman)
    dr = ImageDraw.Draw(lrc)
    # Tall steel command antenna mast from turret rear
    dr.line([(134, 82), (134, 14)], fill=(30, 34, 38), width=4)
    dr.line([(134, 82), (134, 14)], fill=(155, 165, 172), width=2)
    # Crimson & gold Imperial Guard command pennant waving left
    pennant = [(132, 16), (68, 22), (82, 34), (66, 46), (132, 42)]
    dr.polygon(pennant, fill=(175, 28, 32), outline=(40, 14, 14))
    dr.line([(130, 29), (86, 33)], fill=(238, 194, 72), width=4)
    dr.ellipse([104, 24, 118, 38], fill=(238, 194, 72), outline=(92, 62, 18))
    # Peaked-cap Cadian Tank Commander standing in cupola hatch
    dr.rectangle([162, 62, 192, 86], fill=(78, 92, 68), outline=(28, 32, 24))
    dr.ellipse([168, 48, 186, 65], fill=(214, 174, 142), outline=(48, 34, 26))
    dr.polygon([(164, 52), (190, 50), (192, 57), (164, 56)], fill=(64, 78, 56), outline=(24, 28, 20))
    dr.rectangle([174, 51, 181, 55], fill=(238, 194, 72))
    saved.append(("am-lr-commander", save_spr(lrc, "am-lr-commander")))

    # 1g. am-wyvern: Hydra chassis with its 4 long AA barrels shortened into QUAD STUBBY STORMSHARD MORTARS!
    wyv = hydra.copy()
    wyv = erase_poly(wyv, [(118, 0), (278, 0), (278, 94), (178, 112), (144, 82)])
    dr = ImageDraw.Draw(wyv)
    # 4 short fat upward-angled Stormshard Mortar tubes paired left & right
    for (p0, p1) in [
        ((106, 62), (144, 38)),
        ((122, 72), (160, 48)),
        ((146, 82), (186, 56)),
        ((160, 92), (200, 66)),
    ]:
        draw_shaded_cylinder(dr, p0, p1, 9, (112, 120, 102), (58, 64, 52), (168, 176, 156))
    saved.append(("am-wyvern", save_spr(wyv, "am-wyvern")))

    # =========================================================================
    # 2. SPACE MARINES: RHINO, PREDATOR, REPULSOR & CHAPTER-LIVERY ARMOR/INFANTRY
    # =========================================================================

    # 2a. sm-rhino: Whirlwind hull cleanly stripped of top missile launcher -> classic Rhino APC!
    rhino = whirlwind.copy()
    rhino = erase_poly(rhino, [(0, 0), (198, 0), (194, 74), (154, 96), (92, 112), (26, 98), (0, 72)])
    dr = ImageDraw.Draw(rhino)
    # Seal top armored roof deck + dual Rhino top hatches in Ultramarines blue
    dr.polygon([(36, 96), (116, 72), (176, 88), (112, 118)], fill=(58, 98, 166), outline=(22, 36, 68))
    dr.polygon([(62, 96), (108, 82), (144, 92), (102, 108)], fill=(76, 120, 192), outline=(26, 44, 82))
    dr.line([(85, 89), (123, 100)], fill=(28, 46, 84), width=2)
    saved.append(("sm-rhino", save_spr(rhino, "sm-rhino")))

    # 2b. sm-predator: Rhino hull + sleek Twin Lascannon turret seated flush on the center roof!
    pred = Image.new("RGBA", (rhino.width + 24, rhino.height + 16), (0, 0, 0, 0))
    pred.paste(rhino, (0, 16), rhino)
    turret = glad_val.crop((92, 42, 240, 108)).resize((152, 68), Image.Resampling.LANCZOS)
    turret = erase_poly(turret, [(0, 48), (152, 62), (152, 68), (0, 68)])
    pred.paste(turret, (68, 56), turret)
    saved.append(("sm-predator", save_spr(pred, "sm-predator")))

    # 2c. sm-repulsor: Repulsor Executioner converted to Heavy Onslaught Gatling turret (distinct from long Laser Destroyer!)
    rep = rep_exec.copy()
    rep = erase_poly(rep, [(172, 72), (274, 92), (274, 134), (168, 114)])
    gat_gun = glad_reap.crop((142, 62, 232, 112)).resize((88, 49), Image.Resampling.LANCZOS)
    rep.paste(gat_gun, (158, 72), gat_gun)
    saved.append(("sm-repulsor", save_spr(rep, "sm-repulsor")))

    # 2d. Space Marine Chapter-Livery Tanks (Blood Angels Crimson, Dark Angels Green, Space Wolves Grey-Blue, Black Templars Black!)
    ba_tank = recolor_hue_band(glad_val, 190, 250, 355, sat_scale=1.18, val_scale=0.96, min_sat=0.22)
    saved.append(("ba-tank", save_spr(ba_tank, "ba-tank")))

    da_tank = recolor_hue_band(rep_exec, 190, 250, 142, sat_scale=0.95, val_scale=0.72, min_sat=0.22)
    saved.append(("da-tank", save_spr(da_tank, "da-tank")))

    sw_tank = recolor_hue_band(glad_reap, 190, 250, 204, sat_scale=0.48, val_scale=1.08, min_sat=0.22)
    saved.append(("sw-tank", save_spr(sw_tank, "sw-tank")))

    bt_tank = recolor_hue_band(lr_crus, 190, 250, 220, sat_scale=0.14, val_scale=0.40, min_sat=0.20)
    saved.append(("bt-tank", save_spr(bt_tank, "bt-tank")))

    # 2e. Space Marine Chapter-Livery Infantry (Blood Angels, Dark Angels, Space Wolves, Black Templars, Deathwatch!)
    ba_mar = recolor_hue_band(assault_int, 190, 250, 356, sat_scale=1.22, val_scale=0.98, min_sat=0.22)
    saved.append(("ba-marine", save_spr(ba_mar, "ba-marine")))

    da_mar = recolor_hue_band(intercessor, 190, 250, 144, sat_scale=0.95, val_scale=0.72, min_sat=0.22)
    saved.append(("da-marine", save_spr(da_mar, "da-marine")))

    sw_mar = recolor_hue_band(assault_int, 190, 250, 202, sat_scale=0.46, val_scale=1.08, min_sat=0.22)
    saved.append(("sw-marine", save_spr(sw_mar, "sw-marine")))

    bt_crus = recolor_hue_band(bladeguard, 190, 250, 220, sat_scale=0.14, val_scale=0.38, min_sat=0.20)
    saved.append(("bt-crusader", save_spr(bt_crus, "bt-crusader")))

    # Deathwatch Veteran: Matte Black armor + gleaming Silver left arm/pauldron + glowing red visor!
    dw = recolor_hue_band(intercessor, 190, 250, 220, sat_scale=0.12, val_scale=0.36, min_sat=0.20)
    dw_arr = np.array(dw, dtype=np.float32)
    h, w, _ = dw_arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    # Left pauldron & arm (viewer-left side of marine) brightened into iconic Deathwatch brushed silver
    silver_zone = (xx >= 18) & (xx <= 88) & (yy >= 48) & (yy <= 135) & (dw_arr[:, :, 3] > 20)
    lum = (dw_arr[:, :, 0] * 0.3 + dw_arr[:, :, 1] * 0.59 + dw_arr[:, :, 2] * 0.11)
    bright_silver = np.clip(lum * 1.95 + 52.0, 0, 235)
    dw_arr[silver_zone, 0] = bright_silver[silver_zone] * 0.96
    dw_arr[silver_zone, 1] = bright_silver[silver_zone] * 0.99
    dw_arr[silver_zone, 2] = np.clip(bright_silver[silver_zone] * 1.06, 0, 245)
    dw = Image.fromarray(np.clip(dw_arr, 0, 255).astype(np.uint8), "RGBA")
    saved.append(("dw-veteran", save_spr(dw, "dw-veteran")))

    # =========================================================================
    # 3. IMPERIAL KNIGHTS & CHAOS KNIGHTS VARIANTS
    # =========================================================================

    # 3a. ik-canis-rex: Iconic White, Crimson & Gold Freeblade + glowing cyan Las-Impulsor!
    crx = recolor_hue_band(paladin, 245, 315, 220, sat_scale=0.12, val_scale=1.55, min_sat=0.18)
    # Paint glowing cyan Las-Impulsor energy core on gun arm (x=196..256, y=126..158)
    crx = add_glow(crx, [(224, 140, 10), (242, 143, 8)], (56, 210, 255), radius=5, strength=0.80)
    saved.append(("ik-canis-rex", save_spr(crx, "ik-canis-rex")))

    # 3b. ik-castellan: Royal Blue & Gold Dominus Castellan + shoulder missile pods + glowing blue Plasma Decimator!
    cast = recolor_hue_band(paladin, 245, 315, 215, sat_scale=1.10, val_scale=0.95, min_sat=0.18)
    cast = Image.new("RGBA", (paladin.width, paladin.height + 24), (0, 0, 0, 0))
    cast_body = recolor_hue_band(paladin, 245, 315, 216, sat_scale=1.12, val_scale=0.95, min_sat=0.18)
    cast.paste(cast_body, (0, 24), cast_body)
    dr = ImageDraw.Draw(cast)
    # Twin Dominus carapace Shieldbreaker Missile racks + twin Siegebreaker cannons on shoulders
    for bx in (78, 152):
        dr.rectangle([bx, 18, bx + 34, 42], fill=(42, 72, 138), outline=(18, 26, 46))
        for rx in range(bx + 5, bx + 30, 8):
            dr.ellipse([rx, 24, rx + 6, 36], fill=(215, 58, 48), outline=(45, 14, 14))
    cast = add_glow(cast, [(228, 162, 11), (244, 165, 8)], (56, 198, 255), radius=5, strength=0.85)
    saved.append(("ik-castellan", save_spr(cast, "ik-castellan")))

    # 3c. ik-valiant: Crimson & Brass Dominus Valiant + glowing Conflagration Flamer!
    val = recolor_hue_band(paladin, 245, 315, 355, sat_scale=1.25, val_scale=1.02, min_sat=0.18)
    val = add_glow(val, [(225, 140, 12), (246, 142, 10)], (255, 128, 24), radius=6, strength=0.85)
    saved.append(("ik-valiant", save_spr(val, "ik-valiant")))

    # 3d. ik-helverin: Armiger Helverin — House Hawkshroud yellow-gold with TWIN LONG AUTOCANNONS on BOTH arms!
    helv = Image.new("RGBA", (warglaive.width + 36, warglaive.height), (0, 0, 0, 0))
    wg_yel = recolor_hue_band(warglaive, 340, 22, 44, sat_scale=0.98, val_scale=1.12, min_sat=0.25)
    # Cleanly remove melee chain-cleaver blade on viewer-left AND short melta barrel tips on viewer-right
    wg_yel = erase_poly(wg_yel, [(0, 134), (78, 138), (82, 202), (0, 202)])
    wg_yel = erase_poly(wg_yel, [(168, 118), (233, 118), (233, 168), (168, 168)])
    helv.paste(wg_yel, (0, 0), wg_yel)
    dr = ImageDraw.Draw(helv)
    # Viewer-left arm: Armored autocannon housing + long twin barrels extending forward
    dr.polygon([(22, 128), (58, 136), (52, 164), (16, 154)], fill=(198, 158, 44), outline=(36, 28, 14))
    draw_shaded_cylinder(dr, (44, 138), (112, 156), 5, (148, 156, 166), (72, 78, 88), (214, 220, 228))
    draw_shaded_cylinder(dr, (40, 150), (108, 168), 5, (148, 156, 166), (72, 78, 88), (214, 220, 228))
    # Viewer-right arm: Armored autocannon housing + long twin barrels extending right
    dr.polygon([(150, 120), (186, 124), (182, 156), (148, 150)], fill=(198, 158, 44), outline=(36, 28, 14))
    draw_shaded_cylinder(dr, (176, 128), (254, 138), 5, (148, 156, 166), (72, 78, 88), (214, 220, 228))
    draw_shaded_cylinder(dr, (174, 142), (252, 152), 5, (148, 156, 166), (72, 78, 88), (214, 220, 228))
    saved.append(("ik-helverin", save_spr(helv, "ik-helverin")))

    # 3e. ck-karnivore: Khorne crimson & black melee War Dog Karnivore!
    karn = recolor_hue_band(wardog, 160, 260, 355, sat_scale=1.30, val_scale=0.95, min_sat=0.14)
    karn = add_glow(karn, [(56, 164, 8), (186, 148, 8)], (248, 68, 42), radius=5, strength=0.72)
    saved.append(("ck-karnivore", save_spr(karn, "ck-karnivore")))

    # 3f. ck-abominant: Warp-Violet & gold Chaos Knight with crackling cyan psychic glow on its sculpted whips & eyes!
    abom = recolor_hue_band(chaos_kn, 340, 28, 276, sat_scale=1.18, val_scale=0.96, min_sat=0.18)
    abom = add_glow(abom, [(196, 148, 10), (218, 168, 9), (206, 186, 8), (128, 86, 7)], (64, 218, 255), radius=6, strength=0.78)
    saved.append(("ck-abominant", save_spr(abom, "ck-abominant")))

    # 3g. ck-rampager: Berserk Khorne crimson & brass Chaos Knight Rampager!
    ramp = recolor_hue_band(chaos_kn, 340, 28, 352, sat_scale=1.35, val_scale=1.08, min_sat=0.18)
    ramp = recolor_hue_band(ramp, 180, 260, 356, sat_scale=1.15, val_scale=0.88, min_sat=0.14)
    saved.append(("ck-rampager", save_spr(ramp, "ck-rampager")))

    # =========================================================================
    # 4. T'AU EMPIRE: SKY RAY, DEVILFISH, FARSIGHT & CRISIS VARIANTS
    # =========================================================================

    # 4a. tau-devilfish: Hammerhead with dorsal Railgun turret cleanly removed -> sleek Devilfish APC!
    dfish = hammerhead.copy()
    dfish = erase_poly(dfish, [(124, 0), (347, 0), (347, 114), (252, 102), (176, 78), (124, 52)])
    dr = ImageDraw.Draw(dfish)
    # Smooth ochre armored top dorsal cupola sealing the turret ring cleanly
    dr.ellipse([128, 52, 206, 86], fill=(212, 146, 68), outline=(72, 42, 18))
    dr.ellipse([142, 58, 192, 78], fill=(236, 176, 98), outline=(92, 54, 24))
    saved.append(("tau-devilfish", save_spr(dfish, "tau-devilfish")))

    # 4b. tau-sky-ray: Devilfish chassis + wide angled 6-Seeker Missile Pod Rack!
    sky = dfish.copy()
    # Graft missile pod rack from Whirlwind, recolored to T'au ochre with crisp red-white Seeker warheads!
    pod = whirlwind.crop((14, 6, 184, 96)).resize((140, 74), Image.Resampling.LANCZOS)
    pod = recolor_hue_band(pod, 190, 250, 32, sat_scale=1.05, val_scale=1.15, min_sat=0.22)
    sky.paste(pod, (108, 6), pod)
    saved.append(("tau-sky-ray", save_spr(sky, "tau-sky-ray")))

    # 4c. tau-farsight: Iconic Farsight Enclaves DEEP CRIMSON Coldstar Commander + glowing Dawn Blade!
    fars = recolor_white_armor(tau_cmd, (168, 36, 42), min_val=0.46, max_sat=0.22)
    fars_c = Image.new("RGBA", (fars.width + 58, fars.height), (0, 0, 0, 0))
    fars_c.paste(fars, (0, 0), fars)
    dr = ImageDraw.Draw(fars_c)
    # Golden hilt + sweeping curved silver-cyan Dawn Blade gripped from right gauntlet
    dr.polygon([(204, 134), (220, 122), (228, 132), (212, 144)], fill=(212, 174, 68), outline=(42, 28, 12))
    blade = [(218, 124), (272, 82), (318, 56), (312, 74), (266, 106), (224, 136)]
    dr.polygon(blade, fill=(178, 240, 255), outline=(24, 72, 98))
    dr.line([(222, 128), (312, 64)], fill=(255, 255, 255), width=2)
    fars_c = add_glow(fars_c, [(268, 92, 10), (308, 66, 9)], (96, 232, 255), radius=5, strength=0.68)
    saved.append(("tau-farsight", save_spr(fars_c, "tau-farsight")))

    # 4d. tau-crisis-sunforge: T'au Sept Ochre-Gold Crisis Suit + fiery orange Fusion Blasters + cyan Shield disc!
    sunf = recolor_white_armor(crisis, (206, 144, 56), min_val=0.46, max_sat=0.22)
    sunf = add_glow(sunf, [(188, 128, 11), (212, 138, 10)], (255, 118, 22), radius=5, strength=0.85)
    dr = ImageDraw.Draw(sunf)
    dr.ellipse([142, 110, 186, 154], outline=(105, 236, 255, 235), width=3)
    saved.append(("tau-crisis-sunforge", save_spr(sunf, "tau-crisis-sunforge")))

    # 4e. tau-crisis-fireknife: Bork'an Teal-Blue-Grey armor + shoulder Missile Pod + glowing cyan Plasma Rifles!
    firek = recolor_white_armor(crisis, (86, 134, 154), min_val=0.46, max_sat=0.22)
    dr = ImageDraw.Draw(firek)
    # Shoulder-mounted boxy T'au Missile Pod on left-upper shoulder hardpoint
    dr.rectangle([62, 54, 100, 82], fill=(64, 96, 114), outline=(18, 28, 36))
    for my in (60, 71):
        for mx in (68, 79, 90):
            dr.ellipse([mx - 3, my - 3, mx + 3, my + 3], fill=(224, 62, 48), outline=(42, 14, 14))
    firek = add_glow(firek, [(188, 126, 10), (210, 136, 9)], (56, 206, 255), radius=5, strength=0.85)
    saved.append(("tau-crisis-fireknife", save_spr(firek, "tau-crisis-fireknife")))

    # Build QA contact sheet of ALL 29 kitbashed & recolored sprites + fixed Lord Solar!
    qa_list = [("am-lord-solar", os.path.join(SPRITE_DIR, "am-lord-solar.png"))] + saved
    cols = 6
    rows = (len(qa_list) + cols - 1) // cols
    cell_w, cell_h = 190, 188
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (15, 23, 42, 255))
    dr = ImageDraw.Draw(sheet)
    for idx, (uid, p) in enumerate(qa_list):
        r, c = idx // cols, idx % cols
        ox, oy = c * cell_w, r * cell_h
        bg = (24, 33, 52, 255) if (r + c) % 2 == 0 else (30, 41, 59, 255)
        dr.rectangle([ox + 2, oy + 2, ox + cell_w - 3, oy + cell_h - 3], fill=bg, outline=(71, 85, 105, 255))
        dr.line([(ox + 12, oy + 156), (ox + cell_w - 12, oy + 156)], fill=(245, 158, 11, 140), width=1)
        spr = Image.open(p).convert("RGBA")
        fit = min(172 / spr.width, 148 / spr.height)
        tw, th = max(1, int(round(spr.width * fit))), max(1, int(round(spr.height * fit)))
        spr_fit = spr.resize((tw, th), Image.Resampling.LANCZOS)
        sheet.paste(spr_fit, (ox + (cell_w - tw) // 2, oy + 158 - th), spr_fit)
        dr.text((ox + 8, oy + 166), f"{idx+1:02d}. {uid}", fill=(226, 232, 240, 255))

    sheet.convert("RGB").save(QA_SHEET, "PNG")
    print(f"\nBuilt {len(saved)} variant sprites -> QA sheet: {QA_SHEET}")


if __name__ == "__main__":
    build_all_variants()
