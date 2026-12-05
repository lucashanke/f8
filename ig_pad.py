#!/usr/bin/env python3
"""
ig_pad.py - Export street photos for Instagram with one consistent frame.

Every post gets the same border on all four sides, so your profile grid
reads as one series. Photos are lightly cropped to fill a fixed "window"
inside the frame. Landscape photos are best posted as stacked pairs
(diptychs), which fill that window almost exactly.

Usage:
    python ig_pad.py NAME [options]

    NAME is a folder inside ~/Pictures/IG, e.g. "walk_0312" means
    ~/Pictures/IG/walk_0312. A full path to any folder also works.
    Finished slides go to ~/Pictures/IG/NAME/ig_ready.

Organising a post folder:
    walk_0312/
        01_kiosk.jpg          -> single slide
        02_market/            -> a subfolder with two photos = one stacked
            1_stall.jpg          pair; the file that sorts first goes on top
            2_crowd.jpg
        03_tram_bottom.jpg    -> single; when cropping, keep the bottom
                                 (_top keeps the top; default is centre)

    Slides are numbered in the order files and subfolders sort, so name
    them 01_, 02_... to set the carousel order. Output: ig_ready/01_kiosk.jpg,
    ig_ready/02_market.jpg, ... (old slides there are replaced on each run).

What happens to each layout (3:4 canvas, 43 px border by default):
    Portrait photo          cropped to fill the window   (2:3 -> ~9% trimmed)
    Pair of landscapes      stacked, each cropped to fit (3:2 -> ~1% trimmed)
    Single landscape        NOT cropped: placed with bands above/below, plus
                            a warning (pair it instead to keep the grid even)
    Pair of portraits       side by side with bands, plus a warning
    Any crop over --max-crop (default 15%) is refused: the photo is fitted
    with bands instead and you get a warning.

Export (mirrors a Lightroom Instagram preset):
    sRGB conversion from the embedded profile, exact 1080 px width,
    output sharpening for screen, EXIF/GPS stripped, JPEG q95 4:4:4.

Examples:
    python ig_pad.py walk_0312
    python ig_pad.py walk_0312 --color black
    python ig_pad.py walk_0312 --anchor top --sharpen low
    python ig_pad.py walk_0312 --ratio 4:5   # scheduling tools

Requires:  pip install Pillow
Optional:  pip install pillow-heif   (to read iPhone .HEIC files)
"""

import argparse
import io
import sys
from pathlib import Path

try:
    from PIL import Image, ImageCms, ImageColor, ImageFilter, ImageOps
except ImportError:
    sys.exit("Pillow is not installed. Run:  pip install Pillow")

try:  # optional HEIC support
    from pillow_heif import register_heif_opener
    register_heif_opener()
except ImportError:
    pass

BASE_DIR = Path("~/Pictures/IG")      # where your post folders live

EXTENSIONS = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp", ".heic", ".heif"}
ANCHOR_TAGS = {"top", "center", "centre", "bottom"}
OUT_NAME = "ig_ready"

# Unsharp mask (radius px, percent, threshold), roughly Lightroom's
# "Sharpen for: Screen" Low / Standard / High at this size.
SHARPEN = {
    "none": None,
    "low": (0.6, 40, 2),
    "standard": (0.8, 65, 2),
    "high": (1.0, 95, 2),
}

SRGB = ImageCms.createProfile("sRGB")
SRGB_BYTES = ImageCms.ImageCmsProfile(SRGB).tobytes()


# ---------------------------------------------------------------- helpers

def parse_ratio(text: str) -> float:
    try:
        w, h = text.split(":")
        return float(w) / float(h)
    except ValueError:
        raise argparse.ArgumentTypeError("ratio must look like 3:4 or 4:5")


