#!/usr/bin/env bash
# Rebuild both bodies from raw/cache. PY can point at a Python with numpy, scipy and pillow.
set -e; cd "$(dirname "$0")/.."; PY=${PY:-python}
pack() { local pids=() l; for l in skin bones joints lymph organs muscles vessels nerves; do node pipeline/pack.mjs "$1" $l 2>&1 | grep -E 'MB|Error' & pids+=($!); done; for l in "${pids[@]}"; do wait "$l"; done; }
"$PY" pipeline/assemble.py male; DUMP=1 pack male
"$PY" -u pipeline/assemble.py female | tail -2; pack female
"$PY" pipeline/manifest.py male female; "$PY" pipeline/content_in.py; node pipeline/check.mjs
