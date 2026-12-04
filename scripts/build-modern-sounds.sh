#!/bin/bash
# Fetch NetHack Modern's sounds at the commit below and convert them to AAC, which every browser decodes and loops
# without a gap, into public/sounds/modern/ with files.json listing them. Needs ffmpeg.
set -euo pipefail

COMMIT=8cd5a7c31ce355fdfc9fdcf2a5a26b8004e39298
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/.modern-sounds"
OUT="$ROOT/public/sounds/modern"

command -v ffmpeg >/dev/null 2>&1 || { echo "ffmpeg not found; install it (brew install ffmpeg, apt-get install ffmpeg)" >&2; exit 1; }

if [ ! -d "$SRC/.git" ]; then
    git init -q "$SRC"
    git -C "$SRC" remote add origin https://github.com/glorat/NethackModern.git
    git -C "$SRC" sparse-checkout set --no-cone /sound/modern/
fi
if [ "$(git -C "$SRC" rev-parse -q --verify HEAD || true)" != "$COMMIT" ]; then
    git -C "$SRC" fetch -q --depth 1 --filter=blob:none origin "$COMMIT"
    git -C "$SRC" checkout -q --detach "$COMMIT"
fi

mkdir -p "$OUT"
for ogg in "$SRC"/sound/modern/*.ogg; do
    m4a="$OUT/$(basename "${ogg%.ogg}").m4a"
    [ "$m4a" -nt "$ogg" ] && continue
    channels="$(ffprobe -v error -select_streams a:0 -show_entries stream=channels -of csv=p=0 "$ogg")"
    ffmpeg -loglevel error -y -i "$ogg" -c:a aac -b:a "$((48 * channels))k" "$m4a.part.m4a"
    mv "$m4a.part.m4a" "$m4a"
done
cp "$SRC/sound/modern/attributions.txt" "$OUT/"
(cd "$SRC/sound/modern" && ls -- *.ogg) | node -e '
  const names = require("fs").readFileSync(0, "utf8").split("\n").filter(Boolean).map((f) => f.replace(/\.ogg$/, ""));
  require("fs").writeFileSync(process.argv[1], JSON.stringify(names) + "\n");
' "$OUT/files.json"
