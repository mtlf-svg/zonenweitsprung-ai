const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const S = process.argv[2];
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts\.g/.test(m.text())) errs.push(m.text()); });
  await pg.goto('file://' + path.resolve(__dirname, '../dist/standalone.html')); await pg.waitForTimeout(400);
  await pg.click('[data-tab="check"]'); await pg.waitForTimeout(300);
  await pg.screenshot({ path: S + '/s_check0.png' });
  await pg.click('#btnSelf');
  const t0 = Date.now();
  await pg.waitForFunction(() => !!window.__selfTest, null, { timeout: 300000 }).catch(e => console.log('timeout', e.message));
  console.log('Dauer', Date.now() - t0, 'ms');
  console.log((await pg.textContent('#selfOut')).replace(/\s+/g, ' ').slice(0, 900));
  await pg.screenshot({ path: S + '/s_check1.png', fullPage: true });
  console.log('errors', JSON.stringify(errs));
  await b.close();
})();
