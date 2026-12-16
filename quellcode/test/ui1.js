const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const S = process.argv[2] || '/tmp';
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
  pg.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
  await pg.goto('file://' + path.resolve(__dirname, '../dist/standalone.html'));
  await pg.waitForTimeout(800);
  await pg.screenshot({ path: S + '/ui_home.png' });
  console.log('errors after load:', JSON.stringify(errs, null, 1));
  const ids = await pg.evaluate(() => ['btnMeasure', 'btnDemo', 'btnPick', 'btnLive'].map(i => [i, !!document.getElementById(i), (document.getElementById(i) || {}).hidden]));
  console.log(JSON.stringify(ids));
  await b.close();
})();