def parse_anchor(path: Path, default: str):
    """'tram_bottom.jpg' -> 'bottom'. Anything else -> default."""
    tag = path.stem.rsplit("_", 1)[-1].lower()
    if tag in ANCHOR_TAGS and "_" in path.stem:
        return "center" if tag == "centre" else tag
    return default


def list_photos(folder: Path):
    return sorted(f for f in folder.iterdir()
                  if f.is_file() and f.suffix.lower() in EXTENSIONS
                  and not f.name.startswith("."))


def load_srgb(path: Path) -> Image.Image:
    """Open, apply camera rotation, convert to 8-bit sRGB."""
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im)
        im.load()
    icc = im.info.get("icc_profile")
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, (255, 255, 255))
        bg.paste(im, mask=im.getchannel("A"))
        im = bg
    if icc:
        try:
            src = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            if im.mode not in ("RGB", "CMYK", "L"):
                im = im.convert("RGB")
            return ImageCms.profileToProfile(
                im, src, SRGB, outputMode="RGB",
                renderingIntent=ImageCms.Intent.PERCEPTUAL)
        except Exception:
            pass  # unreadable profile: treat as sRGB
    return im.convert("RGB")


def crop_to_ratio(im: Image.Image, ratio: float, anchor: str):
    """Crop to width/height ratio. Returns (image, fraction of area removed).
    The anchor decides which part survives a vertical crop; horizontal
    crops are always centred."""
    w, h = im.size
    if w / h > ratio:                          # too wide: trim the sides
        nw = round(h * ratio)
        x = (w - nw) // 2
        return im.crop((x, 0, x + nw, h)), 1 - nw / w
    nh = round(w / ratio)                      # too tall: trim top/bottom
    y = {"top": 0, "bottom": h - nh}.get(anchor, (h - nh) // 2)
    return im.crop((0, y, w, y + nh)), 1 - nh / h


def resize_sharp(im: Image.Image, size, sharpen) -> Image.Image:
    if im.width > size[0] * 2:                 # two-step downsize, cleaner
        im = im.reduce(max(1, int(im.width / (size[0] * 2))))
    im = im.resize(size, Image.LANCZOS)
    if sharpen:
        im = im.filter(ImageFilter.UnsharpMask(*sharpen))
    return im


def fit_in(im: Image.Image, box_w: int, box_h: int):
    s = min(box_w / im.width, box_h / im.height)
    return round(im.width * s), round(im.height * s)


# ---------------------------------------------------------------- layouts

class Frame:
    def __init__(self, args):
        self.W = args.width
        self.H = round(args.width / args.ratio)
        self.M = round(args.margin * args.width)
        self.IW = self.W - 2 * self.M          # the fixed window
        self.IH = self.H - 2 * self.M
        self.color = args.color_rgb
        self.sharpen = SHARPEN[args.sharpen]
        self.max_crop = args.max_crop
        self.default_anchor = args.anchor

    def canvas(self):
        return Image.new("RGB", (self.W, self.H), self.color)

    def fill_slot(self, cv, im, x, y, w, h, anchor, name, warns):
        """Crop im to fill the slot exactly; if that would remove too
        much, fit it centred in the slot with bands instead."""
        cropped, lost = crop_to_ratio(im, w / h, anchor)
        if lost <= self.max_crop:
            cv.paste(resize_sharp(cropped, (w, h), self.sharpen), (x, y))
            return lost
        fw, fh = fit_in(im, w, h)
        cv.paste(resize_sharp(im, (fw, fh), self.sharpen),
                 (x + (w - fw) // 2, y + (h - fh) // 2))
        warns.append(f"{name}: would need a {lost:.0%} crop, fitted with "
                     f"bands instead (raise --max-crop to force it)")
        return 0.0

    def single(self, im, anchor, name, warns):
        cv = self.canvas()
        if im.width > im.height:
            fw, fh = fit_in(im, self.IW, self.IH)
            cv.paste(resize_sharp(im, (fw, fh), self.sharpen),
                     ((self.W - fw) // 2, (self.H - fh) // 2))
            warns.append(f"{name}: single landscape, placed with bands "
                         f"(put it in a pair folder for an even frame)")
            return cv, "landscape, banded"
        lost = self.fill_slot(cv, im, self.M, self.M, self.IW, self.IH,
                              anchor, name, warns)
        return cv, f"portrait, {lost:.0%} trimmed" if lost else "portrait"

    def stacked(self, top, bot, anchors, name, warns):
        cv = self.canvas()
        h1 = (self.IH - self.M) // 2
        h2 = self.IH - self.M - h1             # absorbs rounding
        l1 = self.fill_slot(cv, top, self.M, self.M, self.IW, h1,
                            anchors[0], name + " (a)", warns)
        l2 = self.fill_slot(cv, bot, self.M, self.M + h1 + self.M, self.IW, h2,
                            anchors[1], name + " (b)", warns)
        return cv, f"stacked pair, {max(l1, l2):.0%} trimmed"

    def side_by_side(self, left, right, name, warns):
        cv = self.canvas()
        sw = (self.IW - self.M) // 2
        sizes = [fit_in(im, sw, self.IH) for im in (left, right)]
        h = min(s[1] for s in sizes)           # same height for both
        sizes = [(round(im.width * h / im.height), h) for im in (left, right)]
        total = sizes[0][0] + self.M + sizes[1][0]
        x = (self.W - total) // 2
        y = (self.H - h) // 2
        for im, sz in zip((left, right), sizes):
            cv.paste(resize_sharp(im, sz, self.sharpen), (x, y))
            x += sz[0] + self.M
        warns.append(f"{name}: two portraits side by side are small and "
                     f"banded; consider posting them separately")
        return cv, "side-by-side pair, banded"


# ---------------------------------------------------------------- main

def save(cv: Image.Image, dst: Path, quality: int):
    cv.save(dst, "JPEG", quality=quality, subsampling=0, optimize=True,
            progressive=True, icc_profile=SRGB_BYTES, dpi=(72, 72))


def main() -> None:
    p = argparse.ArgumentParser(
        description="Export photos for Instagram with one consistent frame.")
    p.add_argument("folder", type=Path,
                   help="name of a folder inside ~/Pictures/IG "
                        "(or a full path to any folder)")
    p.add_argument("--base", type=Path, default=BASE_DIR,
                   help=f"where named folders live (default {BASE_DIR})")
    p.add_argument("--ratio", type=parse_ratio, default=parse_ratio("3:4"),
                   help="canvas ratio (default 3:4 = 1080x1440, matches the "
                        "profile grid; use 4:5 for scheduling tools)")
    p.add_argument("--width", type=int, default=1080,
                   help="canvas width in px (default 1080)")
    p.add_argument("--margin", type=float, default=0.04,
                   help="border on every side and between paired photos, as "
                        "a fraction of canvas width (default 0.04 = 43 px)")
    p.add_argument("--color", default="#f6f3ec",
                   help='border colour: name or hex (default "#f6f3ec", '
                        'warm off-white; try white or black)')
    p.add_argument("--anchor", choices=["top", "center", "bottom"],
                   default="center",
                   help="which part of a portrait to keep when trimming its "
                        "height (default center; override per file with "
                        "_top / _bottom in the filename)")
    p.add_argument("--max-crop", type=float, default=0.15,
                   help="largest crop allowed, as a fraction (default 0.15)")
    p.add_argument("--sharpen", choices=SHARPEN, default="standard",
                   help="output sharpening for screen (default standard)")
    p.add_argument("--quality", type=int, default=95,
                   help="JPEG quality 1-100 (default 95)")
    p.add_argument("--out", type=Path, default=None,
                   help="output folder (default: <folder>/ig_ready)")
    args = p.parse_args()

    # A plain name is looked up in ~/Pictures/IG; a full path also works
    named = args.base.expanduser() / args.folder
    folder = named if named.is_dir() else args.folder.expanduser()
    if not folder.is_dir():
        found = sorted(d.name for d in args.base.expanduser().glob("*")
                       if d.is_dir()) if args.base.expanduser().is_dir() else []
        hint = (f"\nFolders in {args.base}: " + ", ".join(found)) if found else ""
        sys.exit(f"No folder '{args.folder}' in {args.base}{hint}")
    try:
        args.color_rgb = ImageColor.getrgb(args.color)[:3]
    except ValueError:
        sys.exit(f"Unrecognised colour: {args.color}")

    frame = Frame(args)
    out_dir = (args.out or folder / OUT_NAME).expanduser()
    out_dir.mkdir(parents=True, exist_ok=True)

    # Each photo in the folder is one slide; each subfolder is one pair
    entries = sorted(
        (e for e in folder.iterdir()
         if not e.name.startswith(".") and e.name != OUT_NAME
         and (e.is_dir() or e.suffix.lower() in EXTENSIONS)),
        key=lambda e: e.name.lower())
    if not entries:
        sys.exit(f"No photos or pair folders found in {folder}")

    # Replace slides from a previous run so the numbering stays clean
    for old in out_dir.glob("[0-9][0-9]_*.jpg"):
        old.unlink()

    print(f"{folder}\nCanvas {frame.W}x{frame.H} | window {frame.IW}x{frame.IH} | "
          f"border {frame.M}px {args.color} | sharpen {args.sharpen} | "
          f"EXIF stripped\n")
    warns, done = [], 0

    def emit(cv, name, note):
        nonlocal done
        done += 1
        dst = out_dir / f"{done:02d}_{name}.jpg"
        save(cv, dst, args.quality)
        print(f"  ok   {dst.name}  [{note}]")

    def single(f, label=None, prefix=""):
        cv, note = frame.single(load_srgb(f), parse_anchor(f, args.anchor),
                                label or f.name, warns)
        stem = f.stem
        for tag in ANCHOR_TAGS:                # drop _top/_bottom from name
            if stem.lower().endswith("_" + tag):
                stem = stem[:-len(tag) - 1]
        stem = stem.lstrip("0123456789_- ") or stem
        emit(cv, f"{prefix}_{stem}" if prefix else stem, note)

    for e in entries:
        try:
            if e.is_file():
                single(e)
                continue
            photos = list_photos(e)
            name = e.name.lstrip("0123456789_- ") or e.name
            if not photos:
                warns.append(f"{e.name}/: no photos inside, skipped")
                continue
            if len(photos) != 2:
                warns.append(f"{e.name}/: has {len(photos)} photo(s), a pair "
                             f"needs exactly 2; exported each as a single")
                for f in photos:
                    single(f, f"{e.name}/{f.name}", name)
                continue
            fa, fb = photos
            ia, ib = load_srgb(fa), load_srgb(fb)
            aa = parse_anchor(fa, args.anchor)
            ab = parse_anchor(fb, args.anchor)
            la, lb = ia.width > ia.height, ib.width > ib.height
            if la and lb:
                cv, note = frame.stacked(ia, ib, (aa, ab), e.name, warns)
            elif not la and not lb:
                cv, note = frame.side_by_side(ia, ib, e.name, warns)
            else:
                warns.append(f"{e.name}/: one landscape + one portrait can't "
                             f"share a frame; exported separately")
                single(fa, f"{e.name}/{fa.name}", name)
                single(fb, f"{e.name}/{fb.name}", name)
                continue
            emit(cv, name, note)
        except Exception as ex:                # keep going if one fails
            print(f"  skip {e.name}: {ex}")

    print(f"\n{done} slides saved to {out_dir}")
    if warns:
        print("\nHeads-up:")
        for w in warns:
            print(f"  - {w}")


if __name__ == "__main__":
    main()
