// Anmeldung mit Google/Apple in der App (Schein-Skripte der Anbieter, Schein-Schlüssel, Server im RAM). node test/uisocial.js
process.env.ZW_STORE = 'mem'; process.env.AUTH_SECRET = 'y'.repeat(48); process.env.GOOGLE_CLIENT_ID = 'g-client.apps.googleusercontent.com'; process.env.APPLE_CLIENT_ID = 'de.test.zw';
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
(async () => {
  const { makeHandler } = await import('../server/api/acct.js'); const { memStore } = await import('../server/lib/store.js');
  const api = http.createServer(makeHandler(memStore())); await new Promise(r => api.listen(0, '127.0.0.1', r));
  const html = fs.readFileSync(path.resolve(__dirname, '../dist/standalone.html')); const web = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(html); }); await new Promise(r => web.listen(0, '127.0.0.1', r));
  const API = 'http://127.0.0.1:' + api.address().port + '/api/acct', WEB = 'http://127.0.0.1:' + web.address().port + '/';
  const kp = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), jwk = Object.assign(kp.publicKey.export({ format: 'jwk' }), { kid: 'k1' }); globalThis.__zwjwks = { google: [jwk], apple: [jwk] };
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = () => Math.floor(Date.now() / 1000);
  const tok = c => { const hd = b64({ alg: 'RS256', kid: 'k1' }), pl = b64(c); return hd + '.' + pl + '.' + crypto.sign('RSA-SHA256', Buffer.from(hd + '.' + pl), kp.privateKey).toString('base64url'); };
  const gTok = (nonce, x) => tok(Object.assign({ iss: 'https://accounts.google.com', aud: process.env.GOOGLE_CLIENT_ID, sub: 'g-lehrer-1', email: 'frau.mueller@schule.example', iat: now(), exp: now() + 3600, nonce }, x));
  const aTok = (nonce, x) => tok(Object.assign({ iss: 'https://appleid.apple.com', aud: process.env.APPLE_CLIENT_ID, sub: 'a-trainer-9', email: 'abc@privaterelay.appleid.com', iat: now(), exp: now() + 3600, nonce }, x));
  let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHLER ') + m); if (!c) fail++; };
  const b = await chromium.launch(), errs = [];
  const mk = async () => { const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }), pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push('PAGEERROR: ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts\.g|ERR_FAILED|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await pg.route('https://accounts.google.com/gsi/client', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: "window.google={accounts:{id:{initialize:function(o){window.__gInit=o;},renderButton:function(el){el.innerHTML='<button id=\"gStub\" type=\"button\">Google</button>';}}}};" }));
    await pg.route('https://appleid.cdn-apple.com/**', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: "window.AppleID={auth:{init:function(o){window.__aInit=o;},renderButton:function(){var e=document.getElementById('appleid-signin');if(e)e.innerHTML='<button id=\"aStub\" type=\"button\">Apple</button>';}}};" }));
    await pg.goto(WEB); await pg.waitForTimeout(300);
    await pg.evaluate(v => { const e = document.getElementById('cfgApi'); e.value = v; e.dispatchEvent(new Event('change')); }, API); return { ctx, pg }; };
  const closeDlg = async pg => { await pg.evaluate(() => { const c = document.getElementById('acClose'); if (c) c.click(); }); await pg.waitForTimeout(50); };
  const settle = (pg, ms = 9000) => pg.waitForFunction(() => !window.__app.AC.busy && window.__app.AC.st === 'ok', null, { timeout: ms });
  const jumps = pg => pg.evaluate(() => window.__app.cfg.jumps.map(j => j.name + ':' + j.m));
  const addJump = (pg, name, m) => pg.evaluate(([n, m]) => { const a = window.__app; a.cfg.jumps.unshift({ id: a.ZW.acctNewId(), t: Date.now(), m, u: 0.03, g: 'A', mode: 'auto', name: n }); a.persist(); a.acSoon(); }, [name, m]);

  // A: Dialog, Knöpfe erst nach Haken
  const A = await mk(); await A.pg.click('#acctChip'); await A.pg.waitForSelector('#acSoc', { timeout: 8000 }); ok(true, 'Anmelde-Block erscheint, wenn der Server Anbieter meldet');
  ok(await A.pg.$eval('#acSocBtns', e => e.hidden), 'Knöpfe zuerst versteckt'); ok(!(await A.pg.$('#acInv')), 'kein Feld für Einladungscode');
  await A.pg.check('#acSocAck'); await A.pg.waitForSelector('#gStub', { timeout: 5000 }); await A.pg.waitForSelector('#aStub', { timeout: 5000 }); ok(!(await A.pg.$eval('#acSocBtns', e => e.hidden)), 'nach Haken: Google- und Apple-Knopf da');
  ok(await A.pg.evaluate(() => window.__gInit.client_id === 'g-client.apps.googleusercontent.com' && window.__gInit.nonce.length >= 16 && window.__aInit.clientId === 'de.test.zw' && window.__aInit.usePopup === true), 'Anbieter mit richtiger Kennung und Nonce gestartet');
  // Schlechtes Token (falscher Empfänger)
  let nonce = await A.pg.evaluate(() => window.__gInit.nonce); await A.pg.evaluate(t => window.__gInit.callback({ credential: t }), gTok(nonce, { aud: 'fremd' })); await A.pg.waitForTimeout(800);
  ok(!(await A.pg.evaluate(() => window.__app.AC.a.active)) && /nicht akzeptiert/.test(await A.pg.textContent('#acMsg')), 'falsches Token → Meldung, nicht angemeldet');
  // Gutes Token
  await addJump(A.pg, 'Vorher', 2.5);
  await A.pg.evaluate(t => window.__gInit.callback({ credential: t }), gTok(nonce)); await A.pg.waitForFunction(() => window.__app.AC.a.active && !window.__app.AC.busy, null, { timeout: 10000 }); await settle(A.pg);
  ok(await A.pg.evaluate(() => window.__app.AC.a.social && window.__app.AC.a.prov === 'google'), 'mit Google angemeldet'); ok((await A.pg.textContent('#acctChip')).trim() === 'frau.mueller@schule.e…', 'Chip zeigt gekürzte E-Mail: ' + (await A.pg.textContent('#acctChip')).trim());
  ok(/mit Google als/.test(await A.pg.textContent('.box')) && /kann sie aber selbst lesen/.test(await A.pg.textContent('.box')) && !(await A.pg.$('#acPwForm')), 'Dialog erklärt Serverzugriff, kein Passwort ändern');
  await closeDlg(A.pg); await addJump(A.pg, 'Lena', 3.4); await A.pg.waitForTimeout(2200); await settle(A.pg);
  // B: zweites Gerät, gleicher Google-Nutzer
  const B = await mk(); await B.pg.click('#acctChip'); await B.pg.waitForSelector('#acSoc'); await B.pg.check('#acSocAck'); await B.pg.waitForSelector('#gStub');
  nonce = await B.pg.evaluate(() => window.__gInit.nonce); await B.pg.evaluate(t => window.__gInit.callback({ credential: t }), gTok(nonce)); await B.pg.waitForFunction(() => window.__app.AC.a.active && !window.__app.AC.busy, null, { timeout: 10000 }); await settle(B.pg); await closeDlg(B.pg);
  const jb = await jumps(B.pg); ok(jb.length === 2 && jb.includes('Lena:3.4') && jb.includes('Vorher:2.5'), 'B sieht die Liste von A: ' + jb.join(','));
  // Sitzung bleibt nach Neuladen
  await B.pg.reload(); await B.pg.waitForTimeout(700); await settle(B.pg); ok(await B.pg.evaluate(() => window.__app.AC.a.social && window.__app.AC.a.active), 'Sitzung bleibt nach Neuladen');
  ok(await B.pg.evaluate(() => { const s = JSON.parse(localStorage.getItem('zw-acct')); return !!s.sess && !s.key && !s.auth && !s.user; }), 'im Speicher nur Sitzung, kein Passwort');
  // C: Apple, anderes Konto
  const C = await mk(); await C.pg.click('#acctChip'); await C.pg.waitForSelector('#acSoc'); await C.pg.check('#acSocAck'); await C.pg.waitForSelector('#aStub');
  nonce = await C.pg.evaluate(() => window.__app.AC.aNonce); await C.pg.evaluate(t => document.dispatchEvent(new CustomEvent('AppleIDSignInOnSuccess', { detail: { authorization: { id_token: t } } })), aTok(nonce));
  await C.pg.waitForFunction(() => window.__app.AC.a.active && !window.__app.AC.busy, null, { timeout: 10000 }); await settle(C.pg); ok(await C.pg.evaluate(() => window.__app.AC.a.prov === 'apple') && (await jumps(C.pg)).length === 0, 'Apple: eigenes, leeres Konto');
  // Passwort-Registrierung geht weiterhin, ohne Code
  const D = await mk(); await D.pg.click('#acctChip'); await D.pg.waitForSelector('#acSoc'); await D.pg.click('#acTabReg'); await D.pg.fill('#acName', 'mueller-sport'); await D.pg.fill('#acPw', 'sandgrube1'); await D.pg.fill('#acPw2', 'sandgrube1'); await D.pg.check('#acAck'); await D.pg.click('#acGo');
  await D.pg.waitForFunction(() => window.__app.AC.a.active, null, { timeout: 15000 }); ok(await D.pg.evaluate(() => !window.__app.AC.a.social && window.__app.AC.a.user === 'mueller-sport'), 'Name+Passwort ohne Einladungscode geht'); await D.ctx.close();
  // Abmelden und Konto löschen (Google, Gerät B)
  await B.pg.click('#acctChip'); await B.pg.click('details:has(#acDelForm) summary'); await B.pg.click('#acDelGo'); await B.pg.waitForTimeout(300); ok(await B.pg.evaluate(() => window.__app.AC.a.active), 'ohne Haken wird nicht gelöscht');
  await B.pg.check('#acDelOk'); await B.pg.click('#acDelGo'); await B.pg.waitForFunction(() => !window.__app.AC.a.active, null, { timeout: 8000 }); ok(true, 'Konto mit Haken gelöscht'); await closeDlg(B.pg);
  await A.pg.evaluate(() => window.__app.acSync('user')); await A.pg.waitForTimeout(800); ok(!(await A.pg.evaluate(() => window.__app.AC.a.active)) && /Sitzung ist abgelaufen/.test(await A.pg.textContent('#acctLine')), 'A merkt das gelöschte Konto und meldet ab');
  ok((await jumps(A.pg)).length >= 2, 'lokale Liste auf A bleibt');
  ok(errs.length === 0, 'keine Konsolenfehler' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close(); api.close(); web.close(); console.log(fail ? 'FEHLER: ' + fail : 'ALLES OK'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ABBRUCH', e); process.exit(2); });
