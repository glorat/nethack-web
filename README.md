# nethack-web

NetHack 5.0 in the browser, playable offline. The game core is upstream
NetHack compiled to WebAssembly with Emscripten; the UI follows the layout of
the [NetHack Cocoa](https://github.com/glorat/nethack-cocoa) front end.

## Licence

NetHack and this web port are under the NetHack General Public License ([LICENSE](LICENSE)). The site also includes the software listed in its `third-party-licenses.txt`.

## Layout

- `nethack/`: upstream NetHack (git submodule) on the `web` branch, with the WebAssembly build fixes and the `nhweb_*` helpers in `sys/libnh/libnhmain.c`.
- `src/worker/`: runs the core in a Web Worker, and implements the shim window port (`win/shim/winshim.c`) on top of it. Recordings and replays are in `docs/recording.md`.
- `src/protocol.ts`: the messages between the worker and the page.
- `src/port/`: the page's game state, without DOM code.
- `src/online/`, `src/offline/`: what belongs to one mode only; everything else is shared by both. Each mode has its own pages, `/online/` and `/offline/`, and its game at `play/` and replays at `watch/` under them (`src/port/modes.ts`).
- `index.html`, `src/main.ts`: the app, in Vue, with its routes; `src/port/site-pages.ts` lists the pages.
- `src/ui/`: the map, stats, equipment, messages, inventory, dialogs and pages.
- `src/sw/sw.js`: the service worker.
- `functions/`: Cloudflare Pages Functions, run only on the paths in `public/_routes.json`, with shared code in `edge/`. They pass the server's public data and Firebase Auth's sign-in pages through, and render a finished online game's share page.
- `terms/`, `privacy/`: the legal pages, plain HTML.

## Building

Requires the [Emscripten SDK](https://emscripten.org/docs/getting_started/downloads.html)
at the version pinned in `scripts/build-wasm.sh`, either on `PATH` or checked
out next to this repository as `../emsdk`, and [ffmpeg](https://ffmpeg.org/) for
NetHack Modern's sounds.

```sh
git submodule update --init
pnpm install
pnpm run build:wasm      # nethack/ -> public/nethack.{js,wasm}
pnpm run build:sounds    # NetHack Modern's sounds -> public/sounds/modern/
pnpm run dev             # http://localhost:5173
pnpm run build           # dist/, a static site that works offline
```

To run the Pages Functions against the server's emulators:

```sh
pnpm --allow-build=esbuild --allow-build=workerd dlx wrangler@4.155.0 pages dev dist --binding PUBLIC_DATA=http://127.0.0.1:5299/demo-nethack/europe-west1/publicData
```

## Testing

```sh
pnpm run lint            # ESLint; CI runs it too
pnpm test                # unit tests, plus scenarios played on the real core in Node; CI runs it too
pnpm run test:e2e        # Playwright: play, save/restore, offline; CI runs it too
pnpm run test:e2e:update # Playwright, on demand: a new version taking over
```

## Documentation

Each document opens with who it's for and what it holds, and holds only that. `README.md`, `CONTRIBUTING.md` and `CLAUDE.md` keep their usual purposes: the front page, the rules for contributors, and the instructions for coding agents.
