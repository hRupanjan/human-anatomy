#!/usr/bin/env bash
# Rebuild both bodies from raw/cache. PY can point at a Python with the dependencies listed in docs/HEADS.md.
set -eo pipefail; cd "$(dirname "$0")/.."; PY=${PY:-python}
pack() { local pids=() l; for l in skin bones joints lymph organs muscles vessels nerves; do node pipeline/pack.mjs "$1" $l 2>&1 | grep -E 'MB|Error' & pids+=($!); done; for l in "${pids[@]}"; do wait "$l"; done; }
"$PY" pipeline/assemble.py male; BASE_SKIN=1 DUMP=1 pack male
"$PY" -u pipeline/assemble.py female | tail -2; BASE_SKIN=1 pack female
# Both fitted heads use the original region geometry; finish the female
# warp before replacing the male skin. rig.adult reads the public manifest.
"$PY" pipeline/manifest.py male female
"$PY" pipeline/head.py
"$PY" pipeline/fat.py
for sex in male female; do
  node pipeline/pack.mjs "$sex" skin
  node pipeline/pack.mjs "$sex" fat
done
"$PY" pipeline/manifest.py male female
"$PY" pipeline/growing.py 15y-m 15y-f
"$PY" pipeline/morph.py 15y-m 15y-f
PY="$PY" bash pipeline/pack_stages.sh 15y-m 15y-f
"$PY" pipeline/content_in.py; node pipeline/check.mjs
