/* Zonenweitsprung AI: zweites Handy über einen Raum-Code verbinden.
   Beide Handys treten demselben Raum bei (Code oder QR-Code). Die Nachrichten laufen über öffentliche MQTT-Vermittler
   (WebSocket, Port 443/8084/8081), egal in welchem Netz die Handys sind. Alles ist mit einem Schlüssel verschlüsselt, der aus dem
   Raum-Code entsteht: Der Vermittler sieht nur unlesbare Bytes. Das letzte Ergebnis jedes Handys bleibt beim Vermittler gespeichert,
   damit ein später beitretendes oder wieder verbundenes Handy es sofort bekommt. Es gibt kein Video, nur kleine Ergebnisse. */
(function (root) {
'use strict';
const ZW = root.ZW = root.ZW || {};
const BROKERS = ['wss://mqtt.eclipseprojects.io:443/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081'];
const ALPHA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // ohne 0 O 1 I L
const MAXPEERS = 2, CODE_LEN = 8, PBKDF2_ITER = 120000, KEEPALIVE = 25, CONNECT_MS = 8000, PRESENCE_MS = 1500;
const enc = new TextEncoder(), dec = new TextDecoder();
const rnd = n => { const a = new Uint8Array(n); (root.crypto || {}).getRandomValues(a); return a; };
const hex = u8 => Array.from(u8, b => b.toString(16).padStart(2, '0')).join('');
const rid = n => { const a = rnd(n); let s = ''; for (let i = 0; i < n; i++) s += ALPHA[a[i] % ALPHA.length].toLowerCase(); return s; };

/* ---------------- Raum-Code */
function newCode() { const a = rnd(CODE_LEN); let s = ''; for (let i = 0; i < CODE_LEN; i++) s += ALPHA[a[i] % ALPHA.length]; return s; }
const fmtCode = c => c.slice(0, 4) + '-' + c.slice(4);
// liest einen getippten Code (mit/ohne Strich, beliebige Schreibweise) oder einen Link mit "#zr=CODE"
function parseCode(text) {
  let t = String(text || '').trim(); const m = /[#&?]zr=([A-Za-z0-9\-]+)/.exec(t); if (m) t = m[1];
  t = t.toUpperCase().replace(/[\s\-_]/g, '');
  for (const ch of t) if (ALPHA.indexOf(ch) < 0) return null;
  return t.length === CODE_LEN ? t : null;
}
const PAGES = 'https://mtlf-svg.github.io/zonenweitsprung-ai/';
function baseUrl() {
  try { const l = root.location; if ((l.protocol === 'https:' || l.protocol === 'http:') && !/claude\.(ai|com)|claudeusercontent/.test(l.hostname)) return l.origin + l.pathname; } catch (e) { /* */ }
  return PAGES;
}
const roomUrl = code => baseUrl() + '#zr=' + code;

/* ---------------- Verschlüsselung (AES-GCM, Schlüssel und Raum-Kennung aus dem Code per PBKDF2) */
async function deriveRoom(code) {
  const S = root.crypto && root.crypto.subtle; if (!S) throw new Error('Für die Verbindung muss die Seite über https geöffnet sein.');
  const base = await S.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await S.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('zonenweitsprung-ai/v1'), iterations: PBKDF2_ITER }, base, 384));
  return { key: await S.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']), room: hex(bits.slice(32, 48)) };
}
async function seal(key, obj) {
  const iv = rnd(12), ct = new Uint8Array(await root.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
}
async function unseal(key, u8) {
  if (u8.length < 29) throw new Error('kurz');
  return JSON.parse(dec.decode(await root.crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.slice(0, 12) }, key, u8.slice(12))));
}

