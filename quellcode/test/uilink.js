// Zwei Handys: Verbinden per Link (Angebot, Antwort), dann gleicher Sprung von zwei Kameras, Anzeige der Gesamtbeurteilung
// node test/uilink.js <Ausgabeordner> [paste|tab] [Demo-Name-Index] [Kamera B]
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
(async () => {
  const OUT = process.argv[2], how = process.argv[3] || 'paste', camB = process.argv[5] || 'far';
  const html = fs.readFileSync(path.resolve(__dirname, '../dist/standalone.html'));
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(html); }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port + '/';
  const b = await chromium.launch(); const errs = [];
  const mk = async (name, w, h, mobile) => { const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1.5, isMobile: mobile, hasTouch: mobile }); const pg = await ctx.newPage();
    pg.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts\.g|ERR_NAME|ERR_INTERNET|stun/i.test(m.text())) errs.push(name + ': ' + m.text()); }); pg.on('pageerror', e => errs.push(name + ' PAGEERROR: ' + e.message + ' ' + (e.stack || '').split('\n')[1])); return { ctx, pg }; };
  const A = await mk('A', 390, 844, true), B = await mk('B', 390, 844, true); const a = A.pg, bb = B.pg;
  await a.goto(base); await a.waitForTimeout(400);
  // 1) Hauptgerät: Dialog öffnen
  await a.click('#btnLink'); await a.waitForFunction(() => document.getElementById('lkUrl') && document.getElementById('lkUrl').value.includes('#zl='), null, { timeout: 15000 });
  const offerUrl = await a.inputValue('#lkUrl'); console.log('Angebots-Link:', offerUrl.length, 'Zeichen, beginnt mit', offerUrl.slice(0, 40));
  console.log('QR sichtbar:', await a.evaluate(() => { const c = document.getElementById('lkQr'); return !c.hidden && c.width > 200; }));
  await a.screenshot({ path: OUT + '/link_A_offer.png' });
  // 2) zweites Handy öffnet den Link
  await bb.goto(offerUrl); await bb.waitForFunction(() => document.getElementById('lkUrl2') && document.getElementById('lkUrl2').value.includes('#za='), null, { timeout: 15000 });
  const ansUrl = await bb.inputValue('#lkUrl2'); console.log('Antwort-Link:', ansUrl.length, 'Zeichen; Hash nach dem Öffnen entfernt:', await bb.evaluate(() => location.hash === ''));
  await bb.screenshot({ path: OUT + '/link_B_answer.png' });
  // 3) Antwort zurück
  if (how === 'tab') { const p2 = await A.ctx.newPage(); p2.on('pageerror', e => errs.push('A2 PAGEERROR: ' + e.message)); await p2.goto(ansUrl); await p2.waitForTimeout(2500); console.log('Antwort-Tab zeigt:', (await p2.textContent('#lkMsg')).trim().slice(0, 100)); await p2.close(); }
  else { await a.fill('#lkAns', ansUrl); await a.dispatchEvent('#lkAns', 'input'); }
  await a.waitForFunction(() => window.__app.LK.link && window.__app.LK.link.state === 'open', null, { timeout: 20000 }); await bb.waitForFunction(() => window.__app.LK.link && window.__app.LK.link.state === 'open', null, { timeout: 20000 });
  await a.waitForTimeout(600); await bb.waitForTimeout(600);
  console.log('verbunden. A-Chip:', await a.textContent('#linkChip'), '| B-Chip:', await bb.textContent('#linkChip'), '| B-Dialog zu:', await bb.evaluate(() => !document.querySelector('.linkbox')), '| A-Dialog zeigt:', (await a.textContent('#lkWho')));
  await a.screenshot({ path: OUT + '/link_A_done.png' });
  await a.click('#lkClose');
  // 4) gleicher Sprung, zwei Kameras
  const seed = 4321, tx = process.argv[4] === 'foul' ? 0.16 : 0; for (const [pg, cam] of [[a, 'side'], [bb, camB]]) await pg.evaluate(([seed, cam, tx]) => { const c = window.__app.DEMOS[0].cfg; c.seed = seed; c.camName = cam; if (tx) c.takeoffX = tx; }, [seed, cam, tx]);
  const run = async (pg) => { await pg.click('#btnDemo'); await pg.waitForSelector('#calPanel:not([hidden])', { timeout: 200000 }); await pg.waitForTimeout(300); await pg.click('#btnGo'); await pg.waitForSelector('#resCard:not([hidden])', { timeout: 500000 }); };
  const t0 = Date.now(); await Promise.all([run(a), run(bb)]); console.log('beide Auswertungen fertig nach', Math.round((Date.now() - t0) / 1000), 's');
  await a.waitForFunction(() => !document.getElementById('fusedVerdict').hidden, null, { timeout: 20000 }); await bb.waitForFunction(() => !document.getElementById('fusedVerdict').hidden, null, { timeout: 20000 });
  for (const [n, pg] of [['A', a], ['B', bb]]) {
    const t = await pg.evaluate(() => { const g = id => document.getElementById(id); const tx = id => g(id).innerText.replace(/\s+/g, ' ').trim(); return { dist: tx('resDist'), own: tx('foulVerdict'), fused: tx('fusedVerdict'), peer: tx('peerVerdict'), peerTitle: tx('peerTitle'), peerImg: !g('peerImg').hidden && g('peerImg').naturalWidth, note: tx('peerNote'), ownLabel: tx('ownLabel'), notes: [...g('resNotes').children].map(x => x.textContent) }; });
    console.log(n, JSON.stringify(t, null, 1));
    await pg.evaluate(() => document.getElementById('foulBox').scrollIntoView({ block: 'start' })); await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + '/link_' + n + '_result.png' }); await pg.locator('#foulBox').screenshot({ path: OUT + '/link_' + n + '_foulbox.png' });
  }
  await a.click('#btnSave'); await a.waitForTimeout(300);
  console.log('A gespeichert:', JSON.stringify(await a.evaluate(() => window.__app.cfg.jumps.map(j => ({ foul: j.foul, foulM: j.foulM, foul2: j.foul2, dist2: j.dist2, m: j.m })))));
  // Trennen
  await a.click('#linkChip'); await a.click('#lkHang'); await a.waitForTimeout(500); console.log('nach Trennen A-Chip versteckt:', await a.evaluate(() => document.getElementById('linkChip').hidden), '| Peer-Box A:', await a.evaluate(() => document.getElementById('peerBox').hidden));
  console.log('overflow-x A/B:', await a.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), await bb.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
  console.log('errors:', JSON.stringify(errs)); await b.close(); srv.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
