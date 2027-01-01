/* CV export, loaded only when a CV is downloaded.
   PDF: drawn from the rendered A4 page, so it looks exactly like the preview. Text stays real text
   (embedded IBM Plex Sans Hebrew), so recruiters' systems (ATS) can read and search it.
   DOCX: written from the same CV view model as a plain one-column Word file. */
(function () {
  'use strict';
  const tagOf = (l) => (l === 'he' ? 'he-IL' : l === 'en' || !l ? 'en-US' : l);

  /* ---------- small helpers ---------- */
  const loaded = {};
  function loadScript(src) {
    return loaded[src] || (loaded[src] = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error('load ' + src)); };
      document.head.appendChild(s);
    }));
  }
  const fontCache = {};
  const fontBytes = (base, w) => fontCache[w] || (fontCache[w] = fetch(base + 'fonts/KitSans-' + w + '.ttf').then((r) => {
    if (!r.ok) { delete fontCache[w]; throw new Error('font ' + w); }
    return r.arrayBuffer();
  }));
  function colorOf(css) {
    const m = String(css || '').match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat);
    if (p.length > 3 && p[3] === 0) return null;
    return { r: p[0] / 255, g: p[1] / 255, b: p[2] / 255 };
  }
  const HEB = /[֐-׿יִ-ﭏ]/;
  const LTR = /[A-Za-zÀ-ɏ]/;
  const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<' };
  const OPEN = '([{<', CLOSE = ')]}>';

  /* Which brackets the browser shows mirrored in a right-to-left paragraph.
     A simplified version of the Unicode bidi rule for bracket pairs (N0):
     Hebrew inside -> right-to-left (mirrored); only Latin inside and Latin just before it -> left-to-right;
     anything else follows the paragraph (right-to-left, mirrored). */
  function mirroredIndexes(text) {
    const out = new Set(), stack = [];
    const strongBefore = (i) => { for (let k = i - 1; k >= 0; k--) { if (HEB.test(text[k])) return 'R'; if (LTR.test(text[k])) return 'L'; } return 'R'; };
    const pairs = [];
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (OPEN.includes(c)) stack.push(i);
      else if (CLOSE.includes(c)) { for (let s = stack.length - 1; s >= 0; s--) { if (OPEN.indexOf(text[stack[s]]) === CLOSE.indexOf(c)) { pairs.push([stack[s], i]); stack.length = s; break; } } }
    }
    const paired = new Set();
    for (const [a, b] of pairs) {
      paired.add(a); paired.add(b);
      const inner = text.slice(a + 1, b);
      let rtl = true;
      if (!HEB.test(inner) && LTR.test(inner)) rtl = strongBefore(a) !== 'L';
      if (rtl) { out.add(a); out.add(b); }
    }
    for (let i = 0; i < text.length; i++) if ((OPEN + CLOSE).includes(text[i]) && !paired.has(i)) out.add(i);
    return out;
  }

  /* Direction of each character, as the browser lays it out: Hebrew is right-to-left (R), Latin letters and
     digits left-to-right (L); spaces and punctuation take the direction around them, or the paragraph's. */
  function directions(text, rtl) {
    const d = [...text].map((c) => (HEB.test(c) ? 'R' : /[A-Za-z0-9À-ɏ]/.test(c) ? 'L' : 'N'));
    const para = rtl ? 'R' : 'L';
    for (let i = 0; i < d.length; i++) {
      if (d[i] !== 'N') continue;
      let a = para, b = para;
      for (let k = i - 1; k >= 0; k--) if (d[k] !== 'N') { a = d[k]; break; }
      for (let k = i + 1; k < d.length; k++) if (d[k] !== 'N') { b = d[k]; break; }
      d[i] = a === b ? a + '?' : para + '?';
    }
    return d.map((x) => x[0]);
  }

  /* ---------- PDF ---------- */
  async function pdf(pageEl, meta) {
    const base = meta.base || '';
    if (!window.PDFLib) await loadScript(base + 'vendor/pdf-lib.min.js');
    if (!window.fontkit) await loadScript(base + 'vendor/fontkit.umd.min.js');
    const { PDFDocument, rgb, PDFName, PDFString, beginMarkedContent, endMarkedContent, pushGraphicsState, popGraphicsState, setFillingRgbColor, beginText, endText, setFontAndSize, moveText, showText } = window.PDFLib;
    const doc = await PDFDocument.create();
    doc.registerFontkit(window.fontkit);
    const fonts = {};
    for (const w of [400, 500, 600, 700]) fonts[w] = await doc.embedFont(await fontBytes(base, w), { subset: true });
    const keys = new Map();
    let page; // set below; font keys are page resources
    const keyOf = (f) => { if (!keys.has(f)) keys.set(f, page.node.newFontDictionary(f.name, f.ref)); return keys.get(f); };
    const A = 1025 / 1000; // font ascent (hhea), the baseline sits this far below the top of each glyph box
    const letter = pageEl.classList.contains('letter');
    const W = letter ? 612 : 595.28, H = letter ? 792 : 841.89;
    page = doc.addPage([W, H]);
    const pr = pageEl.getBoundingClientRect();
    const k = W / pr.width;
    const X = (x) => (x - pr.left) * k, Y = (y) => H - (y - pr.top) * k;
    const pdfColor = (c) => rgb(Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b));

    // 1) boxes: backgrounds, round dots and borders, in document order
    for (const el of pageEl.querySelectorAll('*')) {
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (!r.width || !r.height || cs.visibility === 'hidden') continue;
      const bg = colorOf(cs.backgroundColor);
      if (bg) {
        const round = parseFloat(cs.borderTopLeftRadius) >= Math.min(r.width, r.height) / 2 - 0.5;
        if (round) page.drawEllipse({ x: X(r.left + r.width / 2), y: Y(r.top + r.height / 2), xScale: r.width * k / 2, yScale: r.height * k / 2, color: pdfColor(bg) });
        else page.drawRectangle({ x: X(r.left), y: Y(r.bottom), width: r.width * k, height: r.height * k, color: pdfColor(bg) });
      }
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
        const bw = parseFloat(cs['border' + side + 'Width']);
        if (!bw || cs['border' + side + 'Style'] === 'none') continue;
        const c = colorOf(cs['border' + side + 'Color']);
        if (!c) continue;
        let x0 = r.left, y0 = r.top, ww = r.width, hh = r.height;
        if (side === 'Top') hh = bw;
        else if (side === 'Bottom') { y0 = r.bottom - bw; hh = bw; }
        else if (side === 'Left') ww = bw;
        else { x0 = r.right - bw; ww = bw; }
        page.drawRectangle({ x: X(x0), y: Y(y0 + hh), width: ww * k, height: hh * k, color: pdfColor(c) });
      }
    }

    // 2) text: every character where the browser put it, joined into runs in visual (left-to-right) order
    const range = document.createRange();
    const walker = document.createTreeWalker(pageEl, NodeFilter.SHOW_TEXT);
    let node, runs = 0;
    while ((node = walker.nextNode())) {
      const t = node.data;
      if (!t.trim()) continue;
      const el = node.parentElement, cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const px = parseFloat(cs.fontSize), fw = parseFloat(cs.fontWeight) || 400;
      const font = fonts[fw >= 650 ? 700 : fw >= 550 ? 600 : fw >= 450 ? 500 : 400];
      const color = colorOf(cs.color) || { r: 0, g: 0, b: 0 };
      const rtl = cs.direction === 'rtl';
      const mirror = rtl ? mirroredIndexes(t) : new Set();
      const dir = directions(t, rtl);
      const chars = [];
      for (let i = 0; i < t.length; i++) {
        const code = t.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff) { i++; continue; } // no astral characters in a CV
        range.setStart(node, i); range.setEnd(node, i + 1);
        const rc = range.getClientRects()[0];
        if (!rc || rc.width < 0.01) continue;
        chars.push({ c: mirror.has(i) && dir[i] === 'R' ? MIRROR[t[i]] : t[i], d: dir[i], l: rc.left, r: rc.right, top: rc.top });
      }
      // lines: same glyph-box top (within half a pixel)
      const lines = [];
      for (const ch of chars) {
        let ln = lines.find((x) => Math.abs(x.top - ch.top) < 0.5);
        if (!ln) lines.push((ln = { top: ch.top, cs: [] }));
        ln.cs.push(ch);
      }
      for (const ln of lines) {
        ln.cs.sort((a, b) => a.l - b.l);
        // The preview turns kerning off, so a left-to-right run drawn as one string lands every glyph where the
        // browser put it. A right-to-left (Hebrew) run is written the way Chrome writes it: glyph by glyph in
        // visual order, each at its own position, inside a ReversedChars mark, so text extractors (and the
        // applicant tracking systems built on them) read the Hebrew in its real order.
        let run = null;
        const flush = () => {
          if (run && run.s.trim()) {
            const y = Y(ln.top + A * px), size = px * k;
            if (run.d === 'R') {
              const ops = [pushGraphicsState(), setFillingRgbColor(Math.min(1, color.r), Math.min(1, color.g), Math.min(1, color.b)), beginText(), setFontAndSize(keyOf(font), size), beginMarkedContent('ReversedChars'), moveText(X(run.xs[0]), y)];
              for (let i = 0; i < run.cs.length; i++) {
                ops.push(showText(font.encodeText(run.cs[i])));
                if (i < run.cs.length - 1) ops.push(moveText((run.xs[i + 1] - run.xs[i]) * k, 0));
              }
              ops.push(endMarkedContent(), endText(), popGraphicsState());
              page.pushOperators(...ops);
            } else {
              page.drawText(run.s, { x: X(run.l), y, size, font, color: pdfColor(color) });
            }
            runs++;
          }
          run = null;
        };
        for (const ch of ln.cs) {
          if (run && (ch.l - run.r > 0.6 || ch.d !== run.d)) flush();
          if (!run) run = { s: '', l: ch.l, r: ch.l, d: ch.d, cs: [], xs: [] };
          run.s += ch.c; run.r = ch.r; run.cs.push(ch.c); run.xs.push(ch.l);
        }
        flush();
      }
    }

    // 3) links (email, LinkedIn, GitHub) stay clickable
    const ctx = doc.context, annots = [];
    for (const a of pageEl.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      if (!/^(https:|mailto:|tel:)/.test(href)) continue;
      for (const r of a.getClientRects()) {
        annots.push(ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [X(r.left), Y(r.bottom), X(r.right), Y(r.top)], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(href) } })));
      }
    }
    if (annots.length) page.node.set(PDFName.of('Annots'), ctx.obj(annots));

    doc.setTitle(meta.title || 'CV');
    doc.setAuthor(meta.author || '');
    if (meta.subject) doc.setSubject(meta.subject);
    if (meta.keywords && meta.keywords.length) doc.setKeywords(meta.keywords);
    doc.setCreator(meta.author || '');
    doc.setProducer('job tracker');
    if (meta.lang) doc.setLanguage(tagOf(meta.lang));
    const bytes = await doc.save();
    return { bytes, runs };
  }

  /* ---------- DOCX ---------- */
  const xe = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // split a line into runs of right-to-left text (with Hebrew) and left-to-right text, so Word orders them right
  function segments(text, rtl) {
    if (!rtl) return [{ t: text, rtl: false }];
    const out = [];
    const re = /[A-Za-z0-9À-ɏ][A-Za-z0-9À-ɏ.,:;/&+#'’\-_() ]*[A-Za-z0-9À-ɏ)+#]|[A-Za-z0-9À-ɏ]/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push({ t: text.slice(last, m.index), rtl: true });
      out.push({ t: m[0], rtl: false });
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push({ t: text.slice(last), rtl: true });
    return out;
  }
  function runs(text, o) {
    const rtl = !!o.rtl;
    // **bold** spans
    const parts = String(text).split(/(\*\*[^*]+\*\*)/).filter((x) => x !== '');
    let x = '';
    for (const p of parts) {
      const bold = /^\*\*[^*]+\*\*$/.test(p);
      const s = bold ? p.slice(2, -2) : p;
      for (const seg of segments(s, rtl)) {
        const b = bold || o.bold;
        x += `<w:r><w:rPr>${b ? '<w:b/><w:bCs/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}${o.size ? `<w:sz w:val="${o.size}"/><w:szCs w:val="${o.size}"/>` : ''}${seg.rtl ? '<w:rtl/>' : ''}</w:rPr><w:t xml:space="preserve">${xe(seg.t)}</w:t></w:r>`;
      }
    }
    return x;
  }
  function para(inner, o) {
    o = o || {};
    const ppr = `${o.style ? `<w:pStyle w:val="${o.style}"/>` : ''}${o.num ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ''}${o.border ? '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="' + o.border + '"/></w:pBdr>' : ''}${o.keep ? '<w:keepNext/>' : ''}<w:spacing w:before="${o.before || 0}" w:after="${o.after || 0}"/>${o.rtl ? '<w:bidi/>' : ''}${o.jc ? `<w:jc w:val="${o.jc}"/>` : ''}`;
    return `<w:p><w:pPr>${ppr}</w:pPr>${inner}</w:p>`;
  }
  function docxXml(m) {
    const rtl = m.lang === 'he';
    const NAVY = '102A43', GREEN = '087A62', MUTED = '52667A';
    const rels = [];
    const link = (text, href) => {
      const id = 'rIdL' + (rels.length + 1);
      rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xe(href)}" TargetMode="External"/>`);
      return `<w:hyperlink r:id="${id}">${runs(text, { color: MUTED, size: 18 })}</w:hyperlink>`;
    };
    let b = '';
    b += para(runs(m.name, { bold: true, size: 44, color: NAVY, rtl }), { rtl, after: 40 });
    b += para(runs(m.headline, { size: 26, color: GREEN, rtl }), { rtl, after: 60 });
    b += para(m.contact.map((c, i) => (i ? runs('  |  ', { color: MUTED, size: 18 }) : '') + (c.href ? link(c.text, c.href) : runs(c.text, { color: MUTED, size: 18, rtl }))).join(''), { rtl, border: NAVY, after: 160 });
    for (const s of m.summary) b += para(runs('**' + s.lead + ':** ' + s.text, { rtl }), { rtl, num: true, after: 40 });
    if (m.goal) b += para(runs('**' + m.labels.goal + '** ' + m.goal, { rtl }), { rtl, before: 40, after: 120 });
    const head = (t) => para(runs(t, { bold: true, size: 24, color: NAVY, rtl }), { rtl, border: 'D5DEE8', keep: true, before: 200, after: 80 });
    b += head(m.labels.experience);
    b += para(runs(m.employer, { bold: true, size: 22, color: NAVY, rtl }) + runs('  ·  ' + m.dates, { color: MUTED, size: 19, rtl }), { rtl, keep: true });
    b += para(runs(m.title, { color: GREEN, rtl }), { rtl, keep: true, after: 60 });
    for (const g of m.groups) {
      b += para(runs(g.title, { bold: true, color: NAVY, rtl }), { rtl, keep: true, before: 100, after: 20 });
      for (const t of g.bullets) b += para(runs(t, { rtl }), { rtl, num: true, after: 20 });
    }
    for (const e of m.earlier || []) {
      b += para(runs(e.employer, { bold: true, size: 22, color: NAVY, rtl }) + (e.dates ? runs('  ·  ' + e.dates, { color: MUTED, size: 19, rtl }) : ''), { rtl, keep: true, before: 140 });
      if (e.title) b += para(runs(e.title, { color: GREEN, rtl }), { rtl, keep: e.bullets.length > 0, after: 40 });
      for (const t of e.bullets) b += para(runs(t, { rtl }), { rtl, num: true, after: 20 });
    }
    if (m.projects.length) {
      b += head(m.labels.projects);
      for (const p of m.projects) b += para(runs('**' + p.lead + ':** ' + p.text, { rtl }), { rtl, num: true, after: 20 });
    }
    if (m.skills.length) b += head(m.labels.skills);
    for (const s of m.skills) b += para(runs('**' + s.label + ':' + (rtl ? '\u200F' : '') + '** ' + s.items.join(', '), { rtl }), { rtl, after: 30 });
    if (m.education.length) b += head(m.labels.education);
    for (const e of m.education) b += para(runs('**' + e.lead + '**' + e.rest, { rtl }), { rtl, num: true, after: 20 });
    const sect = '<w:sectPr>' + (m.paper === 'letter' ? '<w:pgSz w:w="12240" w:h="15840"/>' : '<w:pgSz w:w="11906" w:h="16838"/>') + '<w:pgMar w:top="737" w:right="794" w:bottom="680" w:left="794" w:header="0" w:footer="0" w:gutter="0"/>' + (rtl ? '<w:bidi/>' : '') + '</w:sectPr>';
    const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${b}${sect}</w:body></w:document>`;
    const lang = tagOf(m.lang);
    const body = Math.max(18, Math.min(22, Math.round(20 * (m.scale || 1)) + 1)); // half-points: 9 to 11 pt
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:color w:val="243B53"/><w:sz w:val="${body}"/><w:szCs w:val="${body}"/><w:lang w:val="${lang}" w:eastAsia="en-US" w:bidi="he-IL"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`;
    const numbering = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="284" w:hanging="284"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:color w:val="${GREEN}"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
    const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdN" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${rels.join('')}</Relationships>`;
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xe(m.docTitle)}</dc:title><dc:creator>${xe(m.name)}</dc:creator><cp:keywords>${xe((m.keywords || []).join(', '))}</cp:keywords><dc:language>${lang}</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
    const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
    const pkgRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
    return [['[Content_Types].xml', types], ['_rels/.rels', pkgRels], ['word/document.xml', document], ['word/styles.xml', styles], ['word/numbering.xml', numbering], ['word/_rels/document.xml.rels', docRels], ['docProps/core.xml', core]];
  }

  /* a .docx is a ZIP of XML files; files are stored uncompressed, which every reader accepts */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function zip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let off = 0;
    const d = new Date(), dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const [name, text] of files) {
      const nb = enc.encode(name), data = enc.encode(text), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0, true); h.setUint16(8, 0, true);
      h.setUint16(10, dosTime, true); h.setUint16(12, dosDate, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nb.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), nb, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0, true); c.setUint16(10, 0, true);
      c.setUint16(12, dosTime, true); c.setUint16(14, dosDate, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, nb.length, true); c.setUint16(30, 0, true); c.setUint16(32, 0, true); c.setUint16(34, 0, true); c.setUint16(36, 0, true); c.setUint32(38, 0, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nb);
      off += 30 + nb.length + data.length;
    }
    const cdSize = central.reduce((a, b) => a + b.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
    const all = [...parts, ...central, new Uint8Array(e.buffer)];
    const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }
  function docx(model) { return zip(docxXml(model)); }

  window.CVX = { pdf, docx, mirroredIndexes };
})();
