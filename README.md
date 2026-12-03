# nethack-web

NetHack 5.0 in the browser, playable offline. The game core is upstream
NetHack compiled to WebAssembly with Emscripten; the UI follows the layout of
the [NetHack Cocoa](https://github.com/glorat/nethack-cocoa) front end.

## Licence

NetHack and this web port are under the NetHack General Public License ([LICENSE](LICENSE)). The site also includes the software listed in its `third-party-licenses.txt`.

## Layout

- `nethack/`: upstream NetHack (git submodule) on the `web` branch, which
  carries the WebAssembly build fixes and the `nhweb_*` helpers in
  `sys/libnh/libnhmain.c`.
- `src/worker/`: runs the core in a Web Worker and implements the shim
  window port (`win/shim/winshim.c`) on top of it.
- `src/protocol.ts`: the messages between the worker and the UI.
- `src/port/`: UI-side game state, without DOM code.
- `src/port/xlog.ts`, `src/port/tombstone.ts`, `src/online/game-id.ts`: what the core's xlogfile entries say spelt out, its tombstone, and share links' game IDs. nethack-server builds these into its functions from its `vendor/nethack-web/` submodule, so each imports nothing, and a change reaches the server when it moves that submodule.
- `src/online/`, `src/offline/`: what belongs to one mode only, from the worker's
  side to the page's. Everything else is shared by both.
- Each mode has its own pages, `/online/` and `/offline/`, with its game at `play/` and replays at `watch/` under it. The address is the mode, and nothing under `/offline/` reaches the network. `src/port/modes.ts` builds and reads these addresses.
- `index.html`, `src/main.ts`: the app, in Vue, which the host answers every address with that isn't a file or a Pages Function. The build also writes a copy of it for each of a mode's pages, with that page's own title, description and address in its head, for link previews, which run no script; the pages and what each says are in `src/port/site-pages.ts`, which the app's titles come from too. Its router (`vue-router`, with `src/ui/SitePage.vue`) shows the page for the address: `/` opens the mode last visited, or online the first time; each mode's home (`src/ui/landing/Home.vue`) loads none of the game; `play/` and `watch/` are the game, and watching a finished one (`src/ui/GamePage.vue`); online's `scores/` is the high scores, all time, this month or today (`src/online/ui/HighScores.vue`), `firsts/` who first earned each achievement (`src/online/ui/Firsts.vue`), and `players/<handle>/` a player's profile (`src/online/ui/Profile.vue`), all in the same frame as the home (`src/ui/ModePages.vue`); anything else says there's nothing there. A link moves within the page only to its own mode's pages other than the game's; crossing modes, or entering or leaving a game, loads a new document (`routedLinks` in `src/port/modes.ts`).
- `terms/index.html`, `privacy/index.html`: the legal pages, plain HTML.
- `src/ui/`: map, stats, equipment, messages, inventory, and dialogs.
- `src/sw/sw.js`: service worker; the build adds the precache list. Tile sets other than the default and the ASCII map's fallback font aren't in it: the worker keeps each once it's first used (`ON_USE` in `vite.config.ts`).
- `functions/`: Cloudflare Pages Functions, which run only on the paths in `public/_routes.json`. `/__/` passes Firebase Auth's sign-in pages through. `/v1/` passes the server's public data through, only for the addresses it serves and without query strings, and `/g/<id>` is a finished online game's share page, rendered from that data by `src/online/share.ts` with the preview tags chat apps read. Both cache with the Cache API (`edge/public-data.js`). The server's address is `PUBLIC_DATA`, or production's: `pnpm --allow-build=esbuild --allow-build=workerd dlx wrangler@4.155.0 pages dev dist --binding PUBLIC_DATA=http://127.0.0.1:5299/demo-nethack/europe-west1/publicData` runs them against the emulators.

## Building

Requires the [Emscripten SDK](https://emscripten.org/docs/getting_started/downloads.html)
at the version pinned in `scripts/build-wasm.sh`, either on `PATH` or checked
out next to this repository as `../emsdk`.

```sh
git submodule update --init
pnpm install
pnpm run build:wasm      # nethack/ -> public/nethack.{js,wasm}
pnpm run dev             # http://localhost:5173
pnpm run build           # dist/, a static site that works offline
```

### The Linux app

The downloadable app is the offline pages in a [Tauri](https://tauri.app/) window (`src-tauri/`), shipped as an AppImage. `pnpm run build:app` builds the site with online play left out and no service worker (`__OFFLINE_APP__`), into `dist-app/`; `pnpm run app` builds that and bundles the AppImage. They run on Linux, with Rust, the WebKitGTK 4.1 and GTK development packages, and `cargo install cargo-about --locked --features cli`. CI does this on Ubuntu 22.04 for every pull request and plays the result with `tests/app/smoke.ts` (`.github/workflows/linux-app.yml`); a `v*` tag attaches the AppImages for x86_64 and arm64 to that release.

## Testing

```sh
pnpm test                # unit tests, plus scenarios played on the real core in Node
pnpm run test:e2e        # Playwright: play, save/restore, offline
pnpm run test:e2e:update # Playwright, on demand: a new version taking over
```

Scenario tests in `tests/headless` drive the core through `Session` in `tests/headless/harness.ts`. Each step resolves once the core is waiting again, with what it asks for in `session.prompt` and the map, messages, status and inventory in `session.state`.

```ts
const g = await (await Session.start({ wizard: true })).skipText();
await g.send("\x17");            // ^W: wish
await g.getlin("long sword");
expect(g.state.inventory.some((i) => /long sword/.test(i.text))).toBe(true);
```

Games are repeatable: the seed (`NETHACK_SEED`) and the date are fixed, so the same keys give the same dungeon, monsters and luck. Debug mode (`wizard: true`) sets up situations directly: `^W` to wish, `^F` to map the level, `session.teleport(x, y)` to move the hero.

Saved games live in the browser's IndexedDB, under the character's name.
