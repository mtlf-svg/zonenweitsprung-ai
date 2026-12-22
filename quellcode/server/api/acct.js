// Konto-Server für Zonenweitsprung AI.
// Zwei Arten von Konten:
// 1) Name + Passwort: Der Server speichert NUR einen Prüfwert des Passworts (zweifach gehasht) und eine im Browser verschlüsselte
//    Datenmenge (AES-GCM, Schlüssel aus dem Passwort). Der Server kann Namen und Weiten nicht lesen.
// 2) Google oder Apple: Der Server prüft das ID-Token des Anbieters und legt die Daten mit einem Serverschlüssel verschlüsselt ab.
//    Hier kann der Server die Daten lesen (kein Passwort, aus dem sich ein eigener Schlüssel ableiten ließe).
import crypto from 'node:crypto';
import { makeStore } from '../lib/store.js';
import { providers, verifyIdToken, mkSess, readSess, sealAt, openAt, rateOk, inviteOn, accKey } from '../lib/oidc.js';

const MAX_CIPHER = 600 * 1024;          // Zeichen
const USER_RE = /^[a-z0-9][a-z0-9._@+-]{2,63}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{40,64}$/;
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const originsOk = () => (process.env.ALLOW_ORIGINS || 'https://mtlf-svg.github.io,null').split(',').map(s => s.trim()).filter(Boolean);

function cors(req, res) {
  const o = req.headers.origin;
  const ok = !o || originsOk().includes(o) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  if (o && ok) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.setHeader('Cache-Control', 'no-store');
  return ok;
}
function send(res, code, obj) { res.statusCode = code; res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify(obj)); }
async function readBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  let s = typeof req.body === 'string' ? req.body : '';
  if (!s) { const ch = []; let n = 0; for await (const c of req) { n += c.length; if (n <= MAX_CIPHER + 4096) ch.push(c); } if (n > MAX_CIPHER + 4096) throw Object.assign(new Error('big'), { code: 'big' }); s = Buffer.concat(ch).toString('utf8'); }
  return JSON.parse(s);
}
const keyOf = user => 'acct/' + sha('zw-acct-v1:' + user) + '.json';
const ipOf = req => String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim() || 'unbekannt';

