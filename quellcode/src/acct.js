/* Zonenweitsprung AI: Konto (Login) mit Ende-zu-Ende-Verschlüsselung.
   Aus Name + Passwort entstehen im Browser zwei Werte (PBKDF2): ein Schlüssel für die Daten (bleibt im Browser) und ein Anmeldewert
   für den Server. Der Server speichert nur einen Prüfwert davon und die verschlüsselte Sprungliste (AES-GCM). Er kann Namen und
   Weiten nicht lesen. Wer das Passwort vergisst, kann die Daten nicht zurückholen (kein Zurücksetzen möglich). */
(function (root) {
'use strict';
const ZW = root.ZW = root.ZW || {};
const enc = new TextEncoder(), dec = new TextDecoder(), ITER = 250000, DAY = 864e5;
const subtle = () => { const c = root.crypto || (typeof globalThis !== 'undefined' && globalThis.crypto); if (!c || !c.subtle) throw Object.assign(new Error('Dieses Gerät oder diese Seite erlaubt keine Verschlüsselung (nur über https).'), { code: 'nocrypto' }); return c; };
const b64u = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
const USER_RE = /^[a-z0-9][a-z0-9._@+-]{2,63}$/;
const normUser = n => String(n || '').trim().toLowerCase();

async function derive(user, pw) {
  const c = subtle(), base = await c.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await c.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('zw-acct-v1:' + user), iterations: ITER }, base, 512));
  return { key: b64u(bits.slice(0, 32)), auth: b64u(bits.slice(32)) };
}
async function seal(keyB64, user, obj) {
  const c = subtle(), k = await c.subtle.importKey('raw', unb64u(keyB64), 'AES-GCM', false, ['encrypt']), iv = c.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await c.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(user) }, k, enc.encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return b64u(out);
}
async function open(keyB64, user, s) {
  const c = subtle(), k = await c.subtle.importKey('raw', unb64u(keyB64), 'AES-GCM', false, ['decrypt']), u = unb64u(s);
  try { return JSON.parse(dec.decode(await c.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12), additionalData: enc.encode(user) }, k, u.slice(12)))); }
  catch (e) { throw Object.assign(new Error('Die gespeicherten Daten lassen sich mit diesem Passwort nicht entschlüsseln.'), { code: 'decrypt' }); }
}

// Konten mit Google/Apple: Der Server verschlüsselt selbst, der Browser schickt nur kodierten Text.
const plainSeal = obj => b64u(enc.encode(JSON.stringify(obj)));
const plainOpen = s => { try { return JSON.parse(dec.decode(unb64u(s))); } catch (e) { throw Object.assign(new Error('Die gespeicherten Daten sind unlesbar.'), { code: 'decrypt' }); } };

// Sprünge brauchen eine feste Nummer, damit zwei Geräte denselben Sprung erkennen. Alte Einträge bekommen sie aus ihren Werten.
const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const newId = () => { const c = (root.crypto || globalThis.crypto); const u = c.getRandomValues(new Uint8Array(7)); return 'j' + b64u(u).slice(0, 9); };
function ensureIds(jumps) { let n = 0; for (const j of jumps) if (j && !j.id) { j.id = 'L' + fnv([j.t, j.name || '', j.m, j.u, j.g].join('|')); n++; } return n; }
// Zwei Listen zusammenführen: Vereinigung nach Nummer, gelöschte (Grabsteine) bleiben weg, bei gleicher Nummer gewinnt die lokale.
function merge(a, b, now, cap) {
  now = now || Date.now(); cap = cap || 300;
  const dead = new Map();
  for (const d of (a.dead || []).concat(b.dead || [])) if (d && d.id && now - d.t < 180 * DAY) { const o = dead.get(d.id); if (o === undefined || d.t > o) dead.set(d.id, d.t); }
  const m = new Map();
  for (const j of (b.jumps || []).concat(a.jumps || [])) { if (!j || !j.id || dead.has(j.id)) continue; if (!m.has(j.id) || (a.jumps || []).includes(j)) m.set(j.id, j); }
  return { jumps: [...m.values()].sort((x, y) => y.t - x.t).slice(0, cap), dead: [...dead].map(([id, t]) => ({ id, t })) };
}
const sig = d => (d.jumps || []).map(j => j.id).sort().join(',') + '|' + (d.dead || []).map(x => x.id).sort().join(',');

