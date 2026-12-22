// Test des Konto-Servers über echtes HTTP mit Speicher im Arbeitsspeicher. node test/server1.js
process.env.ZW_STORE = 'mem'; process.env.INVITE = 'Sand-123'; process.env.REQUIRE_INVITE = '1';
import('node:http').then(async ({ default: http }) => {
  const { makeHandler } = await import('../api/acct.js'); const { memStore } = await import('../lib/store.js');
  const srv = http.createServer(makeHandler(memStore())); await new Promise(r => srv.listen(0, r));
  const base = 'http://127.0.0.1:' + srv.address().port; let fail = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHLER ') + m); if (!c) fail++; };
  const call = async (b, origin) => { const r = await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) }, body: JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => null), h: r.headers }; };
  const T = c => c.repeat(43).slice(0, 43), A = T('a'), B = T('b');
  let r = await call({ act: 'ping' }); ok(r.s === 200 && r.j.invite === true, 'ping meldet Einladungscode nötig');
  r = await call({ act: 'register', user: 'lehrer1', auth: A }); ok(r.s === 403 && r.j.err === 'invite', 'Registrierung ohne Einladungscode abgelehnt');
  r = await call({ act: 'register', user: 'lehrer1', auth: A, invite: 'falsch' }); ok(r.s === 403, 'falscher Einladungscode abgelehnt');
  r = await call({ act: 'register', user: 'lehrer1', auth: A, invite: 'Sand-123' }); ok(r.s === 200 && r.j.rev === 0, 'Registrierung mit Code');
  r = await call({ act: 'register', user: 'lehrer1', auth: B, invite: 'Sand-123' }); ok(r.s === 409 && r.j.err === 'exists', 'Name schon vergeben');
  r = await call({ act: 'register', user: 'X', auth: A, invite: 'Sand-123' }); ok(r.s === 400, 'zu kurzer Name abgelehnt');
  r = await call({ act: 'login', user: 'lehrer1', auth: A }); ok(r.s === 200 && r.j.rev === 0 && r.j.cipher === null, 'Login, noch keine Daten');
  r = await call({ act: 'login', user: 'lehrer1', auth: B }); ok(r.s === 401, 'falsches Passwort');
  r = await call({ act: 'login', user: 'niemand', auth: A }); ok(r.s === 401 && r.j.err === 'login', 'unbekannter Name gibt dieselbe Antwort');
  r = await call({ act: 'put', user: 'lehrer1', auth: A, rev: 0, cipher: 'abcDEF-_123' }); ok(r.s === 200 && r.j.rev === 1, 'speichern, Version 1');
  r = await call({ act: 'put', user: 'lehrer1', auth: A, rev: 0, cipher: 'zzz' }); ok(r.s === 409 && r.j.rev === 1 && r.j.cipher === 'abcDEF-_123', 'alte Version: Konflikt mit aktuellem Stand');
  r = await call({ act: 'get', user: 'lehrer1', auth: A }); ok(r.s === 200 && r.j.cipher === 'abcDEF-_123' && r.j.rev === 1, 'laden');
  r = await call({ act: 'put', user: 'lehrer1', auth: A, rev: 1, cipher: 'x'.repeat(700 * 1024) }); ok(r.s === 413 || r.s === 400, 'zu große Daten abgelehnt (' + r.s + ')');
  r = await call({ act: 'put', user: 'lehrer1', auth: A, rev: 1, cipher: 'ungültig!' }); ok(r.s === 400, 'ungültige Zeichen abgelehnt');
  // Sperre nach Fehlversuchen
  await call({ act: 'register', user: 'sperr1', auth: A, invite: 'Sand-123' });
  let last; for (let i = 0; i < 7; i++) last = await call({ act: 'login', user: 'sperr1', auth: B });
  ok(last.s === 429 && last.j.retry > 0, 'nach 6 Fehlversuchen gesperrt (' + (last.j && last.j.retry) + ' s)');
  r = await call({ act: 'login', user: 'sperr1', auth: A }); ok(r.s === 429, 'auch das richtige Passwort ist während der Sperre abgelehnt');
  // Passwort ändern
  r = await call({ act: 'chpw', user: 'lehrer1', auth: A, newAuth: B, rev: 1, cipher: 'neuNeu' }); ok(r.s === 200 && r.j.rev === 2, 'Passwort ändern');
  r = await call({ act: 'login', user: 'lehrer1', auth: A }); ok(r.s === 401, 'altes Passwort geht nicht mehr');
  r = await call({ act: 'login', user: 'lehrer1', auth: B }); ok(r.s === 200 && r.j.cipher === 'neuNeu', 'neues Passwort geht, Daten da');
  // CORS
  r = await call({ act: 'ping' }, 'https://mtlf-svg.github.io'); ok(r.h.get('access-control-allow-origin') === 'https://mtlf-svg.github.io', 'CORS für GitHub Pages');
  r = await call({ act: 'ping' }, 'https://boese.example'); ok(r.s === 403, 'fremde Herkunft abgelehnt');
  r = await call({ act: 'ping' }, 'null'); ok(r.s === 200, 'Datei vom Gerät (Herkunft null) erlaubt');
  r = await fetch(base, { method: 'OPTIONS', headers: { origin: 'https://mtlf-svg.github.io', 'access-control-request-method': 'POST' } }); ok(r.status === 204, 'Preflight');
  r = await fetch(base, { method: 'GET' }); ok(r.status === 405, 'GET abgelehnt');
  r = await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{kaputt' }); ok(r.status === 400, 'kaputtes JSON');
  // Konto löschen
  r = await call({ act: 'del', user: 'lehrer1', auth: A }); ok(r.s === 401, 'Löschen mit altem Passwort geht nicht');
  r = await call({ act: 'del', user: 'lehrer1', auth: B }); ok(r.s === 200, 'Konto löschen');
  r = await call({ act: 'login', user: 'lehrer1', auth: B }); ok(r.s === 401, 'Konto ist weg');
  // Gleichzeitig registrieren: nur einer gewinnt
  const rs = await Promise.all([1, 2, 3, 4].map(() => call({ act: 'register', user: 'rennen1', auth: A, invite: 'Sand-123' }))); ok(rs.filter(x => x.s === 200).length === 1, 'bei gleichzeitigem Registrieren gewinnt genau einer');
  srv.close(); console.log(fail ? 'FEHLER: ' + fail : 'ALLES OK'); process.exit(fail ? 1 : 0);
});
