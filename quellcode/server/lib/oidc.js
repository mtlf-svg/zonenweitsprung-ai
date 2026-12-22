// Anmeldung mit Google oder Apple (OpenID Connect), Sitzungen und serverseitige Verschlüsselung.
// Der Server prüft nur das vom Anbieter signierte ID-Token. Passwörter von Google oder Apple sieht er nie.
// Daten dieser Konten werden auf dem Server verschlüsselt abgelegt (Schlüssel aus AUTH_SECRET). Der Server selbst kann sie lesen.
import crypto from 'node:crypto';

const DAY = 864e5;
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const secret = () => process.env.AUTH_SECRET || '';
const hkey = info => crypto.createHash('sha256').update(info + secret()).digest();

export const inviteOn = () => process.env.REQUIRE_INVITE === '1' && !!process.env.INVITE;
export function providers() {
  const p = {};
  if (secret().length >= 32) {
    const g = (process.env.GOOGLE_CLIENT_ID || '').trim(), a = (process.env.APPLE_CLIENT_ID || '').trim();
    if (g) p.google = g; if (a) p.apple = a;
  }
  return p;
}
export const accKey = (prov, sub) => 'acct/' + sha('zw-acct-v1:' + prov + ':' + sub) + '.json';

// Sitzung: vom Server signiert, 30 Tage gültig
const sessMac = p => crypto.createHmac('sha256', hkey('zw-sess-v1:')).update(p).digest('base64url');
export function mkSess(key) {
  const p = Buffer.from(JSON.stringify({ k: key, e: Date.now() + 30 * DAY })).toString('base64url');
  return 'zs1.' + p + '.' + sessMac(p);
}
export function readSess(t) {
  if (secret().length < 32 || typeof t !== 'string' || t.length > 400) return null;
  const m = /^zs1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(t); if (!m) return null;
  const a = Buffer.from(m[2]), b = Buffer.from(sessMac(m[1]));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let o; try { o = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); } catch (e) { return null; }
  return o && typeof o.k === 'string' && /^acct\/[0-9a-f]{64}\.json$/.test(o.k) && o.e > Date.now() ? o.k : null;
}

// Daten dieser Konten: AES-256-GCM mit Serverschlüssel
export function sealAt(key, plain) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', hkey('zw-data-v1:'), iv); c.setAAD(Buffer.from(key));
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
}
export function openAt(key, s) {
  const u = Buffer.from(s, 'base64url'), d = crypto.createDecipheriv('aes-256-gcm', hkey('zw-data-v1:'), u.subarray(0, 12));
  d.setAAD(Buffer.from(key)); d.setAuthTag(u.subarray(12, 28));
  return Buffer.concat([d.update(u.subarray(28)), d.final()]).toString('utf8');
}

// Neue Passwort-Konten je Adresse begrenzen (nur Näherung: gilt je laufender Instanz)
const hits = new Map();
export function rateOk(ip, max = 10, win = 36e5) {
  const now = Date.now(); if (hits.size > 5000) hits.clear();
  const a = (hits.get(ip) || []).filter(t => now - t < win);
  if (a.length >= max) { hits.set(ip, a); return false; }
  a.push(now); hits.set(ip, a); return true;
}

// ID-Token prüfen
const JWKS_URL = { google: 'https://www.googleapis.com/oauth2/v3/certs', apple: 'https://appleid.apple.com/auth/keys' };
const ISS = { google: ['https://accounts.google.com', 'accounts.google.com'], apple: ['https://appleid.apple.com'] };
const cache = {};
async function jwks(prov, force) {
  if (process.env.ZW_STORE === 'mem' && globalThis.__zwjwks && globalThis.__zwjwks[prov]) return globalThis.__zwjwks[prov]; // nur Tests
  const c = cache[prov]; if (c && !force && Date.now() - c.t < 36e5) return c.keys;
  const r = await fetch(JWKS_URL[prov], { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('jwks ' + r.status);
  const j = await r.json(); cache[prov] = { t: Date.now(), keys: Array.isArray(j.keys) ? j.keys : [] }; return cache[prov].keys;
}
const part = s => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
export async function verifyIdToken(prov, token, nonce, clientId) {
  const t = String(token).split('.'); if (t.length !== 3) throw new Error('format');
  const h = part(t[0]), c = part(t[1]);
  if (h.alg !== 'RS256' || typeof h.kid !== 'string') throw new Error('alg');
  let key = (await jwks(prov)).find(k => k.kid === h.kid); if (!key) key = (await jwks(prov, true)).find(k => k.kid === h.kid);
  if (!key || key.kty !== 'RSA') throw new Error('kid');
  const ok = crypto.verify('RSA-SHA256', Buffer.from(t[0] + '.' + t[1]), crypto.createPublicKey({ key, format: 'jwk' }), Buffer.from(t[2], 'base64url'));
  if (!ok) throw new Error('signatur');
  const now = Date.now() / 1000;
  if (!ISS[prov].includes(c.iss)) throw new Error('iss');
  if (!(c.aud === clientId || (Array.isArray(c.aud) && c.aud.includes(clientId)))) throw new Error('aud');
  if (!(c.exp > now - 30) || !(c.iat <= now + 120) || !(now - c.iat < 900)) throw new Error('zeit');
  if (typeof nonce !== 'string' || nonce.length < 16 || !(c.nonce === nonce || c.nonce === sha(nonce))) throw new Error('nonce');
  if (typeof c.sub !== 'string' || !c.sub || c.sub.length > 200) throw new Error('sub');
  return { sub: c.sub, label: String(c.email || c.name || prov).slice(0, 80) };
}