export function makeHandler(store) {
  return async function handler(req, res) {
    const okOrigin = cors(req, res);
    if (req.method === 'OPTIONS') { res.statusCode = okOrigin ? 204 : 403; return res.end(); }
    if (!okOrigin) return send(res, 403, { err: 'origin' });
    if (req.method !== 'POST') return send(res, 405, { err: 'method' });
    let b;
    try { b = await readBody(req); } catch (e) { return send(res, e && e.code === 'big' ? 413 : 400, { err: e && e.code === 'big' ? 'big' : 'json' }); }
    if (!b || typeof b !== 'object') return send(res, 400, { err: 'json' });
    const act = b.act;
    if (act === 'ping') return send(res, 200, { ok: true, v: 2, invite: inviteOn(), providers: providers() });

    // Anmeldung mit Google oder Apple
    if (act === 'oidc') {
      const prov = String(b.provider || ''), cid = providers()[prov];
      if (!cid || typeof b.idToken !== 'string' || b.idToken.length > 6000) return send(res, 400, { err: 'provider' });
      let who;
      try { who = await verifyIdToken(prov, b.idToken, String(b.nonce || ''), cid); }
      catch (e) { console.error('acct idtoken', prov, e && e.message); await sleep(300); return send(res, 401, { err: 'idtoken' }); }
      try {
        const key = accKey(prov, who.sub); let cur = await store.get(key);
        if (!cur) {
          const now = Date.now();
          try { await store.set(key, { v: 2, sv: 1, rev: 0, cipher: null, created: now, updated: now }); } catch (e) { if (e.code !== 'conflict') throw e; }
          cur = await store.get(key);
        }
        if (!cur || !cur.o.sv) return send(res, 500, { err: 'server' });
        return send(res, 200, { ok: true, sess: mkSess(key), rev: cur.o.rev, cipher: cur.o.cipher ? openAt(key, cur.o.cipher) : null, label: who.label, updated: cur.o.updated });
      } catch (e) { console.error('acct oidc error', e && e.message); return send(res, 500, { err: 'server' }); }
    }

    // Wer fragt? Sitzung (Google/Apple) oder Name + Anmeldewert (Passwort)
    let key, sess = false, user = '', auth = '';
    if (typeof b.sess === 'string') {
      key = readSess(b.sess);
      if (!key) return send(res, 401, { err: 'login' });
      if (!['get', 'put', 'del'].includes(act)) return send(res, 400, { err: 'act' });
      sess = true;
    } else {
      user = typeof b.user === 'string' ? b.user : ''; auth = typeof b.auth === 'string' ? b.auth : '';
      if (!USER_RE.test(user) || !TOKEN_RE.test(auth)) return send(res, 400, { err: 'input' });
      key = keyOf(user);
    }
    try {
      if (!sess && act === 'register') {
        if (inviteOn() && !(typeof b.invite === 'string' && same(sha(b.invite.trim()), sha(process.env.INVITE.trim())))) { await sleep(300); return send(res, 403, { err: 'invite' }); }
        if (!rateOk(ipOf(req))) return send(res, 429, { err: 'rate', retry: 3600 });
        const salt = crypto.randomBytes(16).toString('hex'), now = Date.now();
        const rec = { v: 1, salt, ver: sha(salt + auth), rev: 0, cipher: null, created: now, updated: now, fails: 0, lock: 0 };
        try { await store.set(key, rec); } catch (e) { if (e.code === 'conflict') return send(res, 409, { err: 'exists' }); throw e; }
        return send(res, 200, { ok: true, rev: 0 });
      }
      if (!sess && !['login', 'get', 'put', 'chpw', 'del'].includes(act)) return send(res, 400, { err: 'act' });
      const cur = await store.get(key);
      if (!cur || (sess && !cur.o.sv)) { if (!sess) await sleep(400); return send(res, 401, { err: 'login' }); }
      const rec = cur.o, now = Date.now();
      const plain = r => (r && r.cipher ? (sess ? openAt(key, r.cipher) : r.cipher) : null);
      if (!sess) {
        if (rec.lock && rec.lock > now) return send(res, 429, { err: 'locked', retry: Math.ceil((rec.lock - now) / 1000) });
        if (!same(sha(rec.salt + auth), rec.ver)) {
          rec.fails = (rec.fails || 0) + 1;
          if (rec.fails >= 6) rec.lock = now + Math.min(3600e3, 15e3 * 2 ** (rec.fails - 6));
          try { await store.set(key, rec, cur.tag); } catch (e) { /* egal */ }
          await sleep(400);
          return send(res, 401, { err: 'login' });
        }
        if (rec.fails || rec.lock) { rec.fails = 0; rec.lock = 0; try { await store.set(key, rec, cur.tag); const again = await store.get(key); cur.tag = again ? again.tag : cur.tag; } catch (e) { /* egal */ } }
      }
      if (act === 'login' || act === 'get') return send(res, 200, { ok: true, rev: rec.rev, cipher: plain(rec), updated: rec.updated });
      if (act === 'del') { await store.del(key); return send(res, 200, { ok: true }); }
      // Schreiben (put, chpw): Version muss stimmen, sonst muss die App erst zusammenführen
      if (typeof b.cipher !== 'string' || b.cipher.length > MAX_CIPHER || !/^[A-Za-z0-9_-]*$/.test(b.cipher)) return send(res, 400, { err: 'cipher' });
      if (b.rev !== rec.rev) return send(res, 409, { err: 'conflict', rev: rec.rev, cipher: plain(rec) });
      if (act === 'chpw') {
        if (typeof b.newAuth !== 'string' || !TOKEN_RE.test(b.newAuth)) return send(res, 400, { err: 'input' });
        rec.salt = crypto.randomBytes(16).toString('hex'); rec.ver = sha(rec.salt + b.newAuth);
      }
      rec.cipher = sess ? sealAt(key, b.cipher) : b.cipher; rec.rev += 1; rec.updated = now;
      try { await store.set(key, rec, cur.tag); }
      catch (e) { if (e.code === 'conflict') { const again = await store.get(key); return send(res, 409, { err: 'conflict', rev: again ? again.o.rev : 0, cipher: plain(again && again.o) }); } throw e; }
      return send(res, 200, { ok: true, rev: rec.rev });
    } catch (e) {
      console.error('acct error', act, e && e.message);
      return send(res, 500, { err: 'server' });
    }
  };
}
export default makeHandler(makeStore());
