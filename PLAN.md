# IG Frame: plan and decisions

Companion to `BRIEF.md`. Where they differ, this file records what was agreed.

## Decisions

| Topic | Decision |
|---|---|
| 4:5 stacked pair | Follow `ig_pad.py`: slots 994x610 (top) and 994x611 (bottom), a 3:2 photo is cropped ~8% to fill. The brief's "~916x610, fitted by height" is wrong. |
| Session model | One session = one carousel post (like the script: one folder = one post). Slide 1 is the cover; drag to change it. Max 20 slides, warn beyond. |
| Carousel preview | Swipe pager like Instagram: full width, dots, carousel order. Tap a slide to edit it. |
| Grid check | Removed after testing on a phone (December 2026): it could only show the cover among placeholders, not the real profile grid. The ratio setting still says that the grid trims the sides of 4:5 posts. |
| Ratios | 3:4 (default) and 4:5 only. |
| Border | Slider 0 to 0.06 of width, shown in px. Same value on all sides and between paired photos. Colours: off-white, white, black, custom. Live preview while dragging. |
| Max crop / quality | Fixed at 15% and JPEG 0.95, as in the brief. |
| Crop anchor | Per photo in the UI. The script's `_top` / `_bottom` filename tags and global `--anchor` are not ported. |
| Pair filename | First photo's name, e.g. `02_IMG_1234.jpg`. |
| JPEG encode | Built-in canvas encoder + a hand-spliced sRGB ICC segment. Chroma subsampling stays browser-dependent. |
| Sharing | Two taps: Export (progress), then Share N slides. Fallback: zip download. |
| HEIC | Not on desktop. iOS converts HEIC to JPEG in the picker. |

## Instagram export guarantees

Asserted on every export and covered by tests:

- Exactly 1080 px wide; every slide the same size.
- sRGB, EXIF/GPS stripped, plain JPEG, each file well under 8 MB.
- At most 20 slides.
- No 2x upload: Instagram would downscale with its own resizer and override our sharpening.
- One-time tip on the share screen (and in the README): turn on Instagram's "Upload at highest quality".

## Stack

Vite, TypeScript, Svelte 5, Vitest, Canvas 2D, export in a Web Worker (OffscreenCanvas).
Dependencies: fflate (zip), vite-plugin-pwa (service worker + manifest), SortableJS (touch drag).

## Milestones

1. Layout engine (pure functions) + tests, including golden cases generated from `ig_pad.py`.
2. UI: add photos, slide list, pair / unpair / swap / anchor / remove, swipe preview with warnings, settings.
3. Export: full-res worker, halving downscale, unsharp mask, sRGB, JPEG + ICC, numbered filenames, progress, Share and zip fallback.
4. PWA and deploy: manifest, icons, offline service worker, GitHub Pages workflow, README.
5. Verification: compare against `ig_pad.py` on real photos, check colour conversion with a synthetic wide-gamut (Display P3 tagged) test file, iOS Safari and Android Chrome, share to Instagram (check carousel order and the 3:4 "Original" option).

## Repo

Public GitHub repo `f8`, deployed to GitHub Pages. Plain git branches (no git-spice).

## Test photos

Real photos from you: portraits and 3:2 landscapes. Panoramas and wide-gamut files are not part of your work, so those paths (max-crop fallback, colour conversion) are covered with synthetic test images instead.
