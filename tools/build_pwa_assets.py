#!/usr/bin/env python3
"""
Builds crisp PWA icons (192x192, 512x512, apple-touch-icon 180x180)
and a rich 1200x630 Open Graph / iMessage / Discord share preview card
using existing HD-2D painted sprites from assets/sprites/.
"""
from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "assets" / "icons"
SPRITES_DIR = ROOT / "assets" / "sprites"
ICONS_DIR.mkdir(parents=True, exist_ok=True)


def load_font(size: int, bold: bool = True):
    candidates = [
        "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/consolab.ttf",
    ]
    for p in candidates:
        if Path(p).exists():
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def make_app_icon(size: int = 512) -> Image.Image:
    # Draw at 2x supersampling for razor-sharp antialiasing
    S = size * 2
    img = Image.new("RGBA", (S, S), (8, 11, 18, 255))
    draw = ImageDraw.Draw(img)

    # Radial grimdark Imperial vignette
    cx, cy = S // 2, S // 2
    for r in range(S // 2, 0, -4):
        t = r / (S / 2)
        col = (
            int(8 + (1 - t) * 26),
            int(11 + (1 - t) * 32),
            int(18 + (1 - t) * 46),
            255,
        )
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=col)

    # Subtle golden corner glow
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((S * 0.16, S * 0.14, S * 0.84, S * 0.82), fill=(234, 179, 8, 55))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=S * 0.08))
    img = Image.alpha_composite(img, glow)
    draw = ImageDraw.Draw(img)

    # Outer brass tactical frame (maskable-safe inset so Android adaptive icons never clip)
    pad = int(S * 0.08)
    rad = int(S * 0.17)
    draw.rounded_rectangle(
        (pad, pad, S - pad, S - pad),
        radius=rad,
        outline=(212, 166, 74, 235),
        width=max(6, S // 64),
    )
    pad2 = int(S * 0.115)
    draw.rounded_rectangle(
        (pad2, pad2, S - pad2, S - pad2),
        radius=int(S * 0.14),
        outline=(234, 179, 8, 95),
        width=max(3, S // 140),
    )

    # Imperial Aquila wings (clean geometric vector on alpha overlay so transparency blends!)
    def sc(x, y):
        return (S * x, S * y)

    aquila_pts = [
        sc(0.50, 0.20), sc(0.41, 0.27), sc(0.18, 0.21), sc(0.25, 0.33),
        sc(0.15, 0.36), sc(0.29, 0.44), sc(0.20, 0.49), sc(0.37, 0.51),
        sc(0.44, 0.60), sc(0.50, 0.65), sc(0.56, 0.60), sc(0.63, 0.51),
        sc(0.80, 0.49), sc(0.71, 0.44), sc(0.85, 0.36), sc(0.75, 0.33),
        sc(0.82, 0.21), sc(0.59, 0.27),
    ]
    aq_layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    aq_draw = ImageDraw.Draw(aq_layer)
    aq_draw.polygon(aquila_pts, fill=(212, 166, 74, 82))
    img = Image.alpha_composite(img, aq_layer)
    draw = ImageDraw.Draw(img)
    # Thick crisp Aquila outline
    for i in range(len(aquila_pts)):
        p1 = aquila_pts[i]
        p2 = aquila_pts[(i + 1) % len(aquila_pts)]
        draw.line([p1, p2], fill=(245, 198, 72, 255), width=max(5, S // 84), joint="curve")

    # Twin-headed crown crest
    crown = [sc(0.42, 0.30), sc(0.47, 0.23), sc(0.50, 0.28), sc(0.53, 0.23), sc(0.58, 0.30)]
    draw.line(crown, fill=(253, 224, 71, 255), width=max(6, S // 76), joint="curve")

    # Center glowing D6 die showing a Golden Critical 6!
    d_size = int(S * 0.26)
    dx0 = cx - d_size // 2
    dy0 = int(S * 0.43) - d_size // 2
    dx1 = dx0 + d_size
    dy1 = dy0 + d_size
    draw.rounded_rectangle(
        (dx0 + 8, dy0 + 10, dx1 + 8, dy1 + 10),
        radius=int(d_size * 0.18),
        fill=(0, 0, 0, 150),
    )
    draw.rounded_rectangle(
        (dx0, dy0, dx1, dy1),
        radius=int(d_size * 0.18),
        fill=(18, 26, 42, 255),
        outline=(250, 204, 21, 255),
        width=max(6, S // 80),
    )
    # 6 bright gold pips
    pip_r = int(d_size * 0.092)
    cols = [dx0 + d_size * 0.28, dx0 + d_size * 0.72]
    rows = [dy0 + d_size * 0.25, dy0 + d_size * 0.50, dy0 + d_size * 0.75]
    for px in cols:
        for py in rows:
            draw.ellipse((px - pip_r, py - pip_r, px + pip_r, py + pip_r), fill=(254, 240, 138, 255))

    # Crisp bottom label: "40K ARENA" safely inside the inner frame!
    f_big = load_font(int(S * 0.105), bold=True)
    f_sub = load_font(int(S * 0.036), bold=True)
    txt = "40K ARENA"
    tb = draw.textbbox((0, 0), txt, font=f_big)
    tw = tb[2] - tb[0]
    draw.text((cx - tw / 2 + 3, S * 0.675 + 3), txt, font=f_big, fill=(0, 0, 0, 180))
    draw.text((cx - tw / 2, S * 0.675), txt, font=f_big, fill=(248, 250, 252, 255))

    sub = "11TH ED · DICE & FORGE"
    sb = draw.textbbox((0, 0), sub, font=f_sub)
    sw = sb[2] - sb[0]
    draw.text((cx - sw / 2, S * 0.80), sub, font=f_sub, fill=(212, 166, 74, 255))

    return img.resize((size, size), Image.Resampling.LANCZOS)


def make_share_preview() -> Image.Image:
    W, H = 1200, 630
    img = Image.new("RGBA", (W, H), (8, 11, 18, 255))
    draw = ImageDraw.Draw(img)

    # Split faction grimdark battle sky (Cobalt Blue vs Crimson/Gold)
    for x in range(W):
        t = x / W
        if t < 0.45:
            k = 1 - t / 0.45
            r, g, b = int(10 + 14 * k), int(16 + 38 * k), int(30 + 68 * k)
        elif t > 0.55:
            k = (t - 0.55) / 0.45
            r, g, b = int(10 + 78 * k), int(16 + 22 * k), int(30 + 18 * k)
        else:
            r, g, b = 10, 16, 30
        draw.line([(x, 0), (x, H)], fill=(r, g, b, 255))

    # Warm center battle horizon glow
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((W * 0.22, H * 0.25, W * 0.78, H * 0.95), fill=(234, 179, 8, 52))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=65))
    img = Image.alpha_composite(img, glow)
    draw = ImageDraw.Draw(img)

    # Ground plane
    draw.rectangle((0, int(H * 0.66), W, H), fill=(15, 22, 36, 235))
    draw.line([(0, int(H * 0.66)), (W, int(H * 0.66))], fill=(212, 166, 74, 140), width=2)

    # Composite two iconic HD-2D sprites facing off on left & right!
    left_candidates = ["sm-dreadnought.png", "sm-intercessor.png", "custodes-dropship.png"]
    right_candidates = ["ork-warboss.png", "chaos-primarch.png", "ik-knight.png"]

    def place_sprite(cands, cx, bottom_y, max_h, flip=False):
        for nm in cands:
            p = SPRITES_DIR / nm
            if p.exists():
                sp = Image.open(p).convert("RGBA")
                bbox = sp.getbbox()
                if bbox:
                    sp = sp.crop(bbox)
                if flip:
                    sp = sp.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
                scale = max_h / max(1, sp.height)
                nw, nh = int(sp.width * scale), int(sp.height * scale)
                sp = sp.resize((nw, nh), Image.Resampling.LANCZOS)
                # Ground shadow
                sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
                sd = ImageDraw.Draw(sh)
                sd.ellipse((cx - nw * 0.42, bottom_y - 18, cx + nw * 0.42, bottom_y + 18), fill=(0, 0, 0, 155))
                sh = sh.filter(ImageFilter.GaussianBlur(radius=10))
                img.alpha_composite(sh)
                img.alpha_composite(sp, (int(cx - nw / 2), int(bottom_y - nh)))
                return True
        return False

    place_sprite(left_candidates, int(W * 0.175), int(H * 0.82), 268, flip=False)
    place_sprite(right_candidates, int(W * 0.825), int(H * 0.82), 278, flip=True)
    draw = ImageDraw.Draw(img)

    # Center card badge + Typography (cleanly above the sprites!)
    draw.rounded_rectangle(
        (24, 24, W - 24, H - 24),
        radius=20,
        outline=(212, 166, 74, 210),
        width=3,
    )

    f_kicker = load_font(22, bold=True)
    f_title = load_font(58, bold=True)
    f_sub = load_font(24, bold=True)
    f_pills = load_font(20, bold=True)

    def center_text(y, text, font, fill):
        bb = draw.textbbox((0, 0), text, font=font)
        tw = bb[2] - bb[0]
        draw.text((W / 2 - tw / 2 + 2, y + 2), text, font=font, fill=(0, 0, 0, 220))
        draw.text((W / 2 - tw / 2, y), text, font=font, fill=fill)

    center_text(52, "WARHAMMER 40,000 · 11TH EDITION", f_kicker, (234, 179, 8, 255))
    center_text(88, "HD-2D DICE ARENA", f_title, (248, 250, 252, 255))
    center_text(154, "& BATTLE FORGE", f_title, (250, 204, 21, 255))
    center_text(234, "Live 20,000-Trial Mathhammer · 1,010 Units · 309 Detachments", f_sub, (226, 232, 240, 255))

    # Feature pills along bottom center with generous padding
    pills = ["1,417 Stratagems", "311 Attached Leaders", "121 HD-2D Sprites", "Offline Phone App"]
    pill_w = 248
    gap = 18
    total_w = len(pills) * pill_w + (len(pills) - 1) * gap
    px = (W - total_w) / 2
    py = 528
    for label in pills:
        draw.rounded_rectangle(
            (px, py, px + pill_w, py + 46),
            radius=23,
            fill=(15, 23, 42, 238),
            outline=(212, 166, 74, 210),
            width=2,
        )
        bb = draw.textbbox((0, 0), label, font=f_pills)
        tw = bb[2] - bb[0]
        th = bb[3] - bb[1]
        draw.text((px + (pill_w - tw) / 2, py + (46 - th) / 2 - 3), label, font=f_pills, fill=(248, 250, 252, 255))
        px += pill_w + gap

    return img.convert("RGB")


def main():
    icon512 = make_app_icon(512)
    icon512.save(ICONS_DIR / "icon-512.png", optimize=True)
    icon512.resize((192, 192), Image.Resampling.LANCZOS).save(ICONS_DIR / "icon-192.png", optimize=True)
    icon512.resize((180, 180), Image.Resampling.LANCZOS).save(ICONS_DIR / "apple-touch-icon.png", optimize=True)

    share_card = make_share_preview()
    share_card.save(ICONS_DIR / "share-preview.png", optimize=True)
    print("Generated PWA icons & share preview card in:", ICONS_DIR)


if __name__ == "__main__":
    main()
