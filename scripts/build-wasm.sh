#!/bin/bash
# Build the NetHack core in nethack/ to WebAssembly and copy it to public/.
# Needs the Emscripten SDK: emcc on PATH, or EMSDK pointing at an emsdk checkout.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NH="$ROOT/nethack"

if ! command -v emcc >/dev/null 2>&1; then
    EMSDK="${EMSDK:-$ROOT/../emsdk}"
    if [ -f "$EMSDK/emsdk_env.sh" ]; then
        # shellcheck disable=SC1091
        source "$EMSDK/emsdk_env.sh" >/dev/null 2>&1
    fi
fi
command -v emcc >/dev/null 2>&1 || { echo "emcc not found; install emsdk or set EMSDK" >&2; exit 1; }

# Emscripten defaults change between releases (e.g. setjmp/longjmp), so pin it
EMSCRIPTEN_VERSION=6.0.13
actual="$(emcc -dumpversion)"
if [ "$actual" != "$EMSCRIPTEN_VERSION" ]; then
    echo "need Emscripten $EMSCRIPTEN_VERSION, found $actual (emsdk install $EMSCRIPTEN_VERSION && emsdk activate $EMSCRIPTEN_VERSION)" >&2
    exit 1
fi

case "$(uname -s)" in
    Darwin) HINTS=hints/macOS.500 ;;
    *) HINTS=hints/linux.500 ;;
esac

JOBS="$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 4)"

cd "$NH"
# setup.sh copies the hints into the Makefiles, so rerun it to pick up hint edits
(cd sys/unix && sh setup.sh "$HINTS" >/dev/null)
# Lua from the core's pinned submodule, which git checks by hash, rather than a download, put where the core's build
# reads the release tarball's sources
want="$(sed -n 's/^LUA_VERSION = //p' sys/unix/Makefile.top)"
git submodule update --init submodules/lua >/dev/null
have="$(awk -F'"' '/^#define LUA_VERSION_(MAJOR|MINOR|RELEASE)[ \t]/ { printf "%s%s", sep, $2; sep = "." }' submodules/lua/lua.h)"
[ "$have" = "$want" ] || { echo "submodules/lua is Lua $have, but the core's build wants $want" >&2; exit 1; }
if [ "$(readlink "lib/lua-$want/src" || true)" != ../../submodules/lua ]; then
    rm -rf "lib/lua-$want"
    mkdir -p "lib/lua-$want"
    ln -s ../../submodules/lua "lib/lua-$want/src"
fi
# several targets each build makedefs if it's missing, and overwrite it and hacklib.a under each other
make CROSS_TO_WASM=1 makedefs
make -j"$JOBS" CROSS_TO_WASM=1 all

mkdir -p "$ROOT/public"
cp targets/wasm/nethack.js targets/wasm/nethack.wasm "$ROOT/public/"

# NetHack's own sounds, which the core keeps uuencoded, with their credits
node "$ROOT/scripts/uudecode.mjs" "$ROOT/public/sounds/nethack" sound/wav/*.uu
cp sound/wav/attributions.txt "$ROOT/public/sounds/nethack/"

# the classic tiles, drawn from the core's own tile text by a host tool, in the order tileidx indexes
make -C util CROSS_TO_WASM=1 tile2bmp >/dev/null
(cd util && ./tile2bmp "$ROOT/public/tiles/tiles16.bmp" >/dev/null)

ls -lh "$ROOT/public/nethack.js" "$ROOT/public/nethack.wasm" "$ROOT/public/tiles/tiles16.bmp"
