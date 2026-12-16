const ZW = require('../src/core.js'); require('../src/synth.js'); require('../src/zone.js');
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ZW.SYNTH_CAMS);
for (const nm of names) {
  const WW = +(process.env.WW || 640), HH = Math.round(WW * 9 / 16); const cfg = { w: WW, h: HH, seed: 3, camName: nm, rectL: 4, rectW: 1 };
  const sc = new ZW.SynthScene(cfg); const f = sc.frame(0);
  const cal = sc.calibration(0, 1, false);
  const t0 = Date.now();
  let r; try { r = ZW.detectZone(f, WW, HH, 4, 1); } catch (e) { console.log(nm, 'EXC', e.stack.split('\n').slice(0, 4).join(' | ')); continue; }
  const c = r.cands && r.cands[0];
  if (!c) { console.log(nm, 'keine Kandidaten', r.ok, JSON.stringify(r).slice(0, 200)); continue; }
  const o = ZW.orientQuad(c.corners, process.env.TK || 'left');
  const err = o.map((p, k) => Math.hypot(p[0] - cal.img[k][0], p[1] - cal.img[k][1]).toFixed(1));
  console.log(nm.padEnd(12), 'conf', c.conf.toFixed(2), 'n', r.cands.length, 'err px', err.join(' '), (Date.now() - t0) + ' ms');
}