class Acct {
  constructor(o) { o = o || {}; this.api = o.api || ''; this.user = null; this.key = null; this.auth = null; this.sess = null; this.label = ''; this.prov = ''; this.rev = null; this.last = 0; this.timeoutMs = o.timeoutMs || 15000; }
  get active() { return !!(this.sess || (this.user && this.key && this.auth)); }
  get social() { return !!this.sess; }
  get name() { return this.sess ? this.label : this.user; }
  session() { return this.sess ? { sess: this.sess, label: this.label, prov: this.prov } : this.active ? { user: this.user, key: this.key, auth: this.auth } : null; }
  restore(s) {
    if (s && typeof s.sess === 'string' && s.sess) { this.user = this.key = this.auth = null; this.sess = s.sess; this.label = String(s.label || ''); this.prov = String(s.prov || ''); this.rev = null; return true; }
    if (s && s.user && s.key && s.auth) { this.sess = null; this.user = s.user; this.key = s.key; this.auth = s.auth; this.rev = null; return true; } return false;
  }
  forget() { this.user = this.key = this.auth = this.sess = null; this.label = this.prov = ''; this.rev = null; }
  async call(body) {
    if (!this.api) throw Object.assign(new Error('Kein Konto-Server eingestellt.'), { code: 'noapi' });
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, to = ctl ? setTimeout(() => ctl.abort(), this.timeoutMs) : 0;
    let r, j;
    try { r = await fetch(this.api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined }); j = await r.json().catch(() => null); }
    catch (e) { throw Object.assign(new Error('Der Konto-Server ist nicht erreichbar. Netz prüfen.'), { code: 'offline' }); }
    finally { if (to) clearTimeout(to); }
    if (r.ok && j && j.ok) return j;
    const err = (j && j.err) || 'server', e = new Error(err); e.status = r.status; e.data = j;
    e.code = r.status === 401 ? (err === 'idtoken' ? 'idtoken' : 'login') : r.status === 429 ? (err === 'rate' ? 'rate' : 'locked') : r.status === 400 && err === 'provider' ? 'provider' : r.status === 409 ? (err === 'conflict' ? 'conflict' : 'exists') : r.status === 403 ? (err === 'invite' ? 'invite' : 'origin') : r.status === 413 ? 'big' : r.status === 400 ? 'input' : 'server';
    throw e;
  }
  async info() { return this.call({ act: 'ping' }); }
  async register(name, pw, invite) {
    const user = normUser(name); if (!USER_RE.test(user)) throw Object.assign(new Error('Der Name braucht 3 bis 64 Zeichen: Buchstaben, Ziffern, Punkt, Bindestrich oder @.'), { code: 'input' });
    if (String(pw || '').length < 8) throw Object.assign(new Error('Das Passwort braucht mindestens 8 Zeichen.'), { code: 'input' });
    const d = await derive(user, pw); await this.call({ act: 'register', user, auth: d.auth, invite: invite || '' });
    this.user = user; this.key = d.key; this.auth = d.auth; this.rev = 0; return this.session();
  }
  // Anmeldung mit Google oder Apple: Der Server prüft das ID-Token und gibt eine Sitzung zurück. Die Daten liegen dort serverseitig verschlüsselt.
  async loginOidc(prov, idToken, nonce) {
    if (!idToken) throw Object.assign(new Error('Die Anmeldung wurde abgebrochen.'), { code: 'input' });
    const r = await this.call({ act: 'oidc', provider: prov, idToken, nonce });
    this.user = this.key = this.auth = null; this.sess = r.sess; this.label = r.label || prov; this.prov = prov; this.rev = r.rev; return this.session();
  }
  async login(name, pw) {
    const user = normUser(name); if (!USER_RE.test(user)) throw Object.assign(new Error('Name oder Passwort stimmt nicht.'), { code: 'login' });
    const d = await derive(user, pw), r = await this.call({ act: 'login', user, auth: d.auth });
    if (r.cipher) await open(d.key, user, r.cipher); // Schlüssel prüfen, bevor wir "angemeldet" melden
    this.user = user; this.key = d.key; this.auth = d.auth; this.rev = r.rev; return this.session();
  }
  // Lokale Liste mit dem Server abgleichen. local = {jumps, dead}. Gibt die zusammengeführte Liste zurück.
  async sync(local) {
    if (!this.active) throw Object.assign(new Error('Nicht angemeldet.'), { code: 'login' });
    const base = this.sess ? { sess: this.sess } : { user: this.user, auth: this.auth }; let r = await this.call(Object.assign({ act: 'get' }, base));
    const opn = s => this.sess ? plainOpen(s) : open(this.key, this.user, s), sl = o => this.sess ? plainSeal(o) : seal(this.key, this.user, o);
    for (let tries = 0; tries < 4; tries++) {
      const remote = r.cipher ? await opn(r.cipher) : { jumps: [], dead: [] };
      const merged = merge(local, remote, Date.now());
      if (r.cipher && sig(merged) === sig(remote)) { this.rev = r.rev; this.last = Date.now(); return merged; }
      try { const w = await this.call(Object.assign({ act: 'put', rev: r.rev, cipher: await sl(merged) }, base)); this.rev = w.rev; this.last = Date.now(); return merged; }
      catch (e) { if (e.code !== 'conflict' || !e.data) throw e; r = e.data; }
    }
    throw Object.assign(new Error('Der Abgleich wurde mehrfach durch ein anderes Gerät unterbrochen. Bitte nochmal versuchen.'), { code: 'conflict' });
  }
  async changePassword(newPw) {
    if (this.sess) throw Object.assign(new Error('Bei der Anmeldung mit Google oder Apple gibt es kein Passwort.'), { code: 'input' });
    if (String(newPw || '').length < 8) throw Object.assign(new Error('Das neue Passwort braucht mindestens 8 Zeichen.'), { code: 'input' });
    const base = { user: this.user, auth: this.auth }, r = await this.call(Object.assign({ act: 'get' }, base)), data = r.cipher ? await open(this.key, this.user, r.cipher) : { jumps: [], dead: [] };
    const d = await derive(this.user, newPw);
    await this.call(Object.assign({ act: 'chpw', newAuth: d.auth, rev: r.rev, cipher: await seal(d.key, this.user, data) }, base));
    this.key = d.key; this.auth = d.auth; return this.session();
  }
  async remove() { await this.call(Object.assign({ act: 'del' }, this.sess ? { sess: this.sess } : { user: this.user, auth: this.auth })); this.forget(); }
}

Object.assign(ZW, { acctDerive: derive, Acct, acctMerge: merge, acctEnsureIds: ensureIds, acctNewId: newId, acctNormUser: normUser, acctUserOk: n => USER_RE.test(normUser(n)) });
if (typeof module !== 'undefined' && module.exports) module.exports = ZW;
})(typeof window !== 'undefined' ? window : globalThis);
