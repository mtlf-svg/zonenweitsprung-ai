const ZW = require('../src/core.js'); require('../src/synth.js');
const base = Object.assign({ w: 640, h: 360, camName: 'side' }, JSON.parse(process.argv[2] || '{}')), k0 = +process.argv[3], k1 = +process.argv[4];
const sc = new ZW.SynthScene(base), S = sc.S, cal0 = sc.calibration(0, 1, false), cal = ZW.makeCalibration(cal0.img, cal0.world, S.w, S.h, { xLine: 0, clickSigmaPx: 0.6 });
const st = []; const an = new ZW.Analyzer(cal, { fps: S.fps, mode: 'first', nBg: Math.round(S.fps * 0.3), ring: Math.round(S.fps * 0.6), tintStats: st });
for (let k = 0; k <= k1; k++) an.addFrame(sc.frame(k), S.w, S.h);
console.log(st.filter(a => a[0] === 'comp' && a[1] - 1 >= k0).map(a => `f${a[1] - 1}: area ${a[2]} contact ${a[3]}`).join('\n'));
