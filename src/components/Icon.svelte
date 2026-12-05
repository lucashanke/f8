<script lang="ts">
  const paths = {
    grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
    sliders: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
    plus: 'M12 5v14M5 12h14',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    close: 'M6 6l12 12M18 6L6 18',
    swap: 'M8 20V4M4 8l4-4 4 4M16 4v16M12 16l4 4 4-4',
    // The same, turned for photos side by side.
    'swap-sideways': 'M4 8h16M8 4L4 8l4 4M20 16H4M16 12l4 4-4 4',
    // Two photos with a cut line between them.
    unpair: 'M5 3h14v6H5zM5 15h14v6H5zM3 12h2M9 12h2M13 12h2M19 12h2',
    'unpair-sideways': 'M3 5h6v14H3zM15 5h6v14h-6zM12 3v2M12 9v2M12 13v2M12 19v2',
    // A list of thumbnails, for the Slides view.
    slides: 'M3 4h6v6H3zM3 14h6v6H3zM13 7h8M13 17h8',
    // One print with the carousel's dots under it, for the Preview view.
    preview: 'M6 3h12v13H6zM8.5 20h.5v.5h-.5zM11.75 20h.5v.5h-.5zM15 20h.5v.5h-.5z',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
  } as const;

  let { name, size = 20 }: { name: keyof typeof paths; size?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={name === 'grip' ? 3 : 1.8}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={paths[name]} />
</svg>
