#!/usr/bin/env python3
"""Fill the scheduled-task templates for one person's app.

    python3 build_tasks.py --slug SLUG --url APP_URL --terms terms.json --lang en --country "Germany" \
        --tz Europe/Berlin --freq 1 --pages pages.txt --out DIR

--lang is the app's edition (he or en). --country is the country's English name. pages.txt (optional) holds result pages
of local job boards, one URL per line, that were opened and seen to list jobs; in Israel the pages are built here.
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
MAX_PAGES = 36
WORDS = {
    "en": {"LANG": "English", "W_REMOTE": "Remote", "W_RESERVE": "For the reserve", "W_TRY": "Worth a try",
           "W_CONF": "Confidential employer, maybe where you work now", "W_SUB": "The site needs a paid subscription to apply",
           "W_REPOST": "posted again, worth contacting the recruiter directly", "W_TODAY": "Apply today",
           "W_CVS": "CVs", "W_BANK": "Knowledge bank", "W_DOWN": "Posting taken down",
           "KB_FIELDS": "en (the text)", "KB_LEAD": "leadEn (projects, education: the name), labelEn (skills: the group name)"},
    "he": {"LANG": "Hebrew", "W_REMOTE": "מרחוק", "W_RESERVE": "למאגר", "W_TRY": "שווה לנסות",
           "W_CONF": "חברה חסויה, אולי מקום העבודה הנוכחי", "W_SUB": "דורשת מנוי באתר – אי אפשר להגיש",
           "W_REPOST": "פורסמה שוב, שווה לפנות ישירות למגייס", "W_TODAY": "להגיש היום",
           "W_CVS": "קורות חיים", "W_BANK": "מאגר ידע", "W_DOWN": "המשרה ירדה",
           "KB_FIELDS": "he and en (the text in Hebrew and in English)", "KB_LEAD": "leadHe/leadEn (projects, education), labelHe/labelEn (skills)"},
}
NAMES = {"en": ("Job search", "Tailored CVs", "Weekly job check"),
         "he": ("חיפוש משרות", "קורות חיים מותאמים", "בדיקת משרות שבועית")}


def clean_term(t):
    """The same cleaning as cleanTerm() in the app: no gender suffix, no characters that break a URL path."""
    t = re.sub(r"/(ת|ית|ה|in|r|n|a|e)(?=\s|$)", "", str(t or ""))
    t = re.sub(r"\s*\((?:[mwfdhxi]/?){2,4}\)", "", t, flags=re.I)
    t = re.sub(r"\*in\b", "", t)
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


def read_pages(text):
    """One result page per line; anything that is not a plain https URL is refused."""
    pages = [x.strip() for x in text.splitlines() if x.strip()]
    for p in pages:
        if not re.fullmatch(r"https://[^\s\"'<>{}`]+", p):
            raise SystemExit(f"Not a result page URL: {p}")
    return list(dict.fromkeys(pages))[:MAX_PAGES]


def build(slug, url, docs, freq, lang="he", country="Israel", tz="Asia/Jerusalem", pages=()):
    if not re.fullmatch(r"[0-9a-f-]{36}", slug):
        raise SystemExit("--slug must be the artifact's UUID")
    if not url.startswith("https://claude.ai/"):
        raise SystemExit("--url must be the app's claude.ai link")
    if not re.fullmatch(r"[A-Za-z]+(?:/[A-Za-z0-9_+-]+){0,2}", tz):
        raise SystemExit("--tz must be a time zone name such as Europe/Berlin")
    if not re.fullmatch(r"[^\W\d_][\w .,'’()&-]{1,60}", country):
        raise SystemExit("--country must be the country's English name")
    terms = direct_terms(docs)
    if not terms:
        raise SystemExit("No search terms: the app's setup is not finished")
    israel = country == "Israel"
    links = ([u for t in terms for u in urls_for(t)] if israel else []) + list(pages)
    values = {**WORDS[lang], "APP_URL": url, "SLUG": slug, "COUNTRY": country, "HOURS": "182" if israel else "173",
              "DIRECT_URLS": "\n".join("      - " + u for u in links) or "      (none yet: use step b for every site)"}
    out = {}
    for name in ("search", "cv", "weekly"):
        text = (TASKS / f"{name}.md").read_text(encoding="utf-8")
        text = re.sub(r"\{\{IL\}\}(.*?)\{\{/IL\}\}\n?", (lambda m: m[1] + "\n") if israel else "", text, flags=re.S)
        text = re.sub(r"\{\{([A-Z_]+)\}\}", lambda m: values.get(m[1], m[0]), text)
        if "{{" in text:
            raise SystemExit(f"Unfilled placeholder in {name}.md")
        out[name] = text
    hours = HOURS[freq]
    # minutes that are not on the hour; the CV run follows each search by half an hour
    at = ",".join(map(str, hours))
    plan = {
        "terms": terms,
        "freq": freq,
        "direct": bool(links),
        "tasks": [
            {"key": "search", "name": NAMES[lang][0], "cron": f"CRON_TZ={tz} 41 {at} * * *"},
            {"key": "cv", "name": NAMES[lang][1], "cron": f"CRON_TZ={tz} 17 {','.join(str(h + 1) for h in hours)} * * *"},
            {"key": "weekly", "name": NAMES[lang][2], "cron": f"CRON_TZ={tz} 47 20 * * 6"},
        ],
    }
    return out, plan


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--slug", required=True)
    p.add_argument("--url", required=True)
    p.add_argument("--terms", required=True, type=Path)
    p.add_argument("--lang", choices=("he", "en"), required=True)
    p.add_argument("--country", required=True)
    p.add_argument("--tz", required=True)
    p.add_argument("--pages", type=Path)
    p.add_argument("--freq", type=int, choices=(1, 2, 3), default=1)
    p.add_argument("--out", required=True, type=Path)
    a = p.parse_args()
    prompts, plan = build(a.slug, a.url, read_terms(a.terms.read_text(encoding="utf-8")), a.freq,
                          a.lang, a.country, a.tz, read_pages(a.pages.read_text(encoding="utf-8")) if a.pages else ())
    a.out.mkdir(parents=True, exist_ok=True)
    for name, text in prompts.items():
        (a.out / f"{name}.txt").write_text(text, encoding="utf-8")
    (a.out / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(plan, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
