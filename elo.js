/* Élő, kétirányú beszélgetés az OpenAI Realtime API-val, WebRTC-n. A kulcsot csak az api.openai.com kapja meg. */
{
  const CALLS = 'https://api.openai.com/v1/realtime/calls';
  // dollár / 1 millió token (OpenAI-árlista, 2026. december): hang be, tárolt hang be, hang ki, szöveg be, tárolt szöveg be, szöveg ki
  const PRICE = { 'gpt-realtime-2.1': [32, .4, 64, 4, .4, 24], 'gpt-realtime-2.1-mini': [10, .3, 20, .6, .06, 2.4] };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  class EloHiba extends Error { constructor(code, detail = '') { super(code + (detail ? ': ' + detail : '')); this.code = code; this.detail = detail; } }

  const Elo = {
    on: false, busy: false, playing: false, user: false, pend: null,   // él a kapcsolat; készül válasz; szól a hang; beszél a játékos; várakozó kérés
    handler() {}, dropped() {}, spent() {}, notes: [],
    pc: null, dc: null, mic: null, audio: null, model: '', gen: 0, last: null,

    note(s) { this.notes.push(new Date().toISOString().slice(11, 19) + ' ' + s); if (this.notes.length > 60) this.notes.shift(); },

    /** Koppintásból hívjuk: a telefon ilyenkor engedi megszólalni a lejátszót. */
    unlock() {
      if (!this.audio) { const a = this.audio = document.createElement('audio'); a.autoplay = true; a.setAttribute('playsinline', ''); a.hidden = true; document.body.append(a); }
      if (this.audio.srcObject) this.audio.play().catch(e => this.note('lejátszás: ' + e.name));
    },

    async getMic() {
      if (this.mic?.getAudioTracks().some(t => t.readyState === 'live')) return this.mic;
      if (!navigator.mediaDevices?.getUserMedia) throw new EloHiba('mic-none');
      try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch {}
      try { this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
      catch (e) { this.note('mikrofon: ' + e.name); throw new EloHiba(e.name === 'NotAllowedError' ? 'mic-denied' : e.name === 'NotFoundError' ? 'mic-none' : 'mic-busy'); }
      this.mic.getAudioTracks()[0].onended = () => { this.note('a mikrofon leállt'); this.dropped('mic'); };
      return this.mic;
    },

    async open({ key, session, mic = true }) {
      this.shut(); const gen = ++this.gen, mine = () => gen === this.gen;
      const stream = mic ? await this.getMic() : null; if (!mine()) throw new EloHiba('stop');
      const pc = this.pc = new RTCPeerConnection(); this.unlock(); this.model = session.model;
      pc.ontrack = e => { this.audio.srcObject = e.streams[0] || new MediaStream([e.track]); this.audio.play().catch(x => this.note('lejátszás: ' + x.name)); };
      if (stream) { const t = stream.getAudioTracks()[0]; t.enabled = true; pc.addTrack(t, stream); } else pc.addTransceiver('audio', { direction: 'recvonly' });
      const dc = this.dc = pc.createDataChannel('oai-events');
      const drop = why => { if (!mine()) return; this.note('megszakadt: ' + why); this.shut(); this.dropped(why); };
      let shaky; pc.onconnectionstatechange = () => {
        clearTimeout(shaky); const s = pc.connectionState; this.note('kapcsolat: ' + s);
        if (s === 'failed') drop(s); else if (s === 'disconnected') shaky = setTimeout(() => drop(s), 5000);
      };
      dc.onmessage = e => { if (!mine()) return; let m; try { m = JSON.parse(e.data); } catch { return; } this.take(m); };
      try {
        const ready = new Promise((ok, no) => { dc.onopen = ok; dc.onclose = () => this.on ? drop('lezárult') : no(new EloHiba('net', 'csatorna')); setTimeout(() => no(new EloHiba('net', 'időtúllépés')), 25000); });
        ready.catch(() => {});
        await pc.setLocalDescription(await pc.createOffer());
        const sdp = await this.call(key, pc.localDescription.sdp, session); if (!mine()) throw new EloHiba('stop');
        await pc.setRemoteDescription({ type: 'answer', sdp }); await ready; if (!mine()) throw new EloHiba('stop');
        this.on = true;
      } catch (e) { if (mine()) this.shut(); throw e instanceof EloHiba ? e : new EloHiba('net', String(e?.message || e)); }
    },

    async call(key, sdp, session) {
      const f = new FormData(); f.set('sdp', sdp); f.set('session', JSON.stringify(session));
      const c = new AbortController(), t = setTimeout(() => c.abort(), 20000); let r;
      try { r = await fetch(CALLS, { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: f, signal: c.signal }); }
      catch (e) { throw await blocked(e); } finally { clearTimeout(t); }
      if (r.ok) return r.text();
      throw toHiba(r.status, await why(r));
    },

    send(m) { if (this.dc?.readyState !== 'open') return false; this.dc.send(JSON.stringify(m)); return true; },
    item(role, text) { return this.send({ type: 'conversation.item.create', item: { type: 'message', role, content: [{ type: 'input_text', text }] } }); },
    result(call_id, out) { return this.send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id, output: JSON.stringify(out) } }); },
    /** Válasz kérése. Egyszerre csak egy készülhet, ezért ha már készül, ez megvárja. */
    speak(response = {}) {
      if (this.busy) { this.pend = response; return; }
      this.busy = true; this.last = response; if (!this.send({ type: 'response.create', response })) this.busy = false;
    },
    hush() { this.pend = null; if (this.busy) this.send({ type: 'response.cancel' }); if (this.playing || this.busy) this.send({ type: 'output_audio_buffer.clear' }); },
    listen(on) { this.mic?.getAudioTracks().forEach(t => { t.enabled = on; }); },
    set(session) { this.send({ type: 'session.update', session: { type: 'realtime', ...session } }); },

    take(m) {
      const t = m.type;
      if (t === 'response.created') this.busy = true;
      else if (t === 'output_audio_buffer.started') this.playing = true;
      else if (t === 'output_audio_buffer.stopped' || t === 'output_audio_buffer.cleared') this.playing = false;
      else if (t === 'input_audio_buffer.speech_started') this.user = true;
      else if (t === 'input_audio_buffer.speech_stopped') this.user = false;
      else if (t === 'error') {
        const c = m.error?.code; this.note('hiba: ' + c + ' ' + (m.error?.message || '').slice(0, 140));
        if (c === 'conversation_already_has_active_response') { this.busy = true; this.pend ||= this.last; return; }
        if (c === 'response_cancel_not_active') { this.busy = false; }
      } else if (t === 'response.done') {
        this.busy = false; this.bill(m.response?.usage);
        if (m.response?.status === 'failed') this.note('sikertelen válasz: ' + (m.response.status_details?.error?.code || ''));
      }
      this.handler(m);
      if (t === 'response.done' && this.pend && !this.busy) { const p = this.pend; this.pend = null; this.speak(p); }
    },
    bill(u) {
      if (!u) return; const p = PRICE[this.model] || PRICE['gpt-realtime-2.1'], i = u.input_token_details || {}, c = i.cached_tokens_details || {}, n = x => +x || 0;
      const ao = n(u.output_token_details?.audio_tokens), to = Math.max(0, n(u.output_tokens) - ao);
      this.spent(((n(i.audio_tokens) - n(c.audio_tokens)) * p[0] + n(c.audio_tokens) * p[1] + ao * p[2] + (n(i.text_tokens) - n(c.text_tokens)) * p[3] + n(c.text_tokens) * p[4] + to * p[5]) / 1e6);
    },

    /** Bontja a kapcsolatot; a mikrofont csak a close engedi el, így újracsatlakozáskor nem kér új engedélyt. */
    shut() {
      this.gen++; const { pc, dc } = this; this.pc = this.dc = null; this.on = this.busy = this.playing = this.user = false; this.pend = null;
      if (dc) { dc.onopen = dc.onclose = dc.onmessage = null; try { dc.close(); } catch {} }
      if (pc) { pc.onconnectionstatechange = pc.ontrack = null; pc.close(); }
    },
    close() { this.shut(); this.mic?.getTracks().forEach(t => { t.onended = null; t.stop(); }); this.mic = null; if (this.audio) this.audio.srcObject = null; },

    /** Szöveges kérés az OpenAI-hoz (új kérdések írása, webes kereséssel). JSON-t ad vissza. */
    async json(key, input, { web, schema, effort = 'low', ms = 24e4 } = {}) {
      const post = async withSchema => {
        const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
        try {
          return await fetch('https://api.openai.com/v1/responses', { method: 'POST', signal: c.signal, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: 'gpt-6-sol', input, store: false, reasoning: { effort }, ...(web && { tools: [{ type: 'web_search' }] }), ...(withSchema && { text: { format: { type: 'json_schema', name: 'valasz', strict: true, schema } } }) }) });
        } catch (e) { throw await blocked(e); } finally { clearTimeout(t); }
      };
      let r = await post(!!schema); if (r.status === 400 && schema) { this.note('400: ' + (await why(r)).message); r = await post(false); }
      if (!r.ok) throw toHiba(r.status, await why(r));
      const j = await r.json(), u = j.usage || {}, cached = u.input_tokens_details?.cached_tokens || 0;
      this.spent(((u.input_tokens || 0) - cached) * 2e-6 + cached * .2e-6 + (u.output_tokens || 0) * 1e-5 + (j.output || []).filter(o => o.type === 'web_search_call').length * .01);
      const s = (j.output || []).filter(o => o.type === 'message').flatMap(o => o.content || []).map(c => c.text || '').join('');
      const a = s.search(/[[{]/), z = Math.max(s.lastIndexOf(']'), s.lastIndexOf('}')); if (a < 0 || z < a) throw new EloHiba('openai', 'nem JSON');
      return JSON.parse(s.slice(a, z + 1));
    },
  };
  /** Rossz kulcsnál az OpenAI válaszát a böngésző nem adja oda, csak hálózati hibát jelez. Kulcs nélküli próbával derül ki, hogy az internet jó-e. */
  const blocked = async e => new EloHiba(e.name !== 'AbortError' && await Promise.race([fetch('https://api.openai.com/v1/models').then(() => true, () => false), wait(8000)]) ? 'refused' : 'net', e.name);
  const why = async r => { try { return (await r.clone().json()).error || {}; } catch { return {}; } };
  const toHiba = (s, e) => new EloHiba(e.code === 'insufficient_quota' || e.type === 'insufficient_quota' ? 'quota' : s === 401 ? 'key' : s === 403 ? 'perm' : s === 429 ? 'rate' : e.code === 'model_not_found' || s === 404 ? 'model' : 'openai', `${s} ${e.code || ''} ${String(e.message || '').replace(/sk-\S+/g, 'sk-…').slice(0, 160)}`);
  window.Elo = Object.assign(Elo, { Hiba: EloHiba, wait });
}
