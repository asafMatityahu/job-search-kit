"""A new user goes through the whole app in a real browser, with a stand-in for Claude and the database."""
import base64
import functools
import http.server
import io
import os
import threading
import zipfile
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
APP = ROOT.parent / "plugins/job-search-kit/skills/job-search/app"
SHOTS = os.environ.get("SHOTS")
ANSWERS = r"""
window.__answers = {
 plan: {directions:[{label:'הנהלת חשבונות',terms:['מנהל/ת חשבונות','הנהלת חשבונות סוג 3','bookkeeper']},{label:'חשבות שכר',terms:['חשבת שכר','payroll']}],
  companies:[{field:'משרדי רואי חשבון',why:'עובדים עם חשבשבת',items:['משרד א','משרד ב']}],
  skills:[{n:'חשבשבת',k:['חשבשבת','hashavshevet']},{n:'פריוריטי',k:['פריוריטי','priority']}],tech:false},
 bank: {items:[
  {op:'add',kind:'job',he:'משרד רו"ח כהן',en:'Cohen CPA',roleHe:'מנהלת חשבונות',roleEn:'Bookkeeper',datesHe:'2021 – היום',datesEn:'2021 – present'},
  {op:'add',kind:'job',he:'מאפיית השחר',en:'Hashachar Bakery',roleHe:'פקידת משרד',roleEn:'Office clerk',datesHe:'2018 – 2021',datesEn:'2018 – 2021'},
  {op:'add',kind:'achievement',he:'ניהלתי ספרים ל-40 לקוחות בחשבשבת',en:'Kept books for 40 clients in Hashavshevet',tools:['חשבשבת'],tags:['d1'],job:'משרד רו"ח כהן'},
  {op:'add',kind:'achievement',he:'הקמתי מעקב חובות באקסל',en:'Built a debt tracker in Excel',tools:['Excel'],tags:['d1'],job:'מאפיית השחר'},
  {op:'add',kind:'skills',labelHe:'תוכנות',labelEn:'Software',he:'חשבשבת, Excel',en:'Hashavshevet, Excel',tags:['d1']},
  {op:'add',kind:'education',leadHe:'הנהלת חשבונות סוג 2',leadEn:'Bookkeeping level 2',he:'לשכת רואי החשבון, 2019',en:'2019'},
  {op:'add',kind:'fact',he:'פריט שגוי',en:'wrong'},{op:'add',kind:'contact',he:'x@y.com'}],questions:['כמה תלושים הכנת בחודש?']},
 analysis: {lang:'he',track:'d1',role:'מנהל/ת חשבונות',must:[{t:'ניסיון בחשבשבת',s:'y',kb:[]}],nice:[],keywords:['חשבשבת'],strengths:['ניסיון בחשבשבת'],gaps:[]},
 cv: (s) => { const id=(k,t)=>Object.keys(s).find(x=>x.startsWith('kb/')&&s[x].kind===k&&JSON.stringify(s[x]).includes(t)).slice(3);
  return {headline:'מנהלת חשבונות',titleId:'',summary:[{lead:'ניהול ספרים',text:'ל-40 לקוחות בחשבשבת',src:[id('achievement','40')]}],goal:'הנהלת חשבונות',
  groups:[{title:'הנהלת חשבונות',bullets:[{text:'ניהלתי ספרים ל-**40 לקוחות** בחשבשבת',src:[id('achievement','40')]}]}],
  earlier:[{job:id('job','השחר'),bullets:[{text:'הקמתי מעקב חובות באקסל',src:[id('achievement','חובות')]}]}],
  projects:[],skills:[{label:'תוכנות',items:['חשבשבת','Excel']}],education:[id('education','סוג 2')],changes:[{what:'a',why:'b'}],coverNote:'שלום, ...',keywordsUsed:['חשבשבת'],keywordsMissing:[]} },
};
"""


@pytest.fixture(scope="module")
def url():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(APP))
    h.log_message = lambda *a: None
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{s.server_port}/index.html"
    s.shutdown()


@pytest.fixture()
def page(url):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROME") or None)
        ctx = b.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
        pg = ctx.new_page()
        pg.errors = []
        pg.on("pageerror", lambda e: pg.errors.append(str(e)))
        pg.route("**/fonts.g*/**", lambda r: r.abort())
        pg.add_init_script(ANSWERS)
        pg.add_init_script((ROOT / "mock_claude.js").read_text(encoding="utf-8"))
        pg.goto(url)
        yield pg
        assert pg.errors == []
        b.close()


def shot(pg, name):
    if SHOTS:
        pg.wait_for_timeout(600)
        pg.screenshot(path=f"{SHOTS}/{name}.png", full_page=True)