/* ---------------- Minimaler MQTT-3.1.1-Client über WebSocket */
const u16 = n => [n >> 8 & 255, n & 255];
const mstr = s => { const b = enc.encode(s); return [...u16(b.length), ...b]; };
function varint(n) { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; o.push(b); } while (n > 0); return o; }
function packet(first, body) { const h = [first, ...varint(body.length)], out = new Uint8Array(h.length + body.length); out.set(h); out.set(body, h.length); return out; }
class Mqtt {
  constructor(url, o) { this.url = url; this.o = o; this.ws = null; this.buf = new Uint8Array(0); this.pid = 1; this.onmessage = null; this.onclose = null; this.up = false; this.waiters = {}; this.timer = null; }
  connect() {
    return new Promise((resolve, reject) => {
      let done = false; const fail = e => { if (done) return; done = true; clearTimeout(to); try { this.ws && this.ws.close(); } catch (x) { /* */ } reject(e instanceof Error ? e : new Error(String(e))); };
      const to = setTimeout(() => fail(new Error('Zeitüberschreitung')), CONNECT_MS);
      let ws; try { ws = this.ws = new WebSocket(this.url, 'mqtt'); } catch (e) { return fail(e); }
      ws.binaryType = 'arraybuffer';
      ws.onerror = () => fail(new Error('nicht erreichbar oder blockiert'));
      ws.onclose = () => { clearInterval(this.timer); const was = this.up; this.up = false; if (!done) fail(new Error('geschlossen')); else if (was && this.onclose) this.onclose(); };
      ws.onopen = () => {
        const w = this.o.will, cid = this.o.clientId;
        const body = [...mstr('MQTT'), 4, 0x02 | (w ? 0x04 | (w.retain ? 0x20 : 0) : 0), ...u16(KEEPALIVE), ...mstr(cid)];
        if (w) { body.push(...mstr(w.topic), ...u16(w.payload.length), ...w.payload); }
        ws.send(packet(0x10, Uint8Array.from(body)));
      };
      this.waiters.connack = rc => { if (done) return; if (rc !== 0) return fail(new Error('abgelehnt (' + rc + ')')); done = true; clearTimeout(to); this.up = true; this.timer = setInterval(() => this._raw(Uint8Array.from([0xC0, 0])), KEEPALIVE * 1000 * 0.6); resolve(this); };
      ws.onmessage = ev => this._feed(new Uint8Array(ev.data));
    });
  }
  _raw(u8) { try { if (this.ws && this.ws.readyState === 1) this.ws.send(u8); } catch (e) { /* */ } }
  _feed(u8) {
    const b = new Uint8Array(this.buf.length + u8.length); b.set(this.buf); b.set(u8, this.buf.length); this.buf = b;
    for (;;) {
      if (this.buf.length < 2) return;
      let mul = 1, len = 0, i = 1, d;
      do { if (i >= this.buf.length) return; d = this.buf[i++]; len += (d & 127) * mul; mul *= 128; } while ((d & 128) && i < 5);
      if (this.buf.length < i + len) return;
      const hdr = this.buf[0], body = this.buf.slice(i, i + len); this.buf = this.buf.slice(i + len);
      this._packet(hdr, body);
    }
  }
  _packet(hdr, b) {
    const t = hdr >> 4;
    if (t === 2) { if (this.waiters.connack) this.waiters.connack(b[1]); }
    else if (t === 9) { const w = this.waiters['s' + (b[0] << 8 | b[1])]; if (w) { delete this.waiters['s' + (b[0] << 8 | b[1])]; w(); } }
    else if (t === 3) {
      const tl = b[0] << 8 | b[1], topic = dec.decode(b.slice(2, 2 + tl)), qos = hdr >> 1 & 3; let p = 2 + tl;
      if (qos > 0) { const id = b.slice(p, p + 2); p += 2; if (qos === 1) this._raw(packet(0x40, id)); }
      if (this.onmessage) this.onmessage(topic, b.slice(p), !!(hdr & 1));
    }
  }
  subscribe(filter) {
    return new Promise((resolve, reject) => {
      const id = this.pid++ & 0xFFFF || 1, to = setTimeout(() => reject(new Error('Abo nicht bestätigt')), 6000);
      this.waiters['s' + id] = () => { clearTimeout(to); resolve(); };
      this._raw(packet(0x82, Uint8Array.from([...u16(id), ...mstr(filter), 0])));
    });
  }
  publish(topic, payload, retain) {
    const t = enc.encode(topic), body = new Uint8Array(2 + t.length + payload.length); body.set(u16(t.length)); body.set(t, 2); body.set(payload, 2 + t.length);
    this._raw(packet(0x30 | (retain ? 1 : 0), body));
  }
  close() { clearInterval(this.timer); try { this._raw(Uint8Array.from([0xE0, 0])); this.ws.close(); } catch (e) { /* */ } this.up = false; }
}

