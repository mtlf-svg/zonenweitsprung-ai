// Experiment 2: nachträglich eingefügter, ruhender glatter Schatten (z.B. Lehrer tritt nach dem Sprung hin) -> texR der Fläche
const ZW = require('../src/core.js'); require('../src/synth.js');
const cases = JSON.parse(process.argv[2]), out = [];
for (const c of cases) {
  const cfg = Object.assign({ w: 640, h: 360, camName: 'side' }, c.cfg), sc = new ZW.SynthScene(cfg), S = sc.S, cal0 = sc.calibration(0, 1, false);
  const cal = ZW.makeCalibration(cal0.img, cal0.world, S.w, S.h, { xLine: 0, clickSigmaPx: 0.6 });
  const first = sc.frame(0).slice(); const Y = new Float32Array(S.w * S.h); for (let i = 0; i < Y.length; i++) Y[i] = 0.299 * first[i*4] + 0.587 * first[i*4+1] + 0.114 * first[i*4+2];
  const tx = sc.truth.firstX, ly = sc.truth.landingY, k0 = Math.round(sc.total * (c.from || 0.55));
  const an = new ZW.Analyzer(cal, { fps: S.fps, mode: 'first', nBg: Math.round(S.fps*0.3), ring: Math.round(S.fps*0.6), refPatches: ZW.extractPatches(Y, S.w, S.h, cal.imgPts, 14), foulDebug: true });
  const sh = c.sh; // {dx,dy,rx,ry,f,tint}
  for (let k = 0; k < sc.total; k++) {
    let fr = sc.frame(k);
    if (sh && k >= k0) {
      fr = fr.slice(); const w = S.w, h = S.h, cx = tx + sh.dx, cy = ly + sh.dy;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const q = ZW.imgToWorld(cal, x, y), e = Math.hypot((q[0] - cx) / sh.rx, (q[1] - cy) / sh.ry); if (e >= 1) continue;
        const f = 1 - (1 - sh.f) * Math.min(1, (1 - e) / 0.35), o = (y * w + x) * 4, tn = sh.tint || [1, 1, 1];
        for (let ch = 0; ch < 3; ch++) fr[o + ch] = fr[o + ch] * (1 - (1 - f) * tn[ch]);
      }
    }
    an.addFrame(fr, S.w, S.h);
  }
  const r = an.finish();
  out.push({ chosen: r.chosen, u95: r.uncertainty && +(r.uncertainty.u95*100).toFixed(1), id: c.id, err: r.distanceM == null ? null : +((r.distanceM - tx) * 100).toFixed(1), status: r.status, grade: r.grade, cont: (r.contacts || []).map(q => ({ x: +q.minX.toFixed(2), X: +q.maxX.toFixed(2), cy: +q.cy.toFixed(2), a: Math.round(q.areaCm2), t: q.texR == null ? null : +q.texR.toFixed(2), n: q.texN, real: (q.maxX >= tx - 0.1 && q.minX <= tx + 0.5) ? 1 : 0, sh: q.shadowLike ? 1 : 0 })), notes: (r.notes || []).map(n => n.text.slice(0, 70)) });
}
console.log(JSON.stringify(out));
