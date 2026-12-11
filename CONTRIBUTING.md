# Contributing

## Commit messages

The same convention applies here and in the `nethack` submodule.

- **Subject only:** one imperative sentence that says what changed in behaviour, not how, with no body. Start with a capital, no full stop, aim for 72 characters or fewer.
  - "Draw the floor under monsters on lit room squares", not "Update backgroundTile in game.ts".
  - Join several user-facing changes in one sentence with commas: "Fix two crashes, survive errors in the window code, and offer to recover a crashed game".
- **No prefixes:** no `feat:`/`fix:`, scopes or emoji.
- **Releases:** `Release <version>`, as its own commit.
- **Submodule updates:** say what the core change brings in ("Update the core to draw background tiles from glyph numbers"), not "Bump nethack submodule".

In the `nethack` fork, keep each commit small and self-contained, so it could be offered upstream on its own.

## Tests

A test is worth keeping only if it can catch a bug. When adding or reviewing one, answer two questions:

- **What plausible change would make it fail, and would that be a bug?** A test that only an intended change breaks, and that is then updated to match, detects change, not bugs.
- **Where do its expected values come from?** They should come from outside the code under test: the core's source, a spec, the wiki, or a calculation by hand. Values copied from the code's own output, such as a snapshot of what it does now, record its mistakes along with the rest.

Drop a test that can't answer both. A check that only needs doing once, such as comparing a port with the original, isn't kept as a test. Where a type or a schema can make a mistake impossible, prefer that to a test.

## What's new

A change that players of online games would notice gets a line in `src/online/whats-new.yaml`, in the same pull request, under that day's date. Write it the way you'd tell another player about it, following the Voice section of `docs/design-system.md`. Leave out fixes no one noticed, and anything only developers see.

## Licences

Both repositories are under the NetHack General Public License, which requires the following.

- **Changing a core file:** the first time a file in `nethack/` differs from `NetHack-5.0.0_Released`, add this line below its copyright header, as a comment in that file's syntax, with that day's date. Put it in its own fork commit, so the other commits can still be offered upstream.
  - `Modified for nethack-web by Kevin Tam from <YYYY-MM-DD>; the history of the "web" branch of glorat/NetHack gives each change and its date.`
- **Adding a core file:** give it a copyright and licence header like the core's other files.
- **Shipping other software:** npm packages the site bundles are listed in its `third-party-licenses.txt` by the build, which stops if one's licence isn't on its list of allowed ones; allow a new licence only if it asks for no more than a notice. Anything else that ships to players, such as a library compiled into the core or a font in `public/`, needs its notice added by hand to `licenses/not-from-npm.txt`. Tools used only for development don't count.
