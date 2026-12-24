# Adult heads

The build uses MakeHuman Community hm08 from [MakeHuman](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482) and the MakeHuman system assets CC0 pack. The app credits the contributors under About & credits. The atlas retains its CC BY-SA 4.0 licence.

## Inputs and licences

Each listed source declares its release into the public domain under CC0 in its file header. Copyright holders listed by MakeHuman include Data Collection AB, Joel Palmius and Jonas Hauquier. The original target author is Manuel Bastioni.

| Source relative to the MakeHuman checkout or extracted asset pack | Licence declaration |
| --- | --- |
| `makehuman/data/3dobjs/base.obj`, body group | CC0, OBJ header |
| `makehuman/data/targets/macrodetails/{african,asian,caucasian}-{male,female}-young.target` | CC0, all six target headers |
| `makehuman/data/targets/head/head-oval.target`, `chin/chin-width-decr.target`, `eyebrows/eyebrows-trans-backward.target` under the same targets directory | CC0, all three target headers |
| `makehuman/data/targets/nose/nose-scale-{horiz,depth}-decr.target`, `chin/chin-prominent-incr.target` | CC0, target headers |
| `eyes/{l,r}-eye-eyefold-down.target`, `cheek/{l,r}-cheek-{trans-up,bones-incr,volume-decr}.target` under the same targets directory | CC0, target headers |
| `mouth/mouth-{upperlip-height-decr,lowerlip-height-decr,lowerlip-volume-decr,cupidsbow-incr,angles-up,scale-horiz-incr,scale-depth-decr}.target` | CC0, target headers |
| `skins/young_caucasian_male/young_caucasian_male.mhmat` and its diffuse PNG | CC0, material header |
| `skins/young_caucasian_female/young_caucasian_female.mhmat` and its diffuse PNG | CC0, material header |
| `hair/short04/short04` | CC0, both .mhclo and .mhmat |
| `hair/ponytail01/ponytail01` | CC0, both .mhclo and .mhmat |
| `eyebrows/eyebrow003/eyebrow003` | CC0, both .mhclo and .mhmat |
| `eyelashes/eyelashes01/eyelashes01` | CC0, both .mhclo and .mhmat |

The accessory declarations cover the referenced OBJ and PNG files. The selected skin materials supply diffuse maps only. Both eyes and the teeth use the existing anatomical layers. No MakeHuman helper faces are exported.

## Rebuild

Use a checkout at the revision above in `raw/makehuman`. The OBJ must be present on disk. The target reader uses Git to support a sparse checkout. Verify the archive against `docs/SOURCES.sha256`, then extract it with the command below.

```sh
python -m zipfile -e raw/makehuman_system_assets_cc0.zip raw/mhassets
```

In addition to the existing adult and growth pipeline dependencies, install `libigl==2.6.3`, NumPy, SciPy and Pillow with WebP support. Run `bash pipeline/build.sh` with the original source caches and the paediatric studies available. The female warp reads the simplified original male regions before fitting either adult. The fitting step can also be repeated from the assembled `skin-base` files with the following commands.

```sh
python pipeline/head.py
python pipeline/fat.py
for sex in male female
do
    node pipeline/pack.mjs "$sex" skin
    node pipeline/pack.mjs "$sex" fat
done
python pipeline/manifest.py male female
node pipeline/check.mjs
```

The fit uses a regularised thin-plate spline and an exact cut through the neck. The lower contour is shared with the original skin, with a strip joining it to the next contour. The code measures winding number and nearest-triangle distance on a closed head, capping the neck and following the measured corneal surface across the eye openings. Samples include referenced vertices and triangle centres above the neck plane. The output reports distances in millimetres before GLB quantisation. Growth uses the existing bone and brain layers. The 15-year-old meshes retain the featureless outline.

### Refit a face while preserving the existing body

For a female face edit, save the previous `raw/build/female` directory before running `head.py`. Keep `skin.{v,t,t2}` and `fat.{v,f,t,t2}` in the saved build and copy `public/data/female/fat.json` into that directory as `body-fat.json` to preserve the slider calibration. Pass the saved directory to the optional `--body-from` argument. This keeps the body's fat distribution stable when the number or order of head vertices changes. A full build still works without a reference.

```sh
python pipeline/head.py female
python pipeline/fat.py female --body-from raw/backup-pre-face5/raw/build/female
node pipeline/pack.mjs female skin
node pipeline/pack.mjs female fat
python pipeline/manifest.py female
node pipeline/check.mjs
```

The refit matches skin vertices by rest position and preserves the previous fat mesh topology. It keeps both morph endpoints below 590 mm, blends over the upper neck to 630 mm and uses the new fit above that. The ponytail can extend below this band and follows the head independently.

