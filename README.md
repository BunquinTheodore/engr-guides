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
  `src/styles/sections.css`, with `tools.css`, `prints.css`, `labs.css` and
  `free.css` for those sections. Buttons: `src/styles/metal.css`.
- Link preview image: `node scripts/og.mjs` (needs Google Chrome).

## Design notes

- Yellow `#FFBC54` and white with black text, and a near black `#1C1A17` with
  white text for the calculators, Engr. Labs and the footer.
- Type: Poppins throughout, bold for headings and figures.
  Both are served from `public/fonts/`, nothing loads from another site.
- One 12 column grid (`.wrap` and `.row` with `.c5`, `.c6`, `.c7`). Headings,
  tables, frames and buttons start and end on its lines. The browser checks
  measure this.
- The opening screen is one yellow field: ENGR. and GUIDES set
  huge with one CALQ standing in front of them (one line on wide screens,
  stacked on tall ones). The letter measurements are in `sections.css`.
- The calculators hang on a sideways line (`printline.js`), Get in Touch is a
  folded booklet (`fold.js`) and the page ends on a dark footer (`foot.js`).
- Phones (narrower than 768px, or turned sideways) have no bar and no pinned
  scenes: each product is its own section, the calculator line moves only when
  swiped, and the footer water and the ribbon are still. The query is `PHONE`
  in `near.js`, repeated once in `global.css`.
- From tablets up, study tools are one pinned stage (`Tools.astro`, `tools.js`): a product in
  front of a giant word, the next colour opening from behind it.
- Vertex Prints opens with two crossing tapes and ends with one line of facts
  in yellow and black moving left to right (CSS only, `prints.css`).
- Engr. Labs shows how a print is made, drawn by hand on a 2D canvas with no
  library (`making.js`, `making-draw.js`, `making-steps.js`).
- The free resources section has a ribbon looping through the word Free
  (`ribbon.js`, `ribbon-figures.js`). Both canvas scenes load only when near.
- The bar wears the colour of what is under it (`bar.js`),
  and every metal button is cast in the colour of its section (`--surface`).
  Give any element
  `data-bar="#rrggbb"` to name its colour.
- Motion on scroll: blocks rise in as they are reached (`motion.js`, with
  CSS transitions), photos settle into size and the opening scene comes
  apart as it scrolls away (CSS scroll driven animations, where supported).
  Transform and opacity only. Without JavaScript, or with reduced motion
  asked for, everything shows at once.
- The stand: cutout products sit on a drawn wooden disc
  (`src/components/Stage.astro` and `Stand.astro`).
- Buttons are liquid metal. `src/scripts/metal.js` asks a worker
  (`metal-worker.js`) that owns the single WebGL context to paint each
  button; only buttons on screen animate, and nothing runs in a hidden tab or
  under reduced motion. Without WebGL or a graphics chip the CSS chrome in
  `metal.css` stays. Add `?metal=off` or `?metal=force` to the address to
  check either path by hand.
- Sounds are always on and quiet. The sound engine starts on the first tap
  or key press. There is no switch.

## Images

- No photo is ever cropped, stretched or enlarged on the page. Each one is
  shown whole at its own shape, and never wider than its master file.
- Masters in `src/assets/` keep their source resolution, capped at 2400px on the long edge.
  `src/components/Shot.astro` turns each into AVIF and WebP at 1x, 1.5x, 2x
  and 3x of its displayed size. Only the first screen loads eagerly.
- Rebuild the masters from the brand's original folder and the promo video (kept outside the repo):

  ```bash
  node scripts/prepare-assets.mjs "path/to/originals" "path/to/promo.mp4"
  node scripts/prepare-assets.mjs "path/to/originals" "path/to/promo.mp4" calq-pink   # one picture
  ```

- Ten pictures only exist small, inside posters and the video. Their masters are
  resampled and lightly sharpened (`SMALL` in the script), which helps on sharp
  screens but adds no detail: original photos would still look better. The three
  leather cases are shown 1.75 times their real size on purpose.

## Where we left off (18 Dec 2026)

Committed and pushed, not yet deployed. The commit holds the
whole redesign plus the last session. `npm test` (9 unit tests) and
`npm run e2e` (run `npx astro build` first) both pass.

Built this session:

- Hero set like a product page: ENGR. GUIDES huge on one line, one black CALQ
  standing in front, words drift apart on scroll. Short sideways phones work.
- CALQ photo showcase: pinned scroll scene, one photo and its facts at a time
  (`Showcase.astro`, `showcase.js`).
- Original Calculators: prints pegged to a line, slide right to left by
  themselves and with the page scroll, stop on hover or drag (`printline.js`).
  Scrolling there was 23 fps and is now 60: the swing is set per card, the glow
  is a tiny canvas instead of a live blur, positions are measured once.
- Get in Touch: a folded booklet that opens as you scroll, one panel per
  account, logos in their brand colours as the links (`Contact.astro`,
  `fold.js`, brand marks from Simple Icons in `src/data/brands.js`).
- Footer copied from the Forge project: logo and tagline, then a giant
  ENGR. GUIDES in solid yellow, reflected in water (`Foot.astro`, `foot.js`,
  `water.js`).
- Removed: the story section, the dark Keep Scrolling screen, the calculator
  counter and Previous and Next buttons, the footer link rows and Back to top.

Do next:

1. Run `/code-review` on what changed since the previous review (the review
   fixes, footer, brand logos, booklet), fix real findings, then commit and
   push. Deploy is separate: `vercel deploy --prod --yes`, there is no git
   auto deploy.
2. Share image: `public/og.jpg` (made by `scripts/og.mjs`) still draws two
   calculators. Redo it for the one calculator hero.
3. Check the copy written by the assistant, not the brand: the Engr. Guides
   panel bio, the shop panel bio, and the CALQ photo captions in
   `src/data/site.js`.
4. Follower counts in the booklet (45K, 2.7K, 281) are from 17 Dec 2026 and go
   stale. Vertex Prints has none because its page would not load.
5. The TikTok Shop link is a share link and may stop working. Replace it with
   the shop's own address when there is one.
6. Older open items from the first review: nav without JavaScript on short
   desktops, and calculator photos soft on 2560 by 1440 screens.

Working notes: the laptop runs out of memory easily, so use `astro preview`
(after `npx astro build`) rather than `astro dev`, and close other apps first.

Brand names, logos and product photos belong to their owners. All rights reserved.
