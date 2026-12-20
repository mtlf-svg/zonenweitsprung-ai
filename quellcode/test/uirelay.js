// Zwei Handys über Raum-Code (Mock-Vermittler): Code/QR, Beitritt per Link, per Code, Ergebnis-Austausch, Neuladen, Trennen
// node test/uirelay.js <Ausgabeordner>
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const { start } = require('./mockbroker.js');
(async () => {
  const OUT = process.argv[2], html = fs.readFileSync(path.resolve(__dirname, '../dist/standalone.html'));
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(html); }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port + '/';
  const br = await start(0), b = await chromium.launch(); const errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'OK    ' : 'FEHLER ') + m); if (!c) fails++; };
  const mk = async name => { const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true }); const pg = await ctx.newPage();
    pg.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts\.g|ERR_NAME|ERR_INTERNET/i.test(m.text())) errs.push(name + ': ' + m.text()); }); pg.on('pageerror', e => errs.push(name + ' PAGEERROR: ' + e.message)); await pg.addInitScript(u => { try { localStorage.setItem('zwsm.v1', JSON.stringify({ broker: u })); } catch (e) { } }, br.url); return { ctx, pg }; };
  const A = await mk('A'), B = await mk('B'), a = A.pg, bb = B.pg;
  await a.goto(base); await a.waitForTimeout(300);
  console.log('cfg A:', await a.evaluate(() => JSON.stringify({ broker: window.__app.cfg.broker })));
  await a.click('#btnLink'); await a.screenshot({ path: OUT + '/relay_A_pick.png' }); await a.click('#lkMain'); await a.waitForFunction(() => document.getElementById('lkUrl') && document.getElementById('lkUrl').value.includes('#zr='), null, { timeout: 15000 });
  const url = await a.inputValue('#lkUrl'), code = await a.textContent('#lkCode'); console.log('Link:', url, 'Code:', code);
  ok(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/.test(code), 'Code hat Form XXXX-XXXX');
  ok(await a.evaluate(() => { const c = document.getElementById('lkQr'); return !c.hidden && c.width > 150; }), 'QR sichtbar');
  await a.waitForFunction(() => window.__app.LK.link.state === 'waiting', null, { timeout: 10000 }); ok((await a.textContent('#lkStat')).includes('Warte'), 'Status: Warte auf zweites Handy');
  await a.screenshot({ path: OUT + '/relay_A_wait.png' });
  // B tritt per Link bei
  await bb.goto(url); await bb.waitForFunction(() => window.__app.LK.link && window.__app.LK.link.state === 'open', null, { timeout: 20000 });
  await a.waitForFunction(() => window.__app.LK.link.state === 'open', null, { timeout: 20000 }); await a.waitForTimeout(400);
  ok(await bb.evaluate(() => !document.querySelector('.linkbox')), 'B: Dialog schließt sich nach dem Verbinden');
  ok(await bb.evaluate(() => location.hash === ''), 'B: Hash entfernt');
  console.log('Chips: A', await a.textContent('#linkChip'), '| B', await bb.textContent('#linkChip'));
  ok((await a.textContent('#lkWho')).length > 0, 'A zeigt Namen des zweiten Handys'); await a.screenshot({ path: OUT + '/relay_A_done.png' }); await a.click('#lkClose');
  // dritte Kamera tritt per Code bei
  const C = await mk('C'), cp = C.pg; await cp.goto(base); await cp.click('#btnLink'); await cp.click('#lkSecond'); await cp.fill('#lkIn', code); await cp.click('#lkJoin');
  await cp.waitForFunction(() => window.__app.LK.link.state === 'open' && window.__app.LK.link.peerList.length === 2, null, { timeout: 25000 }).then(() => ok(true, 'dritte Kamera verbunden, sieht beide anderen'), () => ok(false, 'dritte Kamera findet nicht beide'));
  await a.waitForFunction(() => window.__app.LK.link.peerList.length === 2, null, { timeout: 15000 }).then(() => ok(true, 'A sieht zwei andere Handys'), () => ok(false, 'A sieht nur ' + 0));
  // gleicher Sprung, drei Kameras
  const seed = 4321, tx = 0.16; for (const [pg, cam] of [[a, 'side'], [bb, 'far'], [cp, 'sideHigh']]) await pg.evaluate(([seed, cam, tx]) => { const c = window.__app.DEMOS[0].cfg; c.seed = seed; c.camName = cam; c.takeoffX = tx; }, [seed, cam, tx]);
  const run = async pg => { await pg.click('#btnDemo'); await pg.waitForSelector('#calPanel:not([hidden])', { timeout: 200000 }); await pg.waitForTimeout(300); await pg.click('#btnGo'); await pg.waitForSelector('#resCard:not([hidden])', { timeout: 500000 }); };
  await Promise.all([run(a), run(bb), run(cp)]);
  for (const pg of [a, bb, cp]) await pg.waitForFunction(() => !document.getElementById('fusedVerdict').hidden && !!document.getElementById('peerVerdict2') && /Alle drei/.test(document.getElementById('fusedVerdict').innerText || '') || (window.__app.S.fuse && window.__app.S.fuse.n === 3), null, { timeout: 40000 }).catch(() => { });
  for (const [n, pg] of [['A', a], ['B', bb], ['C', cp]]) { const t = await pg.evaluate(() => { const tx = id => document.getElementById(id).innerText.replace(/\s+/g, ' ').trim(); return { own: tx('foulVerdict'), fused: tx('fusedVerdict'), peer: tx('peerVerdict'), img: !document.getElementById('peerImg').hidden && document.getElementById('peerImg').naturalWidth, note: tx('peerNote'), dist: tx('resDist'), u: tx('resU'), fuse: window.__app.S.fuse && { n: window.__app.S.fuse.n, m: window.__app.S.fuse.m, u95: window.__app.S.fuse.u95, dropped: window.__app.S.fuse.dropped }, peers: document.querySelectorAll('#peerBox .verdict').length }; }); console.log(n, JSON.stringify(t)); ok(t.peers === 2 && t.fuse && t.fuse.n === 3, n + ': zwei andere Kameras angezeigt und Weite aus 3 Kameras zusammengeführt (' + (t.fuse ? (t.fuse.m).toFixed(3) + ' m ± ' + (t.fuse.u95 * 100).toFixed(1) + ' cm, dropped ' + t.fuse.dropped.length : 'keine') + ')');  ok(t.fused.length > 10 && t.img > 100, n + ': gemeinsames Urteil und Bild des anderen Handys'); }
  await a.evaluate(() => document.getElementById('foulBox').scrollIntoView({ block: 'start' })); await a.waitForTimeout(300); await a.screenshot({ path: OUT + '/relay_A_result.png' });
  // Neuladen von B: Raum wird wieder betreten, A bekommt kein neues Handy dazu
  await bb.reload(); await bb.waitForFunction(() => window.__app.LK.link && window.__app.LK.link.state === 'open', null, { timeout: 25000 }); ok(true, 'B nach Neuladen wieder verbunden (gespeicherter Raum)');
  // Trennen
  await a.click('#linkChip'); await a.click('#lkHang'); await a.waitForTimeout(600);
  ok(await a.evaluate(() => document.getElementById('linkChip').hidden), 'A: Chip weg nach Trennen');
  await bb.waitForFunction(() => window.__app.LK.link.peerList.length === 1, null, { timeout: 15000 }).then(() => ok(true, 'B merkt das Trennen von A (bleibt mit C verbunden)'), () => ok(false, 'B merkt das Trennen nicht'));
  // Falscher Code, Beitreten per Eingabe
  const c3 = await mk('C'); await c3.pg.goto(base); await c3.pg.click('#btnLink'); await c3.pg.click('#lkSecond'); await c3.pg.fill('#lkIn', 'abc'); await c3.pg.click('#lkJoin'); ok((await c3.pg.textContent('#lkMsg')).includes('8 Zeichen'), 'Falscher Code gibt Hinweis');
  const code2 = await bb.evaluate(() => window.__app.LK.code); await c3.pg.fill('#lkIn', code2.slice(0, 4).toLowerCase() + ' ' + code2.slice(4)); await c3.pg.click('#lkJoin'); await c3.pg.waitForFunction(() => window.__app.LK.link.state === 'open', null, { timeout: 20000 }).then(() => ok(true, 'Beitritt durch getippten Code (Kleinschrift, Leerzeichen)'), () => ok(false, 'Beitritt per Eingabe klappt nicht'));
  for (const [n, pg] of [['A', a], ['B', bb]]) console.log('overflow-x', n, await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
  console.log('errors:', JSON.stringify(errs)); ok(!errs.length, 'keine Konsolenfehler'); console.log(fails ? 'FEHLER: ' + fails : 'ALLES OK'); await b.close(); srv.close(); br.srv.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
