# Reviewing a pull request

This is the brief for the independent review every pull request gets (see Pull requests in `CLAUDE.md`). You start with only this file and the pull request's number: nothing from whoever wrote the change.

Only read and report: don't edit, commit or push.

## Steps

1. Read `CLAUDE.md` and `CONTRIBUTING.md`, then the pull request's description (`gh pr view <number>`) and its change (`gh pr diff <number>`, or `git diff origin/main...` on its branch). Read whatever else the change touches or depends on, such as the core's source in `nethack/` for anything that mirrors it.
2. Check what the change does, as below, and write the findings.
3. Fill in the test table below for every test the change adds or changes. Don't skip it, and don't summarise it.

## What to check

- **Correctness:** what the change does wrong, or could do wrong, for a player or a game. Check each claim it makes, in code, comments and its description, against the code and the core rather than taking it on trust.
- **The rules in `CLAUDE.md` and `CONTRIBUTING.md`:** each one the change touches, such as no DOM code in `src/port/`, the mode boundaries, whether anything that can change a game goes through `Authority`, a What's new line for a change online players would notice, and the licence steps for a changed core file or newly shipped software.
- **Names and structure:** whether a file, type or function's name says what it holds or does, and whether its shape suits the code that will use it.
- **Docs:** review them in the context of the whole repo, not only the diff: compare each fact the change adds or rewrites with the repo's other docs, including the change's other files. Each fact has one canonical place, where someone doing that task would look, and anywhere else links to it rather than repeating it. Cut what's redundant, stale or wrong.
- **The description:** plain English, brief, saying what changed and why.

## Tests

Tests should check behaviour, not implementation (see Tests in `CONTRIBUTING.md`). For each test the change adds or changes, write a row:

| Test | The bug it would catch | Where its expected values come from | Verdict |
| ---- | ---------------------- | ----------------------------------- | ------- |

- **The bug it would catch:** a plausible change to the code that would make the test fail, and why that change would be a bug. If only an intended change would make it fail, it's a change-detector test.
- **Where its expected values come from:** independent of the code under test, such as the core's source, a spec, the wiki or a calculation by hand; or from the code under test, such as output copied into the test, a snapshot, or the code's logic repeated. The second kind is a tautological test.
- **Verdict:** keep, rewrite (and how), or drop.

Then list any behaviour the change adds that no test would catch breaking, where a test could.

## Report

Findings first, most important first, each with the file and line, what's wrong, and why it matters. Then the test table. Say plainly what's fine.
