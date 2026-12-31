# Comment rubric

The bar for an inline comment or doc block in this repo. It is self-contained:
apply it as written, without assuming any other instruction file is loaded.

**Default to no comment.** Write one only when the WHY is non-obvious — a hidden
constraint, a subtle invariant, a workaround, or behaviour that would surprise a
reader — and keep it to one or two lines. A doc block on an exported symbol may
run to four.

Never comment WHAT the code does, where the change came from, or why it is
*correct*. That is reviewer talk: it is noise the moment the change merges, and
it rots as soon as the code around it moves. Longer explanations belong in the
PR description — which is being written anyway.

## Violation classes

| Class | The tell | Fix |
|---|---|---|
| **Essay** | Three or more lines of prose; a block broken up by a blank `*` line; an enumerated rationale ("for two reasons:", a bulleted trade-off list) | Keep the one sentence the reader could not have derived. Delete the rest. |
| **Restatement** | The comment paraphrases the line under it | Delete |
| **Justification** | Argues the code is right — the alternative rejected, the bug it once caused, "the divergence was invisible until it failed", "this is what makes it feel right" | Move to the PR body, delete from the code |
| **Provenance** | "used by X", "handles #123", "added for the tier picker", "see commit", "AC2 holds" | Delete. Git and the tracker hold this. |
| **Narration of elsewhere** | Describes what another function or file does — "`resolveThinking`'s clamp walks this order" | Delete, or reduce to the constraint a reader *here* must respect |
| **Shouting** | ALL-CAPS emphasis (NOT, MUST, DIFFERENT) carrying weight the sentence should carry itself | Rewrite in plain case; the sentence usually shortens with it |
| **Orphan measurement** | Numbers or history with no bearing on what a future editor must do | Delete unless the number is the thing that must not change |

## What must survive

Do not "trim" away a comment that records:

- a constraint imposed from outside the file — an API's behaviour, a platform
  limit, a licence, a service's refusal
- a non-obvious ordering, fence, or invariant that another edit could silently
  break
- a workaround whose removal would look safe and is not
- a threshold that was measured, where the value is the point

Deleting a load-bearing comment is a worse outcome than leaving one a line too
long. When in doubt, rewrite shorter rather than delete.

## Remediation rules

- Rewrite to the shortest form that keeps the non-obvious fact. Delete only when
  nothing non-obvious remains.
- Never rewrite a comment into a claim you have not verified against the code.
- Only comments the diff **adds or modifies** are in scope. Pre-existing comments
  in a touched file are somebody else's change; leave them.
- Comment edits change no behaviour. If a proposed edit would, it is not a
  comment edit — stop and say so.
