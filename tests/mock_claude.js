// A stand-in for window.claude: an in-memory database, canned answers and captured downloads. Tests only.
(() => {
  const store = window.__store = JSON.parse(sessionStorage.getItem('store') || '{}');
  const subs = [], save = () => sessionStorage.setItem('store', JSON.stringify(store));
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const col = (c) => ({ docs: Object.keys(store).filter((k) => k.startsWith(c + '/') && k.split('/').length === 2).map((k) => ({ id: k.split('/')[1], data: () => copy(store[k]) })) });
  const fire = (c) => subs.filter((s) => s.c === c).forEach((s) => setTimeout(() => s.f(col(c)), 0));
  window.__put = (k, v) => { store[k] = v; save(); fire(k.split('/')[0]); };
  const db = {
    doc: (p) => ({
      set: async (d) => { store[p] = copy(d); save(); fire(p.split('/')[0]); },
      update: async (d) => { if (!store[p]) throw { code: 'not_found' }; Object.assign(store[p], copy(d)); save(); fire(p.split('/')[0]); },
      delete: async () => { delete store[p]; save(); fire(p.split('/')[0]); },
    }),
    collection: (c) => ({ onSnapshot: (f) => { subs.push({ c, f }); setTimeout(() => f(col(c)), 5); } }),
  };
  window.__prompts = []; window.__files = [];
  const answer = (p) => {
    const A = window.__answers;
    window.__prompts.push(p);
    if (p.includes('setting up an automatic job search')) return A.plan;
    if (p.includes('You turn what a person wrote')) return A.bank;
    if (p.includes('You compare one job posting')) return A.analysis;
    if (p.includes('You write a one-page CV')) return A.cv(store);
    throw new Error('unexpected prompt');
  };
  const sample = async () => ({ text: '' });
  sample.json = async (p) => copy(answer(p));
  sample.limits = async () => ({ webSearch: false });
  const caps = { db, sample: window.__noSample ? null : sample, downloads: { save: async ({ filename, data }) => { window.__files.push({ filename, b64: btoa(String.fromCharCode(...new Uint8Array(await data.arrayBuffer()))) }); } } };
  window.claude = { use: async (n) => caps[n] || null };
})();
