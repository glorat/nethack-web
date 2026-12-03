#!/bin/bash
# Builds the AppImage: pnpm run app [tauri build options]. Which libraries it carries is only known once it's bundled, so
# a first build finds them, and a second builds their licences into the app's notices, checking it carries the same ones.
set -euo pipefail
list=src-tauri/bundled-libraries.txt
appimage=src-tauri/target/release/bundle/appimage
pnpm exec tauri build --bundles appimage "$@"
scripts/bundled-libraries.sh "$appimage"/*.AppDir > "$list"
NETHACK_BUNDLED_LIBRARIES="$list" pnpm exec tauri build --bundles appimage "$@"
scripts/bundled-libraries.sh "$appimage"/*.AppDir | cmp -s - "$list" || { echo "the second build carries other libraries than the first" >&2; exit 1; }
