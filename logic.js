/* Vágó Takács Gábor Szimulátor 3000 – a beszélt magyar válasz értelmezése. Böngészőben window.Logic, Node-ban module.exports. */
(function (root) {
  const ROMAN = { I: 1, V: 5, X: 10, L: 50 };
  const roman = s => [...s].reduce((n, c, i, a) => n + (ROMAN[c] < (ROMAN[a[i + 1]] || 0) ? -ROMAN[c] : ROMAN[c]), 0);
  const plain = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // ---- magyar számnevek -> számjegyek ----
  const ONES = [['kilenc', 9], ['nyolc', 8], ['harom', 3], ['ketto', 2], ['nulla', 0], ['negy', 4], ['egy', 1], ['ket', 2], ['het', 7], ['hat', 6], ['ot', 5]];
  const TENS = [['kilencven', 90], ['nyolcvan', 80], ['harminc', 30], ['negyven', 40], ['hatvan', 60], ['hetven', 70], ['huszon', 20], ['otven', 50], ['tizen', 10], ['husz', 20], ['tiz', 10]];
  const NUMEND = new Set(['', 'as', 'es', 'os', 'ast', 'est', 'ost', 'at', 'et', 'ot', 't', 'ban', 'ben', 'an', 'en', 'on', 'szor', 'szer', 'ra', 're', 'nal', 'nel', 'bol', 'tol', 'ig', 'kor', 'val', 'vel', 'edik', 'adik', 'odik', 'ik', 'dik', 'edike', 'adika', 'odika', 'edikan', 'adikan', 'odikan', 'edikaen', 'ediken', 'ad', 'ed', 'od', 'evente', 'eve', 'eves', 'evesen', 'evet', 'fele', 'szogu', 'szogletu', 'szog', 'oldalu', 'labu', 'jegyu']);
  function below1000(s) {
    let n = 0, r = s, hit = false;
    for (const [w, v] of ONES) if (v && r.startsWith(w + 'szaz')) { n = v * 100; r = r.slice(w.length + 4); hit = true; break; }
    if (!hit && r.startsWith('szaz')) { n = 100; r = r.slice(4); hit = true; }
    for (const [w, v] of TENS) if (r.startsWith(w)) { n += v; r = r.slice(w.length); hit = true; break; }
    for (const [w, v] of ONES) if (r.startsWith(w)) { n += v; r = r.slice(w.length); hit = true; break; }
    return hit ? [n, r] : null;
  }
  function numWord(w) {
    const special = { elso: 1, masodik: 2, harmadik: 3, ketszer: 2, haromszor: 3, null: 0, hatos: 6, hetes: 7, kettes: 2, harmas: 3, negyes: 4, hetet: 7, tizet: 10 };
    if (w in special) return special[w];
    let n = 0, r = w;
    const k = w.indexOf('ezer');
    if (k === 0) { n = 1000; r = w.slice(4); }
    else if (k > 0) {
      const a = below1000(w.slice(0, k));
      if (!a || a[1]) return null;
      n = a[0] * 1000; r = w.slice(k + 4);
    }
    if (k >= 0 && NUMEND.has(r)) return n;
    const b = below1000(r);
    return b && NUMEND.has(b[1]) ? n + b[0] : null;
  }

  // ---- kiejtés szerinti egységesítés ----
  const phon = w => /\d/.test(w) ? w : w
    .replace(/x/g, 'ksz').replace(/qu/g, 'kv').replace(/ph/g, 'f').replace(/th/g, 't').replace(/ck/g, 'k').replace(/ch/g, 'h')
    .replace(/w/g, 'v').replace(/ly/g, 'j').replace(/([^gnt])y/g, '$1i').replace(/(.)\1+/g, '$1');

  function toks(s) {
    s = String(s).replace(/[₀-₉]/g, c => c.charCodeAt(0) - 0x2080).replace(/[−–](?=\d)/g, 'mínusz ')
      .replace(/(^|\s)-(?=\d)/g, '$1mínusz ')
      .replace(/(^|\s)([IVXL]+)\.(?=\s|$)/g, (_, a, r) => a + roman(r));
    s = plain(s).replace(/(\d)[ \u00a0](?=\d{3}(\D|$))/g, '$1').replace(/\b(\d{1,3})\.(?=\d{3}(\D|$))/g, '$1').replace(/(\d)[.,:](?=\d)/g, '$1_')
      .replace(/[^a-z0-9_]+/g, ' ').trim()
      .replace(/\b([a-z]|ce|de|be|ka)(?: |-)vitamin/g, (_, l) => l[0] + 'vitamin');
    const raw = s ? s.split(' ') : [];
    return raw.map((w, i) => {
      if (/^\d+_?\d*$/.test(w)) return w;
      if (w === 'egy' && raw.length > 1) return w;
      const n = numWord(w);
      return n === null ? phon(w) : String(n);
    });
  }
  const ART = new Set(['a', 'az', 'es', 'egy']);
  const FILL = new Set(['hat', '6', 'hmm', 'hm', 'mm', 'oo', 'o', 'o', 'izé', 'ize', 'na', 'no', 'nos', 'szoval', 'szerintem', 'talan', 'azt', 'hiszem', 'gondolom', 'ugy', 'ez', 'lehet', 'hogy', 'valasz', 'valaszom', 'mondjuk', 'tipelek', 'aha', 'igen', 'jo', 'oke', 'szia', 'akkor', 'mondom', 'en', 'ugye', 'vajon', 'mi', 'is', 'ami', 'varj', 'varjal', 'varjunk', 'pilanat', 'gondolkodom', 'gondolkozom', 'gondolkodok', 'gondolkozok', 'had', 'gondolkodjak', 'gondolkozak', 'csak', 'meg', 'kicsit', 'mindjart', 'emlekszem', 'tudom', 'ezt', 'volt', 'erre', 'eszembe', 'jut'].concat([...ART]));
  const SUF = new Set(('a e i o ja je ai ei t at et ot k ak ek ok n an en on s as es os i ba be ban ben bol ra re rol tol na ne nal nel nak nek hoz hez al el val vel ert ig kent kor ul va ve ' +
    'ban ben je nek nak ei ek jet jat ot jaban jeben abol ebol aban eben anak enek uk uk unk ank enk juk aval evel aba ebe arol erol atol etol anal enel ahoz ehez okat eket akat akal ekel okal okal okrol ekrol').split(' '));

  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
      p = c;
    }
    return p[b.length];
  }
  const vocab = new Set(['kalium', 'kalcium', 'irak', 'iran', 'szlovakia', 'szlovenia', 'ausztria', 'ausztralia', 'manet', 'monet', 'niger', 'nigeria', 'neutron', 'proton', 'elektron']);
  const isNum = t => /^\d/.test(t);

  function tokEq(u, t, fuzzy) {
    if (u === t) return true;
    if (isNum(t) || isNum(u) || t.length < 3) return false;
    if (u.startsWith(t) && SUF.has(u.slice(t.length))) return true;
    if (!fuzzy || t.length < 6 || u[0] !== t[0]) return false;
    const max = t.length >= 11 ? 2 : 1;
    if (vocab.has(u)) return false;
    if (lev(u, t) <= max) return true;
    for (const n of [1, 2, 3]) {
      const c = u.slice(0, -n);
      if (c.length >= t.length - 1 && SUF.has(u.slice(-n)) && !vocab.has(c) && lev(c, t) <= max) return true;
    }
    return false;
  }
  const keyCache = new WeakMap();
  function keys(item) {
    let k = keyCache.get(item);
    if (!k) {
      // a „=” jellel kezdődő alak csak akkor jó, ha a játékos semmi mást nem mond mellé
      k = [item.a.replace(/\(.*?\)/g, ' '), ...(item.k || [])].map(s => {
        const t = toks(s.replace(/^=/, '')), c = t.filter(x => !ART.has(x)), out = c.length ? c : t;
        out.only = s[0] === '=';
        return out;
      }).filter(t => t.length);
      keyCache.set(item, k);
    }
    return k;
  }
  /** Szerepel-e a szövegben valamelyik elfogadott válasz? */
  function match(text, item, fuzzy = true) {
    const all = toks(text), us = [];
    let neg = false;
    for (const t of all) {
      if (t === 'nem') { neg = !(us.length && isNum(us[us.length - 1].t)); continue; } // „1525, nem, 1526” helyesbítés
      if (ART.has(t)) { if (!isNum(t)) us.push({ t, art: true }); continue; }
      us.push({ t, neg }); neg = false;
    }
    const nums = us.filter(u => isNum(u.t) && !u.neg);
    const said = us.filter(u => !u.art && !FILL.has(u.t)).length;
    return keys(item).some(k => {
      if (k.only && said > k.length) return false;
      if (k.length === 1 && isNum(k[0])) return nums.length > 0 && nums[nums.length - 1].t === k[0];
      return k.every(t => us.some(u => !u.neg && tokEq(u.t, t, fuzzy)));
    });
  }
  /** Elárulja-e a kérdés szövege a választ? */
  function leaks(question, item) {
    const us = toks(question).filter(t => !ART.has(t));
    return keys(item).some(k => k.every(t => us.some(u => tokEq(u, t, false))));
  }
  const learn = item => { for (const k of keys(item)) for (const t of k) if (t.length > 4) vocab.add(t); };

  /** Csak töltelékszó, hangos gondolkodás? Akkor tovább várunk. */
  const isFiller = text => toks(text).every(t => FILL.has(t));
  /** „Duna vagy Tisza” – egyetlen választ kérünk. */
  const isHedge = text => { const t = toks(text); return t.length <= 9 && t.indexOf('vagi') + t.indexOf('vagy') > -2 && !FILL.has(t[t.length - 1]) && !/^vag[yi]$/.test(t[t.length - 1]); };

  const CMD = [
    ['maskepp', /maskep|mashog|maskent|fogalmaz|mas szavak|nem ertem|egyszerubb|tedd fel mas/],
    ['ismet', /ismetel|ismetl|meg ?egyszer|mi volt a kerdes|mi a kerdes|nem hallottam|nem ertettem|hogy mondtad|mondd ujra|mond ujra|olvasd (fel )?ujra|^tessek|ujra a kerdes/],
    ['elozo', /elozo|lapozz vissza|menj vissza/],
    ['tobbet', /meselj|mondj (rola )?tobb|tobbet rola|bovebben/],
    ['allas', /hany pont|mennyi (az allas|pont)|mi az allas|hogy allok|hogy allunk/],
    ['segits', /segits|segitseg|segitene|tippet|kezdobetu|ravezet/],
    ['szunet', /^(szunet|allj|allj le|allj meg|stop|eleg|eleg volt|eleg lesz|hagyd abba|vege|fejezzuk be|tarts szunetet|tartsunk szunetet|szunetet kerek)$/],
    ['passz', /passz|^pass$|nem tudom|feladom|fogalmam sincs|gozom sincs|halvany|mondd meg|mond meg|mi a (helyes )?(valasz|megoldas|megfejtes)|kovetkezo|ugorj|ugord|^tovabb$|hagyjuk ezt|lepjunk tovabb/],
  ];
  function command(text) {
    const s = plain(text).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    const n = s.split(' ').length;
    if (n > 9) return null;
    for (const [name, re] of CMD) if (re.test(s) && !(name === 'passz' && n > 5)) return name;
    return null;
  }

  const SZAM = ['nulla', 'egy', 'két', 'három', 'négy', 'öt', 'hat', 'hét'];
  function hint(item) {
    const a = item.a.replace(/\(.*?\)/g, '').trim();
    if (/^[−\d][\d\s.,]*$/.test(a)) {
      const d = a.replace(/\D/g, '').length;
      return a.includes(',') ? 'Egy tizedes törtet keresünk.' : `Egy számot keresünk, ${d === 1 ? 'egyjegyű' : (SZAM[d] || d) + 'jegyű'}.`;
    }
    const w = a.split(/[\s-]+/).filter(x => /\p{L}/u.test(x));
    if (w.length === 1) return `A megfejtés ${w[0].length} betűs, és így kezdődik: ${first(w[0])}.`;
    return `A megfejtés ${SZAM[w.length] || w.length} szóból áll, a kezdőbetűk: ${w.map(first).join(', ')}.`;
  }
  const first = w => { const m = /^(dzs|cs|gy|ly|ny|sz|ty|zs|dz)/i.exec(w); return (m ? m[0] : w[0]).toUpperCase(); };

  const content = s => new Set(toks(s).filter(t => t.length > 2 && !FILL.has(t) && !/^(meli|mi|ki|hog|hogy|hivjak|neve|melik|mejik|hani|hany)/.test(t)));
  function similar(a, b) {
    const A = content(a), B = content(b); let n = 0;
    for (const t of A) if ([...B].some(u => u === t || (t.length > 4 && u.slice(0, 5) === t.slice(0, 5)))) n++;
    return n / Math.max(1, Math.min(A.size, B.size));
  }
  function hash(s) { let h = 0x811c9dc5; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }

  const Logic = { toks, match, leaks, learn, isFiller, isHedge, command, hint, similar, hash, plain };
  if (typeof module !== 'undefined' && module.exports) module.exports = Logic; else root.Logic = Logic;
})(typeof window !== 'undefined' ? window : globalThis);
