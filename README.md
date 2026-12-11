# Engr. Guides

Landing page for Engr. Guides and its brands: CALQ, Vertex Prints and Engr. Labs.
Astro, plain CSS and a few small scripts.

## Run it

```bash
npm install
npm run dev      # local site
npm test         # unit tests
npm run build    # static output in dist/
npm run e2e      # browser checks on dist/ (needs Google Chrome)
```

## Edit it

- Text, products and page names: `src/data/site.js`. Add a `url` to a page
  there and its name becomes a link.
- Colours, type and the grid: `src/styles/global.css`. Section layouts:
  `src/styles/sections.css`. Buttons: `src/styles/metal.css`.
- Link preview image: `node scripts/og.mjs` (needs Google Chrome).

## Design notes

- Two surfaces, yellow `#FFBC54` and white, with black text everywhere.
  Yellow is never used for text.
- Type: Gilda Display for headings and figures, Poppins for everything else.
  Both are served from `public/fonts/`, nothing loads from another site.
- One 12 column grid (`.wrap` and `.row` with `.c5`, `.c6`, `.c7`). Headings,
  tables, frames and buttons start and end on its lines. The browser checks
  measure this.
- The cut: one 14 degree diagonal (`--slope`) divides the hero, the CALQ
  panel and the closing band. Products keep at least 24px clear of it.
- The stand: cutout products sit on a drawn wooden disc
  (`src/components/Stage.astro` and `Stand.astro`).
- Buttons are liquid metal. `src/scripts/metal.js` asks a worker
  (`metal-worker.js`) that owns the single WebGL context to paint each
  button; only buttons on screen animate, and nothing runs in a hidden tab or
  under reduced motion. Without WebGL or a graphics chip the CSS chrome in
  `metal.css` stays. Add `?metal=off` or `?metal=force` to the address to
  check either path by hand.
- Sounds are always on and quiet. The sound engine starts on the first tap
  or key press and stays silent while the video plays. There is no switch.

## Images

- No photo is ever cropped, stretched or enlarged on the page. Each one is
  shown whole at its own shape, and never wider than its master file.
- Masters in `src/assets/` keep their source resolution, capped at 2400px on the long edge.
  `src/components/Shot.astro` turns each into AVIF and WebP at 1x, 1.5x, 2x
  and 3x of its displayed size. Only the first screen loads eagerly.
- Rebuild the masters from the brand's original folder and the video:

  ```bash
  node scripts/prepare-assets.mjs "path/to/originals" public/media/engr-guides.mp4
  node scripts/prepare-assets.mjs "path/to/originals" public/media/engr-guides.mp4 calq-pink   # one picture
  ```

- Pictures taken from posters and from the video are small. They are shown at
  their real size, so they look soft on sharp screens until the original
  photos replace them.

Brand names, logos and product photos belong to their owners. All rights reserved.
