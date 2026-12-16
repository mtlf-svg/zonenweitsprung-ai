// Live-Kamera gesperrt: Erklärung und Kamera-App-Weg (iframe wie im Viewer, Kamera verweigert)
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
(async () => {
  const S = process.argv[2];
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1.5 });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts\.g|Permission|NotAllowed/.test(m.text())) errs.push(m.text()); });
  const html = fs.readFileSync(path.resolve(__dirname, '../dist/standalone.html'), 'utf8');
  await pg.setContent('<iframe id="f" style="width:100%;height:800px;border:0" allow="" sandbox="allow-scripts allow-same-origin allow-forms allow-modals"></iframe>');
  await pg.evaluate(h => { document.getElementById('f').srcdoc = h; }, html);
  const fr = await (await pg.waitForSelector('#f')).contentFrame(); await fr.waitForSelector('#btnLive'); await pg.waitForTimeout(500);
  await fr.evaluate(() => { Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')) }, configurable: true }); });
  await fr.click('#btnLive'); await fr.waitForSelector('.modal');
  console.log('Text:', (await fr.textContent('.modal .box')).replace(/\s+/g, ' '));
  await pg.screenshot({ path: S + '/live_blocked.png' });
  const [chooser] = await Promise.all([pg.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), fr.click('.modal .btn.primary')]);
  console.log('Kamera-App-Auswahl geöffnet:', !!chooser, '| Modal weg:', !(await fr.$('.modal')));
  console.log('errors', JSON.stringify(errs)); await b.close();
})().catch(e => { console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
