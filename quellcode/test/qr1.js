// QR-Test: erzeugt Codes für viele Längen und schreibt sie als JSON; Python liest sie mit OpenCV zurück
const ZW = require('../src/core.js'); require('../src/qr.js');
const out = []; const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
for (const ecl of ['L', 'M']) for (const len of [5, 20, 60, 120, 200, 300, 450, 632, 800, 1000, 1400, 1800, 2400]) {
  let t = ''; for (let i = 0; i < len; i++) t += chars[Math.floor(rnd() * chars.length)];
  try { const q = ZW.qrEncode('https://mtlf-svg.github.io/zonenweitsprung-ai/#zl=' + t, ecl); out.push({ ecl, len, text: 'https://mtlf-svg.github.io/zonenweitsprung-ai/#zl=' + t, ver: q.version, mask: q.mask, size: q.size, rows: q.modules.map(r => r.map(v => v ? 1 : 0).join('')) }); }
  catch (e) { out.push({ ecl, len, err: e.message }); }
}
require('fs').writeFileSync(process.argv[2], JSON.stringify(out)); console.log(out.map(o => o.err ? o.ecl + o.len + ' ' + o.err : o.ecl + ' len ' + o.len + ' → v' + o.ver + ' mask ' + o.mask).join('\n'));