/* ---------------- Relay: gleiche Schnittstelle wie ZW.Link (onState, onMessage, send, toLocal, close, peer, state) */
class Relay {
  constructor(opts) {
    this.status = {}; this.o = Object.assign({ name: ZW.deviceName ? ZW.deviceName() : 'Handy', brokers: BROKERS }, opts || {});
    this.state = 'idle'; this.id = rid(8); this.peers = {}; this.lastSeen = 0; this.code = null;
    this.on = { state: [], message: [] }; this.conns = []; this.seen = new Set(); this.others = {}; this.closed = false; this.lastRes = null; this.retry = {};
  }
  /* Bis zu MAXPEERS weitere Handys im Raum. peer/offset/rtt gelten für das zuerst verbundene (alte Schreibweise). */
  get peer() { const k = Object.keys(this.peers)[0]; return k ? this.peers[k] : null; }
  get offset() { const p = this.peer; return p ? p.offset : 0; }
  get rtt() { const p = this.peer; return p ? p.rtt : null; }
  get peerList() { return Object.values(this.peers); }
  onState(f) { this.on.state.push(f); } onMessage(f) { this.on.message.push(f); }
  _set(st, info) { if (this.state === st && !info) return; this.state = st; this.on.state.forEach(f => { try { f(st, info); } catch (e) { console.error(e); } }); }
  _st(u, st, err) { if (this.closed) return; this.status[u] = { s: st, err: err || '' }; this._set(this.state, { status: true }); }
  _topic(kind, id) { return 'zw1/' + this.room + '/' + kind + '/' + id; }
  /* Raum betreten. Ergebnis: Anzahl erreichter Vermittler. Wirft, wenn keiner erreichbar ist. */
  async join(code) {
    if (typeof WebSocket !== 'function') throw new Error('Dieser Browser unterstützt die Verbindung nicht.');
    this.close(true); this.closed = false; this.code = code; this._set('connecting');
    const r = await deriveRoom(code); this.key = r.key; this.room = r.room;
    this.status = {}; this.o.brokers.forEach(u => { this.status[u] = { s: 'connecting', err: '' }; });
    // Sobald EIN Vermittler da ist, geht es weiter. Langsame oder gesperrte Vermittler dürfen den Start nicht aufhalten.
    const n = await new Promise(res => {
      let left = this.o.brokers.length, ok = 0;
      this.o.brokers.forEach(u => this._connectBroker(u).then(() => { ok++; res(ok); }, e => { this.lastErr = e; this._st(u, 'fail', e && e.message); setTimeout(() => this._brokerLost(u), 0); }).then(() => { if (--left === 0 && !ok) res(0); }));
    });
    if (!n) { this._set('failed'); throw new Error('Kein Vermittler erreichbar (' + (this.lastErr && this.lastErr.message || 'Netz') + '). Ist das Netz gesperrt?'); }
    if (this.state === 'connecting') this._set(this.peer ? 'open' : 'waiting');
    this._scheduleCheck(); return n;
  }
  async _connectBroker(url) {
    const will = { topic: this._topic('p', this.id), payload: new Uint8Array(0), retain: true };
    const c = new Mqtt(url, { clientId: 'zw' + this.id + rid(4), will });
    c.onmessage = (topic, payload, retain) => this._onMsg(url, topic, payload, retain);
    c.onclose = () => { this.conns = this.conns.filter(x => x !== c); if (!this.closed) { this._st(url, 'fail', 'getrennt'); this._brokerLost(url); } };
    await c.connect(); await c.subscribe('zw1/' + this.room + '/#'); c.url = url; this.conns.push(c);
    await this._announce(c);
    this.retry[url] = 0; this._st(url, 'ok'); return c;
  }
  async _announce(c) {
    const hello = await seal(this.key, { k: 'hello', id: this.id, name: this.o.name, t: Date.now() });
    c.publish(this._topic('p', this.id), hello, true);
    if (this.lastRes) c.publish(this._topic('r', this.id), this.lastRes, true);
  }
  _brokerLost(url) {
    if (this.closed) return;
    if (!this.conns.length && (this.state === 'open' || this.state === 'waiting')) this._set('lost');
    const n = this.retry[url] = (this.retry[url] || 0) + 1, wait = Math.min(1500 * Math.pow(1.7, n - 1), 20000);
    setTimeout(() => { if (this.closed) return; if (this.conns.some(c => c.url === url)) return; this._connectBroker(url).then(() => { if (this.conns.length === 1 || this.state === 'lost') this._set(this.peer ? 'open' : 'waiting'); }, e => { this._st(url, 'fail', e && e.message); this._brokerLost(url); }); }, wait);
  }
  async _onMsg(url, topic, payload, retain) {
    const parts = topic.split('/'); if (parts.length !== 4 || parts[0] !== 'zw1' || parts[1] !== this.room) return;
    const kind = parts[2], from = parts[3];
    if (kind === 'p' || kind === 'r') {
      if (from === this.id) return;
      if (!payload.length) { // Eintrag gelöscht: Gerät hat den Raum verlassen oder die Verbindung verloren
        if (kind === 'p') { const o = this.others[from]; if (o) { o.via.delete(url); if (!o.via.size) { delete this.others[from]; this._peerGone(from); } } }
        return;
      }
    } else if (kind === 'm') { if (parts[3] !== this.id) return; }
    else return;
    let m; try { m = await unseal(this.key, payload); } catch (e) { return; } // falscher Raum-Code oder fremde Nachricht: ignorieren
    const dedupe = hex(payload.slice(0, 12)); if (this.seen.has(dedupe)) { if (kind === 'p' && m.id && this.others[m.id]) this.others[m.id].via.add(url); return; }
    this.seen.add(dedupe); if (this.seen.size > 400) this.seen = new Set(Array.from(this.seen).slice(-200));
    this.lastSeen = Date.now(); const sp = this.peers[from] || this.peers[m.from] || this.peers[m.id]; if (sp) sp.seen = Date.now();
    if (kind === 'p') {
      if (!m.id || m.id === this.id) return; const first = !this.others[m.id];
      const o = this.others[m.id] = this.others[m.id] || { id: m.id, name: m.name || 'Handy', via: new Set(), alive: false }; o.via.add(url); o.name = m.name || o.name;
      if (first) this._probe(o);
      return;
    }
    if (kind === 'r') { if (m.k === 'res' && this.peers[from]) this._deliver(m); else if (m.k === 'res') (this.pendingRes = this.pendingRes || {})[from] = m; return; }
    // kind m: direkte Nachricht an dieses Gerät
    if (m.k === 'ping') return this._to(m.from, { k: 'pong', t0: m.t0, t1: Date.now(), from: this.id, name: this.o.name, busy: !this.peers[m.from] && Object.keys(this.peers).length >= MAXPEERS });
    if (m.k === 'pong') return this._pong(m);
    if (m.k === 'bye') { if (this.peers[m.from]) this._peerGone(m.from); return; }
    this._deliver(m);
  }
  _deliver(m) { this.on.message.forEach(f => { try { f(m); } catch (e) { console.error(e); } }); }
  async _to(id, obj) {
    if (!this.key) return; const p = await seal(this.key, obj), t = this._topic('m', id);
    for (const c of this.conns) c.publish(t, p, false);
  }
  _probe(o) { let n = 0; const go = () => { if (this.closed || !this.others[o.id] || this.peers[o.id]) return; if (n++ < 6) { this._to(o.id, { k: 'ping', t0: Date.now(), from: this.id }); setTimeout(go, n < 3 ? 400 : 2500); } }; go(); }
  _pong(m) {
    const now = Date.now(), rtt = now - m.t0, o = this.others[m.from];
    if (m.busy) { if (!this.peer) this._set(this.state, { busy: true }); return; }
    if (!o) return;
    let p = this.peers[m.from];
    if (!p) { // neues Gerät im Raum (höchstens MAXPEERS)
      if (Object.keys(this.peers).length >= MAXPEERS) return;
      p = this.peers[m.from] = { id: m.from, name: m.name || o.name, seen: now, rtt: null, offset: 0 };
      const first = Object.keys(this.peers).length === 1; this._set('open', { hello: true, id: m.from, first });
      const pend = this.pendingRes && this.pendingRes[m.from]; if (pend) { delete this.pendingRes[m.from]; this._deliver(pend); }
    }
    if (rtt >= 0 && rtt < 5000 && (p.rtt == null || rtt <= p.rtt + 60)) { p.rtt = rtt; p.offset = m.t1 - (m.t0 + rtt / 2); this._set(this.state, { ping: true }); }
  }
  _peerGone(id) { if (this.peers[id]) { delete this.peers[id]; this._set(this.peer ? 'open' : this.conns.length ? 'waiting' : 'lost', { gone: true, id }); } }
  _scheduleCheck() { /* Sitzt noch ein veralteter Eintrag? Gelegentlich neu anpingen. */
    clearInterval(this.chk);
    this.chk = setInterval(() => {
      if (this.closed) return clearInterval(this.chk);
      for (const id in this.others) if (!this.peers[id]) this._probe(this.others[id]);
      for (const p of this.peerList) { this._to(p.id, { k: 'ping', t0: Date.now(), from: this.id }); if (Date.now() - (p.seen || 0) > 80000) { delete this.others[p.id]; this._peerGone(p.id); } }
    }, 25000);
  }
  /* Ergebnis senden: wird beim Vermittler aufbewahrt (letztes Ergebnis), alles andere geht direkt an das zweite Handy. */
  send(obj) {
    if (!this.key || !this.conns.length) return false;
    seal(this.key, Object.assign({ from: this.id }, obj)).then(p => {
      if (obj.k === 'res') { this.lastRes = p; for (const c of this.conns) c.publish(this._topic('r', this.id), p, true); }
      else for (const q of this.peerList) for (const c of this.conns) c.publish(this._topic('m', q.id), p, false);
    });
    return true;
  }
  /* Seite kommt wieder in den Vordergrund (iPhone schläft Verbindungen ein): tote Verbindungen sofort neu aufbauen, alles neu anpingen. */
  poke() {
    if (this.closed || !this.key) return;
    this.conns = this.conns.filter(c => c.ws && c.ws.readyState === 1);
    for (const u of this.o.brokers) if (!this.conns.some(c => c.url === u)) { this.retry[u] = 0; this._connectBroker(u).then(() => { if (this.state === 'lost') this._set(this.peer ? 'open' : 'waiting'); }, () => this._brokerLost(u)); }
    for (const id in this.others) if (!this.peers[id]) this._probe(this.others[id]);
    for (const p of this.peerList) this._to(p.id, { k: 'ping', t0: Date.now(), from: this.id });
  }
  toLocal(peerMs, id) { const p = (id && this.peers[id]) || this.peer; return peerMs - (p ? p.offset : 0); }
  close(silent) {
    clearInterval(this.chk); const had = this.conns.slice(), peers = this.peerList; this.closed = true;
    if (this.key && had.length) { // Eintrag aufräumen, damit nichts liegen bleibt
      const empty = new Uint8Array(0);
      seal(this.key, { k: 'bye', from: this.id }).then(b => { for (const c of had) { try { for (const q of peers) c.publish(this._topic('m', q.id), b, false); } catch (e) { /* */ } } });
      for (const c of had) { try { c.publish(this._topic('p', this.id), empty, true); c.publish(this._topic('r', this.id), empty, true); } catch (e) { /* */ } }
      setTimeout(() => had.forEach(c => c.close()), 250);
    }
    this.conns = []; this.others = {}; this.peers = {}; this.lastRes = null; this.pendingRes = {};
    if (!silent) this._set('closed');
  }
}

Object.assign(ZW, { Relay, Mqtt, relayNewCode: newCode, relayFormat: fmtCode, relayParse: parseCode, relayUrl: roomUrl, relayBrokers: BROKERS, relayLabel: u => { try { return new URL(u.replace(/^ws/, 'http')).hostname; } catch (e) { return u; } }, relayDerive: deriveRoom });
if (typeof module !== 'undefined' && module.exports) module.exports = ZW;
})(typeof window !== 'undefined' ? window : globalThis);
