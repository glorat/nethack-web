# nethack-web

NetHack 5.0 in the browser, playable offline. The game core is upstream
NetHack compiled to WebAssembly with Emscripten; the UI follows the layout of
the [NetHack Cocoa](https://github.com/glorat/nethack-cocoa) front end.

## Licence

NetHack and this web port are under the NetHack General Public License ([LICENSE](LICENSE)). The site also includes the software listed in its `third-party-licenses.txt`.

## Layout

- `cores/<ruleset>/`: upstream NetHack, one git submodule for each ruleset (`src/port/rulesets.ts` lists them). Its fork branch `web-<ruleset>` has the fixes for the WebAssembly build and the `nhweb_*` helpers in `sys/libnh/libnhmain.c`.
- `src/worker/`: runs the game in a Web Worker, with the window port in `win/shim/winshim.c`.
- `src/protocol.ts`: the messages between the worker and the page.
- `src/port/`: the page's game state, with no DOM code.
- `src/port/xlog.ts`, `src/port/tombstone.ts`, `src/online/game-id.ts`: nethack-server builds these into its own code, so they must not import anything.
- `src/online/`, `src/offline/`: code for one mode only. Everything else is shared.
- Each mode has its own pages, under `/online/` and `/offline/`. Nothing under `/offline/` may reach the network.
- `index.html`, `src/main.ts`: the app, in Vue. Its pages are listed in `src/port/site-pages.ts`.
- `src/ui/`: the map, status, equipment, messages, inventory and dialogs.
- `src/sw/sw.js`: the service worker. The build adds its precache list, and the cores' files, which it names for a hash of them and leaves out of the precache.
- `terms/`, `privacy/`: the legal pages, in plain HTML.
- `functions/`: Cloudflare Pages Functions. `/v1/` passes the server's public data through, `/g/<id>` is a finished game's share page, and `/__/` serves Firebase's sign-in pages. They run only on the paths listed in `public/_routes.json`.

## Building

Requires the [Emscripten SDK](https://emscripten.org/docs/getting_started/downloads.html)
at the version pinned in `scripts/build-wasm.sh`, either on `PATH` or checked
out next to this repository as `../emsdk`, and [ffmpeg](https://ffmpeg.org/) for
NetHack Modern's sounds.

```sh
git submodule update --init
pnpm install
pnpm run build:wasm      # cores/<ruleset>/ -> public/cores/<ruleset>/, every core or those named
pnpm run build:sounds    # NetHack Modern's sounds -> public/sounds/modern/
pnpm run dev             # http://localhost:5173
pnpm run build           # dist/, a static site that works offline
# the Pages Functions over dist/, against the server's emulators
pnpm --allow-build=esbuild --allow-build=workerd dlx wrangler@4.155.0 pages dev dist --binding PUBLIC_DATA=http://127.0.0.1:5299/demo-nethack/europe-west1/publicData
```

## Testing

```sh
pnpm run lint            # ESLint; CI runs it too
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

Saved games live in the browser's IndexedDB, under the character's name, in a database for each ruleset: `/save` for `nethack-5.0.0`, `/save@<ruleset>` for any other (`src/worker/save-dir.ts`). A new offline game under a name whose game one of them holds carries that game on, on its ruleset.
