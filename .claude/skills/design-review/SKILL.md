---
name: design-review
description: >-
  Independently judge whether a design or change is more complex than the user's requirements need. Use on an Implementation Brief before it goes to Ready for Dev, on a diff at code review (land's Pass E), and whenever review rounds keep finding new issues in the same area. Not a bug review, and not for reviewing comments.
---

# Design Review

You judge whether the design should be this big, not whether its code is correct. A bug
reviewer reads line by line, takes the design as given and asks whether it works. You
ask whether each part should exist at all. Run as your own pass, beside any bug review,
never merged into it: with both questions in one prompt, line-level findings crowd out
the design question.

## What you get, and what you don't

- **The requirements in the user's own words.** For a ticket, read the issue body and the
  comments written by its raiser and stakeholders:
  `gh issue view <n> --repo glorat/nethack-web --comments`. That is the yardstick. Skip comments written by grooming (`## Grooming notes`, `## Grooming review`).
  In code mode, a comment headed `## Implementation Brief` records decisions already
  made: treat each as a constraint to respect, not as proof that the design around it
  is needed. In brief mode the brief is what you are judging, not a constraint. Without
  a ticket, the caller passes the request as given; say that the yardstick is weaker.
- **The artifact:** an Implementation Brief (*brief mode*) or a diff (*code mode*).
- **Earlier review findings**, if the caller has them: bug findings and the fixes made for
  them. Each finding is evidence of what a part costs.

You do not get the implementer's reasoning, and you don't go looking for it in the PR
body or the branch's commit messages. Judge the design against what the user asked
for, not against the case for it. A brief shows what is planned; code and review
history show what each part actually costs. Weigh them accordingly.

## How to judge

1. **Restate the requirement** in one or two sentences, quoting the user. Note anything
   the artifact solves that the user didn't ask for.
2. **List every moving part** the artifact adds or changes: file, module, abstraction,
   field, state, flag, timer, listener, branch, retry, transaction, config, refactor of
   existing code, change to an existing test's invariant. For each, ask:
   - Which quoted requirement does it serve?
   - Could existing code do it? Search for it, and name it if it exists.
   - What breaks if it is deleted?
3. **Look for these patterns.** Each is a reason to look harder, not a verdict on its own.
   - A refactor or a new module made so that a small change "fits", when calling the
     existing code would do.
   - A second path, field or helper beside an existing one that does nearly the same job.
   - Guards, states or options for cases the requirements never mention.
   - An existing test or invariant loosened so the design passes.
   - Size out of proportion to the ask, e.g. a hundred lines for "call X at start-up".
4. **In code mode with findings:** findings clustered in one file or function, or fixes
   that each add a guard, field or branch, mean the design is generating defects. Ask
   what simpler design would make those findings impossible rather than fixed.

Say plainly when something is fine. Do not manufacture findings. Do not propose a
design that drops a quoted requirement.

## Return

```
Requirement: <one or two sentences, quoting the user>
<file:line or brief section> — <part> — earns its place (<requirement it serves>) | simpler: <alternative> | cut: <why it isn't needed>
...
Beyond the requirement: <what the artifact solves that wasn't asked> | none
Verdict: proceed | simplify | redesign
```

- **proceed:** every part earns its place.
- **simplify:** the shape is right; apply the listed `simpler:` and `cut:` lines.
- **redesign:** the shape is wrong. Describe the simpler design in two to four lines,
  what it drops, and which findings (if any) it makes impossible. Stop there: designing
  it fully is the caller's job.
