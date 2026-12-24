#!/usr/bin/env bash
# Pack the given stages (all their layers), a few at a time. pack_stages.sh 5y-m 5y-f ...
set -e; cd "$(dirname "$0")/.."; PY=${PY:-python}
printf '%s\n' "$@" | xargs -P 5 -I{} node pipeline/pack.mjs {}
"$PY" pipeline/manifest.py "$@"
