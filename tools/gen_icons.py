#!/usr/bin/env python3
"""
Generate the app icons in public/ from one set of shapes: an off-white frame
around a dark 3:4 photo with "f/8" drawn in strokes (no font, so nothing to
license). Writes icon.svg (favicon) and the PNGs the manifest and iOS use.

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


def photo(scale: float):
    """The dark 3:4 photo on a 512 canvas; `scale` shrinks it for maskable icons."""
    w, h = 300 * scale, 400 * scale
    return (SIZE - w) / 2, (SIZE - h) / 2, w, h


def strokes(scale: float):
    """The "f/8" glyphs, which scale with the photo."""
    k = scale
    s = 22 * k                                  # stroke width
    cx, cy = SIZE / 2, SIZE / 2
    top, bottom = cy - 70 * k, cy + 70 * k

    fx = cx - 78 * k                            # f stem
    slash = cx - 8 * k                          # slash centre
    ex = cx + 62 * k                            # 8 centre
    upper_r, lower_r = 27 * k, 34 * k

    return [
        # f: stem, hook (quarter circle into a short tail), crossbar
        ("line", fx, top + 30 * k, fx, bottom, s),
        ("arc", fx + 30 * k, top + 30 * k, 30 * k, 180, 270, s),
        ("line", fx + 30 * k, top, fx + 48 * k, top, s),
        ("line", fx - 22 * k, top + 50 * k, fx + 34 * k, top + 50 * k, s),
        # slash
        ("line", slash + 22 * k, top, slash - 22 * k, bottom, s),
        # 8: two rings, the lower one larger
        ("circle", ex, top + upper_r, upper_r, s),
        ("circle", ex, bottom - lower_r, lower_r, s),
    ]


def svg() -> str:
    x, y, w, h = photo(1.0)
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}">',
             f'<rect width="{SIZE}" height="{SIZE}" fill="{PAPER}"/>',
             f'<rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" fill="{INK}"/>',
             f'<g fill="none" stroke="{PAPER}" stroke-linecap="round">']
    for kind, *a in strokes(1.0):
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


def png(size: int, scale: float = 1.0) -> Image.Image:
    """Draw at 4x and downsample, so strokes are antialiased."""
    big = SIZE * SUPERSAMPLE
    im = Image.new("RGB", (big, big), PAPER)
    d = ImageDraw.Draw(im)
    q = SUPERSAMPLE

    def cap(x, y, s):
        d.ellipse([(x - s / 2) * q, (y - s / 2) * q, (x + s / 2) * q, (y + s / 2) * q], fill=PAPER)

    x, y, w, h = photo(scale)
    d.rectangle([x * q, y * q, (x + w) * q - 1, (y + h) * q - 1], fill=INK)
    for kind, *a in strokes(scale):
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
    # Maskable: the launcher may crop to a circle of 80% diameter; keep the photo inside it.
    save(png(512, scale=0.72), "icon-maskable-512.png")
    save(png(180), "apple-touch-icon.png")


if __name__ == "__main__":
    main()
