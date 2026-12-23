# Human anatomy in 3D

A website that shows the male and female body in 3D. Strip away skin, muscles, organs and vessels down to the skeleton, and read about any structure you point at. It runs entirely in the browser and needs no server code.

    npm install
    npm run dev       # work on it locally
    npm run build     # writes dist/, ready for any static host

`dist/` can be uploaded as it is to GitHub Pages, Netlify, Cloudflare Pages, S3 or a plain web server, in any folder. Turn on gzip or brotli for `.json`.

## Where things are
- `src/` the viewer. `docs/SPEC.md` describes how it should behave.
- `public/data/<male|female>/` 3D layers and part list, `public/data/content/` descriptions. Generated: do not edit by hand.
- `content/fixes/*.json` corrections to descriptions. Add `{"slug": {"field": "new text"}}`, then run `python pipeline/content_build.py`.
- `pipeline/` rebuilds the 3D data from the sources. `docs/MODEL-ROUTING.md` records which AI model did what.

## Rebuilding the 3D data
Needs Blender 5, Python 3.11 with numpy, scipy and pillow, and the source files in `raw/` (not in the repository).

    blender -b --factory-startup --disable-autoexec raw/zanatomy/x/Z-Anatomy/Startup.blend -P pipeline/inspect_blend.py -- raw/zanatomy/inv.json
    blender -b --factory-startup --disable-autoexec raw/zanatomy/x/Z-Anatomy/Startup.blend -P pipeline/extract_z.py -- raw/cache/z
    python pipeline/extract_hra.py raw/hra/female.glb raw/cache/f
    python pipeline/extract_hra.py raw/hra/male.glb raw/cache/m
    python pipeline/assemble.py male
    DUMP=1 node pipeline/pack.mjs male
    python pipeline/assemble.py female        # uses the packed male parts
    node pipeline/pack.mjs female
    python pipeline/manifest.py male female

Licence: see `LICENSE.md`.