def nxt(pg):
    pg.click('[data-act="wnext"]')


def store(pg, k):
    return pg.evaluate("k => window.__store[k]", k)


def to_step3(pg, cv=True):
    pg.wait_for_selector("#w-name")
    pg.fill("#w-name", "דנה לוי")
    pg.fill("#w-nameEn", "Dana Levi")
    pg.fill("#w-phone", "050-1234567")
    pg.fill("#w-email", "dana@example.com")
    nxt(pg)
    pg.wait_for_selector("#w-cvText")
    if cv:
        pg.fill("#w-cvText", "מנהלת חשבונות במשרד כהן, לפני כן במאפיית השחר")
    shot(pg, "2-cv")
    nxt(pg)
    pg.wait_for_selector("#w-want")
    pg.fill("#w-want", "הנהלת חשבונות")
    pg.fill("#w-areas", "חיפה, הקריות")
    pg.fill("#w-salary", "9000")
    pg.fill("#w-years", "4")
    pg.fill("#w-employer", 'משרד רו"ח כהן')


def test_full_first_run(page):
    page.wait_for_selector("#w-name")
    assert page.evaluate("Object.keys(window.__store).length") == 0, "nothing is written on load"
    assert not page.is_visible(".nav")
    nxt(page)
    assert "שם מלא" in page.inner_text('[role="alert"]')
    shot(page, "1-start")
    to_step3(page)
    shot(page, "3-want")
    nxt(page)
    page.click('[data-act="wplan"]')
    page.wait_for_selector("[data-wd]")
    assert page.input_value('[data-wd="0"]') == "הנהלת חשבונות"
    assert "מנהל חשבונות" in page.inner_text("#app")  # no slash or gender suffix
    page.fill("#wterm-1", "חשב שכר")
    page.press("#wterm-1", "Enter")
    shot(page, "4-directions")
    page.reload()  # nothing is lost: the plan and the draft come back
    page.wait_for_selector("[data-wd]")
    nxt(page)
    page.wait_for_selector('[data-act="wbank"]')
    assert store(page, "terms/d1")["label"] == "הנהלת חשבונות"
    assert store(page, "sites/s-drushim")["on"] is True
    assert store(page, "sites/s-greenhouse")["on"] is False  # not a tech search
    page.click('[data-act="wbank"]')
    page.wait_for_selector("[data-wi]")
    assert page.locator("[data-wi]").count() == 7  # the contact detail is not repeated
    page.uncheck('[data-wi="6"]')
    shot(page, "5-bank")
    nxt(page)
    page.wait_for_selector('[data-k="freq"]')
    page.click('[data-k="freq"][data-v="2"]')
    shot(page, "6-finish")
    nxt(page)
    page.wait_for_selector(".hero")
    assert page.is_visible(".nav")
    assert "נשאר צעד אחד" in page.inner_text("#app")
    shot(page, "7-overview")
    s = page.evaluate("window.__store")
    assert s["meta/setup"]["done"] and s["meta/setup"]["freq"] == 2
    assert "cvText" not in s["meta/setup"]["draft"]
    assert s["meta/profile"]["salary"] == "9000"
    assert s["meta/match"]["min"] == 60
    assert s["kb/c-email"]["he"] == "dana@example.com"
    assert not any("שגוי" in str(v) for v in s.values())

    # the search found a job
    page.evaluate("""() => { __put('meta/tasks',{at:1,freq:2,terms:['מנהל חשבונות']});
      __put('meta/lastRun',{at:Date.now(),added:1});
      __put('jobs/n1',{title:'מנהל/ת חשבונות',company:'Acme',location:'חיפה',status:0,dir:'d1',link:'https://example.com/12345',posted:'01.01.2027',postedN:20270101,createdAt:Date.now(),reqs:[{t:'ניסיון בחשבשבת',s:'y'},{t:'Excel',s:'y'},{t:'פריוריטי',s:'n'},{t:'אנגלית - יתרון',s:'n'}]}) }""")
    page.wait_for_selector('.job[data-open="n1"]')
    assert "נשאר צעד אחד" not in page.inner_text("#app")
    assert "67%" in page.inner_text('.job[data-open="n1"]')
    for tab in ("jobs", "sent", "cv", "kb", "insights"):
        page.click(f'.nb[data-tab="{tab}"]')
        page.wait_for_timeout(80)
        shot(page, f"8-{tab}")
    assert "פריוריטי" in page.inner_text("#app")
    assert "הנהלת חשבונות" in page.inner_text("#app")

    # a tailored CV with both jobs
    page.click('.nb[data-tab="jobs"]')
    page.click('.job[data-open="n1"] .jt')
    page.click('[data-act="cvopen"], [data-act="cv"]')
    page.click('[data-act="cvgo"]')
    page.wait_for_selector("#cvprev .cv-page")
    page.wait_for_function("document.querySelectorAll('#cvchecks .anr').length > 4")
    cv = page.inner_text("#cvwork")
    assert "דנה לוי" in cv and "מאפיית השחר" in cv and "פקידת משרד" in cv and "מעקב חובות" in cv
    assert page.locator("#cvchecks .rq.n").count() == 0, page.inner_text("#cvchecks")
    shot(page, "9-cv")
    for kind, head in (("pdf", b"%PDF"), ("docx", b"PK")):
        page.click(f'[data-act="cvdl"][data-v="{kind}"]')
        page.wait_for_function("k => window.__files.some(f => f.filename.endsWith(k))", arg=kind)
        f = page.evaluate("k => window.__files.find(f => f.filename.endsWith(k))", kind)
        assert f["filename"].startswith("Dana_Levi_CV")
        raw = base64.b64decode(f["b64"])
        assert raw.startswith(head)
        if SHOTS:
            Path(f"{SHOTS}/cv.{kind}").write_bytes(raw)
    assert "מאפיית השחר" in zipfile.ZipFile(io.BytesIO(raw)).read("word/document.xml").decode()
    prompts = " ".join(page.evaluate("window.__prompts"))
    assert "d1 = הנהלת חשבונות" in prompts

    # the search settings: a new term asks for an update, a new direction can be added
    page.keyboard.press("Escape")
    page.click('[data-act="settings"]')
    page.click('#sheet [data-act="srch"]')
    assert "מילות חיפוש חדשות" in page.inner_text("#sheet")
    page.fill("#dirname", "ניהול משרד")
    page.click('[data-act="diradd"]')
    page.wait_for_function("window.__store['terms/d3']")
    shot(page, "10-search")
    page.click('#sheet [data-act="close"]')
    page.click('[data-act="settings"]')
    page.click('[data-act="wedit"]')
    page.fill("#w-salary", "10000")
    page.click('[data-act="weditsave"]')
    page.wait_for_function("window.__store['meta/profile'].salary === '10000'")
    assert store(page, "terms/d1")["items"]  # editing details keeps the search


