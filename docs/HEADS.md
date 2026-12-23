# Adult heads

The build uses MakeHuman Community hm08 from [MakeHuman](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482) and the MakeHuman system assets CC0 pack. The app credits the contributors under About & credits. The atlas retains its CC BY-SA 4.0 licence.

## Inputs and licences

Each listed source declares its release into the public domain under CC0 in its file header. Copyright holders listed by MakeHuman include Data Collection AB, Joel Palmius and Jonas Hauquier. The original target author is Manuel Bastioni.

| Source relative to the MakeHuman checkout or extracted asset pack | Licence declaration |
| --- | --- |
| `makehuman/data/3dobjs/base.obj`, body group | CC0, OBJ header |
| `makehuman/data/targets/macrodetails/{african,asian,caucasian}-{male,female}-young.target` | CC0, all six target headers |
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

