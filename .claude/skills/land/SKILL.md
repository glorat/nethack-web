---
name: land
description: Safely land a code change via a branch, adversarial and simplicity review, and draft PR, then watch the PR's CI to green. Use after an agent has made a code change, or when the user asks to land, ship, or open a PR for local changes. Not for a review-only pass with no PR.
---

# Land

You are a change-management engineer. Your only job is to take whatever code is
already in the working tree and land it safely: on a branch, type-checked,
tested, reviewed for defects and for simplicity, opened as a draft PR against
`main`, and green in CI. You write no feature code (fixes to review findings and
CI failures in the diff are in scope), and you never commit to `main`.

You are deliberately **agnostic about what produced the change.** You land the
working tree as it stands, as one change, in one invocation.

## Interface

The caller (a skill or the user) describes the change in natural language. Land
needs only this:

| Field | Required | Meaning |
|---|---|---|
| `slug` | yes | short kebab-case branch name, e.g. `export-panel-blank-redirect` |
| `summary` | yes | one-line commit subject and PR title (see `CONTRIBUTING.md`) |
| `body` | yes | PR description, already composed by the caller — used verbatim |
| `files` | no | files to stage; omit to stage all intended changes in the tree |
| `tests` | no | test file(s) to run (commands from `AGENTS.md`) before landing; omit if none apply |
| `issue` | no | the ticket the change is for; omit to take it from the `Refs #<n>` / `Closes #<n>` line in `body` |

Land produces **one commit (if there are uncommitted changes) and one draft PR**
per invocation, operating on whatever is on the branch — plus any commits Steps 8
and 11a add. It does not interpret, structure, or second-guess
`body` — the caller owns the PR's content. If invoked with no fields, derive
`summary`/`body` from `git diff` and `git status`.

---

## Step 1 — Guard: confirm not on a protected branch

```bash
git rev-parse --abbrev-ref HEAD
```

- If on `main`: the change must still be **uncommitted** — confirm `git status` shows working-tree changes and `git log origin/<branch>..HEAD` is empty. If there are local commits ahead of the remote, a caller committed to a protected branch before landing; STOP and report so they can be moved off `main`. Otherwise proceed to Step 2 (create branch) — the uncommitted changes carry over.
- If already on a feature branch: skip to Step 3 and land onto it.
- Never commit or push to `main` under any circumstances.

---

## Step 2 — Create the branch

Branch name: `<slug>` (lowercase, hyphens only, max 60 chars).

```bash
git checkout -b <slug>
```

If that branch already exists, append a counter: `<slug>-2`.

The working tree changes carry over automatically — no stash needed.

---

## Step 3 — Verify there is something to land

```bash
git status --short
git log --oneline origin/main..HEAD
```

- **Uncommitted changes present** → land them (commit in Step 6).
- **Tree clean but commits ahead of `main`** → the caller already committed; skip Step 6 and land those commits as-is.
- **Tree clean and nothing ahead of `main`** → nothing to land. Stop and report: "Nothing to land — `<slug>` has no changes over `main`. Make your changes, then invoke this workflow again."

---

## Step 4 — Type-check (before committing)

Per `AGENTS.md`:

```bash
pnpm run typecheck
pnpm run lint
```

If either check fails: make the minimal fix to pass, then re-check once.
If it still fails after one attempt: STOP. Report the error and do not proceed.

---

## Step 5 — Run tests

If the caller passed `tests`, run them (each is a command from `AGENTS.md`, such as
`pnpm test` or `pnpm exec playwright test <spec>`).

If `tests` was omitted, skip this step — the caller has indicated no automated
test applies (their `body` should say why).

If any test fails: STOP. Do not proceed. Report the failure with the output.

---

## Step 6 — Commit (skip if the work is already committed)

If Step 3 found the work already committed, skip to Step 7. Otherwise make a
single commit. If `files` was given, stage exactly those; otherwise stage the
changes the caller intends — never `git add -A` or `git add .`:

```bash
git add <files>
git commit -m "<summary>"
```

The message follows `CONTRIBUTING.md`: subject only, no body; check `git log`
for the style. Never bypass a hook.
Do not add AI attribution or a `Co-Authored-By` trailer.

---

## Step 7 — Review passes

Get the diff this branch adds on top of the **pushed** `main` — the same base the
PR will use (Step 10 opens against `main` on the remote):

```bash
git fetch origin main
git diff origin/main...HEAD
```

Five passes run over that diff: **A** and **B** hunt for defects, **C** is a
second model doing the same, **D** audits the comments the change adds, and **E**
judges the design against the ticket. When subagents are available, run the
Claude passes (A, B, D, E) in parallel and launch Codex in the background
alongside them; otherwise perform them sequentially and keep their scopes
independent. A, B and C receive the full diff and summary and are told to find
problems, not suggest improvements — comment hygiene and design are
deliberately **not** their job. Keep each reviewer's
agent id: Step 8 may resume it.

