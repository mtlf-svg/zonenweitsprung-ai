const fs = require('fs');
const ZW = require('../src/core.js'); require('../src/synth.js');
const cfg = JSON.parse(process.argv[2] || '{}');
const sc = new ZW.SynthScene(cfg);
console.log('total frames', sc.total, 'truth', JSON.stringify(sc.truth), 'tT', sc.plan.tT, 'tL', sc.plan.tL);
const ks = (process.argv[3] || '').split(',').filter(Boolean).map(Number);
const S = sc.S;
const t0 = Date.now();
for (const k of ks) {
  const px = sc.frame(k);
  const buf = Buffer.alloc(S.w * S.h * 3);
  for (let i = 0; i < S.w * S.h; i++) { buf[i*3] = px[i*4]; buf[i*3+1] = px[i*4+1]; buf[i*3+2] = px[i*4+2]; }
  fs.writeFileSync(`/tmp/claude-0/-home-claude/64857e6a-cf67-554e-91ee-8bbfc01fb8f2/scratchpad/f${k}.ppm`, Buffer.concat([Buffer.from(`P6\n${S.w} ${S.h}\n255\n`), buf]));
}
console.log('ms', Date.now() - t0);
