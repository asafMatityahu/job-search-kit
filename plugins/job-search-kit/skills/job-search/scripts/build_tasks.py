#!/usr/bin/env python3
"""Fill the scheduled-task templates for one person's app.

    python3 build_tasks.py --slug SLUG --url APP_URL --terms terms.json --freq 3 --out DIR

terms.json: a JSON list (or JSON lines) of the documents of the app's `terms` collection.
Writes search.txt, cv.txt and weekly.txt (the full prompts) and plan.json (names, schedules, direct terms).
"""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import quote, quote_plus

TASKS = Path(__file__).resolve().parent.parent / "tasks"
HOURS = {1: [7], 2: [7, 16], 3: [7, 13, 19]}
MAX_TERMS = 18  # two result pages each


def clean_term(t):
    """The same cleaning as cleanTerm() in the app: no gender suffix, no characters that break a URL path."""
    t = re.sub(r"/(ת|ית|ה)(?=\s|$)", "", str(t or ""))
    return re.sub(r"\s+", " ", re.sub(r'[/\\?#%&"<>]+', " ", t)).strip()[:50].strip()


def read_terms(text):
    try:
        raw = json.loads(text)
    except json.JSONDecodeError:
        raw = []
        for line in text.splitlines():
            line = line.strip()
            if line.startswith("{"):
                raw.append(json.loads(line))
    if isinstance(raw, dict):
        raw = raw.get("docs") or raw.get("documents") or [raw]
    docs = [d["data"] if isinstance(d.get("data"), dict) else d for d in raw]
    docs = [d for d in docs if isinstance(d.get("items"), list)]
    return sorted(docs, key=lambda d: d.get("order") or 0)


def direct_terms(docs):
    """Terms of the directions that are on, taken in turns, so every direction gets its first terms in."""
    lists = [[clean_term(t) for t in d["items"]] for d in docs if d.get("on") is not False]
    out, seen = [], set()
    for i in range(max(map(len, lists), default=0)):
        for terms in lists:
            if i < len(terms) and terms[i] and terms[i].lower() not in seen:
                seen.add(terms[i].lower())
                out.append(terms[i])
    return out[:MAX_TERMS]


def urls_for(term):
    return [f"https://www.drushim.co.il/jobs/search/{quote(term, safe='')}/",
            f"https://www.alljobs.co.il/SearchResultsGuest.aspx?page=1&freetxt={quote_plus(term)}"]


def build(slug, url, docs, freq):
    if not re.fullmatch(r"[0-9a-f-]{36}", slug):
        raise SystemExit("--slug must be the artifact's UUID")
    if not url.startswith("https://claude.ai/"):
        raise SystemExit("--url must be the app's claude.ai link")
    terms = direct_terms(docs)
    if not terms:
        raise SystemExit("No search terms: the app's setup is not finished")
    links = "\n".join("      - " + u for t in terms for u in urls_for(t))
    out = {}
    for name in ("search", "cv", "weekly"):
        text = (TASKS / f"{name}.md").read_text(encoding="utf-8")
        text = text.replace("{{APP_URL}}", url).replace("{{SLUG}}", slug).replace("{{DIRECT_URLS}}", links)
        if "{{" in text:
            raise SystemExit(f"Unfilled placeholder in {name}.md")
        out[name] = text
    hours = HOURS[freq]
    # minutes that are not on the hour; the CV run follows each search by half an hour
    at = ",".join(map(str, hours))
    plan = {
        "terms": terms,
        "freq": freq,
        "tasks": [
            {"key": "search", "name": "חיפוש משרות", "cron": f"CRON_TZ=Asia/Jerusalem 41 {at} * * *"},
            {"key": "cv", "name": "קורות חיים מותאמים", "cron": f"CRON_TZ=Asia/Jerusalem 17 {','.join(str(h + 1) for h in hours)} * * *"},
            {"key": "weekly", "name": "בדיקת משרות שבועית", "cron": "CRON_TZ=Asia/Jerusalem 47 20 * * 6"},
        ],
    }
    return out, plan


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--slug", required=True)
    p.add_argument("--url", required=True)
    p.add_argument("--terms", required=True, type=Path)
    p.add_argument("--freq", type=int, choices=(1, 2, 3), default=1)
    p.add_argument("--out", required=True, type=Path)
    a = p.parse_args()
    prompts, plan = build(a.slug, a.url, read_terms(a.terms.read_text(encoding="utf-8")), a.freq)
    a.out.mkdir(parents=True, exist_ok=True)
    for name, text in prompts.items():
        (a.out / f"{name}.txt").write_text(text, encoding="utf-8")
    (a.out / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(plan, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
