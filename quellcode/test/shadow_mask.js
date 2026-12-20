// Vordergrundmaske nahe dem Absprung als Bild: usage node shadow_mask.js '<cfg>' outprefix frameIndexFromTakeoff...
const ZW = require('../src/core.js'); require('../src/synth.js'); const fs = require('fs');
const cfg = Object.assign({ w: 640, h: 360, camName: 'side' }, JSON.parse(process.argv[2] || '{}')), pre = process.argv[3], offs = process.argv.slice(4).map(Number);
const sc = new ZW.SynthScene(cfg), S = sc.S, cal0 = sc.calibration(0, 1, false);
const cal = ZW.makeCalibration(cal0.img, cal0.world, S.w, S.h, { xLine: 0, clickSigmaPx: 0.6 });
const an = new ZW.Analyzer(cal, { fps: S.fps, mode: 'first', nBg: Math.round(S.fps * 0.3), ring: Math.round(S.fps * 0.6) });
const frames = [];
const kT = process.env.KT ? +process.env.KT : Math.round((S.leadSec + 1.0) * S.fps);
for (let k = 0; k < Math.min(sc.total, kT + 40); k++) { const f = sc.frame(k); an.addFrame(f, S.w, S.h); if (offs.some(o => k === kT + o)) frames.push({ k, rgba: Buffer.from(f), mask: Buffer.from(an.mask) }); }
for (const fr of frames) { fs.writeFileSync(pre + '_' + fr.k + '.rgba', fr.rgba); fs.writeFileSync(pre + '_' + fr.k + '.mask', fr.mask); }
fs.writeFileSync(pre + '_meta.json', JSON.stringify({ w: S.w, h: S.h, tw: an.tw, th: an.th, ks: frames.map(f => f.k) }));
