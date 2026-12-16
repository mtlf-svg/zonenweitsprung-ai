// Rückfallweg ohne Document-PiP (Video-PiP über captureStream) und Live-Kamera mit Fenster
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const S = process.argv[2];
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true, permissions: ['camera'] });
  await ctx.addInitScript(() => { try { delete window.documentPictureInPicture; Object.defineProperty(window, 'documentPictureInPicture', { value: undefined, configurable: true }); } catch (e) { /* */ } });
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); pg.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts\.g/.test(m.text())) errs.push(m.text()); });
  await pg.goto('file://' + path.resolve(__dirname, '../dist/standalone.html')); await pg.waitForTimeout(400);
  await pg.click('#btnLive'); await pg.waitForSelector('#btnFreeze', { timeout: 20000 }); await pg.waitForTimeout(1200);
  console.log('Fenster in der Live-Vorschau sichtbar (soll nein):', await pg.isVisible('#pip'));
  await pg.click('#btnFreeze'); await pg.waitForSelector('#calPanel:not([hidden])', { timeout: 30000 }); await pg.waitForTimeout(400);
  await pg.evaluate(() => { window.__app.S.calib.moved = new Set([0, 1, 2, 3]); window.__app.refreshCalib(false); }); await pg.waitForTimeout(300);
  await pg.click('#btnGo'); await pg.waitForSelector('#anPanel:not([hidden])', { timeout: 20000 }); await pg.waitForTimeout(2500);
  console.log('Live-Analyse: Fenster sichtbar', await pg.isVisible('#pip'), '| Titel', await pg.textContent('#pipTitle'), '| live-Klasse', await pg.evaluate(() => document.getElementById('pip').classList.contains('live')), '| Wake Lock API', await pg.evaluate(() => !!navigator.wakeLock));
  console.log('Dock-Knopf (nur Video-PiP-Weg):', await pg.isVisible('#pipDock'));
  await pg.screenshot({ path: S + '/pip_live.png' });
  await pg.click('#pipDock'); await pg.waitForTimeout(1500);
  console.log('Video-PiP aktiv:', await pg.evaluate(() => !!document.pictureInPictureElement), '| in-page versteckt:', await pg.evaluate(() => document.getElementById('pip').hidden), '| Toast:', (await pg.textContent('#toastRoot')).slice(0, 120));
  await pg.click('#btnStopLive').catch(() => { });
  await pg.waitForSelector('#resCard:not([hidden])', { timeout: 60000 }).catch(() => console.log('kein Ergebnisbereich'));
  console.log('Ergebnis sichtbar', await pg.isVisible('#resCard'), '| Fenster weg', !(await pg.isVisible('#pip')), '| Video-PiP beendet', await pg.evaluate(() => !document.pictureInPictureElement));
  console.log('errors', JSON.stringify(errs)); await b.close();
})().catch(e => { console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
