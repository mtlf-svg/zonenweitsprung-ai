const ZW = require('../src/core.js'); require('../src/synth.js');
const cfg = JSON.parse(process.argv[2] || '{}');
const sc = new ZW.SynthScene(Object.assign({ w: 960, h: 540 }, cfg)), S = sc.S;
const tr = sc.calibration(0, 1, false);
const first = sc.frame(0).slice();
const Y = new Float32Array(S.w * S.h); for (let i = 0; i < Y.length; i++) Y[i] = 0.299 * first[i*4] + 0.587 * first[i*4+1] + 0.114 * first[i*4+2];
const rng = ZW.mulberry32(11);
const taps = tr.img.map(t => [t[0] + ZW.gauss(rng) * 4, t[1] + ZW.gauss(rng) * 4]);
const T = tr.img, ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
const dl = (a, b, p) => { const ex = b[0]-a[0], ey = b[1]-a[1], l = Math.hypot(ex, ey); return ((p[0]-a[0])*ey - (p[1]-a[1])*ex) / l; };
for (let i = 0; i < 4; i++) {
  const A = T[i], B = T[(i+1)%4], sd = ZW.fitSideLine(Y, S.w, S.h, taps[i], taps[(i+1)%4]);
  const len = Math.hypot(B[0]-A[0], B[1]-A[1]);
  if (!sd.ok) { console.log('side', i, 'len', len.toFixed(0), 'FAIL'); continue; }
  const ds = sd.pts.map(p => dl(A, B, p)), mean = ds.reduce((a,b)=>a+b,0)/ds.length, sdv = Math.sqrt(ds.reduce((a,b)=>a+(b-mean)**2,0)/ds.length);
  const ln = ZW.fitSideLine && sd; const q = [[sd.P0[0] + sd.nn[0]*sd.a, sd.P0[1] + sd.nn[1]*sd.a], [sd.P0[0] + sd.d[0]*sd.L + sd.nn[0]*(sd.a+sd.b*sd.L), sd.P0[1] + sd.d[1]*sd.L + sd.nn[1]*(sd.a+sd.b*sd.L)]];
  console.log('side', i, 'len px', len.toFixed(0), 'truth ang', ang(A,B).toFixed(1), 'fit ang', ang(q[0], q[1]).toFixed(1), 'pts', sd.pts.length, 'mean dist to truth line', mean.toFixed(2), 'sd', sdv.toFixed(2), 'pol', sd.pol, 'rms', sd.rms.toFixed(2), 'tap-line ang', ang(taps[i], taps[(i+1)%4]).toFixed(1));
}
