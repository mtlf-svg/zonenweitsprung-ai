// Übertreten-Anzeige: zwei Demos (Standard, Übertreten), Absprungbild, Entscheidung, Speichern, CSV
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const S = process.argv[2], W = +(process.argv[3] || 390), H = +(process.argv[4] || 844), tag = process.argv[5] || 'm';
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5, isMobile: W < 700, hasTouch: W < 700 });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts\.g/.test(m.text())) errs.push(m.text()); });
  pg.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + ' ' + (e.stack || '').split('\n')[1]));
  await pg.goto('file://' + path.resolve(__dirname, '../dist/standalone.html')); await pg.waitForTimeout(400);
  const run = async (label) => {
    await pg.click('#btnDemo'); await pg.waitForSelector('#calPanel:not([hidden])', { timeout: 150000 }); await pg.waitForTimeout(300);
    await pg.click('#btnGo'); await pg.waitForSelector('#resCard:not([hidden])', { timeout: 420000 }); await pg.waitForTimeout(700);
    const t = await pg.evaluate(() => ({ dist: document.getElementById('resDist').textContent, foulHidden: document.getElementById('foulBox').hidden, v: document.getElementById('foulVerdict').innerText.replace(/\s+/g, ' '), cv: !document.getElementById('foulCv').hidden, hint: document.getElementById('foulHint').textContent.length, F: (() => { const F = window.__app.S.res.foul; return F && { state: F.state, margin: F.margin != null ? +(F.margin * 100).toFixed(1) : null, u95: F.u95 != null ? +(F.u95 * 100).toFixed(1) : null, why: F.why }; })() }));
    console.log(label, JSON.stringify(t));
    await pg.evaluate(() => document.getElementById('foulBox').scrollIntoView({ block: 'start' })); await pg.waitForTimeout(300);
    await pg.screenshot({ path: S + `/foul_${tag}_${label}.png` });
    return t;
  };
  await run('standard');
  await pg.click('#foulBad'); console.log('Entscheidung Übertreten gesetzt:', await pg.getAttribute('#foulBad', 'aria-pressed'));
  await pg.click('#btnSave'); await pg.waitForTimeout(300);
  await pg.click('#btnAgain'); await pg.waitForTimeout(300);
  await run('uebertreten');
  await pg.click('#btnSave'); await pg.waitForTimeout(300);
  const jumps = await pg.evaluate(() => window.__app.cfg.jumps.map(j => ({ foul: j.foul, foulM: j.foulM, foulDec: j.foulDec })));
  console.log('gespeichert:', JSON.stringify(jumps));
  console.log('overflow-x:', await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
  await pg.click('.tabs >> text=Sprünge'); await pg.waitForTimeout(300);
  console.log('Liste:', (await pg.textContent('#jumpList')).replace(/\s+/g, ' ').slice(0, 260));
  await pg.screenshot({ path: S + `/foul_${tag}_list.png` });
  await pg.click('#btnCsv'); await pg.waitForSelector('#csvTa'); console.log('CSV:', (await pg.inputValue('#csvTa')).split('\n').map(l => l.split(';').slice(-3).join(';')).join(' | '));
  console.log('errors:', JSON.stringify(errs)); await b.close();
})().catch(e => { console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
