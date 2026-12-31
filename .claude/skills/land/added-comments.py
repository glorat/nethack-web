#!/usr/bin/env python3
"""Print every comment line this branch ADDS, with file and line number.

Usage: python3 .claude/skills/land/added-comments.py [<diff-range>]
       (default range: origin/main...HEAD)

Reads `git diff -U0 <range>` and reports added comment lines only. Trailing
comments are detected outside string literals and must be preceded by
whitespace, so `https://`, `${VAR#pfx}` and `"#tag"` do not register. Pre-existing comments the diff did not touch are not reported.
"""
import re
import subprocess
import sys

SLASH = {"ts", "tsx", "js", "jsx", "mjs", "cjs", "vue", "java", "kt", "kts",
         "scala", "go", "rs", "c", "h", "cc", "cpp", "hpp", "cs", "swift",
         "css", "scss", "less", "proto", "gradle"}
HASH = {"py", "sh", "bash", "zsh", "yml", "yaml", "toml", "tf", "rb", "pl",
        "cfg", "conf", "ini", "env", "mk", "dockerfile", "gitignore",
        "dockerignore", "gcloudignore", "deploy"}
SKIP = {"md", "mdx", "json", "lock", "snap", "svg", "html", "txt", "csv"}


def kind(path):
    name = path.rsplit("/", 1)[-1]
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else name.lower()
    if name.lower().startswith("dockerfile"):
        return "hash"
    if ext in SKIP:
        return None
    if ext in SLASH:
        return "slash"
    if ext in HASH:
        return "hash"
    return None


def comment_at(line, flavour):
    """Index where a comment starts on this line, or None. String-aware."""
    quote = None
    i = 0
    while i < len(line):
        ch = line[i]
        if quote:
            if ch == "\\":
                i += 2
                continue
            if ch == quote:
                quote = None
        elif ch in "\"'`":
            quote = ch
        elif flavour == "hash" and ch == "#" and (i == 0 or line[i - 1].isspace()):
            return i
        elif (flavour == "slash" and line.startswith(("//", "/*"), i)
              and (i == 0 or line[i - 1].isspace())):
            return i
        i += 1
    return None


def classify(text, flavour):
    """'whole', 'trailing', 'docstring', or None for one added source line."""
    s = text.strip()
    if not s:
        return None
    if flavour == "slash":
        if s.startswith(("//", "/*", "*/")) or re.match(r"\*(\s|$)", s):
            return "whole"
    else:
        if s.startswith("#"):
            return "whole"
        if s.startswith(('"""', "'''")) or s.endswith(('"""', "'''")):
            return "docstring"
    idx = comment_at(text, flavour)
    return "trailing" if idx is not None and text[:idx].strip() else None


def main():
    rng = sys.argv[1] if len(sys.argv) > 1 else "origin/main...HEAD"
    diff = subprocess.run(["git", "diff", "-U0", rng],
                          capture_output=True, text=True, check=True).stdout

    path, flavour, lineno = None, None, 0
    hits, code_added, comment_added = {}, 0, 0

    for raw in diff.splitlines():
        if raw.startswith("+++ b/"):
            path = raw[6:]
            flavour = kind(path)
            continue
        if raw.startswith("@@"):
            m = re.search(r"\+(\d+)", raw)
            lineno = int(m.group(1)) if m else 0
            continue
        if not raw.startswith("+") or raw.startswith("+++") or not flavour:
            continue
        text = raw[1:]
        verdict = classify(text, flavour)
        if verdict:
            comment_added += 1
            hits.setdefault(path, []).append((lineno, verdict, text.rstrip()))
        elif text.strip():
            code_added += 1
        lineno += 1

    for f, rows in hits.items():
        print(f"\n{f}")
        for ln, verdict, text in rows:
            mark = {"whole": " ", "trailing": "T", "docstring": "D"}[verdict]
            print(f"  {mark} {ln:>5}: {text}")

    total = code_added + comment_added
    pct = (comment_added * 100 // total) if total else 0
    print(f"\n--- {comment_added} added comment lines / {total} added lines "
          f"({pct}%) across {len(hits)} file(s). Range: {rng}")
    if not hits:
        print("--- No comments added. Nothing to audit.")


if __name__ == "__main__":
    main()
