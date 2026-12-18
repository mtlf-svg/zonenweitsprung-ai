/* Zonenweitsprung AI: zweites Handy verbinden.
   WebRTC-Datenkanal ohne eigenen Server. Die Verbindungsdaten werden per Link (oder QR-Code) von Handy zu Handy gereicht.
   Über den Kanal gehen nur kleine Ergebnisse (Zahlen, ein Absprungbild), kein Video. */
(function (root) {
'use strict';
const ZW = root.ZW = root.ZW || {};
const STUN = [{ urls: 'stun:stun.l.google.com:19302' }];
const CHUNK = 12000, GATHER_MS = 2500, PING_EVERY = 8000, LOST_AFTER = 26000;
const rid = n => { let s = ''; const a = '0123456789abcdefghijkmnpqrstuvwxyz'; for (let i = 0; i < n; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };

/* ---------------- Verpacken: JSON → (deflate) → base64url */
const b64e = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const b64d = str => { let s = String(str).replace(/[^A-Za-z0-9_\-]/g, '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const r = atob(s), u = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); return u; };
async function pipe(u8, Stream) { const rs = new Blob([u8]).stream().pipeThrough(new Stream('deflate-raw')); return new Uint8Array(await new Response(rs).arrayBuffer()); }
async function pack(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === 'function') { try { return 'z' + b64e(await pipe(raw, CompressionStream)); } catch (e) { /* ohne Kompression */ } }
  return 'p' + b64e(raw);
}
async function unpack(str) {
  str = String(str || '').trim(); const kind = str[0], body = str.slice(1); if (!body) throw new Error('leer');
  let u8 = b64d(body);
  if (kind === 'z') { if (typeof DecompressionStream !== 'function') throw new Error('Dieser Browser ist zu alt für die Verbindung.'); u8 = await pipe(u8, DecompressionStream); }
  else if (kind !== 'p') throw new Error('Das ist kein gültiger Verbindungscode.');
  return JSON.parse(new TextDecoder().decode(u8));
}

/* ---------------- Adressen */
const PAGES = 'https://mtlf-svg.github.io/zonenweitsprung-ai/';
function baseUrl() {
  try { const l = root.location; if ((l.protocol === 'https:' || l.protocol === 'http:') && !/claude\.(ai|com)|claudeusercontent/.test(l.hostname)) return l.origin + l.pathname; } catch (e) { /* */ }
  return PAGES;
}
const offerUrl = code => baseUrl() + '#zl=' + code, answerUrl = code => baseUrl() + '#za=' + code;
// liest "#zl=…" (Angebot) oder "#za=…" (Antwort) aus einer Adresse oder einem Fragment; erkennt auch einen eingefügten ganzen Link
function parseLink(text) {
  const m = /[#&?]?(zl|za)=([A-Za-z0-9_\-]+)/.exec(String(text || '').trim());
  return m ? { kind: m[1] === 'zl' ? 'offer' : 'answer', code: m[2] } : null;
}

/* ---------------- Gerätename für die Anzeige */
function deviceName() {
  const ua = (root.navigator && navigator.userAgent) || '';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return 'Android-Handy';
  return 'Computer';
}

class Link {
  constructor(opts) {
    this.o = Object.assign({ stun: true, name: deviceName() }, opts || {});
    this.state = 'idle'; this.pc = null; this.dc = null; this.id = rid(8); this.peer = null; this.offset = 0; this.rtt = null; this.lastSeen = 0;
    this.ping = null; this.chunks = {}; this.on = { state: [], message: [] };
  }
  onState(f) { this.on.state.push(f); } onMessage(f) { this.on.message.push(f); }
  _set(st, info) { if (this.state === st && !info) return; this.state = st; this.on.state.forEach(f => { try { f(st, info); } catch (e) { console.error(e); } }); }
  _pc() {
    if (typeof RTCPeerConnection !== 'function') throw new Error('Dieser Browser kann keine direkte Verbindung aufbauen.');
    const pc = this.pc = new RTCPeerConnection({ iceServers: this.o.stun ? STUN : [] });
    pc.onconnectionstatechange = () => { const s = pc.connectionState; if (s === 'failed') this._set('failed'); else if (s === 'disconnected' && this.state === 'open') this._set('lost'); else if (s === 'closed' && this.state !== 'idle') this._set('closed'); };
    return pc;
  }
  _gather() {
    const pc = this.pc;
    return new Promise(res => {
      if (pc.iceGatheringState === 'complete') return res();
      const done = () => { pc.removeEventListener('icegatheringstatechange', chk); clearTimeout(t); res(); };
      const chk = () => { if (pc.iceGatheringState === 'complete') done(); }, t = setTimeout(done, GATHER_MS);
      pc.addEventListener('icegatheringstatechange', chk);
    });
  }
  _bind(dc) {
    this.dc = dc;
    dc.onopen = () => { this.lastSeen = Date.now(); this._set('open'); this._send({ k: 'hello', name: this.o.name, t: Date.now() }); this._startPing(); };
    dc.onclose = () => { if (this.state !== 'idle' && this.state !== 'closed') this._set('closed'); this._stopPing(); };
    dc.onmessage = ev => this._recv(ev.data);
  }
  /* Hauptgerät: Angebot erzeugen. Ergebnis: Code, den das zweite Handy öffnet. */
  async createOffer() {
    this.close(true); this._set('gather'); const pc = this._pc();
    this._bind(pc.createDataChannel('zw', { ordered: true }));
    await pc.setLocalDescription(await pc.createOffer()); await this._gather();
    const code = await pack({ v: 1, t: 'o', id: this.id, s: pc.localDescription.sdp, n: this.o.name });
    this._set('waiting'); return code;
  }
  /* Zweites Handy: Angebot annehmen. Ergebnis: Antwortcode für das Hauptgerät. */
  async acceptOffer(code) {
    const m = await unpack(code); if (!m || m.t !== 'o' || !m.s) throw new Error('Das ist kein Verbindungscode vom Hauptgerät.');
    this.close(true); this.offerId = m.id; this._set('gather'); const pc = this._pc();
    pc.ondatachannel = ev => this._bind(ev.channel);
    await pc.setRemoteDescription({ type: 'offer', sdp: m.s }); await pc.setLocalDescription(await pc.createAnswer()); await this._gather();
    const a = await pack({ v: 1, t: 'a', id: m.id, s: pc.localDescription.sdp, n: this.o.name });
    this._set('waiting'); return a;
  }
  /* Hauptgerät: Antwort einsetzen. */
  async acceptAnswer(code) {
    const m = await unpack(code); if (!m || m.t !== 'a' || !m.s) throw new Error('Das ist kein Antwortcode vom zweiten Handy.');
    if (m.id !== this.id) throw new Error('Die Antwort gehört zu einem anderen Verbindungsversuch. Bitte den Code auf diesem Gerät neu erzeugen.');
    if (!this.pc || this.pc.signalingState !== 'have-local-offer') throw new Error('Es wartet gerade keine Verbindung auf eine Antwort.');
    this._set('connecting'); await this.pc.setRemoteDescription({ type: 'answer', sdp: m.s });
  }
  _send(o) { if (this.dc && this.dc.readyState === 'open') this.dc.send(JSON.stringify(o)); }
  /* Nachricht senden; große Nachrichten werden in Stücke geteilt. */
  send(obj) {
    if (!this.dc || this.dc.readyState !== 'open') return false;
    const s = JSON.stringify(obj);
    if (s.length <= CHUNK) { this.dc.send(s); return true; }
    const id = rid(6), n = Math.ceil(s.length / CHUNK);
    for (let i = 0; i < n; i++) this.dc.send(JSON.stringify({ k: '_c', id, i, n, d: s.slice(i * CHUNK, (i + 1) * CHUNK) }));
    return true;
  }
  _recv(text) {
    this.lastSeen = Date.now(); let m; try { m = JSON.parse(text); } catch (e) { return; }
    if (m.k === '_c') {
      const c = this.chunks[m.id] = this.chunks[m.id] || { n: m.n, parts: [], got: 0 };
      if (c.parts[m.i] === undefined) { c.parts[m.i] = m.d; c.got++; }
      if (c.got === c.n) { delete this.chunks[m.id]; try { this._recv(c.parts.join('')); } catch (e) { /* */ } }
      return;
    }
    if (m.k === 'ping') return this._send({ k: 'pong', t0: m.t0, t1: Date.now() });
    if (m.k === 'pong') { const now = Date.now(), rtt = now - m.t0; if (rtt >= 0 && rtt < 4000 && (this.rtt == null || rtt <= this.rtt + 40)) { this.rtt = rtt; this.offset = m.t1 - (m.t0 + rtt / 2); } return this._set(this.state, { ping: true }); }
    if (m.k === 'hello') { this.peer = { name: m.name || 'Handy' }; return this._set(this.state, { hello: true }); }
    if (m.k === 'bye') { this._set('closed'); return; }
    this.on.message.forEach(f => { try { f(m); } catch (e) { console.error(e); } });
  }
  _startPing() {
    this._stopPing(); let n = 0;
    const go = () => { if (this.state === 'open' && Date.now() - this.lastSeen > LOST_AFTER) { this._set('lost'); } this._send({ k: 'ping', t0: Date.now() }); };
    this.ping = setInterval(go, PING_EVERY); const burst = () => { if (n++ < 5) { go(); setTimeout(burst, 350); } }; burst();
  }
  _stopPing() { if (this.ping) { clearInterval(this.ping); this.ping = null; } }
  /* Uhr des anderen Geräts → eigene Uhr (ms) */
  toLocal(peerMs) { return peerMs - this.offset; }
  close(silent) {
    this._stopPing(); try { if (this.dc && this.dc.readyState === 'open') this.dc.send(JSON.stringify({ k: 'bye' })); } catch (e) { /* */ }
    try { if (this.dc) this.dc.close(); } catch (e) { /* */ } try { if (this.pc) this.pc.close(); } catch (e) { /* */ }
    this.dc = null; this.pc = null; this.peer = null; this.rtt = null; this.offset = 0; this.chunks = {};
    if (!silent) this._set('closed');
  }
}

Object.assign(ZW, { Link, linkPack: pack, linkUnpack: unpack, linkParse: parseLink, linkOfferUrl: offerUrl, linkAnswerUrl: answerUrl, linkBaseUrl: baseUrl, deviceName });
if (typeof module !== 'undefined' && module.exports) module.exports = ZW;
})(typeof window !== 'undefined' ? window : globalThis);
