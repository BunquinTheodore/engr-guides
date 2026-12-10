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
- Colours, type and layout: `src/styles/global.css`.
- Images in `src/assets/` were made once from the brand's original files with
  `scripts/prepare-assets.mjs`. Replace a PNG to swap a picture.
- Link preview image: `node scripts/og.mjs`.

Brand names, logos and product photos belong to their owners. All rights reserved.
