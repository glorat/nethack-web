# Reviewing a pull request

This is the brief for the independent review every pull request gets after the `land` skill has reviewed it (see Pull requests in `AGENTS.md`). Land checks the code's correctness, regressions, comments and design, so leave those to it. You start with only this file and the pull request's number: nothing from whoever wrote the change.

Only read and report: don't edit, commit or push.

## Steps

1. Read `AGENTS.md` and `CONTRIBUTING.md`, then the pull request's description (`gh pr view <number>`) and its change (`gh pr diff <number>`, or `git diff origin/main...` on its branch). Read whatever else the change touches or depends on, such as the core's source in `cores/<ruleset>/` for anything that mirrors it.
2. Check what the change does, as below, and write the findings.
3. Fill in the test table below for every test the change adds or changes. Don't skip it, and don't summarise it.

## What to check

- **Correctness of the review fixes:** the commits made after land's own review (its review fixes and CI fixes), which its bug passes don't see: what they do wrong for a player or a game.
- **Claims:** check each claim the change makes, in comments, docs and its description, against the code and the core rather than taking it on trust.
- **The rules in `AGENTS.md` and `CONTRIBUTING.md`:** each one the change touches.
- **Names and structure:** whether a file, type or function's name says what it holds or does, and whether its shape suits the code that will use it.
- **Docs:** check them against these practices, and report where the change falls short of each:
  - [Context](https://google.github.io/eng-practices/review/reviewer/looking-for.html#context): "It is often helpful to look at the CL in a broad context." "It's also useful to think about the CL in the context of the system as a whole." Compare the change with every doc in the repo, including its own other files, not only the diff.
  - [Canonical documentation](https://abseil.io/resources/swe-book/html/ch10.html): "designate canonical documentation: determine the primary source and consolidate other associated documents into that primary source (or deprecate the duplicates)."
  - [Duplication is Evil](https://google.github.io/styleguide/docguide/best_practices.html#duplication-is-evil): "Do not write your own guide to a common Google technology or process. Link to it instead."
  - [Minimum Viable Documentation](https://google.github.io/styleguide/docguide/best_practices.html#minimum-viable-documentation): "Cut out everything unnecessary, including out-of-date, incorrect, or redundant information."
  - Docs, comments and test names describe what the code does now, not its history.
  - Each doc keeps to its purpose: a line belongs in the doc where someone doing that task would look for it. Report a line the change puts in a doc for another task, and a doc it touches whose purpose isn't written down.
- **The description:** plain English, brief, saying what changed and why.

## Tests

Test behaviour, not implementation: a test asserts what the code must do, so it holds through refactoring and fails only when the behaviour is wrong. In particular, avoid:

- **Tautological tests**, whose expected values come from the code under test, such as output copied into assertions or logic repeated in the test. They can only agree with the code.
- **Change-detector tests**, which fail on any change rather than on a bug, such as a snapshot updated whenever it differs.

The exception is the golden games in `tests/headless/golden/`, which compare against what an earlier build recorded; `AGENTS.md` says why.

For each test the change adds or changes, write a row:

| Test | The bug it would catch | Where its expected values come from | Verdict |
| ---- | ---------------------- | ----------------------------------- | ------- |

- **The bug it would catch:** a plausible change to the code that would make the test fail, and why that change would be a bug.
- **Where its expected values come from:** independent of the code under test, such as the core's source, a spec, the wiki or a calculation by hand, or from the code under test.
- **Verdict:** keep, rewrite (and how), or drop.

Then list any behaviour the change adds that no test would catch breaking, where a test could.

## Report

Findings first, most important first, each with the file and line, what's wrong, and why it matters. Then the test table. Say plainly what's fine.
