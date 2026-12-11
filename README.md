# LocalGIF

LocalGIF is a static Astro and React GIF workbench. Files are decoded in the browser and processed by Gifsicle WebAssembly in a Web Worker.

## Develop locally

Use the Node.js version supported by the Astro version in the lockfile.

```sh
npm ci
npm run dev
npm test
npm run check
npm run build
npm run preview
```

The dev and preview commands bind to `127.0.0.1:4321`. Use `ASTRO_TELEMETRY_DISABLED=1` when running Astro in an environment that restricts writes to user preferences.

## Configuration

- `src/config/site.ts` defines the production origin fallback, file size thresholds, solver pass limit, and included samples.
- `src/config/tools.ts` controls routes, presets, page content, metadata, and FAQs.
- `src/lib/gif/` contains decoding, command generation, WASM execution, the target solver, and PNG ZIP assembly.
- Regenerate the bundled samples with `node scripts/generate-samples.mjs`.

Deploy to Cloudflare Pages with the build command `npm run build` and publish directory `dist`. Set `SITE_URL` for a different canonical origin and update the static sitemap URL in `public/robots.txt` to match it.

## Browser acceptance

- Open all seven routes. Verify the default tool, page title, canonical URL, FAQ markup, and sitemap entries.
- At 390 px and 1440 px, try the menu, keyboard tab navigation, and a persisted theme change. Check for horizontal overflow in both themes.
- Open, drop, or paste a GIF. Try all three samples and confirm that the optimized GIF downloads and that switching files clears the old output.
- Preview a transparent GIF in both Discord and Slack themes. Check an under-budget result and an unachievable byte limit, and cancel an in-progress solve.
- Drag and resize a crop, switch aspect ratios, scrub frames, and confirm the downloaded GIF dimensions. Check the circle overlay and transparent trimming.
- Change speed and frame count, then export a current PNG and all frames as a ZIP. Open both downloads and verify the frame order and alpha channel.
