// Echtes Zusatzfenster (Document Picture-in-Picture), falls der Browser es kann
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts\.g/.test(m.text())) errs.push(m.text()); });
  pg.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
  await pg.goto('file://' + path.resolve(__dirname, '../dist/standalone.html')); await pg.waitForTimeout(400);
  console.log('API:', JSON.stringify(await pg.evaluate(() => ({ docPiP: !!window.documentPictureInPicture, vidPiP: !!document.pictureInPictureEnabled, cap: !!HTMLCanvasElement.prototype.captureStream }))));
  await pg.click('#btnDemo'); await pg.waitForSelector('#calPanel:not([hidden])', { timeout: 120000 }); await pg.click('#btnGo'); await pg.waitForSelector('#anPanel:not([hidden])'); await pg.waitForTimeout(1500);
  await pg.click('#pipDock'); await pg.waitForTimeout(1200);
  const st = await pg.evaluate(() => { const w = window.documentPictureInPicture && window.documentPictureInPicture.window; return { win: !!w, inWin: !!(w && w.document.querySelector('canvas')), hidden: document.getElementById('pip').hidden, vid: !!document.pictureInPictureElement, toast: document.getElementById('toastRoot').textContent }; });
  console.log('nach Lösen:', JSON.stringify(st));
  if (st.win) {
    const m1 = await pg.evaluate(() => { const c = window.documentPictureInPicture.window.document.querySelector('canvas'); return [c.width, c.height]; });
    await pg.waitForTimeout(800);
    console.log('Canvas im Zusatzfenster', m1, '| Fußzeile:', await pg.evaluate(() => window.documentPictureInPicture.window.document.querySelector('.pip-foot').textContent));
    if (process.argv[2] !== 'keep') { await pg.click('#btnPip'); await pg.waitForTimeout(500); }
    console.log('nach Schließen: Fenster zu', await pg.evaluate(() => !window.documentPictureInPicture.window), '| Canvas zurück im Dokument', await pg.evaluate(() => document.getElementById('pip').contains(document.getElementById('pipCv'))));
  }
  await pg.waitForSelector('#resCard:not([hidden])', { timeout: 400000 }); console.log('Ergebnis', await pg.textContent('#resDist'));
  if (process.argv[2] === 'keep') { await pg.waitForTimeout(500); console.log('Ende bei gelöstem Fenster: Fenster zu', await pg.evaluate(() => !window.documentPictureInPicture.window), '| Canvas zurück', await pg.evaluate(() => document.getElementById('pip').contains(document.getElementById('pipCv'))), '| Fenster versteckt', await pg.evaluate(() => document.getElementById('pip').hidden)); }
  console.log('errors', JSON.stringify(errs)); await b.close();
})().catch(e => { console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
