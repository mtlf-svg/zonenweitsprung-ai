const ZW = require('../src/core.js'); require('../src/synth.js');
for (const cfg of [{}, {camName:'sideHigh'}, {camName:'obliqueFront'}, {camName:'obliqueBack'}, {camName:'far'}, {camName:'close'}, {sand: ZW.SYNTH_SANDS.dunkel}, {sand: ZW.SYNTH_SANDS.weiss}]) {
  const sc = new ZW.SynthScene(Object.assign({ w: 960, h: 540 }, cfg)), S = sc.S;
  const tr = sc.calibration(0, 1, false);
  const first = sc.frame(0).slice();
  const Y = new Float32Array(S.w * S.h); for (let i = 0; i < Y.length; i++) Y[i] = 0.299 * first[i*4] + 0.587 * first[i*4+1] + 0.114 * first[i*4+2];
  const rng = ZW.mulberry32(11);
  for (const tapSg of [4, 8]) {
    const taps = tr.img.map(t => [t[0] + ZW.gauss(rng) * tapSg, t[1] + ZW.gauss(rng) * tapSg]);
    const t0 = Date.now();
    const q = ZW.refineQuad(Y, S.w, S.h, taps);
    console.log((JSON.stringify(cfg).slice(0,22)).padEnd(22), 'tap', tapSg, q.status.map(s=>s[0]).join(''), 'sides', q.okSides, 'err px', q.corners.map((c, i) => +Math.hypot(c[0] - tr.img[i][0], c[1] - tr.img[i][1]).toFixed(2)).join(' '), '| sig', q.sigma.map(v => v ? +v.toFixed(2) : '-').join(' '), '| rms', +q.rms.toFixed(2), 'pts', q.nInl + '/' + q.nPts, (Date.now() - t0) + 'ms');
  }
}
