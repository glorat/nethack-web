#!/bin/bash
# Usage: tools/monster-notes/build.sh
# Writes src/port/monsters.json from the core in nethack/: its monster table, in the core's order; and
# src/port/monster-ids.ts, the monsters' ids as a type. Run pnpm run build:wasm first, which generates
# nethack/include/nhlua.h.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
NH=$(cd "$HERE/../../nethack" && pwd)
OUT_FILE="$HERE/../../src/port/monsters.json"
TMP=$(mktemp -d)
trap 'rm -r "$TMP"' EXIT
clang -I"$NH/include" -o "$TMP/dump" "$HERE/dump.c" "$NH/src/monst.c" "$NH/src/drawing.c"
"$TMP/dump" > "$TMP/dump.json"
CORE=$(git -C "$NH" rev-parse --short HEAD)
node "$HERE/names.mjs" "$NH/include" "$TMP/dump.json" "$CORE" "$OUT_FILE" "$HERE/../../src/port/monster-ids.ts"
echo "wrote src/port/monsters.json and monster-ids.ts from the core at $CORE"
