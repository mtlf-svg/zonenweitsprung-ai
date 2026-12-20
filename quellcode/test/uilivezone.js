// Live-Kamera mit automatischer Zonenübernahme: Chromium mit Fake-Kamera (y4m aus einer Testszene)
// node test/uilivezone.js <Ausgabeordner> [Demo-Index] [Kamera]
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
(async () => {
  const OUT = process.argv[2], di = +(process.argv[3] || 0), cam = process.argv[4] || 'side';
  const html = fs.readFileSync(path.resolve(__dirname, '../dist/standalone.html'));
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(html); }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port + '/';
  // 1) Bild aus der Testszene holen und als y4m schreiben
  let b0 = await chromium.launch(); let p0 = await (await b0.newContext()).newPage(); await p0.goto(base);
  const fr = await p0.evaluate(async ([di, cam]) => { const P = window.__app.DEMOS[di]; P.cfg.camName = cam; const src = window.__app.makeSynthSource(P); const rgba = await src.first(); let s = ''; const a = new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.length); for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); return { w: src.w, h: src.h, b64: btoa(s) }; }, [di, cam]);
  await b0.close(); const rgba = Buffer.from(fr.b64, 'base64'), w = fr.w & ~1, h = fr.h & ~1, Y = Buffer.alloc(w * h), U = Buffer.alloc(w * h / 4), V = Buffer.alloc(w * h / 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * fr.w + x) * 4, r = rgba[o], g = rgba[o + 1], b = rgba[o + 2]; Y[y * w + x] = Math.max(0, Math.min(255, 16 + 0.257 * r + 0.504 * g + 0.098 * b)); if (!(x & 1) && !(y & 1)) { const i = (y / 2) * (w / 2) + x / 2; U[i] = Math.max(0, Math.min(255, 128 - 0.148 * r - 0.291 * g + 0.439 * b)); V[i] = Math.max(0, Math.min(255, 128 + 0.439 * r - 0.368 * g - 0.071 * b)); } }
  const frames = []; for (let i = 0; i < 20; i++) frames.push(Buffer.from('FRAME\n'), Y, U, V);
  const y4m = path.join(OUT, 'cam.y4m'); fs.writeFileSync(y4m, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420jpeg\n`), ...frames])); console.log('y4m', w + 'x' + h);
  // 2) App mit Fake-Kamera
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + y4m] }); const errs = []; let fails = 0; const ok = (c, m) => { console.log((c ? 'OK    ' : 'FEHLER ') + m); if (!c) fails++; };
  for (const auto of [true, false]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true, permissions: ['camera'] }); const pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push('PAGEERROR: ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|fonts\.g|ERR_NAME|ERR_INTERNET/i.test(m.text())) errs.push(m.text()); });
    await pg.addInitScript(a => { try { localStorage.setItem('zwsm.v1', JSON.stringify({ zoneAuto: a, takeoff: 'left', L: 4, W: 1 })); } catch (e) { } }, auto);
    await pg.goto(base); await pg.waitForTimeout(300); const t0 = Date.now(); await pg.click('#btnLive');
    if (auto) {
      const got = await pg.waitForFunction(() => window.__app.S.calib && window.__app.S.calib.rgba, null, { timeout: 20000 }).then(() => true, () => false);
      if (got) {
        await pg.waitForTimeout(800); const c = await pg.evaluate(() => { const c = window.__app.S.calib; return c && { detected: c.detected, snapped: c.snapped, conf: c.conf, sides: c.nSides, corners: c.corners.map(p => p.map(v => Math.round(v))) }; });
        console.log('Kalibrierung:', JSON.stringify(c), 'nach', ((Date.now() - t0) / 1000).toFixed(1), 's'); ok(c && c.detected && c.snapped, 'übernommen UND an den Linien eingerastet (nie eine unverifizierte Zone)'); await pg.screenshot({ path: OUT + '/live_auto.png' });
      } else { const hint = await pg.evaluate(() => document.getElementById('stage') ? document.body.innerText.match(/Zone (gefunden|suchen)[^\n]*/) : null); console.log('NICHT automatisch übernommen. Hinweis:', hint && hint[0]); ok(await pg.evaluate(() => !!document.getElementById('btnFreeze')), 'Knopf bleibt für Handarbeit'); await pg.screenshot({ path: OUT + '/live_auto_none.png' }); }
    } else {
      await pg.waitForTimeout(9000); ok(await pg.evaluate(() => !window.__app.S.calib), 'ohne Automatik bleibt die Vorschau stehen'); ok(await pg.evaluate(() => !!document.getElementById('btnFreeze')), 'Knopf „Zone übernehmen“ da'); await pg.screenshot({ path: OUT + '/live_manual.png' });
      await pg.click('#btnFreeze'); await pg.waitForFunction(() => window.__app.S.calib && window.__app.S.calib.rgba, null, { timeout: 20000 }).then(() => ok(true, 'Knopf übernimmt das Bild'), () => ok(false, 'Knopf geht nicht'));
    }
    await ctx.close();
  }
  console.log('errors:', JSON.stringify(errs)); console.log(fails ? 'FEHLER: ' + fails : 'ALLES OK'); await b.close(); srv.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
