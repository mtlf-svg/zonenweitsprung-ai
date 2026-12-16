const ZW = require('../src/core.js'); require('../src/synth.js');
const sc = new ZW.SynthScene({ w: 960, h: 540 }), S = sc.S;
const tr = sc.calibration(0, 1, false);
const first = sc.frame(0).slice();
const Y = new Float32Array(S.w * S.h); for (let i = 0; i < Y.length; i++) Y[i] = 0.299 * first[i*4] + 0.587 * first[i*4+1] + 0.114 * first[i*4+2];
const rng = ZW.mulberry32(5);
for (let k = 0; k < 4; k++) {
  const t = tr.img[k];
  for (const sg of [0, 3, 6]) {
    const tap = [t[0] + ZW.gauss(rng) * sg, t[1] + ZW.gauss(rng) * sg];
    const r = ZW.refineCorner(Y, S.w, S.h, tap[0], tap[1]);
    console.log('corner', k, 'truth', t.map(v => +v.toFixed(2)), 'tap', tap.map(v => +v.toFixed(1)), '->', +r.x.toFixed(2), +r.y.toFixed(2), 'q', +r.quality.toFixed(1), 'ok', r.ok, 'err', +Math.hypot(r.x - t[0], r.y - t[1]).toFixed(2));
  }
}
// Querprofil durch die Klebebandlinie bei Ecke 1 zur Kontrolle
const t = tr.img[1]; let row = []; for (let x = Math.round(t[0]) - 8; x <= Math.round(t[0]) + 12; x++) row.push(Y[Math.round(t[1]) * S.w + x].toFixed(0));
console.log('row through corner1', row.join(' '));
