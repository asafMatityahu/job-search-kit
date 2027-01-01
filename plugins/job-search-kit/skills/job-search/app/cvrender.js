/* CV page renderer: turns a CV view model into one A4 page in the green/white v5 style,
   then fits it to exactly one page (A4, or US Letter where that is the custom). The same page is shown as the preview and drawn into the PDF.
   One column, real text, standard section names: what applicant tracking systems (ATS) read best. */
(function () {
  'use strict';
  const FONT = (w) => `@font-face{font-family:'KitSans';font-style:normal;font-weight:${w};font-display:block;src:url(fonts/KitSans-${w}.ttf) format('truetype')}`;
  const CSS = [400, 500, 600, 700].map(FONT).join('') + `
.cv-page{--s:1;--g:1;--navy:#102a43;--ink:#243b53;--green:#087a62;--mint:#eff6f3;--rule:#d5dee8;--muted:#52667a;
 box-sizing:border-box;width:210mm;height:297mm;padding:13mm 14mm 11mm;overflow:hidden;background:#fff;color:var(--ink);
 font-family:'KitSans',Arial,sans-serif;font-size:calc(10pt*var(--s));line-height:1.42;text-align:start;
 font-kerning:none;font-feature-settings:"kern" 0,"liga" 0,"clig" 0,"calt" 0;font-variant-ligatures:none;letter-spacing:0;word-spacing:0;
 -webkit-text-size-adjust:none;text-size-adjust:none}
.cv-page.letter{width:215.9mm;height:279.4mm}
.cv-page *{box-sizing:border-box;margin:0;padding:0}
.cv-page a{color:inherit;text-decoration:none}
.cv-page strong{font-weight:600;color:var(--navy)}
.cv-hd{padding-bottom:calc(3mm*var(--g));border-bottom:1.3px solid var(--navy)}
.cv-name{font-size:calc(26pt*var(--s));line-height:1.1;font-weight:700;color:var(--navy)}
.cv-role{margin-top:calc(1.2mm*var(--s));font-size:calc(13pt*var(--s));line-height:1.25;color:var(--green);font-weight:500}
.cv-ct{margin-top:calc(1.6mm*var(--g));font-size:calc(9pt*var(--s));line-height:1.4;color:var(--muted)}
.cv-sep{color:#9fb3c8;padding:0 1.4mm}
.cv-hl{margin-top:calc(3.6mm*var(--g));background:var(--mint);border-inline-start:3px solid var(--green);padding:calc(2.6mm*var(--g)) 4.6mm calc(2.6mm*var(--g)) 4.2mm;font-size:calc(10.2pt*var(--s));line-height:1.45}
.cv-ul{list-style:none}
.cv-li{position:relative;padding-inline-start:3.8mm}
.cv-hl .cv-li{margin-bottom:calc(1.2mm*var(--g))}
.cv-dot{position:absolute;inset-inline-start:.5mm;top:.58em;width:1.4mm;height:1.4mm;border-radius:50%;background:var(--green)}
.cv-seek{margin-top:calc(1.6mm*var(--g))}
.cv-seek b{font-weight:600;color:var(--green)}
.cv-sec{margin-top:calc(4.2mm*var(--g))}
.cv-sh{display:flex;align-items:center;gap:3.4mm;font-size:calc(12pt*var(--s));line-height:1.3;font-weight:600;color:var(--navy);margin-bottom:calc(1.6mm*var(--g))}
.cv-rule{flex:1;height:1px;background:var(--rule)}
.cv-jh{display:flex;justify-content:space-between;align-items:baseline;gap:4mm}
.cv-emp{font-size:calc(11pt*var(--s));font-weight:600;color:var(--navy)}
.cv-dates{font-size:calc(9.3pt*var(--s));color:var(--muted);white-space:nowrap}
.cv-jt{font-size:calc(9.8pt*var(--s));color:var(--green);font-weight:500;margin-top:calc(.3mm*var(--g))}
.cv-grp{margin-top:calc(2.3mm*var(--g))}
.cv-gh{font-size:calc(9.9pt*var(--s));font-weight:600;color:var(--navy);line-height:1.35}
.cv-b .cv-li{padding-inline-start:3.5mm;margin-top:calc(.9mm*var(--g))}
.cv-b .cv-dot{inset-inline-start:.45mm;top:.62em;width:1.1mm;height:1.1mm}
.cv-ej{margin-top:calc(3mm*var(--g))}
.cv-sk{margin-top:calc(.9mm*var(--g))}
.cv-sk b,.cv-ed b{font-weight:600;color:var(--navy)}`;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // text from the model or the knowledge bank is escaped first; only **bold** becomes markup
  const inline = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const li = (inner) => `<li class="cv-li"><span class="cv-dot"></span>${inner}</li>`;
  const head = (t) => `<div class="cv-sh"><span>${esc(t)}</span><span class="cv-rule"></span></div>`;

  // a bare <bdi> takes its direction from the first letter, so a Hebrew text that opens with a Latin word came out reversed
  const hd = (t) => (/[\u0590-\u05FF]/.test(t) ? ' dir="rtl"' : '');
  function html(m) {
    const rtl = m.lang === 'he';
    const contact = m.contact.map((c) => (c.href ? `<a href="${esc(c.href)}" dir="ltr">${esc(c.text)}</a>` : `<span${/[A-Za-z0-9@]/.test(c.text) && rtl ? ' dir="ltr"' : ''}>${esc(c.text)}</span>`)).join('<span class="cv-sep">|</span>');
    return `<div class="cv-page${m.paper === 'letter' ? ' letter' : ''}" dir="${rtl ? 'rtl' : 'ltr'}" lang="${esc(m.lang)}"><div class="cv-in">
<header class="cv-hd"><div class="cv-name">${esc(m.name)}</div><div class="cv-role">${esc(m.headline)}</div><div class="cv-ct">${contact}</div></header>
<div class="cv-hl"><ul class="cv-ul">${m.summary.map((s) => li(`<strong>${esc(s.lead)}:</strong> ${inline(s.text)}`)).join('')}</ul>${m.goal ? `<div class="cv-seek"><b>${esc(m.labels.goal)}</b> ${inline(m.goal)}</div>` : ''}</div>
<section class="cv-sec">${head(m.labels.experience)}
<div class="cv-jh"><div class="cv-emp">${esc(m.employer)}</div><div class="cv-dates">${esc(m.dates)}</div></div>
<div class="cv-jt">${esc(m.title)}</div>
${m.groups.map((g) => `<div class="cv-grp"><div class="cv-gh">${esc(g.title)}</div><ul class="cv-ul cv-b">${g.bullets.map((b) => li(inline(b))).join('')}</ul></div>`).join('')}
${(m.earlier || []).map((e) => `<div class="cv-ej"><div class="cv-jh"><div class="cv-emp">${esc(e.employer)}</div><div class="cv-dates">${esc(e.dates)}</div></div>${e.title ? `<div class="cv-jt">${esc(e.title)}</div>` : ''}${e.bullets.length ? `<ul class="cv-ul cv-b">${e.bullets.map((b) => li(inline(b))).join('')}</ul>` : ''}</div>`).join('')}
</section>
${m.projects.length ? `<section class="cv-sec">${head(m.labels.projects)}<ul class="cv-ul cv-b">${m.projects.map((p) => li(`<strong>${esc(p.lead)}:</strong> ${inline(p.text)}`)).join('')}</ul></section>` : ''}
${m.skills.length ? `<section class="cv-sec">${head(m.labels.skills)}${m.skills.map((s) => `<p class="cv-sk"><b><bdi${hd(s.label)}>${esc(s.label)}</bdi>:</b> <bdi${hd(s.items.join(', '))}>${esc(s.items.join(', '))}</bdi></p>`).join('')}</section>` : ''}
${m.education.length ? `<section class="cv-sec">${head(m.labels.education)}<ul class="cv-ul cv-b cv-ed">${m.education.map((e) => li(`<b>${esc(e.lead)}</b>${esc(e.rest)}`)).join('')}</ul></section>` : ''}
</div></div>`;
  }

  function install() {
    if (document.getElementById('cvcss')) return;
    const st = document.createElement('style');
    st.id = 'cvcss'; st.textContent = CSS;
    document.head.appendChild(st);
  }
  async function fontsReady() {
    try { await Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 12px KitSans`, 'אA'))); } catch (e) { /* the page still renders with the fallback font */ }
  }

  /* Largest font scale (--s) at which everything fits on the page, then the largest spacing scale (--g)
     that still fits, so the page is filled to the bottom. The same idea as the desktop build script. */
  function fit(page) {
    const inner = page.querySelector('.cv-in');
    const set = (s, g) => { page.style.setProperty('--s', s); page.style.setProperty('--g', g); };
    const fits = () => { const cs = getComputedStyle(page); return inner.getBoundingClientRect().height <= page.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) + 0.5; };
    let lo = 0.84, hi = 1.06;
    set(lo, 1);
    if (!fits()) return { ok: false, s: lo, g: 1 };
    for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; set(mid, 1); if (fits()) lo = mid; else hi = mid; }
    const s = Math.floor(lo * 1000) / 1000;
    let glo = 1, ghi = 1.7;
    for (let i = 0; i < 14; i++) { const mid = (glo + ghi) / 2; set(s, mid); if (fits()) glo = mid; else ghi = mid; }
    const g = Math.floor(glo * 1000) / 1000;
    set(s, g);
    return { ok: true, s, g };
  }

  window.CVR = { html, install, fontsReady, fit, inline };
})();
