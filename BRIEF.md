# IG Frame: brief

A mobile-first web app for preparing my street photography for Instagram.
It's a port of `ig_pad.py` (in this folder), which already works and is the
reference implementation: when the brief and the script disagree, ask me.

## Goal

On my phone, I pick photos from my camera roll, arrange them into slides
(singles or stacked pairs), preview them, and save or share the finished
slides. Every slide has the same border on all four sides, so my profile grid
reads as one consistent series.

## Platform and constraints

- Static site, no backend. Everything runs in the browser, and photos never
  leave the device. No analytics or third-party calls at runtime.
- Installable PWA: manifest, icons, a service worker so it works offline,
  standalone display mode. Must work well in iOS Safari (primary) and
  Android Chrome.
- Hosted on GitHub Pages. Set up the repo, a deploy workflow and a README
  with how to install it on the home screen.
- Keep the stack light: vanilla JS/TS or a small framework, Canvas 2D for
  rendering, a Web Worker for full-resolution export if it helps
  responsiveness. Explain any dependency before adding it.

## The frame (must match the script exactly)

- Canvas: 1080 px wide. Ratio 3:4 (1080x1440) by default, 4:5 (1080x1350)
  as an option for scheduling tools.
- Border ("margin"): a fraction of the canvas width, default 0.04 (43 px).
  The same value is used on all four sides AND as the gap between paired
  photos. Adjustable with a slider (0 to 0.06).
- Border colour: default `#f6f3ec` (warm off-white). Presets: off-white,
  white, black, plus a custom colour.
- The "window" is the canvas minus the border on each side (994x1354 at the
  defaults). Photos are cropped to fill it, so the border looks identical
  on every slide.

### Layouts

| Slide | Behaviour |
|---|---|
| Single portrait | Crop to fill the window (2:3 photo: ~9.2% of height trimmed). |
| Stacked pair of two landscapes | Top slot height `(IH - M) // 2`, bottom slot `IH - M - top` (absorbs rounding). Each photo is cropped to fill its slot (3:2: ~1.2% trimmed). First photo on top. |
| Single landscape | NOT cropped. Fitted to the window width, with bands above and below. Show a warning suggesting a pair. |
| Pair of two portraits | Side by side, same height, gap = border, fitted with bands. Show a warning (photos end up small). |
| Landscape + portrait | Not allowed as a pair: explain why and keep them as two singles. |

- Max crop: 15%. If a crop would remove more (e.g. a panorama in a pair),
  fit that photo with bands inside its slot instead, and warn.
- Crop anchor per photo: top / centre (default) / bottom. It decides what
  survives a vertical crop. Horizontal crops are always centred.
- Orientation = width > height after applying EXIF rotation.

### Reference numbers for tests (3:4, margin 0.04)

- Canvas 1080x1440, border 43, window 994x1354.
- Stacked pair slots: 994x655 (top) and 994x656 (bottom).
- Single landscape 3:2: 994x663 placed at y = 388 (bands of ~388 px).
- 4:5 with a stacked 3:2 pair: each photo ~916x610, fitted by height.

## Export quality (mirrors a Lightroom Instagram preset)

1. Respect EXIF orientation (e.g. `createImageBitmap` with
   `imageOrientation: 'from-image'`).
2. Colour: output sRGB. Draw onto an sRGB canvas so Display P3 iPhone photos
   are converted, not clipped or mislabelled. Check the result on a real P3
   photo.
3. High-quality downscale: step down in halves, then a final high-quality
   resize. Never one big single-step `drawImage` shrink.
4. Output sharpening after resizing, on the photo only (never the border):
   an unsharp mask roughly like Lightroom's "Sharpen for Screen". Presets
   none / low / standard (default) / high, matching the script's
   (radius, amount, threshold) values: low (0.6, 40%, 2), standard
   (0.8, 65%, 2), high (1.0, 95%, 2).
5. JPEG at high quality (~0.95). Canvas export strips EXIF/GPS, which is
   what I want: no location data in posts.
6. Filenames numbered in carousel order: `01_<name>.jpg`, `02_...`.

## User flow

1. Add photos (multi-select from the camera roll; drop on desktop).
2. Slide list in carousel order: reorder by drag (touch-friendly), tap two
   photos and "Pair" to stack them, "Unpair", swap the order within a pair,
   set the crop anchor per photo, remove a slide.
3. Live preview of each slide (fast, low resolution), with any warning
   shown on the slide it applies to.
4. Grid preview: my slides as they'd look on the profile grid (3 columns of
   3:4 tiles), to check consistency.
5. Settings: ratio, border width, border colour, sharpening. Remember them
   between visits (localStorage). Don't store the photos.
6. Export at full quality:
   - Primary: "Share" with the Web Share API, passing all slides as files
     in one go, so I can save them to Photos or send them straight to
     Instagram.
   - Fallback when file sharing isn't supported: download the slides
     (individually, or as a zip).
   Show progress while exporting.

## Design

Clean and quiet, like a photo tool: the photos are the focus, the UI stays
out of the way. Thumb-reachable controls, 44 px touch targets, works in
light and dark mode. Mobile first, but usable on desktop.

## Done means

- Layout math lives in pure functions with unit tests, including the
  reference numbers above.
- Visual check: render the same test photos with the app and with
  `ig_pad.py`, and confirm they match (dimensions, border, crop).
- Tested on iOS Safari (installed to the home screen) and Android Chrome,
  including sharing to Instagram.
- Deployed to GitHub Pages, with a README.

## Process

Start by asking anything unclear, then propose a short plan (stack, file
structure, milestones) before writing code. Build the layout engine and its
tests first, then the UI, then export and sharing, then PWA and deploy.
