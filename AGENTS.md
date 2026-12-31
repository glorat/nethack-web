# AGENTS.md

What a coding agent needs to work in this repo. `CLAUDE.md` imports it; commit and licence rules are in `CONTRIBUTING.md`.

## Commands

`pnpm run typecheck` type-checks (CI runs it inside `pnpm run build`). `pnpm run lint` runs ESLint, with only rules that catch bugs (CI runs it). To run one test:

```sh
pnpm exec vitest run tests/headless/game.test.ts -t "<test name>"
pnpm exec playwright test play.spec -g "<test name>"
```

## Rules of the code

- `src/port/` holds no DOM code, so put logic there and test it there.
- Offline play must not depend on any outside service, and should make no network calls. Online code may only reach the network once the player is using online play.
- Code for one mode goes in `src/online/` or `src/offline/`. Neither imports the other, and common code imports neither, except the files that choose a mode; `tests/unit/mode-boundaries.test.ts` checks this.
- Anything from outside the core that can change a game must go through `Authority` (`src/worker/authority.ts`, with each mode's in `src/online/` and `src/offline/`), or replays diverge.
- Read `docs/recording.md` before changing `recorder.ts`, `replayer.ts`, `replay-runner.ts`, `shadow.ts` or `resume.ts`. A change to what gets recorded also affects how unfinished games come back.
- The service worker only registers in a production build, so offline and update behaviour can't be checked on the dev server.
- `docs/cocoa-parity.md` lists the Cocoa features still to port; tick items off in the commit that lands them.
- Read `docs/design-system.md` before changing colours, fonts or the landing pages' look.

## Repos and commits

- Each `cores/<ruleset>/` is a submodule on the `glorat/NetHack` fork, branch `web-<ruleset>`. Commit and push core changes there first, then commit the submodule pointer here, so the pointer never names a commit GitHub lacks.
- Keep each fork commit small and self-contained, so it could be offered upstream on its own.
- Here, a commit that moves a core's pointer ("Update the core to …") contains nothing else but `.gitmodules`; the front end's changes go in their own commit after it. `.githooks/pre-commit` refuses a mix; `pnpm install` turns it on. On the pull request's branch, commit the pointer before running land, which then commits the rest.
- Core changes go straight to the fork's `web-<ruleset>` branch and are pushed; changes here go on a branch for a pull request.
- Commit messages follow `CONTRIBUTING.md` in both repos: subject only, no body. Check `git log` before writing one; don't invent a style.
- Before changing a core file or adding software that ships to players, follow the Licences section of `CONTRIBUTING.md`.

## Building

- pnpm only (version pinned in `package.json`); never npm or npx.
- After any change under `cores/<ruleset>/`, run `pnpm run build:wasm <ruleset>`. Otherwise the front end and tests keep running the old `public/cores/<ruleset>/nethack.wasm`, which is gitignored and goes stale silently.
- `build:wasm` needs Emscripten exactly 6.0.13, from `PATH` or `../emsdk`.

## The core and the shim window port

- The core talks to JS through `win/shim/winshim.c`: each window call reaches `Game.callback` in `src/worker/game.ts`, which returns a Promise only if the core must wait: ASYNCIFY then unwinds the whole stack, far too slow for the hundreds of thousands of calls a long replay makes.
- A callback that throws or rejects hangs the core for good; `callback()` catches and answers with `fallback()`. Keep it that way.
- Every build of a ruleset's core plays every recording of that ruleset the same, as builds aren't pinned and the server validates stored games on its own core. The golden games in `tests/headless/golden/<ruleset>/` replay on every test run to show it.
- In the shim's argument formats, `i` passes an int's value and `p` a raw pointer; a value read from the wrong one looks plausible and is wrong.
- Before inventing UI behaviour, check what tty does in the core and what [nethack-cocoa](https://github.com/glorat/nethack-cocoa) does (if checked out, it's at `../nethack-cocoa`); this front end follows Cocoa.

## Tests

- `pnpm test`: unit tests and headless scenarios on the real core in Node (about 6s). `pnpm run test:e2e`: Playwright (about 30s). Pass both to land as its `tests`, with any suite below that the change calls for; CI runs both too.
- `pnpm run test:e2e:update`: how a new version of the service worker takes over. Not part of `test:e2e` or CI, so run it after changing the service worker or the update flow.
- Online games: dev builds use the emulators from `../nethack-server`, and production builds the real project.
- `pnpm run test:e2e:upload`: online games and sign-in, through the Auth emulator (its stand-in for Google's sign-in page, and the emails it holds instead of sending), against the emulators from `../nethack-server` (about 2 minutes). Not part of `test:e2e` or CI, so run it after changing `src/online/` or what gets recorded.
- Prefer a headless scenario (`tests/headless`, via `Session` in `harness.ts`) to an e2e test unless the behaviour lives in the UI.
- Scenarios are deterministic: `seed` sets `NETHACK_SEED`, `date` fakes `Date`, `wizard: true` allows debug-mode commands, and `failPost` makes a window callback throw once.
- Playwright games on the dev server are deterministic too: `playwright.config.ts` sets `nethack.fixedInputs`, which fixes the seeds, clock, time zone and game id (`src/offline/authority.ts`). The tests choose their character, as the picker's default is random.
- When fixing a bug, check its test fails without the fix.

## Pull requests

- Land every change with the `land` skill (`.claude/skills/land/SKILL.md`; without skills, read it and follow it). It reviews the change, answers each finding and opens the pull request.
- Then the pull request gets an independent review of what land doesn't check: start a fresh agent with only `docs/pr-review.md` and the pull request's number, not your own view of the change. Answer its findings as land's Step 8 does, push the fixes, watch CI as land's Step 11 does, and add the fixes and gaps to the pull request's description. For a finding still held after that, ask the person you're working for (in Claude Code, with the AskUserQuestion tool), giving the options, the pros and cons of each, and your recommendation.
