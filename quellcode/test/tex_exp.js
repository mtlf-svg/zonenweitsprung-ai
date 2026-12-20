// Experiment: Textur-Rauigkeit texR je Kontaktfläche, echter Abdruck vs. Schatten. usage: node tex_exp.js '<cases-json>'
const ZW = require('../src/core.js'); require('../src/synth.js');
const cases = JSON.parse(process.argv[2]), out = [];
for (const c of cases) {
  const cfg = Object.assign({ w: 640, h: 360, camName: 'side' }, c.cfg), sc = new ZW.SynthScene(cfg), S = sc.S, cal0 = sc.calibration(0, 1, false);
  const cal = ZW.makeCalibration(cal0.img, cal0.world, S.w, S.h, { xLine: 0, clickSigmaPx: 0.6 });
  const first = sc.frame(0).slice(); const Y = new Float32Array(S.w * S.h); for (let i = 0; i < Y.length; i++) Y[i] = 0.299 * first[i*4] + 0.587 * first[i*4+1] + 0.114 * first[i*4+2];
  const an = new ZW.Analyzer(cal, { fps: S.fps, mode: 'first', nBg: Math.round(S.fps*0.3), ring: Math.round(S.fps*0.6), refPatches: ZW.extractPatches(Y, S.w, S.h, cal.imgPts, 14), foulDebug: true });
  for (let k = 0; k < sc.total; k++) an.addFrame(sc.frame(k), S.w, S.h);
  const r = an.finish(), tx = sc.truth.firstX;
  out.push({ id: c.id, err: r.distanceM == null ? null : +((r.distanceM - tx) * 100).toFixed(1), cont: (r.contacts || []).map(q => ({ x: +q.minX.toFixed(2), X: +q.maxX.toFixed(2), a: Math.round(q.areaCm2), t: q.texR == null ? null : +q.texR.toFixed(2), n: q.texN, real: (q.maxX >= tx - 0.1 && q.minX <= tx + 0.5) ? 1 : 0, sh: q.shadowLike ? 1 : 0 })) });
}
console.log(JSON.stringify(out));
