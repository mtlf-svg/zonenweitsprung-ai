// Anmeldung mit Google/Apple: Token-Prüfung, Sitzung, serverseitige Verschlüsselung (Schein-Anbieter, Speicher im RAM). node server/test/oidc1.js
process.env.ZW_STORE = 'mem'; process.env.AUTH_SECRET = 'x'.repeat(48); process.env.GOOGLE_CLIENT_ID = 'g-client.apps.googleusercontent.com'; process.env.APPLE_CLIENT_ID = 'de.test.zw';
import crypto from 'node:crypto';
(async () => {
  const { makeHandler } = await import('../api/acct.js'); const { memStore } = await import('../lib/store.js'); const O = await import('../lib/oidc.js');
  const store = memStore(), h = makeHandler(store); let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHLER ') + m); if (!c) fail++; };
  const call = (body, hdr) => new Promise(resolve => { const r = { statusCode: 200, setHeader() {}, end(s) { let j = null; try { j = JSON.parse(s); } catch (e) {} resolve({ s: this.statusCode, j }); } }; Promise.resolve(h({ method: 'POST', headers: hdr || {}, body }, r)); });
  const kp = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), kp2 = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = Object.assign(kp.publicKey.export({ format: 'jwk' }), { kid: 'k1', alg: 'RS256', use: 'sig' }); globalThis.__zwjwks = { google: [jwk], apple: [jwk] };
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const tok = (c, o = {}) => { const hd = b64(Object.assign({ alg: 'RS256', kid: 'k1' }, o.h)), pl = b64(c), sg = crypto.sign('RSA-SHA256', Buffer.from(hd + '.' + pl), o.key || kp.privateKey).toString('base64url'); return hd + '.' + pl + '.' + (o.sig || sg); };
  const now = () => Math.floor(Date.now() / 1000), NONCE = 'n'.repeat(20);
  const gc = (x = {}) => Object.assign({ iss: 'https://accounts.google.com', aud: process.env.GOOGLE_CLIENT_ID, sub: 'g-123', email: 'lehrer@schule.de', iat: now(), exp: now() + 3600, nonce: NONCE }, x);
  const ac = (x = {}) => Object.assign({ iss: 'https://appleid.apple.com', aud: process.env.APPLE_CLIENT_ID, sub: 'a-777', email: 'x@privaterelay.appleid.com', iat: now(), exp: now() + 3600, nonce: NONCE }, x);
  const oid = (provider, idToken, nonce = NONCE) => call({ act: 'oidc', provider, idToken, nonce });

  let r = await call({ act: 'ping' }); ok(r.j.providers.google === process.env.GOOGLE_CLIENT_ID && r.j.providers.apple === 'de.test.zw' && r.j.invite === false, 'ping nennt Anbieter, keine Einladung nötig');
  // Anbieter-Kennung nur mit Geheimnis
  const sec = process.env.AUTH_SECRET; process.env.AUTH_SECRET = ''; r = await call({ act: 'ping' }); ok(Object.keys(r.j.providers).length === 0, 'ohne AUTH_SECRET keine Anbieter'); r = await oid('google', tok(gc())); ok(r.s === 400, 'ohne AUTH_SECRET keine Anmeldung'); process.env.AUTH_SECRET = sec;
  // Schlechte Token
  const bad = [['falscher Empfänger (aud)', gc({ aud: 'andere' })], ['falscher Aussteller', gc({ iss: 'https://evil.example' })], ['abgelaufen', gc({ exp: now() - 100, iat: now() - 4000 })], ['zu alt', gc({ iat: now() - 2000, exp: now() + 100 })], ['falsches Nonce', gc({ nonce: 'q'.repeat(20) })], ['ohne sub', gc({ sub: '' })]];
  for (const [n, c] of bad) { r = await oid('google', tok(c)); ok(r.s === 401, 'abgelehnt: ' + n); }
  r = await oid('google', tok(gc(), { key: kp2.privateKey })); ok(r.s === 401, 'abgelehnt: fremde Signatur');
  r = await oid('google', tok(gc(), { h: { alg: 'none' } })); ok(r.s === 401, 'abgelehnt: alg none');
  r = await oid('google', tok(gc(), { h: { alg: 'HS256' } })); ok(r.s === 401, 'abgelehnt: alg HS256');
  r = await oid('google', tok(gc(), { h: { kid: 'zzz' } })); ok(r.s === 401, 'abgelehnt: unbekannter Schlüssel');
  r = await oid('google', 'abc.def'); ok(r.s === 401, 'abgelehnt: kein Token'); r = await oid('facebook', tok(gc())); ok(r.s === 400, 'abgelehnt: unbekannter Anbieter');
  r = await oid('apple', tok(gc())); ok(r.s === 401, 'Google-Token bei Apple abgelehnt'); r = await oid('google', tok(gc()), 'zu-kurz'); ok(r.s === 401, 'zu kurzes Nonce abgelehnt');
  // Neues Google-Konto
  r = await oid('google', tok(gc())); ok(r.s === 200 && r.j.rev === 0 && r.j.cipher === null && /^zs1\./.test(r.j.sess) && r.j.label === 'lehrer@schule.de', 'Google: Konto entsteht beim ersten Anmelden'); const S = r.j.sess;
  const blob = Buffer.from(JSON.stringify({ jumps: [{ id: 'j1', name: 'Geheim-Lena', m: 3.21 }], dead: [] })).toString('base64url');
  r = await call({ act: 'put', sess: S, rev: 0, cipher: blob }); ok(r.s === 200 && r.j.rev === 1, 'Speichern mit Sitzung');
  r = await call({ act: 'put', sess: S, rev: 0, cipher: blob }); ok(r.s === 409 && r.j.cipher === blob && r.j.rev === 1, 'veraltete Version → Konflikt mit Klartext');
  r = await call({ act: 'get', sess: S }); ok(r.s === 200 && r.j.cipher === blob, 'Lesen mit Sitzung');
  const raw = JSON.stringify([...globalThis.__zwmem.values()]); ok(!raw.includes('Geheim-Lena') && !raw.includes(blob), 'im Speicher steht kein Klartext');
  r = await oid('google', tok(gc())); ok(r.s === 200 && r.j.cipher === blob && r.j.rev === 1 && r.j.sess !== S || r.j.cipher === blob, 'zweites Gerät: gleiche Daten');
  // Sitzung manipuliert, fremd, falsche Aktionen
  r = await call({ act: 'get', sess: S.slice(0, -2) + 'AA' }); ok(r.s === 401, 'manipulierte Sitzung abgelehnt');
  r = await call({ act: 'get', sess: 'zs1.' + Buffer.from(JSON.stringify({ k: 'acct/' + 'a'.repeat(64) + '.json', e: Date.now() + 1e9 })).toString('base64url') + '.' + 'A'.repeat(43) }); ok(r.s === 401, 'selbst gebaute Sitzung abgelehnt');
  r = await call({ act: 'chpw', sess: S, rev: 1, cipher: blob, newAuth: 'a'.repeat(43) }); ok(r.s === 400, 'Passwort ändern mit Sitzung nicht möglich');
  r = await call({ act: 'login', sess: S }); ok(r.s === 400, 'login-Aktion mit Sitzung nicht möglich');
  // Passwort-Konto darf nicht per Sitzung erreichbar sein
  const pwAuth = 'p'.repeat(43); r = await call({ act: 'register', user: 'pw-user', auth: pwAuth }, { 'x-forwarded-for': '1.1.1.1' }); ok(r.s === 200, 'Passwort-Konto ohne Einladung anlegen');
  const pwKey = 'acct/' + crypto.createHash('sha256').update('zw-acct-v1:pw-user').digest('hex') + '.json';
  r = await call({ act: 'get', sess: O.mkSess(pwKey) }); ok(r.s === 401, 'Sitzung öffnet kein Passwort-Konto');
  // Apple, anderes Konto
  r = await oid('apple', tok(ac())); ok(r.s === 200 && r.j.rev === 0 && r.j.cipher === null, 'Apple: Konto entsteht'); const SA = r.j.sess;
  r = await call({ act: 'get', sess: SA }); ok(r.s === 200 && r.j.cipher === null, 'Apple-Konto ist getrennt vom Google-Konto');
  r = await oid('apple', tok(ac({ nonce: crypto.createHash('sha256').update(NONCE).digest('hex') }))); ok(r.s === 200, 'Apple: Nonce als SHA-256 akzeptiert');
  // Löschen
  r = await call({ act: 'del', sess: SA }); ok(r.s === 200, 'Apple-Konto löschen'); r = await call({ act: 'get', sess: SA }); ok(r.s === 401, 'danach Sitzung ungültig');
  r = await oid('apple', tok(ac())); ok(r.s === 200 && r.j.cipher === null && r.j.rev === 0, 'neu anmelden legt leeres Konto an');
  // Einladung nur wenn ausdrücklich verlangt
  process.env.INVITE = 'abc-123'; r = await call({ act: 'ping' }); ok(r.j.invite === false, 'INVITE allein verlangt nichts'); r = await call({ act: 'register', user: 'pw-user2', auth: pwAuth }, { 'x-forwarded-for': '1.1.1.2' }); ok(r.s === 200, 'Registrieren trotz gesetztem INVITE ohne REQUIRE_INVITE');
  process.env.REQUIRE_INVITE = '1'; r = await call({ act: 'register', user: 'pw-user3', auth: pwAuth }, { 'x-forwarded-for': '1.1.1.3' }); ok(r.s === 403, 'mit REQUIRE_INVITE=1 ohne Code abgelehnt'); r = await call({ act: 'register', user: 'pw-user3', auth: pwAuth, invite: 'abc-123' }, { 'x-forwarded-for': '1.1.1.3' }); ok(r.s === 200, 'mit Code ok'); delete process.env.REQUIRE_INVITE;
  // Begrenzung neuer Passwort-Konten je Adresse
  let last; for (let i = 0; i < 12; i++) last = await call({ act: 'register', user: 'bulk-' + i + '-xx', auth: pwAuth }, { 'x-forwarded-for': '9.9.9.9' }); ok(last.s === 429, 'zu viele neue Konten von einer Adresse → 429');
  r = await call({ act: 'register', user: 'bulk-ok-xx', auth: pwAuth }, { 'x-forwarded-for': '8.8.8.8' }); ok(r.s === 200, 'andere Adresse nicht betroffen');
  console.log(fail ? 'FEHLER: ' + fail : 'ALLES OK'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ABBRUCH', e); process.exit(2); });