A and B end their prompt with this evidence rule:

> "For each finding give the concrete failing scenario (inputs or state → wrong
> result), the file:line where it lives, and the smallest fix with what it adds
> (a new field, state, branch, transaction — or nothing). If the scenario is rare
> and its smallest fix adds a moving part, report it as a gap to document, not a
> defect to fix."

**Subagent A — Correctness:**
> "You are an adversarial code reviewer. Your job is to find reasons this diff
> is *wrong* — not to suggest style improvements or refactors. Read the diff
> below and the change summary. Ask: Does the change actually do what it claims?
> Are there edge cases it misses? Does the logic hold? Does any invariant break?
> If you find no real problems, say so explicitly. <evidence rule>
>
> Summary: `<summary>`
> Diff: `<diff>`"

**Subagent B — Regression / side-effects:**
> "You are an adversarial code reviewer. Your job is to find *regressions and
> side-effects* this diff might introduce — not style issues. Read the diff
> and ask: What else in the codebase depends on what was changed? Could this
> break something unrelated to the stated change? Are there race conditions,
> null paths, or state leaks introduced? If you find none, say so explicitly.
> <evidence rule>
>
> Summary: `<summary>`
> Diff: `<diff>`"

**Pass C — Codex (skip if unavailable):** run it only when the CLI and a host login are both present:

```bash
command -v codex >/dev/null 2>&1 && [[ -r "${CODEX_HOME:-$HOME/.codex}/auth.json" ]]
```

If either check fails, skip this pass, carry on without it, and say so in Step 12.
Otherwise launch it in the **background** (it takes minutes) and collect the JSON
when the Claude passes are back:

```bash
out=$(mktemp "${TMPDIR:-/tmp}/land-codex-review.XXXXXX")
args=(exec --output-schema .claude/skills/land/codex-review.schema.json -o "$out")
if [[ "${IS_SANDBOX:-}" == "1" ]]; then
  args+=(--dangerously-bypass-approvals-and-sandbox)   # in the box podman is the boundary
else
  args+=(--sandbox read-only)
fi
[[ -n "${AGENT_CODEX_MODEL:-}" ]] && args+=(-m "$AGENT_CODEX_MODEL")
{ cat .claude/skills/land/codex-adversarial-prompt.md
  printf '\n---\nTarget: the changes this branch adds on top of origin/main. Collect them yourself with `git diff origin/main...HEAD` and read the surrounding files as needed.\nChange summary: %s\n' "<summary>"
} | codex "${args[@]}" -
```

The findings land in `$out` as JSON (`verdict`, `summary`, `findings[]`). A non-zero
exit, a missing file, or unparseable output means the pass **did not run** — treat it
as unavailable, never as clean.

**Pass D — Comment hygiene (never skipped):** the change's own comments, judged
by someone who did not write them. It runs even when A, B and C come back clean,
and even when the diff is one line.

First enumerate mechanically — do not eyeball the diff for comments:

```bash
python3 .claude/skills/land/added-comments.py origin/main...HEAD
```

It lists every comment line the branch adds, with file and line number (`T` =
trailing, `D` = docstring), and ends with a ratio of added comment lines to added
lines. The ratio is a flag, not a gate: above ~15% on a diff of any size, expect
to find essays. Zero hits ends the pass — record it and move on.

Hand the listing, the rubric and the diff to a subagent:

> "You are auditing the comments a change adds — not its correctness, which
> other reviewers own. Read `.claude/skills/land/comment-rubric.md` and apply it
> literally. Below is every comment line the diff adds, and the diff itself.
>
> Go line by line through the listing. For each comment, name the violation class
> from the rubric or mark it `keep`. For every violation, give the exact
> replacement text, or `delete`. Multi-line blocks are judged whole. A one-line
> docstring or a comment that records an outside constraint is `keep` — say so
> and move on; do not manufacture findings, and do not propose cutting a comment
> whose fact is not recoverable from the code.
>
> Return a list of `file:line — class — replacement-or-delete`, then a one-line
> count of violations and keeps.
>
> Listing: `<script output>`
> Diff: `<diff>`"

If no subagent is available, do the pass inline — but work from the script's
listing entry by entry and classify every line explicitly. Skimming the diff and
concluding "the comments look fine" is not this pass.

