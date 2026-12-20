const ZW = require('../src/core.js'); require('../src/synth.js');
const base = Object.assign({ w: 640, h: 360, camName: 'side' }, JSON.parse(process.argv[2] || '{}')), kmax = +process.argv[3];
const sc = new ZW.SynthScene(base), S = sc.S, cal0 = sc.calibration(0, 1, false), cal = ZW.makeCalibration(cal0.img, cal0.world, S.w, S.h, { xLine: 0, clickSigmaPx: 0.6 });
const st = []; const an = new ZW.Analyzer(cal, { fps: S.fps, mode: 'first', nBg: Math.round(S.fps * 0.3), ring: Math.round(S.fps * 0.6), tintStats: st });
for (let k = 0; k <= kmax; k++) an.addFrame(sc.frame(k), S.w, S.h);
const q = (a, f) => a.slice().sort((x, y) => x - y)[Math.floor(a.length * f)];
const r = st.map(a => a[0]), u = st.map(a => a[1]), c = st.map(a => a[1] / Math.max(1 - a[0], 0.03));
console.log('n', st.length, 'ratio p10/50/90', [q(r, .1), q(r, .5), q(r, .9)].map(x => x.toFixed(2)).join(' '), '| u', [q(u, .1), q(u, .5), q(u, .9)].map(x => x.toFixed(2)).join(' '), '| u/(1-ratio)', [q(c, .1), q(c, .5), q(c, .9)].map(x => x.toFixed(2)).join(' '));
