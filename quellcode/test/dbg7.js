const ZW = require('../src/core.js'); require('../src/synth.js');
const name = process.argv[2] || 'obliqueBack';
const sc = new ZW.SynthScene({ w: 640, h: 360, camName: name }), S = sc.S;
const tr = sc.calibration(0, 1, false);
const cal = ZW.makeCalibration(tr.img, tr.world, S.w, S.h, { clickSigmaPx: 0.4 });
const an = new ZW.Analyzer(cal, { fps: 30 });
for (let k = 0; k < sc.total; k++) an.addFrame(sc.frame(k), S.w, S.h);
const T = an.track, nb = an.o.nBg;
console.log('truth takeoff frame', (sc.plan.tT*30 - nb).toFixed(1), 'landing', (sc.plan.tL*30 - nb).toFixed(1), '(track idx)');
let line = [];
for (let i = 0; i < T.length; i += 2) { const t = T[i]; if (t.present) line.push(`${i}:${t.footX.toFixed(0)},${t.y1},${t.y0}`); }
console.log(line.join('  '));
const pres = T.filter(t => t.present), ph = ZW.median(pres.map(t => t.y1 - t.y0 + 1));
console.log('personH', ph, 'events A', JSON.stringify((() => { const e = ZW.detectEvents(T, 30, ph); return e && { found: e.found, iT: e.iTakeoff, iL: e.iLanding, peak: e.peakElev }; })()));