## Adult female head proportions

After assembly, `headshape.py` applies one continuous deformation to the woman's original scan surface, skeleton, teeth, eyes, brain, muscles, organs, vessels, nerves, lymphatics and joints. It works in millimetres in the atlas frame, with Y pointing up. Lateral and depth changes blend in between 590 and 672 mm. Vertical shortening starts above the 630.35 mm neck plane. The taper is strongest toward the front of the mandible. Its posterior angles were already close to the design range. The temples and the front and back corners of the vault narrow gradually above the arches. The fitted hm08 surface follows these new landmarks. The cheek and crown smoothing runs across connected triangles before the skin is divided into named regions.

| Measurement in mm | Original bone | Fitted bone | Previous skin | Fitted skin |
| --- | ---: | ---: | ---: | ---: |
| Bizygomatic width | 136.27 | 128.86 | 149.99 | 141.33 |
| Bigonial width | 91.15 | 90.17 | 118.18 | 112.99 |
| Nasion to chin, vertical | 129.70 | 123.62 | 124.65 | 119.75 |
| Jaw width / cheek width | 0.669 | 0.700 | 0.788 | 0.800 |

These estimates describe this model at its resting 30% setting. The design references were roughly 125–132 mm between arches, 90–97 mm between jaw angles, a ratio of 0.72–0.75 and 110–120 mm for surface height. Population, landmarks and measurement method affect those values. The bony ratio remains slightly low. Soft tissue around the masseters and parotids adds width, so skin spans differ from skeletal spans. The fit retains room for the facial nerve and avoids enlarging the jaw just to change the ratio.

Run `python pipeline/measure_head.py` on the fitted build, or supply the path to a saved female build. The script uses the lateral extremes of the arches, a 5 mm tangent band at each lower posterior mandibular angle, the superior medial nasal sutures and the lowest central mandibular point. It projects laterally to the skin at the same landmarks and uses the local nasal bridge minimum and lower mental skin for surface height.

Assembly saves the unadjusted bone and nerve vertices as `bones-growth.v` and `nerves-growth.v` for the childhood models. The adult fat calculation uses fitted vertices. Rebuild the adult endpoint after a head change with `python pipeline/morph.py 15y-f`, `node pipeline/pack.mjs 15y-f outline` and `python pipeline/manifest.py 15y-f`. The 15-year-old rest outline stays featureless. For an existing set of unadjusted path files, run `python pipeline/headshape.py routes raw/backup-pre-face5/public/data/female` once from the saved source. This moves the flow and nerve coordinates and head and neck pivots, preserving the graph. Do not transform paths regenerated from already fitted anatomy.

## Facial fit and hair

Both heads start with the full young-adult blend for their sex. Average body proportions are neutral in hm08. For the woman, the additional targets above shape the jaw, cheeks, brow, eyelids, nose and lips before fitting. The spline follows the cranium and limits outward movement across the cheeks. The clearance pass can move the jaw out to accommodate deeper structures. It also checks the facial nerve where it runs just under the skin. The build fails if any sampled muscle, bone (including teeth) or eye point is more than 1 mm outside.

The woman's lids follow the measured surfaces of the existing eyes. The fit lowers the upper margin slightly and shapes a shallow brow arch. Her manifest gives the irises a brown tint and softens the white of the sclera. After the first clearance pass, local Laplacian smoothing evens the cheek surface. The fit estimates the closed lip line from the mouth boundary and gently raises both corners before the second clearance check.

The woman’s jaw adjustment fades across 38 mm. The fit smooths the underside of the jaw and upper neck together, using triangle area to balance the different mesh densities. Both sides of the seam move together in the original cut plane. A second clearance check corrects local contacts. At the two body-fat endpoints, the build smooths displacements across the join and limits inward motion near the facial nerve.

The build projects a repeatable sample of the opaque strands onto the scalp. A 3.5 mm neighbourhood determines how much hair colour to apply at the roots. This coverage travels with the skin and cards in the GLB attribute `_ROOT`. Subdivision and projection keep short04 close to the scalp. The woman's subdivided hairline follows two shallow arches with a central dip and rounded temples. The front strands follow the forehead surface normals while the long end of the ponytail remains free.

The woman's diffuse map uses soft masks on the face UV island to reduce baked-in shadows around the eyes and mouth. The lip mask uses the red channel relative to green so that the adjustment preserves the lip border. The cheek tint fades out before the jaw.

High quality normalises diffuse colour against representative cheek and forehead samples in linear RGB. The texture fades to the body colour at the neck. Hair, brows and lashes blend over the opaque skin, using the existing part IDs for picking. Simple quality and the depth passes during layer transitions retain the alpha cutout.

