const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const S = process.argv[2];
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); pg.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts\.g/.test(m.text())) errs.push(m.text()); });
  await pg.goto('file://' + path.resolve(__dirname, '../dist/standalone.html')); await pg.waitForTimeout(400);
  await pg.click('#btnDemo'); await pg.waitForSelector('#calPanel:not([hidden])', { timeout: 120000 }); await pg.waitForTimeout(400);
  await pg.click('#btnGo'); await pg.waitForSelector('#resCard:not([hidden])', { timeout: 600000 }); await pg.waitForTimeout(500);
  console.log('Ergebnis', (await pg.textContent('#resDist')).trim(), (await pg.textContent('#resU')).trim());
  // Wertung wechseln
  const modeBtn = await pg.$('#btnMode'); if (modeBtn && await modeBtn.isVisible()) { await modeBtn.click(); await pg.waitForTimeout(300); console.log('nach Wertungswechsel', (await pg.textContent('#resDist')).trim()); }
  // Landepunkt korrigieren
  await pg.click('#btnFix'); await pg.waitForTimeout(300);
  const box = await pg.locator('#cv2').boundingBox();
  await pg.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5); await pg.waitForTimeout(500);
  console.log('nach manueller Korrektur', (await pg.textContent('#resDist')).trim(), '|', (await pg.textContent('#resU')).trim(), '|', (await pg.textContent('#resVerdict')).replace(/\s+/g, ' ').slice(0, 140));
  // Maßband + speichern
  await pg.fill('#inRef', '3,55'); await pg.fill('#inName', 'Test 1'); await pg.click('#btnSave'); await pg.waitForTimeout(400);
  console.log('refOut:', (await pg.textContent('#refOut')).replace(/\s+/g, ' ').slice(0, 200));
  await pg.click('[data-tab="jumps"]'); await pg.waitForTimeout(300);
  console.log('Sprungliste:', (await pg.textContent('#jumpList')).replace(/\s+/g, ' ').slice(0, 240));
  await pg.screenshot({ path: S + '/s_jumps.png' });
  await pg.click('#btnCsv'); await pg.waitForTimeout(300);
  console.log('CSV-Dialog:', (await pg.textContent('#modalRoot')).replace(/\s+/g, ' ').slice(0, 260));
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
  await pg.click('[data-tab="check"]'); await pg.waitForTimeout(300);
  console.log('Validierung:', (await pg.textContent('#valStats')).replace(/\s+/g, ' ').slice(0, 300));
  await pg.screenshot({ path: S + '/s_check.png', fullPage: true });
  console.log('errors', JSON.stringify(errs));
  await b.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
