const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const S = process.argv[2], W = +process.argv[3], H = +process.argv[4], scheme = process.argv[5], tag = process.argv[6];
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5, colorScheme: scheme, isMobile: W < 700, hasTouch: W < 700 });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file://' + path.resolve(__dirname, '../dist/standalone.html')); await pg.waitForTimeout(400);
  await pg.screenshot({ path: `${S}/s_${tag}_idle.png` });
  await pg.click('#btnDemo'); await pg.waitForSelector('#calPanel:not([hidden])', { timeout: 120000 }); await pg.waitForTimeout(500);
  await pg.screenshot({ path: `${S}/s_${tag}_calib.png` });
  await pg.click('#btnGo'); await pg.waitForSelector('#resCard:not([hidden])', { timeout: 600000 }); await pg.waitForTimeout(600);
  await pg.screenshot({ path: `${S}/s_${tag}_result.png` });
  const sw = await pg.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
  console.log(tag, 'scrollWidth', sw.join('/'), 'errors', JSON.stringify(errs));
  // Tabs
  await pg.click('[data-tab="jumps"]').catch(() => {}); await pg.waitForTimeout(200);
  await pg.screenshot({ path: `${S}/s_${tag}_jumps.png` });
  await b.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
