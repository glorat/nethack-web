#!/bin/bash
# Build each core in cores/<ruleset>/ to WebAssembly, into public/cores/<ruleset>/: every core, or the rulesets named.
# Needs the Emscripten SDK: emcc on PATH, or EMSDK pointing at an emsdk checkout.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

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

JOBS="$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 4)"
# the sounds are the front end's, one set for every core, so they come from the newest
NEWEST="$(cd "$ROOT" && node -e 'import("./src/port/rulesets.ts").then((m) => console.log(m.NEWEST_RULESET))')"

build() {
    local ruleset="$1"
    local NH="$ROOT/cores/$ruleset"
    local OUT="$ROOT/public/cores/$ruleset"
    [ -f "$NH/sys/unix/setup.sh" ] || { echo "no core checked out in cores/$ruleset (git submodule update --init)" >&2; exit 1; }

    # what differs from one core to the next
    local hints lua_submodule
    case "$ruleset" in
        nethack-5.0.0) hints=500 lua_submodule=1 ;;
        # 5.0.1 bundles Lua's sources in nhlua/lua/src
        nethack-5.0.1) hints=501 lua_submodule= ;;
        *) echo "build-wasm.sh doesn't know how to build $ruleset" >&2; exit 1 ;;
    esac
    case "$(uname -s)" in
        Darwin) hints="hints/macOS.$hints" ;;
        *) hints="hints/linux.$hints" ;;
    esac

    cd "$NH"
    # setup.sh copies the hints into the Makefiles, so rerun it to pick up hint edits
    (cd sys/unix && sh setup.sh "$hints" >/dev/null)
    if [ -n "$lua_submodule" ]; then
        # Lua from the core's pinned submodule, which git checks by hash, rather than a download, put where the core's
        # build reads the release tarball's sources
        local want have
        want="$(sed -n 's/^LUA_VERSION = //p' sys/unix/Makefile.top)"
        git submodule update --init submodules/lua >/dev/null
        have="$(awk -F'"' '/^#define LUA_VERSION_(MAJOR|MINOR|RELEASE)[ \t]/ { printf "%s%s", sep, $2; sep = "." }' submodules/lua/lua.h)"
        [ "$have" = "$want" ] || { echo "cores/$ruleset/submodules/lua is Lua $have, but the core's build wants $want" >&2; exit 1; }
        if [ "$(readlink "lib/lua-$want/src" || true)" != ../../submodules/lua ]; then
            rm -rf "lib/lua-$want"
            mkdir -p "lib/lua-$want"
            ln -s ../../submodules/lua "lib/lua-$want/src"
        fi
    fi
    # several targets each build makedefs if it's missing, and overwrite it and hacklib.a under each other
    make CROSS_TO_WASM=1 makedefs
    make -j"$JOBS" CROSS_TO_WASM=1 all

    mkdir -p "$OUT"
    cp targets/wasm/nethack.js targets/wasm/nethack.wasm "$OUT/"

    # the classic tiles, drawn from the core's own tile text by a host tool, in the order tileidx indexes
    make -C util CROSS_TO_WASM=1 tile2bmp >/dev/null
    (cd util && ./tile2bmp "$OUT/tiles16.bmp" >/dev/null)

    if [ "$ruleset" = "$NEWEST" ]; then
        # NetHack's own sounds, which the core keeps uuencoded, with their credits
        node "$ROOT/scripts/uudecode.mjs" "$ROOT/public/sounds/nethack" sound/wav/*.uu
        cp sound/wav/attributions.txt "$ROOT/public/sounds/nethack/"
    fi

    ls -lh "$OUT"
}

if [ $# -eq 0 ]; then
    set -- $(cd "$ROOT/cores" && ls -d */ | tr -d /)
fi
for ruleset in "$@"; do
    build "$ruleset"
done
