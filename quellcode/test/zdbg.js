const ZW = require('../src/core.js'); require('../src/synth.js'); require('../src/zone.js');
const nm = process.argv[2] || 'side';
const sc = new ZW.SynthScene({ w: 640, h: 360, seed: 3, camName: nm, rectL: 4, rectW: 1 }); const f = sc.frame(0);
const cal = sc.calibration(0, 1, false);
const r = ZW.detectZone(f, 640, 360, 4, 1);
console.log('truth corners', JSON.stringify(cal.img.map(p => p.map(v => +(v/ r.ds).toFixed(0)))), 'ds', r.ds);
console.log('rej', JSON.stringify(r.rej && { mc: r.rej.mc, cov: r.rej.cov.map(v => +v.toFixed(2)), q: r.rej.q.map(p => p.map(v => +v.toFixed(0))) }), 'nSegs', r.nSegs, 'nLines', r.nLines);
// PPM zum Ansehen
const fs = require('fs'); const out = Buffer.alloc(640 * 360 * 3); for (let i = 0; i < 640 * 360; i++) { out[i*3] = f[i*4]; out[i*3+1] = f[i*4+1]; out[i*3+2] = f[i*4+2]; }
fs.writeFileSync(process.argv[3] || '/tmp/z.ppm', Buffer.concat([Buffer.from('P6\n640 360\n255\n'), out]));
console.log(r.segs.map(g => `(${g.a.map(v=>v.toFixed(0))})->(${g.b.map(v=>v.toFixed(0))}) len${g.len.toFixed(0)} w${g.wsum.toFixed(0)}`).join('\n'));
