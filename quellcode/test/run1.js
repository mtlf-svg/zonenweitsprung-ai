const ZW = require('../src/core.js'); require('../src/synth.js');
function runOne(cfg, opts) {
  opts = opts || {};
  const sc = new ZW.SynthScene(cfg), S = sc.S;
  const calp = sc.calibration(opts.click === undefined ? 1.2 : opts.click, S.seed, !!S.extraRefs);
  const cal = ZW.makeCalibration(calp.img, calp.world, S.w, S.h, { clickSigmaPx: opts.clickSigma || 1.2, xLine: 0 });
  const patches = null;
  const an = new ZW.Analyzer(cal, { fps: S.fps, mode: opts.mode || 'first', refPatches: opts.noRef ? null : ZW.extractPatches(null, 0, 0, [], 1) });
  // Referenz-Patches aus dem ersten Frame (wie in der App)
  let first = true, t0 = Date.now();
  for (let k = 0; k < sc.total; k++) {
    const px = sc.frame(k);
    if (first) {
      const Y = new Float32Array(S.w * S.h); for (let i = 0; i < Y.length; i++) Y[i] = 0.299*px[i*4]+0.587*px[i*4+1]+0.114*px[i*4+2];
      an.o.refPatches = ZW.extractPatches(Y, S.w, S.h, cal.imgPts, 14); first = false;
    }
    an.addFrame(px, S.w, S.h);
  }
  const r = an.finish();
  return { r, sc, ms: Date.now() - t0 };
}
module.exports = { runOne };
if (require.main === module) {
  const cfg = JSON.parse(process.argv[2] || '{}');
  const { r, sc, ms } = runOne(cfg);
  console.log('status', r.status, 'grade', r.grade, 'ms', ms);
  console.log('truth first', sc.truth.firstX.toFixed(3), 'nearest', sc.plan.nearestX.toFixed(3));
  if (r.ok) {
    console.log('measured', r.distanceM.toFixed(3), 'first', r.firstM.toFixed(3), 'nearest', r.nearestM.toFixed(3), 'err cm', ((r.distanceM - sc.truth.firstX) * 100).toFixed(1));
    console.log('u95 cm', (r.uncertainty.u95 * 100).toFixed(1), JSON.stringify(Object.fromEntries(Object.entries(r.uncertainty.parts).map(([k,v])=>[k,+(v*100).toFixed(2)]))));
    console.log('contacts', r.contacts.map(c => ({minX:+c.minX.toFixed(2), a:+c.areaCm2.toFixed(0), snr:+c.snr.toFixed(1)})));
  }
  console.log('events', JSON.stringify(r.events), 'truth tL', sc.truth.tLanding.toFixed(2), 'tT', sc.plan.tT.toFixed(2));
  console.log('notes', JSON.stringify(r.notes));
}
