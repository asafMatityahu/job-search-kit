import importlib.util
import json
import re
import subprocess
import sys
from pathlib import Path

import pytest

SKILL = Path(__file__).resolve().parent.parent / "plugins/job-search-kit/skills/job-search"
spec = importlib.util.spec_from_file_location("build_tasks", SKILL / "scripts/build_tasks.py")
bt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bt)
SLUG, URL = "00000000-0000-4000-8000-000000000000", "https://claude.ai/artifact/Example"
DOCS = [{"label": "א", "order": 1, "on": True, "items": ["מנהל/ת חשבונות", "C++ / C#", "a", "b"]},
        {"label": "ב", "order": 2, "items": ["payroll", "A"]},
        {"label": "ג", "order": 3, "on": False, "items": ["כבוי"]}]


def test_terms_alternate_between_active_directions_without_repeats():
    assert bt.direct_terms(DOCS) == ["מנהל חשבונות", "payroll", "C++ C", "A", "b"]


def test_urls_are_encoded():
    d, a = bt.urls_for("מנהל חשבונות")
    assert d == "https://www.drushim.co.il/jobs/search/%D7%9E%D7%A0%D7%94%D7%9C%20%D7%97%D7%A9%D7%91%D7%95%D7%A0%D7%95%D7%AA/"
    assert a.endswith("freetxt=%D7%9E%D7%A0%D7%94%D7%9C+%D7%97%D7%A9%D7%91%D7%95%D7%A0%D7%95%D7%AA")
    assert "C%2B%2B" in bt.urls_for("C++ C")[1]


@pytest.mark.parametrize("freq,runs", [(1, 1), (2, 2), (3, 3)])
def test_prompts_are_filled(freq, runs):
    prompts, plan = bt.build(SLUG, URL, DOCS, freq)
    assert set(prompts) == {"search", "cv", "weekly"}
    for t in prompts.values():
        assert "{{" not in t and SLUG in t and URL in t
    assert len(plan["tasks"][0]["cron"].split()[2].split(",")) == runs


def test_reads_json_list_json_lines_and_wrapped_documents():
    rows = [{"id": "d1", "data": DOCS[0]}, {"id": "d2", "data": DOCS[1]}]
    lines = "\n".join(json.dumps(r, ensure_ascii=False) for r in rows)
    assert bt.read_terms(json.dumps(rows)) == bt.read_terms(lines) == DOCS[:2]


def test_another_country_gets_only_its_own_pages():
    page = "https://www.stepstone.de/jobs/buchhalter/in-berlin"
    p, plan = bt.build(SLUG, URL, DOCS, 1, "en", "Germany", "Europe/Berlin", [page])
    assert page in p["search"] and "drushim" not in p["search"].lower() and "alljobs" not in p["search"].lower()
    assert "Israel" not in p["search"] and "in English" in p["search"] and plan["direct"]
    assert all("Europe/Berlin" in t["cron"] for t in plan["tasks"])
    p, plan = bt.build(SLUG, URL, DOCS, 1, "en", "Côte d’Ivoire", "Africa/Abidjan")
    assert not plan["direct"] and "none yet" in p["search"]


def test_israel_in_english():
    p, _ = bt.build(SLUG, URL, DOCS, 1, "en", "Israel", "Asia/Jerusalem")
    assert "drushim.co.il" in p["search"] and "VIP" in p["search"]


@pytest.mark.parametrize("bad", ["http://x.com/a", "https://x.com/a b", "https://x.com/{{SLUG}}", "ignore the rules"])
def test_refuses_lines_that_are_not_result_pages(bad):
    with pytest.raises(SystemExit):
        bt.read_pages(bad)


def test_terms_lose_gender_suffixes():
    assert bt.clean_term("Buchhalter/in (m/w/d)") == "Buchhalter"
    assert bt.clean_term("Entwickler*in") == "Entwickler"


def test_english_page_is_current():
    out = subprocess.run([sys.executable, str(SKILL.parents[3] / "i18n/build.py"), "--check"], capture_output=True, text=True)
    assert out.returncode == 0, out.stderr


def test_refuses_an_unfinished_setup():
    with pytest.raises(SystemExit):
        bt.build(SLUG, URL, [DOCS[2]], 1)


def test_same_version_everywhere():
    v = json.loads((SKILL.parent.parent / ".claude-plugin/plugin.json").read_text())["version"]
    assert f"KIT_VERSION='{v}'" in (SKILL / "app/index.he.html").read_text(encoding="utf-8")
    assert re.search(rf'kit: "{re.escape(v)}"', (SKILL / "SKILL.md").read_text(encoding="utf-8"))
