const fs = require('fs');
const ZW = require('../src/core.js'); require('../src/synth.js');
const cfg = JSON.parse(process.argv[2] || '{}');
const sc = new ZW.SynthScene(Object.assign({ w: 960, h: 540 }, cfg)), S = sc.S;
const tr = sc.calibration(0, 1, false);
const first = sc.frame(0).slice();
const Y = new Float32Array(S.w * S.h); for (let i = 0; i < Y.length; i++) Y[i] = 0.299 * first[i*4] + 0.587 * first[i*4+1] + 0.114 * first[i*4+2];
const rng = ZW.mulberry32(11);
const taps = tr.img.map(t => [t[0] + ZW.gauss(rng) * 4, t[1] + ZW.gauss(rng) * 4]);
const q = ZW.refineQuad(Y, S.w, S.h, taps);
const out = { w: S.w, h: S.h, truth: tr.img, taps, corners: q.corners, sides: q.sides.map(s => s.ok ? { pts: s.pts, ok: 1, inl: s.inl, n: s.n, pol: s.pol } : { ok: 0 }), status: q.status };
fs.writeFileSync('/tmp/claude-0/-home-claude/64857e6a-cf67-554e-91ee-8bbfc01fb8f2/scratchpad/dbg5.json', JSON.stringify(out));
const buf = Buffer.alloc(S.w * S.h * 3); for (let i = 0; i < S.w * S.h; i++) { buf[i*3] = first[i*4]; buf[i*3+1] = first[i*4+1]; buf[i*3+2] = first[i*4+2]; }
fs.writeFileSync('/tmp/claude-0/-home-claude/64857e6a-cf67-554e-91ee-8bbfc01fb8f2/scratchpad/dbg5.ppm', Buffer.concat([Buffer.from(`P6\n${S.w} ${S.h}\n255\n`), buf]));
console.log(q.status.join(','), q.sides.map(s => s.ok ? s.inl + '/' + s.n : 'x').join(' '));
