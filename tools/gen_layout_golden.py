#!/usr/bin/env python3
"""
Generate tests/fixtures/layout-golden.json from ig_pad.py, the reference
implementation. Runs ig_pad's own Frame layouts on stand-in images that
record every crop and paste instead of touching pixels, and writes each case
in the app's own shapes ({frame, slide, expected}) so the test compares the
app's layout engine against the script with a single toEqual.

    pip install Pillow     (ig_pad.py imports it)
    npm run golden
"""

import json
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import ig_pad  # noqa: E402


def rect(x, y, width, height):
    return {"x": x, "y": y, "width": width, "height": height}


class FakeImage:
    """Just enough of PIL.Image for ig_pad's layout code. `box` is the
    region of the original photo this image holds."""

    def __init__(self, photo_id, width, height, box=None):
        self.id = photo_id
        self.width, self.height = width, height
        self.size = (width, height)
        self.box = box or rect(0, 0, width, height)

    def crop(self, box):
        left, top, right, bottom = box
        return FakeImage(self.id, right - left, bottom - top,
                         rect(self.box["x"] + left, self.box["y"] + top,
                              right - left, bottom - top))


class Canvas:
    def __init__(self):
        self.placements = []

    def paste(self, resized, xy):
        src, (w, h) = resized
        self.placements.append({"photoId": src.id, "source": src.box,
                                "dest": rect(xy[0], xy[1], w, h)})


class RecordingFrame(ig_pad.Frame):
    """Records structured warnings next to each ig_pad warning it emits."""

    def __init__(self, args):
        super().__init__(args)
        self.warnings, self.losts = [], []

    def canvas(self):
        self.cv = Canvas()
        return self.cv

    def fill_slot(self, cv, im, x, y, w, h, anchor, name, warns):
        before = len(warns)
        lost = super().fill_slot(cv, im, x, y, w, h, anchor, name, warns)
        if len(warns) > before:
            _, raw_lost = ig_pad.crop_to_ratio(im, w / h, anchor)
            self.warnings.append(
                {"kind": "crop-too-large", "photoId": im.id, "lost": raw_lost})
        self.losts.append(lost)
        return lost

    def single(self, im, anchor, name, warns):
        if im.width > im.height:
            self.warnings.append({"kind": "single-landscape", "photoId": im.id})
        return super().single(im, anchor, name, warns)

    def side_by_side(self, left, right, name, warns):
        result = super().side_by_side(left, right, name, warns)
        self.warnings.append({"kind": "side-by-side",
                              "photoIds": [left.id, right.id]})
        return result


def run(frame_spec, photos):
    frame = RecordingFrame(SimpleNamespace(
        width=1080, ratio=ig_pad.parse_ratio(frame_spec["ratio"]),
        margin=frame_spec["margin"], color_rgb=(0, 0, 0), sharpen="none",
        max_crop=frame_spec["maxCrop"], anchor="center"))
    ims = [FakeImage(p["id"], p["width"], p["height"]) for p in photos]
    if len(ims) == 1:
        frame.single(ims[0], photos[0]["anchor"], "x", [])
    elif ims[0].width > ims[0].height:
        frame.stacked(ims[0], ims[1], (photos[0]["anchor"], photos[1]["anchor"]),
                      "x", [])
    else:
        frame.side_by_side(ims[0], ims[1], "x", [])
    return {"width": frame.W, "height": frame.H,
            "placements": frame.cv.placements, "warnings": frame.warnings,
            "trimmed": max(frame.losts, default=0.0)}


LANDSCAPES = [(7728, 5152), (6000, 4000), (4032, 3024), (5472, 3648),
              (3000, 2000), (1000, 667), (4001, 2999), (8000, 2000),
              (6000, 3375), (5000, 4999), (1081, 1080)]
PORTRAITS = [(3770, 5655), (4000, 6000), (3024, 4032), (3648, 5472),
             (4284, 5712), (1080, 1350), (667, 1000), (2000, 8000),
             (2999, 4001), (4000, 4000), (3000, 3001)]
PAIR_LANDSCAPES = LANDSCAPES[:4] + LANDSCAPES[6:9]
PAIR_PORTRAITS = PORTRAITS[:3] + PORTRAITS[4:8]
ANCHORS = ["top", "center", "bottom"]
STACKED_ANCHORS = [("center", "center"), ("top", "bottom"), ("bottom", "top")]
RATIOS = ["3:4", "4:5"]
MARGINS = [0, 0.0125, 0.02, 0.0375, 0.04, 0.06]
PAIR_MARGINS = [0, 0.0125, 0.04, 0.06]
# Anchors only matter for vertical crops; sweep them fully at one margin
# (which also proves they're ignored elsewhere) and use centre otherwise.
ANCHOR_MARGIN = 0.04


def photo(pid, size, anchor="center"):
    return {"id": pid, "width": size[0], "height": size[1], "anchor": anchor}


def cases():
    for ratio in RATIOS:
        for margin in MARGINS:
            for size in PORTRAITS:
                for anchor in ANCHORS:
                    yield (ratio, margin, 0.15), [photo("a", size, anchor)]
            for size in LANDSCAPES:
                anchors = ANCHORS if margin == ANCHOR_MARGIN else ["center"]
                for anchor in anchors:
                    yield (ratio, margin, 0.15), [photo("a", size, anchor)]
        for max_crop in [0.0, 0.05, 0.3, 1.0]:
            for size in PORTRAITS:
                for anchor in ANCHORS:
                    yield (ratio, 0.04, max_crop), [photo("a", size, anchor)]
            for size in LANDSCAPES:
                yield (ratio, 0.04, max_crop), [photo("a", size)]
        for margin in PAIR_MARGINS:
            anchors = STACKED_ANCHORS if margin == ANCHOR_MARGIN else STACKED_ANCHORS[:1]
            for a in PAIR_LANDSCAPES:
                for b in PAIR_LANDSCAPES:
                    for aa, ab in anchors:
                        yield (ratio, margin, 0.15), [photo("a", a, aa),
                                                      photo("b", b, ab)]
            for a in PAIR_PORTRAITS:
                for b in PAIR_PORTRAITS:
                    yield (ratio, margin, 0.15), [photo("a", a), photo("b", b)]


def to_case(frame_values, photos):
    ratio, margin, max_crop = frame_values
    frame = {"ratio": ratio, "margin": margin, "maxCrop": max_crop}
    slide = ({"kind": "single", "photo": photos[0]} if len(photos) == 1
             else {"kind": "pair", "photos": photos})
    return {"frame": frame, "slide": slide, "expected": run(frame, photos)}


def main():
    with mock.patch.object(ig_pad, "resize_sharp",
                           lambda im, size, sharpen: (im, size)):
        out = [to_case(f, ps) for f, ps in cases()]
    json.dump(out, sys.stdout, separators=(",", ":"))
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
