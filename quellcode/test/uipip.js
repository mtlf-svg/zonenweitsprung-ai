// Video-Fenster: Demo-Ablauf mit Fenster, Ziehen, Größe, Schließen, Einstellung, 390 px und 1280 px
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const S = process.argv[2], W = +(process.argv[3] || 390), H = +(process.argv[4] || 844), tag = process.argv[5] || 'm', dark = process.argv[6] === 'dark';
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5, isMobile: W < 700, hasTouch: W < 700, colorScheme: dark ? 'dark' : 'light' });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !/ERR_TUNNEL|fonts\.g/.test(m.text())) errs.push(m.type() + ': ' + m.text()); });
  pg.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + ' ' + (e.stack || '').split('\n')[1]));
  await pg.goto('file://' + path.resolve(__dirname, '../dist/standalone.html')); await pg.waitForTimeout(400);
  const vis = async s => { const e = await pg.$(s); return !!e && await e.isVisible(); };
  console.log('pip hidden at start:', !(await vis('#pip')));
  await pg.click('#btnDemo'); await pg.waitForSelector('#calPanel:not([hidden])', { timeout: 120000 }); await pg.waitForTimeout(500);
  console.log('pip hidden in calibration:', !(await vis('#pip')));
  await pg.click('#btnGo'); await pg.waitForSelector('#anPanel:not([hidden])', { timeout: 20000 }); await pg.waitForTimeout(2500);
  console.log('pip visible in analysis:', await vis('#pip'), '| title:', await pg.textContent('#pipTitle'), '| foot:', await pg.textContent('#pipFoot'));
  const px0 = await pg.evaluate(() => { const c = document.getElementById('pipCv'), g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 40) { s += d[i] + d[i + 1] + d[i + 2]; n++; } return { w: c.width, h: c.height, mean: s / n / 3 }; });
  console.log('pip canvas:', JSON.stringify(px0));
  console.log('dock button visible (no PiP API in headless chromium?):', await vis('#pipDock'));
  const box = async () => pg.evaluate(() => { const r = document.getElementById('pip').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });
  console.log('box default', await box());
  await pg.screenshot({ path: S + `/pip_${tag}_default.png` });
  // ziehen
  const bar = await pg.$eval('#pipBar', e => { const r = e.getBoundingClientRect(); return [r.left + 30, r.top + 18]; });
  await pg.mouse.move(bar[0], bar[1]); await pg.mouse.down(); await pg.mouse.move(bar[0] - 60, bar[1] - 200, { steps: 6 }); await pg.mouse.up();
  console.log('box nach Ziehen', await box(), '| cfg.pipPos', JSON.stringify(await pg.evaluate(() => window.__app.cfg.pipPos)));
  // an den Rand ziehen: bleibt im Bild
  await pg.mouse.move(...await pg.$eval('#pipBar', e => { const r = e.getBoundingClientRect(); return [r.left + 30, r.top + 18]; })); await pg.mouse.down(); await pg.mouse.move(-500, -500, { steps: 4 }); await pg.mouse.up();
  console.log('box Rand oben links', await box());
  // Größe
  const w1 = (await box())[2]; await pg.click('#pipSize'); const w2 = (await box())[2]; await pg.click('#pipSize'); const w3 = (await box())[2]; await pg.click('#pipSize'); const w4 = (await box())[2];
  console.log('Breiten nach Größe-Klicks', w1, w2, w3, w4, '(Fenster innerhalb des Bildes:', JSON.stringify(await pg.evaluate(() => { const r = document.getElementById('pip').getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; })), ')');
  // Tastatur
  await pg.focus('#pipBar'); const kb0 = await box(); await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowDown'); const kb1 = await box(); console.log('Tastatur', kb0, '->', kb1);
  await pg.evaluate(() => { const c = window.__app.cfg; }); 
  await pg.screenshot({ path: S + `/pip_${tag}_moved.png` });
  // horizontal overflow
  console.log('overflow-x:', await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
  // Schließen und Knopf zum Wiederöffnen
  await pg.click('#pipClose'); console.log('nach x: sichtbar', await vis('#pip'), '| Knopf:', await pg.textContent('#btnPip'));
  await pg.click('#btnPip'); console.log('nach Knopf: sichtbar', await vis('#pip'));
  await pg.waitForSelector('#resCard:not([hidden])', { timeout: 400000 });
  console.log('Ergebnis da; Fenster weg:', !(await vis('#pip')), '| dist', await pg.textContent('#resDist'));
  // Einstellung aus
  await pg.evaluate(() => { const d = document.querySelector('#setupCard'); if (d && d.tagName === 'DETAILS') d.open = true; });
  await pg.evaluate(() => { const c = document.getElementById('cfgPip'); c.checked = false; c.dispatchEvent(new Event('change')); });
  console.log('cfg.pip nach Schalter:', await pg.evaluate(() => window.__app.cfg.pip), '| persistiert:', await pg.evaluate(() => JSON.parse(localStorage.getItem('zwsm.v1')).pip));
  await pg.click('#btnAgain'); await pg.click('#btnDemo'); await pg.waitForSelector('#calPanel:not([hidden])', { timeout: 120000 }); await pg.click('#btnGo'); await pg.waitForSelector('#anPanel:not([hidden])'); await pg.waitForTimeout(1500);
  console.log('Fenster bei ausgeschalteter Einstellung sichtbar:', await vis('#pip'));
  await pg.click('#btnPip'); console.log('Knopf öffnet trotzdem:', await vis('#pip'));
  await pg.click('#btnCancel2'); await pg.waitForTimeout(800); console.log('nach Abbrechen: Fenster weg', !(await vis('#pip')));
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})().catch(e => { console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
