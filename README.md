# Human anatomy in 3D

A website that shows the male and female body in 3D. Strip away skin, muscles, organs and vessels down to the skeleton, and read about any structure you point at. It also shows how a body grows, from the first cell through pregnancy and birth to the adult. It runs entirely in the browser and needs no server code.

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

### Life stages
Needs pydicom and scikit-image, `raw/ped-studies.json` and the outlines from the Pediatric-CT-SEG collection in `raw/ped/all/`, and the HRA placenta in `raw/hra/`.

    python pipeline/growing.py                # newborn to 15 years
    python pipeline/prenatal.py               # first cells, fetus, birth
    bash pipeline/pack_stages.sh 5y-m w20     # name the stages to pack
    python pipeline/morph.py                  # how each stage grows into the next
    python pipeline/fat.py                    # body fat shapes for both adults
    python pipeline/embryo.py                 # raw/embryo/*.stl (NIH 3D Carnegie scans) -> cs12 ... cs23
    bash pipeline/pack_stages.sh 5y-m 5y-f    # pack again after morph.py; node pipeline/pack.mjs male skin, male fat after fat.py
    python pipeline/life.py && python pipeline/life_content.py

### Flows, ducts, female legs and common problems
Needs trimesh and the Denver Visible Human Female models in `raw/vhf/`.

    python pipeline/vhf.py                    # her own hip and leg muscles; then node pipeline/pack.mjs female muscles
    python pipeline/flow.py                   # flow paths and the lymph ducts; then pack lymph for both and run manifest.py and content_build.py
    python pipeline/routes.py                 # food, air and urine paths into flow.json, and the nerve tree (nerves.json) for the pin
    python pipeline/joints.py                 # joint centres from the bones (joints.json), for moving the body
    python pipeline/conditions.py             # content/conditions -> public/data/content/conditions.json
    node pipeline/check.mjs all

Stage text is in `content/life-stages.json`; part text is in `pipeline/life_content.py`.

Licence: see `LICENSE.md`.

The view dial frames the whole body. Drag to turn, hold Space and drag (or right-drag) to pan, and scroll to zoom. Browse can isolate a whole adult system; the move panel includes side selection, a simplified fist and walking.
