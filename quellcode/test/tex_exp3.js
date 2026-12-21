// Experiment 3: Textur-Prüfung unter erschwerten Bedingungen. usage: node tex_exp3.js '<cases>'
// case: {id,cfg,sh:{dx,dy,rx,ry,f,a,tint}, post:{blur,noise}, from}
const ZW = require('../src/core.js'); require('../src/synth.js');
const cases = JSON.parse(process.argv[2]), out = [];
const box = (fr, w, h) => { const o = new Uint8ClampedArray(fr.length); o.set(fr); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += fr[((y + j) * w + x + i) * 4 + c]; o[(y * w + x) * 4 + c] = s / 9; } return o; };
for (const c of cases) {
  const cfg = Object.assign({ w: 640, h: 360, camName: 'side', seed: 3 }, c.cfg), sc = new ZW.SynthScene(cfg), S = sc.S, cal0 = sc.calibration(0, 1, false);
  const cal = ZW.makeCalibration(cal0.img, cal0.world, S.w, S.h, { xLine: 0, clickSigmaPx: 0.6 });
  const rng = ZW.mulberry32(77);
  const filt = fr => { let o = fr; if (c.post && c.post.blur) for (let q = 0; q < c.post.blur; q++) o = box(o, S.w, S.h); if (c.post && c.post.noise) { o = new Uint8ClampedArray(o); for (let i = 0; i < o.length; i++) if ((i & 3) !== 3) o[i] += ZW.gauss(rng) * c.post.noise; } return o; };
  const first = filt(sc.frame(0)); const Y = new Float32Array(S.w * S.h); for (let i = 0; i < Y.length; i++) Y[i] = 0.299 * first[i*4] + 0.587 * first[i*4+1] + 0.114 * first[i*4+2];
  const tx = sc.truth.firstX, ly = sc.truth.landingY, k0 = Math.round(sc.total * (c.from || 0.55));
  const an = new ZW.Analyzer(cal, { noTexCells: !!process.env.NOTEX, fps: S.fps, mode: 'first', nBg: Math.round(S.fps*0.3), ring: Math.round(S.fps*0.6), refPatches: ZW.extractPatches(Y, S.w, S.h, cal.imgPts, 14), foulDebug: true });
  const sh = c.sh;
  for (let k = 0; k < sc.total; k++) {
    let fr = sc.frame(k);
    if (sh && k >= k0) {
      fr = fr.slice(); const w = S.w, h = S.h, cx = tx + sh.dx, cy = ly + sh.dy, a = sh.a == null ? 1 : sh.a;
      const src = fr.slice();
      for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
        const q = ZW.imgToWorld(cal, x, y), e = Math.hypot((q[0] - cx) / sh.rx, (q[1] - cy) / sh.ry); if (e >= 1) continue;
        const f = 1 - (1 - sh.f) * Math.min(1, (1 - e) / 0.35), o = (y * w + x) * 4, tn = sh.tint || [1, 1, 1];
        for (let ch = 0; ch < 3; ch++) { let m = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) m += src[((y + j) * w + x + i) * 4 + ch]; m /= 25; const v = m + a * (src[o + ch] - m); fr[o + ch] = v * (1 - (1 - f) * tn[ch]); }
      }
    }
    an.addFrame(filt(fr), S.w, S.h);
  }
  const r = an.finish();
  out.push({ rm: r.texCellsRemoved, id: c.id, err: r.distanceM == null ? null : +((r.distanceM - tx) * 100).toFixed(1), grade: r.grade, ic: r.imprintCheck, notes: (r.notes || []).filter(n => /Sandstruktur|Schatten/.test(n.text)).map(n => n.text.slice(0, 40)),
    cont: (r.contacts || []).map(q => ({ x: +q.minX.toFixed(2), X: +q.maxX.toFixed(2), a: Math.round(q.areaCm2), t: q.texR == null ? null : +q.texR.toFixed(2), vis: q.texVis == null ? null : +q.texVis.toFixed(1), rel: q.texRel == null ? null : +q.texRel.toFixed(2), rho: q.rho == null ? null : +q.rho.toFixed(2), n: q.texN, kind: q.maxX >= tx - 0.1 && q.minX <= tx + 0.6 ? 'IMP' : (c.sh && q.minX >= tx + c.sh.dx - c.sh.rx - 0.1 && q.maxX <= tx + c.sh.dx + c.sh.rx + 0.3 ? 'SHD' : '?'), sm: q.smooth ? 1 : q.suspect ? 2 : 0, ok: q.texOk ? 1 : 0 })) });
}
console.log(JSON.stringify(out));
