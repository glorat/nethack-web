#!/bin/bash
# Usage: tools/monster-notes/build.sh
# Writes src/port/monsters.json from the core in nethack/: what its monster table says about each monster, and what
# eating each one's corpse can give. Run pnpm run build:wasm first, which generates nethack/include/nhlua.h.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
NH=$(cd "$HERE/../../nethack" && pwd)
OUT_FILE="$HERE/../../src/port/monsters.json"
TMP=$(mktemp -d)
trap 'rm -r "$TMP"' EXIT
clang -w -I"$NH/include" -o "$TMP/dump" "$HERE/dump.c" "$NH/src/monst.c" "$NH/src/drawing.c"
"$TMP/dump" > "$TMP/dump.json"
node "$HERE/names.mjs" "$NH/include" "$TMP/dump.json" "$OUT_FILE"
echo "wrote src/port/monsters.json from the core at $(git -C "$NH" rev-parse --short HEAD)"
