/* Vágó Takács Gábor Szimulátor 3000, élő hangú változat. A kérdést mindig az app választja és teszi ki a kijelzőre,
   a beszélgetést az OpenAI beszélő modellje viszi. A kapcsolat az elo.js-ben, a válaszértés a logic.js-ben van. */
{
  const L = window.Logic, Elo = window.Elo, wait = Elo.wait;
  const $ = id => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null && k !== false)); return n; };
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const LS = 'kviz.elo.v1', KEY = 'kviz.elo.kulcs';

  // ---------- állapot és mentés (minden ezen a telefonon marad) ----------
  const cfg = { model: 'gpt-realtime-2.1', voice: 'cedar', rate: 1, gap: 5, read: false, barge: true, slow: false, zing: 'neha', cost: 0 };
  let bank = [], pics = {}, gen = [];
  const byId = new Map(), log = new Map();     // log: kérdésazonosító -> {i,g,v,t}; v: 1 jó, 0 rossz, 2 passz
  const SEEN = new Set('1wjycrv 10jchay zgp585 189y9ob 1xlcfw5 14t7zgx 1998vr7 1itzske 7b7e3h 17ay6b5 1vcf0e0 yk99r7 eq9i61'.split(' '));             // a korábbi változatban már elhangzott kérdések
  let mine = [], curId = null, good = 0, total = 0, miss = 0;
  let zings = [];                               // az utolsó beszólások, hogy ne ismételje őket
  const ls = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const save = () => ls.set(LS, { cfg, log: [...log.values()], gen, cur: curId, zings });
  const addGen = q => { if (q?.i && !byId.has(q.i)) { byId.set(q.i, q); gen.push(q); L.learn(q); } };
  function record(e) {
    e.t = Date.now(); log.set(e.i, e);
    const n = mine.findIndex(m => m.i === e.i); if (n >= 0) mine[n] = e; else mine.push(e);
    save();
  }
  const key = () => ls.get(KEY, '');
  let costT; Elo.spent = d => { cfg.cost += d; clearTimeout(costT); costT = setTimeout(save, 1500); if ($('dSet').open) money(); };

  // ---------- új kérdések az internetről ----------
  const TOPICS = () => [...new Set(bank.map(q => q.t))];
  const left = () => [...bank, ...gen].filter(q => !log.has(q.i) && !SEEN.has(q.i));
  const maker = { run: null, retry: 0, note: '' };
  function make() {
    if (maker.run) return maker.run;
    if (!key()) return Promise.resolve(0);
    maker.note = 'Új kérdéseket keresek az interneten…'; poolInfo();
    maker.run = makeBatch().then(n => { maker.note = n ? `${n} új kérdés érkezett.` : 'Most nem találtam megbízható új kérdést.'; maker.retry = n ? 0 : Date.now() + 3e5; return n; },
      e => { Elo.note('új kérdések: ' + e.message); maker.note = 'Az új kérdések keresése most nem sikerült. ' + (ERR[e.code]?.[1] || ''); maker.retry = Date.now() + 3e5; return 0; })
      .finally(() => { maker.run = null; poolInfo(); });
    return maker.run;
  }
  const S = { type: 'string' }, arr = items => ({ type: 'array', items }), obj = p => ({ type: 'object', properties: p, required: Object.keys(p), additionalProperties: false });
  async function makeBatch() {
    const have = left(), cnt = t => have.filter(q => q.t === t).length + Math.random();
    const topics = TOPICS().sort((a, b) => cnt(a) - cnt(b)).slice(0, 6), all = [...bank, ...gen];
    const used = all.filter(q => topics.includes(q.t)).map(q => `- ${q.q} (${q.a})`).join('\n');
    const raw = await Elo.json(key(), `Magyar nyelvű, szóbeli általános műveltségi kvízhez kellenek új kérdések.
Keress a weben megbízható forrásokat (lexikon, múzeum, egyetem, hivatalos oldal), és minden tényt ellenőrizz.
Írj összesen 12 kérdést, ebből a hat témakörből kettőt-kettőt: ${topics.join('; ')}.
Szabályok:
- Egyetlen, egyértelmű, időtálló, rövid helyes válasz létezzen (név, hely, szám, fogalom, legfeljebb 4 szó). Ne kérdezz olyat, ami változhat vagy vitatott.
- A válasz vagy annak töve NE szerepeljen se a kérdésben, se az átfogalmazásban.
- Fül után is érthető, egymondatos kérdés, helyes, természetes magyarsággal, közepes nehézséggel.
- Ne adj válaszlehetőségeket.
- Ne ismételd meg ezeket, és ne kérdezz rá ugyanarra a tényre:
${used}
Mezők: t: témakör, pontosan a fenti nevek egyike; q: kérdés; r: ugyanaz a kérdés egészen más megközelítésből, ugyanazzal a válasszal; a: helyes válasz; k: további elfogadható alakok; d: két rövid mondat érdekes háttér a válaszról; s: a forrás https címe; w: annak a magyar Wikipédia-szócikknek a pontos címe, amelynek a képe a választ mutatja.
Kimenet: csak JSON, {"kerdesek":[...]}`, { web: true, effort: 'medium', schema: obj({ kerdesek: arr(obj({ t: S, q: S, r: S, a: S, k: arr(S), d: S, s: S, w: S })) }) });
    const fresh = [], list = Array.isArray(raw) ? raw : raw?.kerdesek;
    for (const x of Array.isArray(list) ? list : []) {
      const s = k => String(x?.[k] ?? '').replace(/\s+/g, ' ').trim();
      const it = { t: topics.includes(s('t')) ? s('t') : topics[0], q: s('q'), r: s('r'), a: s('a').replace(/\.$/, ''), k: (Array.isArray(x?.k) ? x.k : []).map(v => String(v).trim()).filter(v => v && v.length < 60).slice(0, 10), d: s('d').slice(0, 420), s: /^https:\/\/\S+$/.test(s('s')) ? s('s') : '' };
      it.i = 'g' + L.hash(it.q);
      if (it.q.length < 12 || it.q.length > 260 || it.r.length < 12 || !it.a || it.a.length > 60 || !it.d) continue;
      if (L.leaks(it.q, it) || L.leaks(it.r, it) || L.command(it.a)) continue;
      if ([...all, ...fresh].some(o => o.i === it.i || L.similar(o.q, it.q) >= .75 && L.match(o.a, it) || L.similar(o.q, it.q) >= .95)) continue;
      it.w = s('w'); fresh.push(it);
    }
    if (!fresh.length) return 0;
    // Vakpróba: a válaszok nélkül is ugyanaz jön ki? Csak az egyértelmű kérdés marad.
    const ans = await Elo.json(key(), `Válaszolj röviden, magyarul ezekre a kvízkérdésekre. Ha egy kérdésre több helyes válasz is lehet, vagy nem vagy biztos benne, írj üres szöveget.
${fresh.map((q, n) => `${n + 1}. ${q.q}`).join('\n')}\nKimenet: csak JSON, {"valaszok":[...]}, pontosan ${fresh.length} szöveggel, sorrendben.`, { schema: obj({ valaszok: arr(S) }) });
    const v = Array.isArray(ans) ? ans : ans?.valaszok, keep = fresh.filter((q, n) => v?.[n] && L.match(String(v[n]), q));
    await Promise.all(keep.map(async q => { const w = q.w; delete q.w; if (w) q.p = await wikiPic(w).catch(() => null); }));
    keep.forEach(addGen); save();
    return keep.length;
  }
  /** A szócikk szabadon használható képe a magyar Wikipédiáról. */
  async function wikiPic(title) {
    const r = await fetch('https://hu.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', titles: title, prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: 960, redirects: 1, format: 'json', origin: '*' }));
    const p = Object.values((await r.json()).query?.pages || {})[0]; if (!p?.thumbnail || !p.pageimage) return null;
    return { src: p.thumbnail.source, u: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(p.pageimage) };
  }

  // ---------- megjelenés ----------
  const cards = $('cards'); let count = 0;
  const label = { speak: 'Beszélek', listen: 'Figyelek, ráérsz', hear: 'Hallgatlak', check: 'Gondolkodom', pause: 'Szünet', start: 'Készen állok', after: '' };
  function phase(p, note, sub = '') {
    document.body.dataset.ph = state.ph = p; document.body.toggleAttribute('data-type', !state.mic);
    if (state.it) delete document.body.dataset.v;
    $('stat').textContent = note || (p === 'listen' && !state.mic ? 'Írd be a választ' : label[p]); $('heard').textContent = sub;
    draw(); $('eye').setAttribute('aria-label', p === 'pause' ? 'Folytatás' : p === 'speak' ? 'Beszéd megszakítása' : p === 'after' ? 'Következő kérdés' : 'Szünet');
  }
  // Pontokból álló hullámforma: beszédnél fehér, a te hangodnál narancs, figyelés közben egy lassú jel fut végig.
  const wave = { cv: $('wave'), n: 0 };
  function draw() {
    const cv = wave.cv, w = cv.clientWidth, h = cv.clientHeight, k = Math.min(devicePixelRatio || 1, 3); if (!w) return;
    if (cv.width !== Math.round(w * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); }
    const g = cv.getContext('2d'), st = 5, cols = Math.floor(w / st), mid = h / 2, max = Math.floor(mid / st), ph = state.ph, t = still ? 7 : wave.n; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
    for (let x = 0; x < cols; x++) {
      const u = x / cols, env = Math.sin(Math.PI * u), pulse = Math.exp(-(((u * 1.3 - .15) - (t % 60) / 60) ** 2) * 260);
      const noise = Math.abs(Math.sin(x * .9 + t * .8) * Math.sin(x * .37 - t * .53)), a = ph === 'speak' || ph === 'hear' ? noise * env * 1.5 : ph === 'listen' ? pulse * .8 : ph === 'check' ? .35 * Math.abs(Math.sin(x * .5 - t * .5)) : 0;
      const hot = ph === 'hear' || ph === 'listen' && pulse > .25; g.fillStyle = hot ? '#ff5426' : ph === 'pause' ? '#6d6863' : '#f6f1ea';
      const n = Math.round(a * max); for (let y = -n; y <= n; y++) { g.beginPath(); g.arc(x * st + 2.5, mid + y * st, 1.35, 0, 7); g.fill(); }
    }
  }
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  setInterval(() => { if (document.hidden || state.ph === 'start') return; wave.n++; if (!still && !['pause', 'after'].includes(state.ph)) draw(); }, 70);
  addEventListener('resize', () => draw());
  const score = () => {
    $('score').textContent = `${good} / ${total}`; $('score').style.fontSize = total > 99 ? '19px' : total > 9 ? '24px' : '';
    $('run').replaceChildren(...Array.from({ length: 24 }, (_, n) => { const e = mine.slice(-24)[n]; return el('i', { className: !e ? '' : e.v === 1 ? 'ok' : e.v === 2 ? 'pass' : 'no' }); }));
  };
  function poolInfo() {
    $('pool').textContent = `Még ${left().length} kérdés vár rád, eddig ${log.size} hangzott el.` + (maker.note ? ' ' + maker.note : '');
    $('bGen').disabled = !!maker.run || !key();
  }
  const credit = u => el('a', { href: u, target: '_blank', rel: 'noopener', textContent: 'Wikimedia Commons' });
  const openPic = u => el('a', { className: 'pill see', href: u, target: '_blank', rel: 'noopener', textContent: 'Kép megnyitása' });
  /** A kérdéshez tartozó kép: helyi fájl, vagy közvetlenül a Wikimedia Commonsról. */
  function picOf(it) {
    const p = pics[it.i] || it.p; if (!p) return null;
    if (p.f) return { src: 'kepek/' + p.f, u: p.u, c: p.c, t: p.t, whole: p.w };
    if (!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(p.u || '')) return null;
    return { src: /^https:\/\/upload\.wikimedia\.org\//.test(p.src || '') ? p.src : p.u.replace('/wiki/File:', '/wiki/Special:FilePath/') + '?width=960', u: p.u, whole: /\.(svg|png|gif)$/i.test(p.u) };
  }
  function picture(it) {
    const p = picOf(it); if (!p) return null;
    const img = el('img', { className: p.whole ? 'whole' : '', alt: p.t || it.a, src: p.src, decoding: 'async', referrerPolicy: 'no-referrer' });
    const cap = el('figcaption', {}, (p.t ? p.t + '. ' : '') + 'Kép: ', p.c ? el('a', { href: p.u, target: '_blank', rel: 'noopener', textContent: p.c }) : credit(p.u));
    const fig = el('figure', {}, el('div', { className: 'pic' }, img), cap);
    img.onload = () => { const k = img.naturalWidth / img.naturalHeight; if (k < .62 || k > 2.3) img.className = 'whole'; };
    img.onerror = () => { cap.remove(); fig.replaceWith(openPic(p.u)); };
    return fig;
  }
  const VERD = v => v === 1 ? 'Helyes' : v === 2 ? 'Passz' : 'Nem talált';
  function result(it, e) {
    const src = it.s && el('p', { className: 'd' }, el('a', { href: it.s, target: '_blank', rel: 'noopener', textContent: 'Forrás' }));
    const pic = picture(it), cap = pic?.querySelector('figcaption');   // a leírás kerül közvetlenül a kép alá, a képaláírás a végére
    return el('div', { className: 'res ' + (e.v === 1 ? 'ok' : 'no') },
      el('div', { className: 'verd', textContent: VERD(e.v) }),
      e.g && e.v !== 2 && el('div', { className: 'said', textContent: `Ezt mondtad: ${e.g}` }),
      el('div', { className: 'ans dot', textContent: it.a }), pic, el('p', { className: 'd', textContent: it.d }), src, cap);
  }
  function card(it, e) {
    const c = el('article', { className: 'card tile' }, el('div', { className: 't lab' }, el('b', { className: 'dot', textContent: String(++count).padStart(3, '0'), ariaLabel: count + '. kérdés' }), el('span', { textContent: it.t })), el('h2', { textContent: it.q }));
    c.dataset.i = it.i; if (e) fill(c, it, e);
    return c;
  }
  function fill(c, it, e) {
    c.classList.add('done'); c.querySelector('.res')?.remove(); c.querySelector('.fix')?.remove();
    c.append(result(it, e));
    if (e.v === 0 && mine.some(m => m.i === it.i)) c.append(el('button', { className: 'fix', textContent: 'Mégis jól mondtam', onclick: () => { fix(c, it, e); } }));
  }
  // Safari az új kártya beszúrása után vissza tud ugrani az előzőre, ezért többször is ellenőrizzük, hogy a helyén van-e.
  let aim = null;
  const show = c => {
    aim = c; const go = () => { const x = c.offsetLeft - cards.offsetLeft; if (aim === c && Math.abs(cards.scrollLeft - x) > 2) cards.scrollTo({ left: x, behavior: 'instant' }); };
    go(); [40, 160, 400, 900].forEach(t => setTimeout(go, t));
  };
  for (const e of ['touchstart', 'wheel', 'pointerdown', 'keydown']) cards.addEventListener(e, () => { aim = null; }, { passive: true });
  const onLast = () => cards.scrollLeft > cards.scrollWidth - cards.clientWidth * 1.6;
  cards.addEventListener('scroll', () => { $('back').hidden = onLast() || state.ph === 'start'; }, { passive: true });
  $('back').onclick = () => show(cards.lastElementChild);


  // ---------- játékmenet ----------
  const state = { ph: 'start', it: null, card: null, last: null, mic: true, recent: [], asked: false, tries: 0, alt: 0, nudged: 0, zing: false, peek: false, hold: false, stop: false, re: 0, noise: 0, barge: true, cut: false };
  function choose() {
    const pool = left(); if (!pool.length) return null;
    if (curId && byId.has(curId) && !log.has(curId)) return byId.get(curId);
    const by = new Map(); pool.forEach(q => by.set(q.t, [...(by.get(q.t) || []), q]));
    let ts = [...by.keys()]; const far = ts.filter(t => !state.recent.slice(-Math.min(10, ts.length - 1)).includes(t)); if (far.length) ts = far;
    let r = Math.random() * ts.reduce((n, t) => n + by.get(t).length, 0);
    const t = ts.find(t => (r -= by.get(t).length) < 0) || ts[0];
    return pick(by.get(t));
  }

  const SESSION = () => ({
    type: 'realtime', model: cfg.model, output_modalities: ['audio'], instructions: window.Szerep, tools: window.Eszkozok, tool_choice: 'auto', parallel_tool_calls: false,
    reasoning: { effort: 'low' }, max_output_tokens: 2500,
    audio: {
      input: { noise_reduction: { type: 'far_field' }, turn_detection: { type: 'semantic_vad', eagerness: cfg.slow ? 'low' : 'auto', create_response: true, interrupt_response: true } },
      output: { voice: cfg.voice, speed: cfg.rate },
    },
    truncation: { type: 'retention_ratio', retention_ratio: .7, token_limits: { post_instructions: 7000 } },
  });
  const ERR = {
    key: ['Hibás kulcs', 'Az OpenAI nem fogadta el a kulcsot. A Beállításokban cseréld ki.'],
    refused: ['Nem engedett be', 'Az OpenAI elutasította a belépést. Ezt legtöbbször elírt kulcs vagy hiányzó egyenleg okozza.'],
    perm: ['Nincs jogosultság', 'Ez a kulcs nem használhatja a beszélő modellt. Hozz létre egy korlátozás nélküli kulcsot.'],
    quota: ['Elfogyott a keret', 'Az OpenAI-fiókodon nincs egyenleg. Tölts fel a Billing oldalon, utána koppints a nagy gombra.'],
    rate: ['Túl sok kérés', 'Várj egy percet, aztán koppints a nagy gombra.'],
    model: ['Nem elérhető modell', 'Ezt a hangmodellt a fiókod nem éri el. A Beállításokban válaszd a másikat.'],
    openai: ['Az OpenAI hibázott', 'Várj egy kicsit, aztán koppints a nagy gombra.'],
    net: ['Nincs kapcsolat', 'Nézd meg az internetet, aztán koppints a nagy gombra.'],
    'mic-denied': ['Nincs mikrofon', 'Engedélyezd a mikrofont: Beállítások, Alkalmazások, Safari, Mikrofon. Utána koppints újra.'],
    'mic-none': ['Nincs mikrofon', 'Ez a böngésző nem ad mikrofont. iPhone-on a Safariban nyisd meg az oldalt.'],
    'mic-busy': ['Foglalt a mikrofon', 'Zárd be a többi hangot használó alkalmazást, aztán koppints újra.'],
  };

  let gapT, nudgeT, idleT, dogT, offT, job = 0;
  const calm = () => { for (const t of [gapT, nudgeT, idleT, dogT]) clearTimeout(t); };
  /** Ha a várt válasz nem jön meg, újracsatlakozunk, hogy ne maradjon néma csend. */
  const dog = (ms = 15000) => { clearTimeout(dogT); dogT = setTimeout(() => { Elo.note('nem jött válasz'); again('csend'); }, ms); };
  /** Beszólás, ha most épp jön egy (a véletlen dönt); a kimondott szöveget a done() jegyzi fel. */
  const zing = what => { const z = window.Beszolas.kell(what, cfg.zing, zings); state.zing = !!z; return z; };
  const tell = (text, opts) => { calm(); Elo.item('system', '[APP] ' + text); Elo.speak(opts || { tool_choice: 'none' }); dog(); };

  async function connect() {
    const me = ++job; calm(); phase('check', 'Csatlakozom');
    try { await Elo.open({ key: key(), session: SESSION(), mic: state.mic }); return me === job; }
    catch (e) { if (me !== job || e.code === 'stop') return false; Elo.note(e.message); trouble(e.code); return false; }
  }
  function trouble(code) {
    const [a, b] = ERR[code] || ERR.openai; calm(); Elo.shut(); phase('pause', a, b);
    if (/^(key|refused)$/.test(code)) askKey(b);
  }
  /** Megszakadt vagy elnémult: legfeljebb háromszor magától újrakezdi, a kijelzőn lévő kérdéssel. */
  async function again(why) {
    if (['pause', 'start'].includes(state.ph)) return;
    if (why === 'mic') return trouble('mic-busy');
    if (++state.re > 3) return trouble('net');
    const me = ++job; calm(); Elo.shut(); phase('check', 'Újracsatlakozom'); await wait(state.re * 700); if (me !== job) return;
    if (await connect()) state.it ? ask('Megszakadt a kapcsolat, most folytatjuk. Egy félmondattal jelezd, hogy itt vagy újra.') : next();
  }
  Elo.dropped = again;

  const shown = () => state.card.querySelector('h2').textContent;
  /** A kijelzőn lévő kérdés felolvastatása. A kártya mindig előbb látszik, mint ahogy a hang megszólal. */
  function ask(intro = '') {
    const it = state.it; state.asked = false; state.tries++; show(state.card); phase('speak');
    tell(`NYITOTT KÉRDÉS
Témakör: ${it.t}
Kérdés: ${shown()}
Helyes válasz (titok, amíg nyitott a kérdés): ${it.a}
${it.k?.length ? 'Így is elfogadható: ' + it.k.map(s => s.replace(/^=/, '')).join(', ') + '\n' : ''}Háttér (csak a lezárás után mondható): ${it.d}
Teendő: ${intro} Mondd ki a témakört, aztán tedd fel a kérdést szó szerint, és utána maradj csendben.`, { tool_choice: 'none', reasoning: { effort: 'minimal' } });
  }
  async function next(intro = '') {
    calm(); if (!Elo.on && !await connect()) return;
    if (Elo.busy || Elo.playing) Elo.hush();
    if (left().length < 25 && !maker.run && Date.now() > maker.retry) make();
    let it = choose(); const me = ++job;
    if (!it) {
      state.it = null; phase('check', 'Új kérdéseket keresek', 'Ez egy-két perc');
      await make(); if (me !== job) return; it = choose();
      if (!it) return phase('pause', 'Elfogytak', 'Koppints a nagy gombra, és újra keresek');
    }
    Object.assign(state, { it, tries: 0, alt: 0, nudged: 0, peek: false, hold: false, last: null, zing: false }); state.recent.push(it.t); curId = it.i; save();
    state.card = card(it); state.card.classList.add('new'); cards.append(state.card); $('back').hidden = true;
    const p = picOf(it); if (p) Object.assign(new Image(), { referrerPolicy: 'no-referrer', src: p.src });
    ask(intro);
  }
  function listen() {
    calm(); phase('listen');
    if (state.nudged < 2) nudgeT = setTimeout(() => { state.nudged++; tell('A játékos régóta hallgat. ' + (zing('csend') || 'Egyetlen rövid mondattal kérdezd meg, megvan-e még, vagy kér egy kis segítséget.') + ' A választ ne áruld el, a kérdést ne ismételd meg, utána maradj csendben.'); }, state.nudged ? 75000 : 35000);
    idleT = setTimeout(() => { Elo.note('sokáig csend volt'); pause('Szünetet tartok', 'Rég nem hallottalak. A nagy gombbal folytatjuk'); }, 2.4e5);
  }
  /** Lezárt kérdés után: marad idő a képre és a leírásra, de közben lehet kérdezni is a témáról. */
  function after() {
    calm(); phase('after', state.hold ? 'Szólj, ha mehet' : 'Jön a következő', state.last ? VERD(state.last.e.v) + ': ' + state.last.it.a : '');
    if (!state.hold) gapT = setTimeout(next, cfg.gap * 1000); else idleT = setTimeout(() => pause(), 2.4e5);
  }
  /** Ha minden elcsendesedett, itt dől el, mi következik. */
  function settle() {
    if (['pause', 'start'].includes(state.ph) || !Elo.on || Elo.busy || Elo.playing || Elo.user || Elo.pend) return;
    if (state.stop) { state.stop = false; return pause(); }
    if (state.peek) { state.peek = false; show(state.card); }
    if (!state.it) return state.card ? after() : next();
    if (!state.asked && state.tries < 3) return ask();
    listen();
  }
  /** Lezárja a kérdést a kijelzőn és a naplóban. */
  function closeQ(v, given) {
    const it = state.it, e = { i: it.i, g: String(given || '').slice(0, 160), v }; calm(); state.it = null; curId = null; state.re = 0; state.noise = 0;
    total++; if (v === 1) good++; record(e); score(); fill(state.card, it, e); state.card.scrollTop = 0; show(state.card);
    state.last = { it, e, card: state.card }; document.body.dataset.v = v === 1 ? 'ok' : 'no'; phase('check', VERD(v), v === 1 ? '' : it.a);
    miss = v === 1 ? 0 : miss + 1;
    const z = zing(v === 1 ? 'jo' : miss > 2 && miss % 2 ? 'sorozat' : v === 2 ? 'passz' : 'rossz'), out = { dontes: ['ROSSZ', 'HELYES', 'PASSZ'][v], helyes_valasz: it.a };
    const base = v === 1 ? 'Nyugtázd egy nagyon rövid, száraz mondattal, hogy helyes.' : v === 2 ? `Mondd meg egy mondatban a helyes választ: ${it.a}.` : `Mondd meg röviden, hogy ez nem talált, és mondd ki a helyes választ: ${it.a}. Tehetsz hozzá egy félmondat magyarázatot.`;
    return { ...out, teendo: `${z || base}${cfg.read ? ` Utána mondd el röviden ezt a hátteret is: ${it.d}` : ''} Új kérdést ne tegyél fel, azt az app küldi.` };
  }
  const verdict = (v, given) => { if (Elo.busy || Elo.playing) Elo.hush(); tell(JSON.stringify(closeQ(v, given))); };
  function fix(c, it, e) { const n = { ...e, v: 1 }; record(n); good++; score(); fill(c, it, n); if (state.last?.it === it) { state.last.e = n; document.body.dataset.v = 'ok'; $('heard').textContent = ''; } }

  /** Amit a modell az appon keresztül tehet. Visszaadott null: nincs mit mondani, tovább figyelünk. */
  const CAN = {
    ertekel({ eredmeny, hallott }) {
      const it = state.it, h = String(hallott || ''); if (!it) return { hiba: 'Most nincs nyitott kérdés.', teendo: 'Reagálj egy rövid mondattal arra, amit a játékos mondott.' };
      let v = eredmeny === 'jo' ? 1 : eredmeny === 'passz' ? 2 : 0;
      if (v === 0 && h && L.match(h, it) && !L.isHedge(h)) v = 1;                                           // biztos egyezésnél az app dönt
      if (v === 1 && h && /^[\d\s.,−-]+$/.test(it.a) && !L.match(h, it) && L.toks(h).some(t => /^\d/.test(t))) v = 0;   // más szám nem lehet jó
      return closeQ(v, h);
    },
    atfogalmaz({ szoveg }) {
      const it = state.it; if (!it) return { hiba: 'Most nincs nyitott kérdés.' };
      const s = String(szoveg || '').trim(), q = ++state.alt === 1 || s.length < 12 || s.length > 260 || L.leaks(s, it) ? (shown() === it.r ? it.q : it.r) : s;
      state.card.querySelector('h2').textContent = q; show(state.card);
      return { teendo: 'Mondd ki szó szerint ezt, aztán maradj csendben: ' + q };
    },
    vezerles({ mit }) {
      if (mit === 'kovetkezo') { if (state.it) return closeQ(2, ''); setTimeout(next); return null; }
      if (mit === 'szunet') { state.stop = true; return { teendo: 'Egy félmondattal nyugtázd, hogy szünet van.' }; }
      if (mit === 'maradj') { state.hold = true; return { teendo: 'Mondd, hogy rendben, szóljon, ha mehet a következő.' }; }
      if (mit === 'allas') return { helyes: good, megvalaszolt: total, teendo: 'Mondd el az állást egy mondatban.' + (state.it ? ' Aztán emlékeztesd a nyitott kérdésre: ' + shown() : '') };
      const p = state.it ? state.card.previousElementSibling : (state.last?.card || state.card)?.previousElementSibling, q = p && byId.get(p.dataset.i);
      if (!q) return { teendo: 'Mondd meg, hogy nincs korábbi kérdés.' };
      state.peek = true; show(p);
      return { elozo_kerdes: q.q, helyes_valasz: q.a, hatter: q.d, teendo: 'Idézd fel két rövid mondatban.' + (state.it ? ' Aztán térj vissza a nyitott kérdéshez: ' + shown() : '') };
    },
    megis_jo() {
      const l = state.last; if (!l || l.e.v === 1) return { teendo: 'Mondd meg egy mondatban, hogy most nincs mit javítani.' };
      fix(l.card, l.it, l.e); return { dontes: 'ELFOGADVA', teendo: 'Ismerd el kelletlenül, egy rövid mondatban, hogy igaza van, és megkapta a pontot.' };
    },
    varj() {
      if (state.cut && ++state.noise >= 2 && state.barge) { state.barge = false; Elo.note('visszhang: beszéd közben nem figyelek'); }   // a saját hangja vagy zaj szakította félbe
      if (state.cut && state.it) state.asked = false;
      return null;
    },
  };

  Elo.handler = m => {
    const t = m.type; if (['pause', 'start'].includes(state.ph)) return;
    if (t === 'input_audio_buffer.speech_started') { calm(); state.cut = Elo.playing || Elo.busy; phase('hear'); idleT = setTimeout(() => again('beragadt'), 9e4); }
    else if (t === 'input_audio_buffer.speech_stopped') { clearTimeout(idleT); phase('check'); dog(); }
    else if (t === 'response.created') { clearTimeout(gapT); clearTimeout(nudgeT); dog(25000); }
    else if (t === 'output_audio_buffer.started') {
      calm(); const l = state.last; phase('speak', !state.it && l && document.body.dataset.v ? VERD(l.e.v) : '', !state.it && l && l.e.v !== 1 ? l.it.a : '');
      clearTimeout(offT); if (!state.barge || !cfg.barge) Elo.listen(false);
    }
    else if (t === 'output_audio_buffer.stopped' || t === 'output_audio_buffer.cleared') { clearTimeout(offT); offT = setTimeout(() => state.ph !== 'pause' && Elo.listen(true), state.barge && cfg.barge ? 0 : 250); settle(); }
    else if (t === 'response.done') done(m.response || {});
    else if (t === 'error' && ['session_expired', 'server_error'].includes(m.error?.code)) again(m.error.code);
  };
  function done(r) {
    const bad = r.status === 'failed' && r.status_details?.error;
    if (bad) { const c = bad.code || bad.type; return /quota|credit_balance/.test(c) ? trouble('quota') : /rate_limit/.test(c) ? trouble('rate') : again(c); }
    const said = (r.output || []).flatMap(o => o.content || []).map(c => c.transcript || '').join(' ');
    // akkor tekintjük feltettnek a kérdést, ha tényleg az hangzott el, vagy ha a játékos beleszólt
    if (state.it && !state.asked) state.asked = r.status === 'cancelled' || L.similar(shown(), said) >= .5;
    if (state.zing && said && r.status === 'completed') { state.zing = false; zings = [...zings, said.trim().slice(0, 140)].slice(-8); save(); }
    let talk = false;
    if (r.status !== 'cancelled') for (const f of (r.output || []).filter(o => o.type === 'function_call')) {
      let a = {}; try { a = JSON.parse(f.arguments || '{}'); } catch {}
      const out = CAN[f.name] ? CAN[f.name](a || {}) : { hiba: 'Nincs ilyen eszköz.' };
      Elo.result(f.call_id, out || { rendben: true }); if (out) talk = true;
    }
    if (talk) { Elo.speak({ tool_choice: 'none' }); dog(); }
    if (!talk) setTimeout(settle, 60);
  }

  function pause(note = 'Szünet', sub = 'A nagy gombbal folytatjuk') {
    job++; calm(); state.stop = false; Elo.hush(); Elo.listen(false); phase('pause', note, sub);
    idleT = setTimeout(() => { if (state.ph === 'pause') Elo.close(); }, 6e5);
  }
  async function resume() {
    calm(); wake(); Elo.unlock(); phase('check', 'Folytatjuk');
    if (!Elo.on) { state.re = 0; if (!await connect()) return; } else Elo.listen(true);
    state.it ? (state.tries = 0, ask('Folytatjuk a szünet után.')) : next();
  }
  function command(c) {
    if (c === 'szunet') return pause();
    const it = state.it; if (!it) return c === 'passz' ? next() : undefined;
    if (Elo.busy || Elo.playing) Elo.hush(); show(state.card); phase('speak');
    if (c === 'passz') return verdict(2, '');
    if (c === 'maskepp') return tell('A játékos átfogalmazást kért. ' + CAN.atfogalmaz({}).teendo);
    if (c === 'segits') return tell(`A játékos segítséget kért. Ezt mondd el neki természetesen, a választ ne áruld el: ${L.hint(it)}`);
    if (c === 'ismet') return tell('A játékos megkért, hogy ismételd meg. Mondd újra szó szerint, aztán maradj csendben: ' + shown());
    Elo.item('user', $('typed').value || c); Elo.speak(); dog();
  }

  // ---------- indulás ----------
  let lock;
  const wake = async () => { try { if (!lock || lock.released) lock = await navigator.wakeLock?.request('screen'); } catch {} };
  const msg = t => { $('msg').hidden = !t; $('msg').textContent = t || ''; };
  async function start(mic) {
    if (!key()) return askKey();
    state.mic = mic; state.re = 0; state.barge = true; Elo.unlock(); wake(); msg(''); $('go').disabled = true; $('goT').textContent = 'Csatlakozom…';
    const back = () => { $('go').disabled = false; $('goT').textContent = 'Kezdjük'; };
    try { await Elo.open({ key: key(), session: SESSION(), mic }); }
    catch (e) {
      Elo.note(e.message); back(); const [a, b] = ERR[e.code] || ERR.openai; msg(`${a}. ${b.replace('a nagy gombra', 'a Kezdjük gombra')}`);
      if (/^mic/.test(e.code)) $('goType').hidden = false; if (/^(key|refused)$/.test(e.code)) askKey(b); return;
    }
    back(); $('cover').hidden = true; score(); phase('check');
    next(log.size ? 'Köszönj vissza egy rövid, fanyar mondattal, mint aki nem örül túlzottan.' : 'Fogadd a játékost egy-két rövid, fanyar mondattal: te kérdezel, ő hangosan válaszol, és bármikor kérhet ismétlést vagy segítséget.');
  }
  $('go').onclick = () => start(true); $('goType').onclick = () => start(false);
  $('eye').onclick = () => {
    if (state.ph === 'pause') return resume();
    if (state.ph === 'after') return next();
    if (state.ph === 'speak') { state.asked = true; Elo.hush(); return; }
    pause();
  };
  const press = c => () => { if (state.ph === 'pause') return resume(); command(c); };
  $('bRep').onclick = press('ismet'); $('bAlt').onclick = press('maskepp'); $('bHint').onclick = press('segits'); $('bPass').onclick = press('passz');
  $('f').onsubmit = ev => {
    ev.preventDefault(); const s = $('typed').value.trim(); if (!s || !Elo.on) return;
    if (state.ph === 'pause') { wake(); Elo.unlock(); Elo.listen(true); phase('check'); }
    const it = state.it; if (it && L.match(s, it) && !L.isHedge(s)) verdict(1, s); else command(it && L.command(s) || s);
    $('typed').value = '';
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && !['start', 'pause'].includes(state.ph)) pause(); });
  addEventListener('keydown', ev => {
    if (/INPUT|SELECT/.test(ev.target.tagName) || document.querySelector('dialog[open]')) return;
    const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (d) { ev.preventDefault(); aim = null; cards.scrollBy({ left: d * cards.clientWidth, behavior: 'smooth' }); }
  });

  // ---------- lapok ----------
  const open = d => { if (!['start', 'pause'].includes(state.ph)) pause(); if (!d.open) d.showModal(); };
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
  document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
  function askKey(why = '') { $('dSet').open && $('dSet').close(); $('kTip').textContent = why; $('kKey').value = ''; open($('dKey')); }
  $('fKey').onsubmit = ev => {
    ev.preventDefault(); const k = $('kKey').value.replace(/\s+/g, '');
    if (!/^sk-[\w-]{20,}$/.test(k)) { $('kTip').textContent = 'Ez nem OpenAI-kulcs. A kulcs így kezdődik: sk-'; return; }
    ls.set(KEY, k); $('kKey').value = ''; $('dKey').close(); keyInfo(); msg('A kulcs elmentve ezen a telefonon. Mehet a játék.');
  };
  const keyInfo = () => { const k = key(); $('kInfo').textContent = k ? 'Mentve, a vége: ' + k.slice(-4) : 'Még nincs megadva'; $('bKey').textContent = k ? 'Csere' : 'Megadás'; $('bKeyDel').hidden = !k; };
  const money = () => { $('cost').textContent = cfg.cost.toLocaleString('hu', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' $'; };
  $('bKey').onclick = () => askKey(); $('bKeyDel').onclick = () => { localStorage.removeItem(KEY); Elo.close(); keyInfo(); };
  $('bSet').onclick = () => {
    $('sVoice').value = cfg.voice; $('sModel').value = cfg.model; $('sRate').value = cfg.rate; $('sGap').value = cfg.gap; $('sRead').checked = cfg.read; $('sBarge').checked = cfg.barge; $('sSlow').checked = cfg.slow; $('sZing').value = cfg.zing;
    keyInfo(); money(); poolInfo(); $('diag').textContent = Elo.notes.slice(-12).join('\n') || 'Még nincs bejegyzés.'; open($('dSet'));
  };
  // a hangot és a modellt csak új kapcsolat veszi át, ezért ilyenkor bontunk: a folytatás úgyis újracsatlakozik
  const bind = (id, k, get, fresh) => { $(id).onchange = e => { cfg[k] = get(e.target); save(); if (fresh) Elo.shut(); else if (k === 'rate') Elo.set({ audio: { output: { speed: cfg.rate } } }); }; };
  bind('sVoice', 'voice', t => t.value, true); bind('sModel', 'model', t => t.value, true); bind('sSlow', 'slow', t => t.checked, true);
  bind('sRate', 'rate', t => +t.value); bind('sGap', 'gap', t => +t.value); bind('sZing', 'zing', t => t.value); bind('sRead', 'read', t => t.checked); bind('sBarge', 'barge', t => t.checked);
  $('bGen').onclick = () => make();

  let rows = 60;
  function history() {
    const f = L.plain($('find').value.trim());
    const all = [...log.values()].sort((a, b) => b.t - a.t).map(e => [e, byId.get(e.i)]).filter(([, q]) => q && (!f || L.plain(q.q + ' ' + q.a + ' ' + q.t).includes(f)));
    $('hist').replaceChildren(...(all.length ? all.slice(0, rows).map(([e, q]) => {
      const d = el('details', {}, el('summary', {}, el('span', { className: e.v === 1 ? 'ok' : 'no', textContent: e.v === 1 ? '✓' : e.v === 2 ? '–' : '✕', ariaLabel: VERD(e.v) }), el('span', {}, q.q + ' ', el('b', { textContent: q.a }))));
      d.addEventListener('toggle', () => { if (d.open && d.children.length === 1) d.append(el('p', { textContent: q.d }), picture(q) || ''); });
      return d;
    }) : [el('p', { textContent: f ? 'Nincs ilyen kérdés.' : 'Itt gyűlnek majd a megválaszolt kérdések.' })]));
    $('bMore').hidden = all.length <= rows;
    const n = log.size, g = [...log.values()].filter(e => e.v === 1).length;
    $('sum').replaceChildren(...[['Kérdés', n], ['Helyes', n ? Math.round(100 * g / n) + '%' : '–'], ['Vár még', left().length]].map(([a, b]) => el('div', {}, el('span', { className: 'lab', textContent: a }), el('b', { className: 'dot', textContent: b }))));
  }
  $('bHist').onclick = () => { rows = 60; history(); open($('dHist')); };
  $('find').oninput = history; $('bMore').onclick = () => { rows += 100; history(); };

  // ---------- betöltés ----------
  (async () => {
    const saved = ls.get(LS, {}); Object.assign(cfg, saved.cfg);
    try {
      const j = f => fetch(f).then(r => { if (!r.ok) throw Error(f + ' ' + r.status); return r.json(); });
      [bank, pics] = await Promise.all([j('kerdesek.json'), j('kepek.json').catch(() => ({}))]);
    } catch (e) { console.error(e); msg('A kérdések nem töltődtek be. Frissítsd az oldalt.'); $('goT').textContent = 'Nem sikerült'; return; }
    bank.forEach(q => { byId.set(q.i, q); L.learn(q); });
    (saved.gen || []).forEach(addGen); (saved.log || []).forEach(e => log.set(e.i, e)); curId = saved.cur || null; zings = saved.zings || [];
    [...log.values()].sort((a, b) => a.t - b.t).slice(-60).forEach(e => { const q = byId.get(e.i); if (q) cards.append(card(q, e)); });   // a korábbi kérdések is visszalapozhatók
    count = log.size; const n = left().length; $('ringN').textContent = n; $('arc').setAttribute('stroke-dasharray', '0 5 '.repeat(Math.max(1, Math.round(48 * n / byId.size))) + '0 400'); score();
    $('go').disabled = false; $('goT').textContent = 'Kezdjük'; poolInfo(); keyInfo(); navigator.storage?.persist?.().catch(() => {});
    if (!window.RTCPeerConnection || !navigator.mediaDevices) msg('Ez a böngésző nem tud élő beszélgetést. iPhone-on a Safariban nyisd meg az oldalt.');
  })();
}
