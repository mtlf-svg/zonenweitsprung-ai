// Einzelfall: Konturen/Abdrücke und Fußspur ausgeben. usage: node shadow_dbg.js '<cfg-json>'
const ZW = require('../src/core.js'); require('../src/synth.js');
const cfg = Object.assign({ w: 640, h: 360, camName: 'side' }, JSON.parse(process.argv[2] || '{}'));
const sc = new ZW.SynthScene(cfg), S = sc.S, cal0 = sc.calibration(0, 1, false);
const cal = ZW.makeCalibration(cal0.img, cal0.world, S.w, S.h, { xLine: 0, clickSigmaPx: 0.6 });
const first = sc.frame(0).slice(); const Y = new Float32Array(S.w * S.h); for (let i = 0; i < Y.length; i++) Y[i] = 0.299 * first[i*4] + 0.587 * first[i*4+1] + 0.114 * first[i*4+2];
const an = new ZW.Analyzer(cal, { fps: S.fps, mode: 'first', nBg: Math.round(S.fps*0.3), ring: Math.round(S.fps*0.6), refPatches: ZW.extractPatches(Y, S.w, S.h, cal.imgPts, 14), foulDebug: true, noTintShadow: !!process.env.NOTINT });
for (let k = 0; k < sc.total; k++) an.addFrame(sc.frame(k), S.w, S.h);
const r = an.finish();
console.log('truth first', sc.truth.firstX.toFixed(3), 'measured', r.distanceM && r.distanceM.toFixed(3), 'status', r.status);
console.log('foot est', JSON.stringify(r.footEstimate && { Xlo: +r.footEstimate.Xlo.toFixed(2), Xhi: +r.footEstimate.Xhi.toFixed(2), Y: +r.footEstimate.Y.toFixed(2) }));
console.log('events', JSON.stringify(r.events), 'ev', r.evRaw && r.evRaw.evidence);
console.log('contacts', JSON.stringify((r.contacts || []).map(c => ({ minX: +c.minX.toFixed(2), maxX: +c.maxX.toFixed(2), cy: +c.cy.toFixed(2), area: Math.round(c.areaCm2), snr: +c.snr.toFixed(1), texR: c.texR == null ? null : +c.texR.toFixed(2), texN: c.texN, sh: c.shadowLike ? 1 : 0 }))));
console.log('chosen', JSON.stringify(r.chosen), 'notes', r.notes.map(n => n.text.slice(0, 90)));
console.log('foul', JSON.stringify(r.foul && { s: r.foul.state, m: r.foul.margin, u: r.foul.u95, why: r.foul.why }));
console.log('truth toe', sc.truth.toeX.toFixed(3), 'imprints foot', sc.plan.feet.map(f => (f.xh - 0.045).toFixed(2)));
console.log('dbg', JSON.stringify(r.foul && r.foul.dbg).slice(0,1500));
