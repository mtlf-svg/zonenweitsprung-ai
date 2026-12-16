// Diagnose eines MC-Szenarios: node test/diag.js <i> [w]
const ZW = require('../src/core.js'); require('../src/synth.js');
const mcsrc = require('fs').readFileSync(__dirname + '/mc.js', 'utf8');
// gen() aus mc.js wiederverwenden
const genSrc = mcsrc.slice(mcsrc.indexOf('function gen'), mcsrc.indexOf('const i = +process.argv'));
const gen = new Function('ZW', genSrc + '; return gen;')(ZW);
const i = +process.argv[2], W = +(process.argv[3] || 960), Hh = Math.round(W * 9 / 16);
const cfg = Object.assign({ w: W, h: Hh }, gen(i));
const sc = new ZW.SynthScene(cfg), S = sc.S;
const calp = sc.calibration(0, 1, false);
const first = sc.frame(0).slice();
const Y = new Float32Array(S.w * S.h); for (let k = 0; k < Y.length; k++) Y[k] = 0.299 * first[k*4] + 0.587 * first[k*4+1] + 0.114 * first[k*4+2];
const rng = ZW.mulberry32(S.seed * 4421 + 9);
const taps = calp.img.map(tp => [tp[0] + ZW.gauss(rng) * 5, tp[1] + ZW.gauss(rng) * 5]);
const q = ZW.refineQuad(Y, S.w, S.h, taps);
console.log('cfg cam', JSON.stringify(S.cam), 'fps', S.fps, 'post', S.post, 'tape', S.tape, 'sand', S.sand.map(Math.round));
console.log('lines status', q.status.join(','), 'okSides', q.okSides, 'sigma', q.sigma.map(v => v == null ? '-' : v.toFixed(2)).join(' '), 'corner err px', q.corners.map((c, k) => Math.hypot(c[0] - calp.img[k][0], c[1] - calp.img[k][1]).toFixed(2)).join(' '));
const snapped = q.okSides >= 3 && q.status.every(x => x === 'line');
const pts = snapped ? q.corners : calp.img.map(p => [p[0] + ZW.gauss(rng) * 2, p[1] + ZW.gauss(rng) * 2]);
const cal = ZW.makeCalibration(pts, calp.world, S.w, S.h, { xLine: 0, clickSigmaPx: snapped ? 0.45 : 2, cov8: snapped ? q.cov : null, sigSys: 0.35 });
const an = new ZW.Analyzer(cal, { fps: S.fps, nBg: Math.max(5, Math.round(S.fps * 0.3)), ring: Math.max(10, Math.round(S.fps * 0.6)), refPatches: ZW.extractPatches(Y, S.w, S.h, cal.imgPts, 14) });
for (let k = 0; k < sc.total; k++) an.addFrame(sc.frame(k), S.w, S.h);
const nb = an.o.nBg, T = an.track;
console.log('truth: takeoff trackIdx', (sc.plan.tT * S.fps - nb).toFixed(1), 'landing', (sc.plan.tL * S.fps - nb).toFixed(1), 'nTrack', T.length, 'firstX', sc.truth.firstX.toFixed(3), 'nearest', sc.plan.nearestX.toFixed(3), 'laneY', S.laneY);
const pres = T.filter(t => t.present), ph = ZW.median(pres.map(t => t.y1 - t.y0 + 1));

const idx=[];T.forEach((t,i)=>{if(t.present)idx.push(i)});
const out=idx.map(i=>[i,T[i].footX&&+T[i].footX.toFixed(2),+T[i].y1.toFixed(0),+T[i].y0.toFixed(0),T[i].x1!=null?T[i].x1:''].join(':'));
console.log('truth iT', (sc.plan.tT*S.fps-nb).toFixed(0), 'iL', (sc.plan.tL*S.fps-nb).toFixed(0), 'nPresent', idx.length, 'first present', idx[0], 'last', idx[idx.length-1]);
console.log(out.filter((_,k)=>k%3==0).join(' '));
