const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const pg = await ctx.newPage(); await pg.goto('file://' + path.resolve(__dirname, '../dist/standalone.html')); await pg.waitForTimeout(400);
  const chk = async tag => console.log(tag, JSON.stringify(await pg.evaluate(() => { const vw = document.documentElement.clientWidth, out = []; document.querySelectorAll('body *').forEach(e => { const r = e.getBoundingClientRect(); if (r.width && r.right > vw + 1 && getComputedStyle(e).position !== 'fixed') out.push(e.tagName + '#' + e.id + '.' + (e.className || '').toString().slice(0, 30) + ' r=' + Math.round(r.right)); }); return { vw, sw: document.documentElement.scrollWidth, out: out.slice(0, 8) }; })));
  await chk('idle');
  await pg.click('#btnDemo'); await pg.waitForSelector('#calPanel:not([hidden])', { timeout: 120000 }); await pg.waitForTimeout(500);
  console.log('calMsg', await pg.textContent('#calMsg'));
  await chk('calib');
  await b.close();
})();
