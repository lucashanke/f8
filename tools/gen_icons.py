#!/usr/bin/env python3
"""
Generate the app icons in public/: "f/8" drawn in off-white strokes on black
(no font, so nothing to license). Writes icon.svg (favicon) and the PNGs the
manifest and iOS use. The glyphs stay inside the central 80% circle, so the
same 512 px icon also serves as the maskable one.

    pip install Pillow
    python3 tools/gen_icons.py
"""

import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public"

PAPER = "#f6f3ec"   # COLOR_PRESETS[0] in src/lib/settings.ts
INK = "#1a1a19"     # --text in src/app.css
SIZE = 512
SUPERSAMPLE = 4


def strokes():
    """The "f/8" glyphs on a 512 canvas."""
    s = 22  # stroke width
    cx, cy = SIZE / 2, SIZE / 2
    top, bottom = cy - 70, cy + 70

    fx = cx - 78                            # f stem
    slash = cx - 8                          # slash centre
    ex = cx + 62                            # 8 centre
    upper_r, lower_r = 27, 34

    return [
        # f: stem, hook (quarter circle into a short tail), crossbar
        ("line", fx, top + 30, fx, bottom, s),
        ("arc", fx + 30, top + 30, 30, 180, 270, s),
        ("line", fx + 30, top, fx + 48, top, s),
        ("line", fx - 22, top + 50, fx + 34, top + 50, s),
        # slash
        ("line", slash + 22, top, slash - 22, bottom, s),
        # 8: two rings, the lower one larger
        ("circle", ex, top + upper_r, upper_r, s),
        ("circle", ex, bottom - lower_r, lower_r, s),
    ]


def svg() -> str:
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}">',
             f'<rect width="{SIZE}" height="{SIZE}" fill="{INK}"/>',
             f'<g fill="none" stroke="{PAPER}" stroke-linecap="round">']
    for kind, *a in strokes():
        if kind == "line":
            x1, y1, x2, y2, s = a
            parts.append(f'<line x1="{x1:g}" y1="{y1:g}" x2="{x2:g}" y2="{y2:g}" stroke-width="{s:g}"/>')
        elif kind == "arc":
            cx, cy, r, a0, a1, s = a
            p0 = (cx + r * math.cos(math.radians(a0)), cy + r * math.sin(math.radians(a0)))
            p1 = (cx + r * math.cos(math.radians(a1)), cy + r * math.sin(math.radians(a1)))
            parts.append(f'<path d="M{p0[0]:g} {p0[1]:g}A{r:g} {r:g} 0 0 1 {p1[0]:g} {p1[1]:g}" stroke-width="{s:g}"/>')
        elif kind == "circle":
            cx, cy, r, s = a
            parts.append(f'<circle cx="{cx:g}" cy="{cy:g}" r="{r:g}" stroke-width="{s:g}"/>')
    parts += ["</g>", "</svg>"]
    return "".join(parts) + "\n"


def png(size: int) -> Image.Image:
    """Draw at 4x and downsample, so strokes are antialiased."""
    big = SIZE * SUPERSAMPLE
    im = Image.new("RGB", (big, big), INK)
    d = ImageDraw.Draw(im)
    q = SUPERSAMPLE

    def cap(x, y, s):
        d.ellipse([(x - s / 2) * q, (y - s / 2) * q, (x + s / 2) * q, (y + s / 2) * q], fill=PAPER)

    for kind, *a in strokes():
        if kind == "line":
            x1, y1, x2, y2, s = a
            d.line([x1 * q, y1 * q, x2 * q, y2 * q], fill=PAPER, width=round(s * q))
            cap(x1, y1, s)
            cap(x2, y2, s)
        elif kind == "arc":
            cx, cy, r, a0, a1, s = a
            ro, ri = r + s / 2, r - s / 2
            # A ring sector: outer pie minus inner pie, as SVG strokes it.
            mask = Image.new("L", im.size, 0)
            m = ImageDraw.Draw(mask)
            m.pieslice([(cx - ro) * q, (cy - ro) * q, (cx + ro) * q, (cy + ro) * q], a0, a1, fill=255)
            m.ellipse([(cx - ri) * q, (cy - ri) * q, (cx + ri) * q, (cy + ri) * q], fill=0)
            im.paste(PAPER, mask=mask)
            for ang in (a0, a1):
                cap(cx + r * math.cos(math.radians(ang)), cy + r * math.sin(math.radians(ang)), s)
        elif kind == "circle":
            cx, cy, r, s = a
            d.ellipse([(cx - r - s / 2) * q, (cy - r - s / 2) * q, (cx + r + s / 2) * q, (cy + r + s / 2) * q], fill=PAPER)
            d.ellipse([(cx - r + s / 2) * q, (cy - r + s / 2) * q, (cx + r - s / 2) * q, (cy + r - s / 2) * q], fill=INK)
    return im.resize((size, size), Image.LANCZOS)


def save(im: Image.Image, name: str) -> None:
    # Two colours plus antialiasing: a 32-colour palette looks the same at a third of the size.
    im.quantize(32).save(OUT / name, optimize=True)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    (OUT / "icon.svg").write_text(svg())
    save(png(192), "icon-192.png")
    save(png(512), "icon-512.png")
    save(png(180), "apple-touch-icon.png")


if __name__ == "__main__":
    main()