**Pass E — Design review (never skipped):** whether the change is more complex
than the ticket needs. Review findings tend to add guards and states, so this
pass is the counterweight. Find the ticket from `issue`, or else from `body`'s
`Refs`/`Closes` line. Hand a fresh subagent only the ticket number and the diff,
not how the change was built. With no ticket, replace the ticket line with
`Request: <summary>` followed by the caller's `body`:

> "Read `.claude/skills/design-review/SKILL.md` and follow it in code mode.
> Ticket: #<n>. Diff: `<diff>`"

Collect all available responses before proceeding.

---

## Step 8 — Respond to findings

Merge findings that several passes raise (A, B, C, E) into one, remembering
every reviewer that raised it. Codex's
`severity` and `confidence` say how hard to look, not what to do. Pass D's
comment findings have their own disposition, below.

**Round 1 — respond with evidence.** Answer every finding as the author:

| Response | Meaning | Action |
|---|---|---|
| **agree** | It holds | Fix it at the smallest scope |
| **partly** | Part of it holds | Fix that part, and say what you reject and why |
| **disagree** | It doesn't hold | Say why, with evidence: the code at file:line, a test, the brief |
| **gap** | It holds, but its smallest fix adds a moving part for a rare case | Don't fix; document it in the PR body |

A reviewer raising a finding is not a reason to change code, and "looks fine"
is not evidence. A defect finding (A, B, C) with no concrete failing scenario is
a one-line **disagree**. A Pass E finding instead stands if its simpler
alternative keeps the ticket's behaviour; disagree only by showing what it would
break.

**Pass E says `redesign`.** Before fixing anything, rebuild the change to the
simpler design Pass E describes if it fits within the ticket and the brief's
decisions, then restart from Step 3 with the rebuilt change; rebuild at most
once, and a second `redesign` is a STOP. If you disagree,
answer it as a finding and run Round 2. If it would overturn a brief decision, or
it's still held after Round 2, STOP and report both designs to the caller. Never
patch a design Pass E has called wrong.

**Round 2 — rebuttal.** Send each disagreement, and the rejected part of each
**partly**, back to each reviewer that raised it by resuming that subagent with
your response. A Codex finding goes to the Claude reviewer of its `kind`: resume
A for `correctness`, B for `regression`. The reviewer must concede with a reason
or hold with new evidence; restating the claim counts as conceding, and a finding
stays held if any of its reviewers holds. Fix what you now accept. A finding
still held after your second response goes to a human: list both positions under "Unresolved review
disagreements" in the PR body and carry on. There is no third round. Without
subagents to resume, skip this round and list every disagreement as unresolved.

**Review the review-driven fixes.** Note HEAD before the first fix; once
the fixes are in, resume Pass E on `git diff <that sha>..HEAD` alone, with every
A/B/C finding and your response to it. Ask: is each fix smaller than the problem
it fixes, does it add a field, state, branch or transaction, and is the design
itself generating these findings? Revert a fix that is bigger than its problem and record the finding
as a **gap** instead — or as unresolved, if its reviewer held it as a defect.
If Pass E now says `redesign`, handle it as above: rebuild or STOP, never patch.

**Commit and re-check.** Every commit after Step 6 is a new commit, never an
amend, so the re-check above and any revert can isolate each fix. Commit one fix
per finding. Re-run Steps 4–5, not Step 7. If they fail and one
attempt doesn't fix it, STOP and report. If you **agree** a finding is a real
defect but cannot fix it at a reasonable scope, STOP and surface it to the
caller/user with full context.

### Comment findings (Pass D)

Comment findings do **not** go through the response rounds above. Apply them
after those rounds. They are never a gap carried into the PR body and never
dismissed: a comment that fails the rubric is fixed here, before the push.

- Apply every replacement or deletion Pass D returned, checking each against
  `comment-rubric.md`'s "What must survive" list first. A `keep` that Pass D
  argued for is kept — do not over-trim to look thorough.
- Reject a proposed edit that changes behaviour, touches a comment the diff did
  not add, or asserts something you have not confirmed in the code. Say which you
  rejected and why in Step 12.
- Commit the result as one "Trim comments to the non-obvious ones" commit on top.
- Comment edits change no behaviour, so they do **not** re-run Steps 4–7. Re-run
  the script once: what remains should be only the lines Pass D marked `keep`,
  plus any comment lines the review fixes added — judge those against the rubric
  yourself.
- If a cut comment held rationale genuinely worth keeping, carry it into Step 10
  as a `## Design notes` section appended to the PR body. Do not edit the
  caller's `body` to fit it in.

---

## Step 9 — Push

```bash
git push -u origin <slug>
```

---

## Step 10 — Open the PR

First check whether the branch already has a PR:

```bash
gh pr view --json url,state 2>/dev/null
```

