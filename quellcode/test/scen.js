const ZW = require('../src/core.js'); require('../src/synth.js');
const SANDS = ZW.SYNTH_SANDS;
const SCEN = {
  base: {},
  side: { camName: 'side' }, sideHigh: { camName: 'sideHigh' }, obFront: { camName: 'obliqueFront' }, obBack: { camName: 'obliqueBack' },
  far: { camName: 'far' }, close: { camName: 'close' }, sideLow: { camName: 'sideLow' },
  dark: { sand: SANDS.dunkel }, red: { sand: SANDS.rot }, white: { sand: SANDS.weiss }, wet: { sand: SANDS.nass, imprintContrast: 0.10 },
  hardShadow: { shadowStrength: 0.6, sun: [0.8, -0.4] }, noShadow: { shadowStrength: 0 },
  lowContrast: { imprintContrast: 0.07 }, spray: { spray: true }, sit: { post: 'sit' },
  shake: { shakePx: 0.6 }, shifted: { shiftPx: [3.5, 2.0] }, drift: { lightDrift: 0.07 }, noisy: { noise: 5.5 }, blurry: { blur: 1.8, shutter: 1 / 125 },
  beyond: { rectL: 6, vx: 7.0, vz: 3.0 }, hands: { post: 'sit', skid: 0.0 }, fps15: { fps: 15 }, fps60: { fps: 60 }, extraRefs: { extraRefs: 1 }, far4: { vx: 6.5 }
};
function runScenario(name, extra, o) {
  o = o || {};
  const cfg = Object.assign({ w: o.w || 960, h: o.h || 540 }, SCEN[name] || {}, extra || {});
  if (cfg.cam === undefined && cfg.camName === undefined) cfg.camName = 'side';
  const sc = new ZW.SynthScene(cfg), S = sc.S;
  const world = sc.calibration(0, 1, !!S.extraRefs).world;
  const truthImg = sc.calibration(0, 1, !!S.extraRefs).img;
  const rng = ZW.mulberry32(S.seed * 4421 + 9);
  const tapSigma = o.tap === undefined ? 5 : o.tap;
  const first = sc.frame(0).slice();
  const Y = new Float32Array(S.w * S.h); for (let i = 0; i < Y.length; i++) Y[i] = 0.299 * first[i*4] + 0.587 * first[i*4+1] + 0.114 * first[i*4+2];
  const taps = truthImg.map(tp => [tp[0] + ZW.gauss(rng) * tapSigma, tp[1] + ZW.gauss(rng) * tapSigma]);
  let pts, cornerErr, snapped = false, calExtra = { xLine: 0 }, nref = 0;
  if (S.extraRefs) { pts = truthImg.map(tp => [tp[0] + ZW.gauss(rng) * 2, tp[1] + ZW.gauss(rng) * 2]); cornerErr = pts.map((p, i) => Math.hypot(p[0] - truthImg[i][0], p[1] - truthImg[i][1])); calExtra.clickSigmaPx = 2.0; }
  else {
    const q = ZW.refineQuad(Y, S.w, S.h, taps);
    if (o.refine !== false && q.okSides >= 3 && q.status.every(x => x === 'line')) { pts = q.corners; snapped = true; nref = 4; calExtra.cov8 = q.cov; calExtra.sigSys = 0.35; calExtra.clickSigmaPx = 0.45; }
    else { const r2 = ZW.mulberry32(S.seed * 31 + 5); pts = truthImg.map(tp => [tp[0] + ZW.gauss(r2) * 2, tp[1] + ZW.gauss(r2) * 2]); calExtra.clickSigmaPx = 2.0; } // von Hand mit Lupe gesetzt
    cornerErr = pts.map((p, i) => Math.hypot(p[0] - truthImg[i][0], p[1] - truthImg[i][1]));
  }
  const cal = ZW.makeCalibration(pts, world, S.w, S.h, calExtra);
  const an = new ZW.Analyzer(cal, Object.assign({ fps: S.fps, mode: o.mode || 'first', nBg: Math.max(5, Math.round(S.fps * 0.3)), ring: Math.max(10, Math.round(S.fps * 0.6)), refPatches: ZW.extractPatches(Y, S.w, S.h, cal.imgPts, 14) }, o.an || {}));
  const t0 = Date.now();
  for (let k = 0; k < sc.total; k++) an.addFrame(sc.frame(k), S.w, S.h);
  const tAn = Date.now() - t0;
  const r = an.finish();
  const out = { name, status: r.status, grade: r.grade, snapped: snapped ? 'ja' : 'nein', cornerErrPx: +(cornerErr.reduce((a,b)=>a+b,0)/cornerErr.length).toFixed(2), cornerMax: +Math.max(...cornerErr).toFixed(2), sec: +(tAn/1000).toFixed(1) };
  out.truthToe = sc.truth.toeX; out.foul = r.foul || null;
  if (r.ok) {
    out.truthFirst = +sc.truth.firstX.toFixed(3); out.truthNearest = +sc.plan.nearestX.toFixed(3);
    out.measured = +r.distanceM.toFixed(3);
    out.errCm = +((r.distanceM - (o.mode === 'nearest' ? sc.plan.nearestX : sc.truth.firstX)) * 100).toFixed(1);
    out.u95 = +(r.uncertainty.u95 * 100).toFixed(1);
    out.parts = Object.fromEntries(Object.entries(r.uncertainty.parts).map(([k, v]) => [k, +(v * 100).toFixed(1)]));
    out.ncont = r.contacts.length; out.notes = r.notes.map(n => n.level[0] + ':' + n.text.slice(0, 60));
  } else out.notes = r.notes.map(n => n.level[0] + ':' + n.text.slice(0, 80));
  return out;
}
module.exports = { runScenario, SCEN };
if (require.main === module) {
  const name = process.argv[2], extra = process.argv[3] ? JSON.parse(process.argv[3]) : {}, o = process.argv[4] ? JSON.parse(process.argv[4]) : {};
  console.log(JSON.stringify(runScenario(name, extra, o)));
}
