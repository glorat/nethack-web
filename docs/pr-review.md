# Reviewing a pull request

Every pull request gets an independent review before it's ready to merge, and again after any change pushed in answer to one. The reviewer starts from a clean context with this file as its brief, the pull request's number, and nothing from whoever wrote the change: not their reasoning, not what they think might be wrong.

The reviewer only reads and reports. It doesn't edit, commit or push.

## Steps

1. Read `CLAUDE.md` and `CONTRIBUTING.md`, then the pull request's description (`gh pr view <number>`) and its change (`gh pr diff <number>`, or `git diff origin/main...` on its branch). Read whatever else the change touches or depends on, such as the core's source in `nethack/` for anything that mirrors it.
2. Check what the change does, as below, and write the findings.
3. Fill in the test table below for every test the change adds or changes. Don't skip it, and don't summarise it.

## What to check

- **Correctness:** what the change does wrong, or could do wrong, for a player or a game. Check each claim it makes, in code, comments and its description, against the code and the core rather than taking it on trust.
- **The rules in `CLAUDE.md`:** each one the change touches, such as no DOM code in `src/port/`, the mode boundaries, or anything that can change a game going through `Authority`.
- **Names and structure:** whether a file, type or function's name says what it holds or does, and whether its shape suits the code that will use it.
- **Docs:** each fact said once, where someone doing that task would look; nothing stale left behind.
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
