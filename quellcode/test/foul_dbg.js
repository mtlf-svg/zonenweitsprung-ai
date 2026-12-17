const ZW = require('../src/core.js'); require('../src/synth.js');
const cfg = { w: 960, h: 540, plant: true, camName: process.argv[2] || 'side', seed: +(process.argv[4] || 1), takeoffX: (+process.argv[3] || 0.12) + 0.008 };
const sc = new ZW.SynthScene(cfg), S = sc.S, P = sc.plan;
const cal0 = sc.calibration(0, 1, false), cal = ZW.makeCalibration(cal0.img, cal0.world, S.w, S.h, { xLine: 0, clickSigmaPx: 0.45 });
const an = new ZW.Analyzer(cal, { fps: S.fps, nBg: Math.max(5, Math.round(S.fps * 0.3)), ring: 18 });
for (let k = 0; k < sc.total; k++) an.addFrame(sc.frame(k), S.w, S.h);
const r = an.finish();
console.log('tT', P.tT.toFixed(3), 'nBg', an.o.nBg, 'takeoff track idx', r.events && r.events.iTakeoff, 'time', r.events && r.events.tTakeoff.toFixed(3), 'foul', JSON.stringify(r.foul && { s: r.foul.state, m: r.foul.margin, n: r.foul.n, frame: r.foul.frame }));
console.log('truth toe at tT (cm rel line):', (sc.truth.toeX * 100).toFixed(1));
const t0 = r.events.iTakeoff - 8;
for (let i = t0; i <= r.events.iTakeoff + 2; i++) {
  const t = an.track[i]; if (!t || !t.present) continue;
  const tt = (i + an.o.nBg) / S.fps, pose = sc._pose(tt);
  const yb = 2 * (t.y1 + 1);
  const a = ZW.imgToWorld(cal, 2 * t.toeLo, yb), b = ZW.imgToWorld(cal, 2 * (t.toeHi + 1), yb);
  const fa = ZW.imgToWorld(cal, 2 * t.footLo, yb), fb = ZW.imgToWorld(cal, 2 * (t.footHi + 1), yb);
  const toes = pose.feet.map(f => f ? ((f.x + 0.26 * Math.cos(f.pitch) + 0.05) * 100).toFixed(0) + '@z' + (f.z * 100).toFixed(0) : '-');
  console.log(i, tt.toFixed(3), 'toeBand', (Math.min(a[0], b[0]) * 100).toFixed(0), (Math.max(a[0], b[0]) * 100).toFixed(0), '| footBand', (Math.min(fa[0], fb[0]) * 100).toFixed(0), (Math.max(fa[0], fb[0]) * 100).toFixed(0), '| true toes', toes.join(' '), '| y1', t.y1, 'elev', (r.evRaw ? '' : ''));
}
console.log('dbg', JSON.stringify(r.foul && r.foul.dbg));
