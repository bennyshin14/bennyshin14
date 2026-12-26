# Graycard

A website that turns black-and-white photos into color photos. Everything runs in the
browser: there is no backend, there are no API keys, and photos never leave the device.

## Run it

You need Node.js 22 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open the address it prints. Other commands:

| Command | What it does |
| --- | --- |
| `npm test` | Runs the unit tests |
| `npm run build` | Type-checks, then builds the site into `dist/` |
| `npm run preview` | Serves `dist/` locally, as it will run in production |

## Deploy it

`dist/` is a plain static site, so any static host works. The build uses relative URLs, so
it also works from a subfolder.

- **Build command:** `npm run build`
- **Output folder:** `dist`
- **Root directory:** `photo-colorizer` (the site is in a subfolder of this repository)

Three things to know when choosing a host:

1. **HTTPS is required.** Browsers only allow WebGPU and the model cache on secure pages
   (`localhost` also counts).
2. **Two headers make the WASM fallback about twice as fast**, because they let it use
   several CPU threads:

   ```
   Cross-Origin-Opener-Policy: same-origin
   Cross-Origin-Embedder-Policy: require-corp
   ```

   Netlify reads them from `public/_headers`, and Vercel from `vercel.json`. GitHub Pages
   can't set headers. The site still works there, just slower without WebGPU.
3. **The WebGPU runtime is a 28.7 MB file.** Cloudflare Pages rejects files over 25 MiB, so
   it can't host this build as is.

## How it works

1. A Web Worker decodes the photo, applies its EXIF rotation, and scales it down if a side
   is over 4096 px.
2. It computes Lab L at that resolution, resizes it to 512×512, and rebuilds a gray RGB
   image as the model's input.
3. The model predicts the ab (color) channels at 512×512.
4. Those are scaled up and combined with the **original** L, so the photo stays sharp. The
   intensity slider multiplies ab, so it doesn't run the model again.

The on-screen preview is at most 1600 px. The downloaded PNG is made at full resolution.

| File | Role |
| --- | --- |
| `src/lib/lab.ts` | Lab and sRGB conversions, matching OpenCV |
| `src/lib/pipeline.ts` | Model input, and combining L with ab |
| `src/lib/model.ts` | Model download, checksum and browser cache |
| `src/lib/float16.ts` | WebGPU fix for the model (see below) |
| `src/worker/engine.ts` | Chooses between WebGPU and WASM |
| `src/worker/colorizer.worker.ts` | Runs all of the above off the main thread |
| `src/useColorizer.ts` | Connects the worker to the UI |

### The model

[DDColor-tiny](https://huggingface.co/edgetools/ddcolor) (float16 ONNX, 135 MB, Apache-2.0)
is downloaded from Hugging Face the first time someone picks a photo, then kept in the
browser's Cache Storage. The revision and SHA-256 are pinned in `src/lib/model.ts`.

### WebGPU and the float16 fix

As published, the model gives badly wrong colors on WebGPU, without any error. One
encoder layer squares values of up to about 1,300, and the result doesn't fit in a float16.
WASM is unaffected because it calculates in float32. `src/lib/float16.ts` patches that layer
in memory, in a way that doesn't change its result.

Because a GPU can fail silently like this, the site first colorizes the bundled sample photo
on it. If the colors are wrong, or it takes over 20 seconds, the site uses WASM instead.

If you change the model, its revision, or the sample photo, update `EXPECTED` in
`src/lib/selftest.ts`.

## Limits

- The colors are the AI's guess, not historical fact.
- Results are best on people, nature and streets. Small stray color patches can appear,
  mostly near borders and scan edges.
- The WASM fallback peaks at about 1.5 GB of memory (measured in Chromium). Some phones
  don't allow a page that much. The site then shows an error, or the browser reloads it.

## Credits

- [DDColor](https://github.com/piddnad/DDColor) (Kang et al., ICCV 2023), Apache-2.0
- [ONNX Runtime Web](https://onnxruntime.ai/), MIT
- [Archivo](https://github.com/Omnibus-Type/Archivo) typeface, OFL
- Sample photo: Broadway at the United States Hotel, Saratoga Springs, N.Y., c. 1900–1915,
  Detroit Publishing Co., public domain
