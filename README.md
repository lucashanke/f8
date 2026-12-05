# f/8

Frame photos for Instagram with one consistent border, so a profile grid reads
as one series. Pick photos, arrange them into a carousel (singles or stacked
pairs), check the preview, then share the finished slides straight
to Instagram.

**Open it: <https://f8.luc4s.xyz/>**

Everything runs on your phone. Photos never leave the device, nothing is
uploaded, and after the first visit the app works offline.

## Privacy

- Your photos are read and framed in your browser. Nothing is uploaded, and
  the finished slides only go where you share or save them.
- Exported slides carry no EXIF data: no location, camera, or date.
- The only thing saved is your frame settings (ratio, border, colour,
  sharpening), in this browser's local storage.
- No accounts, analytics, cookies or third-party scripts or fonts. The page's
  Content Security Policy blocks requests to any other site.
- The site is hosted on GitHub Pages, so GitHub sees the usual request details
  (IP address, browser) when the app is downloaded or updated, as any web host
  would. See [GitHub's privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).

## Install on your phone

**iPhone (Safari):** open the link, tap the Share button, then **Add to Home Screen**.

**Android (Chrome):** open the link, tap the ⋮ menu, then **Install app** (or **Add to Home screen**).

It then opens full screen like any other app. It checks for a new version
whenever you open it or switch back to it, downloads it in the background and
switches over as soon as no carousel is open, so it never loses your work.

## Using it

1. **Add photos** from your camera roll. Each one becomes a slide; slide 1 is the cover.
2. **Arrange:** drag the handle to reorder. To stack two landscapes on one slide, drag one
   onto the middle of the other (it lights up with **Pair**), or tap both and **Pair**.
   Select a slide to **Swap**, **Unpair**, **Preview** or **Remove** it.
3. **Preview:** swipe through the carousel as it will look on Instagram. Choose what a crop
   keeps (top, centre or bottom) for each photo, and read any warnings.
4. **Frame settings** (sliders icon): ratio, border width, border colour and sharpening.
   They're remembered between visits.
5. **Export**, then **Share N slides** to send them to Instagram or save them to Photos.
   Where sharing files isn't supported (most desktops), use **Download zip**.

In Instagram, turn on **Settings › Data usage and media quality › Upload at
highest quality**, or it recompresses the slides.

## The frame

Every slide is 1080 px wide, 3:4 (1080×1440, matches the profile grid) or 4:5
(1080×1350, for scheduling tools). The border is the same on all four sides
and between paired photos (43 px by default). Photos are lightly cropped to
fill the space inside it:

| Slide | What happens |
|---|---|
| Portrait | Cropped to fill (a 2:3 photo loses about 9% of its height) |
| Two landscapes | Stacked, each cropped to fit (a 3:2 photo loses about 1%) |
| Single landscape | Not cropped: placed with bands above and below, with a suggestion to pair it |
| Two portraits | Side by side with bands, with a warning that they end up small |
| Landscape + portrait | Not allowed as a pair |

No crop removes more than 15%; past that the photo is fitted with bands instead.

Exported files are what Instagram wants: exactly 1080 px wide, all the same
size, sRGB, JPEG quality 95, no EXIF or location data, under 8 MB each, at most
20 slides.

## How it relates to the original script

The app is a port of an earlier command-line Python script. Its layout engine
is checked against 1904 cases generated from that script (frozen in
`tests/fixtures/`), and its sharpening is a pixel-exact port of the Pillow unsharp
mask the script uses. Resizing uses the browser (halving steps, then a final
high-quality resize), so photo pixels differ very slightly from the script's;
dimensions, border, placement and colour match exactly.

## Development

Needs Node 22.12 or newer.

```bash
npm install
npm run dev        # http://localhost:5173/
npm test           # unit, property and golden tests
npm run check      # type check
npm run build      # production build in dist/
npm run preview    # serve the build, with the service worker: http://localhost:4173/
```

To try it on a phone during development, run `npm run dev -- --host` and open
the Network address it prints. Browsers only allow sharing files on HTTPS, so
there you'll see **Download zip** instead of **Share**.

App icons are generated (needs Python with Pillow):

```bash
python3 tools/gen_icons.py   # app icons in public/
```

### Layout

- `src/lib/layout/`: the frame and layout maths, pure functions
- `src/lib/export/`: full-resolution rendering, sharpening, JPEG tagging, the export worker, sharing
- `src/lib/store.svelte.ts`: app state
- `src/lib/install-updates.svelte.ts`, `src/lib/update-gate.ts`: the service worker and when updates apply
- `src/brand.ts`: name, description and page colours for the manifest and `index.html`
- `src/components/`: the UI (Svelte 5)
- `tests/`: Vitest, with golden fixtures generated from the original script

### Deploying

Every push to `main` runs the type check, the tests and the build, then
publishes `dist/` to GitHub Pages (`.github/workflows/deploy.yml`). Pull
requests run the same checks without deploying.
