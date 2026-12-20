// Welche Pixel macht die Blauschatten-Regel zu Hintergrund? usage: node tint_diff.js '<cfg>' k...
const ZW = require('../src/core.js'); require('../src/synth.js');
const base = Object.assign({ w: 640, h: 360, camName: 'side' }, JSON.parse(process.argv[2] || '{}')), kList = process.argv.slice(3).map(Number);
function run(noTint) {
  const sc = new ZW.SynthScene(base), S = sc.S, cal0 = sc.calibration(0, 1, false), cal = ZW.makeCalibration(cal0.img, cal0.world, S.w, S.h, { xLine: 0, clickSigmaPx: 0.6 });
  const an = new ZW.Analyzer(cal, { fps: S.fps, mode: 'first', nBg: Math.round(S.fps * 0.3), ring: Math.round(S.fps * 0.6), noTintShadow: noTint }), out = {};
  for (let k = 0; k <= Math.max(...kList); k++) { an.addFrame(sc.frame(k), S.w, S.h); if (kList.includes(k)) out[k] = Uint8Array.from(an.mask); }
  return { out, tw: an.tw, th: an.th };
}
const A = run(true), B = run(false);
for (const k of kList) {
  let n = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, tot = 0;
  for (let i = 0; i < A.out[k].length; i++) { if (A.out[k][i]) tot++; if (A.out[k][i] && !B.out[k][i]) { n++; const x = i % A.tw, y = (i / A.tw) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
  console.log('frame', k, 'fg ohne Regel', tot, 'von der Regel entfernt', n, 'bbox x', x0, x1, 'y', y0, y1);
}
