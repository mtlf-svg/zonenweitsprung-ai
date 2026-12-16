const ZW = require('../src/core.js'); require('../src/synth.js'); require('../src/zone.js');
const WW = +(process.env.WW || 960), HH = Math.round(WW * 9 / 16), seeds = (process.env.SEEDS || '3,5,8').split(',').map(Number);
let n = 0, good = 0, bad = 0, none = 0, orient = 0;
for (const nm of Object.keys(ZW.SYNTH_CAMS)) for (const seed of seeds) {
  const sc = new ZW.SynthScene({ w: WW, h: HH, seed, camName: nm, rectL: 4, rectW: 1 }), f = sc.frame(0), cal = sc.calibration(0, 1, false);
  const r = ZW.findZone(f, WW, HH, 4, 1, 'left'); n++;
  if (!r.ok) { none++; console.log(nm.padEnd(12), seed, 'nicht gefunden (Kandidaten', r.nDetected + ')'); continue; }
  const c = r.cands[0], err = c.corners.map((p, k) => Math.hypot(p[0] - cal.img[k][0], p[1] - cal.img[k][1]));
  const perms = []; for (let sh = 0; sh < 4; sh++) for (const fl of [0, 1]) perms.push(c.corners.map((p, k) => { const j = fl ? (3 - k + sh) % 4 : (k + sh) % 4; return Math.hypot(p[0] - cal.img[j][0], p[1] - cal.img[j][1]); }));
  const shape = Math.min(...perms.map(a => Math.max(...a)));
  const mx = Math.max(...err); if (mx < 4) good++; else if (shape < 4) { orient++; } else bad++;
  console.log(nm.padEnd(12), seed, mx < 4 ? 'OK ' : shape < 4 ? 'Seite vertauscht' : 'FALSCH', 'max err px', mx.toFixed(1), 'n', r.cands.length, 'focalRatio', c.focalRatio.toFixed(2), 'nInl', c.nInl);
}
console.log(`W=${WW}: richtig ${good}, Form richtig aber Absprungseite vertauscht ${orient}, falsch ${bad}, nicht gefunden ${none} von ${n}`);
