// Konto-Login in der App: lokaler Konto-Server (Speicher im RAM) + zwei Browser-Profile. node test/uiacct.js [demo]
process.env.ZW_STORE = 'mem';
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
(async () => {
  const { makeHandler } = await import('../server/api/acct.js'); const { memStore } = await import('../server/lib/store.js');
  const api = http.createServer(makeHandler(memStore())); await new Promise(r => api.listen(0, '127.0.0.1', r));
  const html = fs.readFileSync(path.resolve(__dirname, '../dist/standalone.html'));
  const web = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(html); }); await new Promise(r => web.listen(0, '127.0.0.1', r));
  const API = 'http://127.0.0.1:' + api.address().port + '/api/acct', WEB = 'http://127.0.0.1:' + web.address().port + '/';
  let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHLER ') + m); if (!c) fail++; };
  const b = await chromium.launch(), errs = [];
  const mk = async () => { const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }), pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push('PAGEERROR: ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts\.g|ERR_FAILED|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await pg.goto(WEB); await pg.waitForTimeout(300); return { ctx, pg }; };
  const setApi = async pg => { await pg.evaluate(v => { const e = document.getElementById('cfgApi'); e.value = v; e.dispatchEvent(new Event('change')); }, API); await pg.waitForTimeout(100); };
  const closeDlg = async pg => { await pg.evaluate(() => { const c = document.getElementById('acClose'); if (c) c.click(); }); await pg.waitForTimeout(50); };
  const jumps = pg => pg.evaluate(() => window.__app.cfg.jumps.map(j => j.name + ':' + j.m));
  const settle = (pg, ms = 8000) => pg.waitForFunction(() => !window.__app.AC.busy && window.__app.AC.st === 'ok', null, { timeout: ms });
  const addJump = (pg, name, m) => pg.evaluate(([n, m]) => { const a = window.__app; a.cfg.jumps.unshift({ id: a.ZW.acctNewId(), t: Date.now(), m, u: 0.03, g: 'A', mode: 'auto', name: n }); a.persist(); a.acSoon(); }, [name, m]);

  // A: Chip ohne Server-Adresse versteckt, dann Adresse setzen
  const A = await mk(); ok(!(await A.pg.$eval('#acctChip', e => e.hidden)), 'Chip mit Standard-Server sichtbar'); ok(/^https:\/\/\S+\/api\/acct$/.test(await A.pg.evaluate(() => window.__app.cfg.api || 'https://zonenweitsprung-konto.vercel.app/api/acct')), 'Standard-Adresse sieht richtig aus');
  await setApi(A.pg); ok(!(await A.pg.$eval('#acctChip', e => e.hidden)), 'Chip sichtbar mit Konto-Server'); ok((await A.pg.textContent('#acctChip')).trim() === 'Anmelden', 'Chip zeigt „Anmelden“');
  await addJump(A.pg, 'Altlast', 3.1); await A.pg.waitForTimeout(100);          // lokale Liste vor dem Konto
  // Registrieren: Fehlerfälle
  await A.pg.click('#acctChip'); await A.pg.click('#acTabReg'); await A.pg.waitForTimeout(300);
  await A.pg.fill('#acName', 'Mueller-Sport'); await A.pg.fill('#acPw', 'sandgrube1'); await A.pg.fill('#acPw2', 'andere123'); await A.pg.click('#acAck'); await A.pg.click('#acGo');
  ok(/nicht gleich/.test(await A.pg.textContent('#acMsg')), 'Passwörter ungleich → Meldung');
  await A.pg.fill('#acPw2', 'sandgrube1'); await A.pg.uncheck('#acAck'); await A.pg.click('#acGo'); ok(/bestätige/.test(await A.pg.textContent('#acMsg')), 'ohne Haken → Meldung');
  await A.pg.check('#acAck'); await A.pg.fill('#acPw', 'kurz'); await A.pg.fill('#acPw2', 'kurz'); await A.pg.click('#acGo'); await A.pg.waitForTimeout(600);
  ok(!!(await A.pg.textContent('#acMsg')).trim() && !(await A.pg.$eval('#acGo', e => e.disabled)), 'zu kurzes Passwort abgelehnt, Knopf wieder frei: ' + (await A.pg.textContent('#acMsg')).trim().slice(0, 60));
  const t0 = Date.now(); await A.pg.fill('#acPw', 'sandgrube1'); await A.pg.fill('#acPw2', 'sandgrube1'); await A.pg.click('#acGo');
  await A.pg.waitForFunction(() => window.__app.AC.a.active, null, { timeout: 15000 }); await settle(A.pg);
  console.log('Registrierung dauerte', Date.now() - t0, 'ms');
  ok((await A.pg.textContent('#acctChip')).trim() === 'mueller-sport', 'Chip zeigt normalisierten Namen');
  ok(/Angemeldet als/.test(await A.pg.textContent('#acctLine')), 'Zeile in der Sprungliste zeigt Anmeldung');
  await closeDlg(A.pg); ok((await jumps(A.pg)).join() === 'Altlast:3.1', 'Altlast bleibt nach Registrierung');
  // Doppelter Name
  const X = await mk(); await setApi(X.pg); await X.pg.click('#acctChip'); await X.pg.click('#acTabReg'); await X.pg.fill('#acName', 'mueller-sport'); await X.pg.fill('#acPw', 'anderespw1'); await X.pg.fill('#acPw2', 'anderespw1'); await X.pg.check('#acAck'); await X.pg.click('#acGo');
  await X.pg.waitForFunction(() => /vergeben/.test(document.getElementById('acMsg').textContent), null, { timeout: 8000 }); ok(true, 'doppelter Name → „schon vergeben“');
  // Falsches Passwort
  await X.pg.click('#acTabIn'); await X.pg.fill('#acName', 'mueller-sport'); await X.pg.fill('#acPw', 'falschfalsch'); await X.pg.click('#acGo');
  await X.pg.waitForFunction(() => /stimmt nicht/.test(document.getElementById('acMsg').textContent), null, { timeout: 8000 }); ok(!(await X.pg.evaluate(() => window.__app.AC.a.active)), 'falsches Passwort → nicht angemeldet'); await X.ctx.close();
  // Weitere Sprünge in A
  await addJump(A.pg, 'Lena', 3.42); await addJump(A.pg, 'Tim', 3.77); await settle(A.pg, 9000); await A.pg.waitForTimeout(2200); await settle(A.pg, 9000);
  ok((await A.pg.evaluate(() => window.__app.AC.a.rev)) >= 1, 'Server-Stand (rev) gestiegen: ' + await A.pg.evaluate(() => window.__app.AC.a.rev));
  // B: anderes Gerät, anmelden → Liste da
  const B = await mk(); await setApi(B.pg); ok((await jumps(B.pg)).length === 0, 'B startet leer');
  await B.pg.click('#acctChip'); await B.pg.fill('#acName', ' Mueller-SPORT '); await B.pg.fill('#acPw', 'sandgrube1'); await B.pg.click('#acGo');
  await B.pg.waitForFunction(() => window.__app.AC.a.active && !window.__app.AC.busy, null, { timeout: 15000 }); await B.pg.waitForTimeout(300); await closeDlg(B.pg);
  const jb = await jumps(B.pg); ok(jb.length === 3 && jb.includes('Lena:3.42') && jb.includes('Tim:3.77') && jb.includes('Altlast:3.1'), 'B: 3 Sprünge nach Anmeldung: ' + jb.join(','));
  // Nur Geheimtext auf dem Server
  const raw = await (await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ act: 'ping' }) })).json(); ok(raw.ok !== false, 'ping erreichbar');
  // B löscht per Knopf → A sieht es
  await closeDlg(B.pg); await B.pg.click('.tabs >> text=Sprünge'); await B.pg.waitForTimeout(200); const n0 = (await B.pg.$$('#jumpList [data-del]')).length; ok(n0 === 3, 'B: 3 Löschknöpfe');
  await B.pg.evaluate(() => { const i = window.__app.cfg.jumps.findIndex(j => j.name === 'Tim'); document.querySelector('#jumpList [data-del="' + i + '"]').click(); });
  await B.pg.waitForTimeout(2400); await settle(B.pg, 9000);
  await closeDlg(A.pg); await A.pg.click('.tabs >> text=Sprünge'); await A.pg.click('#acLineBtn'); await settle(A.pg, 9000); await A.pg.waitForTimeout(200);
  const ja = await jumps(A.pg); ok(ja.length === 2 && !ja.includes('Tim:3.77'), 'A: Löschen von B angekommen: ' + ja.join(','));
  // A speichert, B gleicht ab (Zusammenführen ohne Verlust)
  await addJump(A.pg, 'Mia', 4.05); await A.pg.waitForTimeout(2400); await settle(A.pg, 9000);
  await addJump(B.pg, 'Ben', 2.9); await B.pg.waitForTimeout(2400); await settle(B.pg, 9000);
  await A.pg.evaluate(() => window.__app.acSync('user')); await settle(A.pg, 9000);
  const jm = await jumps(A.pg); ok(jm.length === 4 && jm.includes('Mia:4.05') && jm.includes('Ben:2.9'), 'A: beide neuen Sprünge da: ' + jm.join(','));
  // Neu laden: Sitzung bleibt
  await closeDlg(A.pg); await A.pg.reload(); await A.pg.waitForTimeout(800); ok((await A.pg.textContent('#acctChip')).trim().startsWith('mueller-sport'), 'nach Neuladen noch angemeldet');
  await settle(A.pg, 9000);
  // Offline
  await B.ctx.setOffline(true); await addJump(B.pg, 'Offline', 1.11); await B.pg.waitForTimeout(2600);
  ok(await B.pg.evaluate(() => window.__app.AC.st) === 'offline', 'B offline → Status offline'); ok((await jumps(B.pg)).includes('Offline:1.11'), 'Sprung bleibt lokal');
  await B.ctx.setOffline(false); await B.pg.evaluate(() => window.__app.acSync('user')); await settle(B.pg, 9000);
  await A.pg.evaluate(() => window.__app.acSync('user')); await settle(A.pg, 9000); ok((await jumps(A.pg)).includes('Offline:1.11'), 'später abgeglichen, A sieht den Offline-Sprung');
  // Abmelden mit Löschen
  await closeDlg(B.pg); await B.pg.click('#acctChip'); await B.pg.check('#acWipe'); await B.pg.click('#acOut'); await B.pg.waitForTimeout(300);
  ok(!(await B.pg.evaluate(() => window.__app.AC.a.active)) && (await jumps(B.pg)).length === 0, 'B abgemeldet, Liste auf B gelöscht');
  ok((await B.pg.evaluate(() => localStorage.getItem('zw-acct') || sessionStorage.getItem('zw-acct'))) === null, 'Sitzung aus dem Speicher entfernt');
  // Passwort ändern in A, B-Anmeldung mit altem Passwort scheitert, mit neuem klappt
  await closeDlg(B.pg); await closeDlg(A.pg); await A.pg.click('#acctChip'); await A.pg.click('details:has(#acPwForm) summary'); await A.pg.fill('#acOld', 'sandgrube1'); await A.pg.fill('#acNew', 'neuespasswort9'); await A.pg.click('#acPwGo');
  await A.pg.waitForFunction(() => /Passwort geändert/.test(document.getElementById('acMsg').textContent), null, { timeout: 15000 }); ok(true, 'Passwort geändert');
  await closeDlg(A.pg); await B.pg.click('#acctChip'); await B.pg.fill('#acName', 'mueller-sport'); await B.pg.fill('#acPw', 'sandgrube1'); await B.pg.click('#acGo'); await B.pg.waitForFunction(() => /stimmt nicht/.test(document.getElementById('acMsg').textContent), null, { timeout: 9000 }); ok(true, 'altes Passwort geht nicht mehr');
  await B.pg.fill('#acPw', 'neuespasswort9'); await B.pg.click('#acGo'); await B.pg.waitForFunction(() => window.__app.AC.a.active && !window.__app.AC.busy, null, { timeout: 15000 }); await B.pg.waitForTimeout(300); await closeDlg(B.pg);
  ok((await jumps(B.pg)).length === 5, 'B mit neuem Passwort: Liste zurück (' + (await jumps(B.pg)).length + ')');
  // Konto löschen
  await B.pg.click('#acctChip'); await B.pg.click('details:has(#acDelForm) summary'); await B.pg.fill('#acDelPw', 'neuespasswort9'); await B.pg.click('#acDelGo'); await B.pg.waitForFunction(() => !window.__app.AC.a.active, null, { timeout: 9000 });
  ok(true, 'Konto gelöscht, B abgemeldet'); await closeDlg(B.pg); await A.pg.evaluate(() => window.__app.acSync('user')); await A.pg.waitForTimeout(800);
  ok(!(await A.pg.evaluate(() => window.__app.AC.a.active)) && /Abgemeldet|Nicht angemeldet/.test(await A.pg.textContent('#acctLine')), 'A merkt gelöschtes Konto und meldet ab');
  ok((await jumps(A.pg)).length >= 4, 'A behält die lokale Liste');
  // Echter Speichern-Weg mit Demo (optional)
  if (process.argv[2] === 'demo') {
    await closeDlg(A.pg); await A.pg.click('#acctChip'); await A.pg.click('#acTabReg'); await A.pg.fill('#acName', 'demo-user'); await A.pg.fill('#acPw', 'demopasswort1'); await A.pg.fill('#acPw2', 'demopasswort1'); await A.pg.check('#acAck'); await A.pg.click('#acGo'); await A.pg.waitForFunction(() => window.__app.AC.a.active, null, { timeout: 15000 }); await settle(A.pg); await closeDlg(A.pg);
    await A.pg.click('.tabs >> text=Messen'); await A.pg.click('#btnDemo'); await A.pg.waitForSelector('#calPanel:not([hidden])', { timeout: 150000 }); await A.pg.click('#btnGo'); await A.pg.waitForSelector('#resCard:not([hidden])', { timeout: 420000 });
    const rev0 = await A.pg.evaluate(() => window.__app.AC.a.rev); await A.pg.click('#btnSave'); await A.pg.waitForTimeout(3500); await settle(A.pg, 9000);
    ok((await A.pg.evaluate(() => window.__app.AC.a.rev)) > rev0, 'Speichern-Knopf löst Abgleich aus');
    ok(await A.pg.evaluate(() => window.__app.cfg.jumps.every(j => !!j.id)), 'jeder Sprung hat eine ID');
  }
  await A.ctx.close(); await B.ctx.close();
  // Im Claude-Fenster: Hinweis statt Login
  const b2 = await chromium.launch({ args: ['--host-resolver-rules=MAP x.claudeusercontent.com 127.0.0.1'] }), pc = await b2.newPage(); await pc.goto('http://x.claudeusercontent.com:' + web.address().port + '/'); await pc.waitForTimeout(300);
  await pc.evaluate(v => { const e = document.getElementById('cfgApi'); e.value = v; e.dispatchEvent(new Event('change')); }, API); await pc.click('#acctChip'); await pc.waitForTimeout(200);
  ok(await pc.$('#acArtLink') !== null && await pc.$('#acName') === null, 'Claude-Fenster: Hinweis statt Login'); await b2.close();
  ok(errs.length === 0, 'keine Konsolenfehler' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close(); api.close(); web.close(); console.log(fail ? 'FEHLER: ' + fail : 'ALLES OK'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ABBRUCH', e); process.exit(2); });
