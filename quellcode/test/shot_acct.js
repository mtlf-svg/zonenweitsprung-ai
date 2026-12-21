// Bilder vom Konto-Dialog (Handy-Breite). node test/shot_acct.js <Ordner>
process.env.ZW_STORE = 'mem'; process.env.INVITE = 'Sand-123';
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
(async () => {
  const { makeHandler } = await import('../server/api/acct.js'); const { memStore } = await import('../server/lib/store.js');
  const api = http.createServer(makeHandler(memStore())); await new Promise(r => api.listen(0, '127.0.0.1', r));
  const html = fs.readFileSync(path.resolve(__dirname, '../dist/standalone.html')); const web = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(html); }); await new Promise(r => web.listen(0, '127.0.0.1', r));
  const API = 'http://127.0.0.1:' + api.address().port + '/api/acct', D = process.argv[2];
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), pg = await ctx.newPage();
  await pg.goto('http://127.0.0.1:' + web.address().port + '/'); await pg.waitForTimeout(300);
  await pg.evaluate(v => { const e = document.getElementById('cfgApi'); e.value = v; e.dispatchEvent(new Event('change')); }, API);
  await pg.screenshot({ path: D + '/acct_0_head.png', clip: { x: 0, y: 0, width: 390, height: 140 } });
  await pg.click('#acctChip'); await pg.waitForTimeout(300); await pg.screenshot({ path: D + '/acct_1_login.png' });
  await pg.click('#acTabReg'); await pg.waitForTimeout(500); await pg.screenshot({ path: D + '/acct_2_reg.png' });
  await pg.fill('#acName', 'mueller-sport'); await pg.fill('#acPw', 'sandgrube1'); await pg.fill('#acPw2', 'sandgrube1'); await pg.check('#acAck'); await pg.fill('#acInv', 'Sand-123'); await pg.click('#acGo');
  await pg.waitForFunction(() => window.__app.AC.a.active && !window.__app.AC.busy, null, { timeout: 15000 }); await pg.waitForTimeout(300); await pg.screenshot({ path: D + '/acct_3_in.png' });
  await pg.click('#acClose'); await pg.click('.tabs >> text=Sprünge'); await pg.waitForTimeout(300); await pg.screenshot({ path: D + '/acct_4_list.png', clip: { x: 0, y: 0, width: 390, height: 420 } });
  console.log('overflow-x', await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
  await b.close(); api.close(); web.close();
})().catch(e => { console.error(e); process.exit(1); });
