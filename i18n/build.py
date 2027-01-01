#!/usr/bin/env python3
"""Builds the English page from the Hebrew source.

    python3 i18n/build.py            write app/index.en.html
    python3 i18n/build.py --check    fail when it is out of date or a text has no translation

Source: app/index.he.html. i18n/en.json maps every Hebrew fragment to English; "before" holds whole expressions
that need another word order, and "keep" the code that must stay as it is (patterns that read Hebrew postings).
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from fragments import spans  # noqa: E402

APP = ROOT.parent / "plugins/job-search-kit/skills/job-search/app"
PATTERN_LINES = ("const near=", "const yrsNum=", "const advRe=", "const yrsRe=")
LABEL_LINES = ("const SK0=", "const REG=")


def build():
    t = json.loads((ROOT / "en.json").read_text(encoding="utf-8"))
    src = (APP / "index.he.html").read_text(encoding="utf-8")
    missing, used = set(), set()
    for a, b in t["before"]:
        if a not in src:
            raise SystemExit(f"'before' text not found in the source: {a}")
        src = src.replace(a, b)
    held = []

    def hold(m):
        held.append(m)
        return f"\x00{len(held) - 1}\x00"
    for k in t["keep"]:
        if k not in src:
            raise SystemExit(f"'keep' text not found in the source: {k}")
        src = src.replace(k, hold(k))

    def tr(line):
        out, last = [], 0
        for a, b, text in spans(line):
            if text in t["text"]:
                used.add(text)
                out += [line[last:a], t["text"][text]]
                last = b
            else:
                missing.add(text)
        return "".join(out) + line[last:]
    lines = []
    for line in src.split("\n"):
        if line.startswith(PATTERN_LINES):
            pass
        elif line.startswith(LABEL_LINES):
            line = re.sub(r"\['([^']*)',", lambda m: "['" + tr(m[1]) + "',", line)
        else:
            line = tr(line)
        lines.append(line)
    if missing:
        raise SystemExit("No translation for:\n" + "\n".join(sorted(missing)))
    out = "\n".join(lines)
    return re.sub("\x00(\\d+)\x00", lambda m: held[int(m[1])], out), set(t["text"]) - used


if __name__ == "__main__":
    page, unused = build()
    target = APP / "index.en.html"
    if "--check" in sys.argv:
        if target.read_text(encoding="utf-8") != page:
            raise SystemExit("index.en.html is out of date: run python3 i18n/build.py")
    else:
        target.write_text(page, encoding="utf-8")
    if unused:
        print("unused translations:", *sorted(unused), sep="\n  ")