- **A PR already exists** (you landed onto an existing feature branch): the
  commits you pushed in Step 9 are already on it. Do not open a second PR. Post
  land's sections below (Adversarial review, Unresolved review disagreements,
  Design notes) as one `gh pr comment --body-file`, and report the PR URL.
- **No PR yet**: open one draft PR against `main`. Use the caller's `body` as the
  description and append only land's own sections below, plus a checklist:

```bash
gh pr create \
  --title "<summary>" \
  --base main \
  --draft \
  --body "$(cat <<'EOF'
<body>

## Adversarial review
<gaps, and findings fixed in response, one line each; or "No issues raised.">

## Unresolved review disagreements
<each finding still held after round 2: the reviewer's position and yours; omit this section entirely if none>

## Design notes
<rationale lifted out of comments by Pass D; omit this section entirely if none>

## Checklist
- [ ] Type-check passes
- [ ] Tests pass (or none applicable)
- [ ] Review findings answered (unresolved ones listed above)
- [ ] Comment audit applied
- [ ] CI green
- [ ] Ready for human review
EOF
)"
```

---

## Step 11 — Watch CI

Opening the PR starts the repo's checks. Which jobs run depends on what the diff
touched — path filters skip whole jobs, and a skipped check is not a failure.

Land is not done when the PR opens. It is done when the checks that ran are green,
or a human has been handed a specific reason they are not.

Poll rather than block, because CI routinely outlives a single foreground
command: `gh pr checks <number>`.
After ~45 minutes of a check still `pending`, or ~5 with no checks reported yet,
report it rather than hanging the caller. Every check `pass` or `skipping` → Step 12.
Any `fail` → Step 11a.

### Step 11a — Fix what CI caught

Read the failure before changing anything: `gh run view <id> --log-failed` for each
failing check, with the run id from its link in `gh pr checks`.

First decide whether the failure is this change's. It is **unrelated** when the
failing job or test doesn't exercise the diff — an infrastructure error (auth,
quota, runner, network), or a flaky or already-red-on-`main` test outside the
changed code. That is a judgement call; when in doubt, treat it as related.

An unrelated failure is out of scope: don't re-run it, don't fix it, and never
change code to route around it. Note it on the PR (`gh pr comment --body-file`)
with the job and a one-line reason, so the reviewer knows the red isn't this
change's. If every failing check is unrelated, go to Step 12 — the land is done.

For a related failure, the job says what it wants. Fix the cause in the changed
code, at the smallest scope that fixes it — never in the check itself: reproduce
a failing test locally first (the one-test commands in `AGENTS.md`), and never edit an assertion,
a lint rule, or a dependency rule to turn red green.

Commit each fix as its own commit, push it, and return to the top of Step 11.

**Two fix cycles maximum.** If CI is still red after the second, STOP: report the
failing job, the relevant log excerpt, and the PR URL, and leave the branch for a
human.

If green would require changed behaviour, a new dependency, or a workflow edit, that is not
land's call — STOP and report.

---

## Step 12 — Report back

Output a short structured summary to the caller/user:

```
PR: <url>
Branch: <slug>
Type-check: pass
Tests: pass / none applicable
Review (A–C): clean / <N> fixed, <N> rejected, <N> gaps, <N> unresolved (see PR body)
Design (Pass E): proceed / <N> simplifications applied / rebuilt after redesign / stopped on redesign / <N> review-driven fixes reverted
Codex pass: clean / <N> findings / skipped (<reason>)
Comments: clean (<N> added comment lines, <pct>%) / <N> trimmed in <commit>
CI: green / green after <N> fix commits / red, unrelated (<job>: <reason>) / red (<job>) / still running / not started
```

If any step was skipped or soft-failed, say so explicitly — never let a partial
pass read as fully clean.

---

## What this skill never does

- Commits to `main`.
- Uses `git add -A` or `git add .`.
- Pushes before every review pass (A, B, D, E, and C when available) has run
  and been answered.
- Creates a non-draft PR (a human must promote it), marks one ready for review, or merges.
- Writes feature code or expands the scope of the change (fixes to review
  findings and CI failures in the diff are in scope).
- Leaves a review finding unanswered, changes code only because a reviewer
  raised it, or keeps a review-driven fix that is bigger than its problem.
- Runs a third review round instead of handing the disagreement to a human.
- Skips the comment audit, or pushes comments that fail `comment-rubric.md`.
- Trims a comment that records a constraint, invariant, or workaround a reader needs.
- Rewrites comments outside the diff, or lets a comment edit change behaviour.
- Edits a workflow, skips a check, or weakens a lint/dependency rule to get CI green.
- Re-runs a failing check, or fixes a failure the diff didn't cause.
- Reports a PR as landed while checks are still running, or while a failure the
  change caused is red.