def test_without_claude_everything_can_be_filled_by_hand(url, page):
    page.add_init_script("window.__noSample = true")
    page.add_init_script((ROOT / "mock_claude.js").read_text(encoding="utf-8"))
    page.goto(url)
    to_step3(page, cv=False)
    nxt(page)
    page.click('[data-act="wplan"]')
    assert "לא זמין" in page.inner_text('[role="alert"]')
    page.click('[data-act="wmanual"]')
    nxt(page)
    assert "לפחות כיוון אחד" in page.inner_text('[role="alert"]')
    page.fill('[data-wd="0"]', "נהג")
    page.fill("#wterm-0", "נהג חלוקה")
    page.click('[data-act="wtermadd"]')
    nxt(page)
    page.wait_for_selector('[data-k="freq"]')  # no CV text: straight to the last step
    nxt(page)
    page.wait_for_selector(".hero")
    page.click('.nb[data-tab="kb"]')
    assert "חסר עוד" in page.inner_text("#app")


def test_cv_text_from_the_chat_shows_up(page):
    to_step3(page, cv=False)
    page.click('[data-act="wback"]')
    page.wait_for_selector("#w-cvText")
    page.evaluate("() => { const s=window.__store['meta/setup']; __put('meta/setup',{...s,draft:{...s.draft,cvText:'טקסט מהצאט'}}) }")
    page.wait_for_function("document.querySelector('#w-cvText').value === 'טקסט מהצאט'")


def test_markup_in_data_stays_text(page):
    page.wait_for_selector("#w-name")
    bad = '<img src=x onerror="window.__xss=1">'
    page.evaluate("""b => { __put('terms/d1',{dir:'d1',label:b,items:[b],on:true,order:1}); __put('meta/insights',{skills:[{n:b,k:[b,'(']}]});
      __put('meta/profile',{years:b,areas:b}); __put('kb/c-name',{kind:'contact',he:b});
      __put('jobs/n1',{title:b,company:b,status:0,dir:'d1',reqs:[{t:b+' (',s:'n'}]}); __put('meta/setup',{done:true,kit:'1.0.0'}) }""", bad)
    page.wait_for_selector(".hero")
    for tab in ("jobs", "insights", "kb", "cv", "overview"):
        page.click(f'.nb[data-tab="{tab}"]')
        page.wait_for_timeout(60)
    page.click('[data-act="settings"]')
    page.click('#sheet [data-act="srch"]')
    page.wait_for_timeout(200)
    assert page.evaluate("window.__xss") is None
