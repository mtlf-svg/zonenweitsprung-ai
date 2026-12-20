// Wie viel Schatten gelangt in die Vordergrundmaske? Vergleich Maske(mit Schatten) gegen Maske(ohne Schatten), gleiche Pose.
const ZW = require('../src/core.js'); require('../src/synth.js'); const fs = require('fs');
const base = Object.assign({ w: 640, h: 360, camName: 'side' }, JSON.parse(process.argv[2] || '{}')), kList = process.argv.slice(3).map(Number);
function run(cfg) {
  const sc = new ZW.SynthScene(cfg), S = sc.S, cal0 = sc.calibration(0, 1, false), cal = ZW.makeCalibration(cal0.img, cal0.world, S.w, S.h, { xLine: 0, clickSigmaPx: 0.6 });
  const an = new ZW.Analyzer(cal, { fps: S.fps, mode: 'first', nBg: Math.round(S.fps * 0.3), ring: Math.round(S.fps * 0.6) }), out = {};
  for (let k = 0; k <= Math.max(...kList); k++) { an.addFrame(sc.frame(k), S.w, S.h); if (kList.includes(k)) out[k] = Uint8Array.from(an.mask); }
  return { out, tw: an.tw, th: an.th };
}
const A = run(Object.assign({}, base, { shadowStrength: 0 })), B = run(base);
for (const k of kList) {
  let both = 0, onlyB = 0, onlyA = 0, rowsLeak = {};
  for (let i = 0; i < A.out[k].length; i++) { const a = A.out[k][i], b = B.out[k][i]; if (a && b) both++; else if (b) { onlyB++; const y = (i / A.tw) | 0; rowsLeak[y] = (rowsLeak[y] || 0) + 1; } else if (a) onlyA++; }
  console.log('frame', k, 'both', both, 'leak(shadow->fg)', onlyB, 'lost(fg->bg)', onlyA);
}
