const ZW = require('../src/core.js'); require('../src/synth.js');
const sc = new ZW.SynthScene({}), S = sc.S;
const calp = sc.calibration(0, 1, false);
const cal = ZW.makeCalibration(calp.img, calp.world, S.w, S.h, {});
console.log('cal rms', cal.rmsCm, 'img', JSON.stringify(calp.img.map(p=>p.map(v=>+v.toFixed(1)))));
// Kontrolle: Weltpunkt der Wahrheit-Landung -> Bild
console.log('first imprint px', cal ? ZW.worldToImg(cal, sc.truth.firstX, 0).map(v=>+v.toFixed(1)) : null);
const an = new ZW.Analyzer(cal, { fps: 30 });
for (let k = 0; k < sc.total; k++) an.addFrame(sc.frame(k), S.w, S.h);
const tr = an.track;
for (let i = 56; i < 100; i += 2) { const t = tr[i]; console.log(i, (i/30).toFixed(2), t.present ? [t.x0,t.y0,t.x1,t.y1,'foot',t.footX.toFixed(1), 'a', t.area].join(' ') : '-'); }
console.log('last frames', tr.slice(-3).map(t => JSON.stringify(t.comps)));
console.log('thr', an.thrY, an.thrC, 'noise', an.noiseY, an.noiseC, 'ring', an.ring.length, an.ring.map(r=>r.i).join(','));
