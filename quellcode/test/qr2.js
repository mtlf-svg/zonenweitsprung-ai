// QR: für jede Version 1..40 ein Code mit voller Nutzlast (L und M)
const ZW = require('../src/core.js'); require('../src/qr.js');
const out = []; let s = 99; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_#=/:.';
const capL = v => 0; // Nutzlast so wählen, dass genau die Version gebraucht wird: Länge ausprobieren
for (const ecl of ['L', 'M']) { let lastVer = 0; for (let len = 10; len < 2400; len += 7) { let t = ''; for (let i = 0; i < len; i++) t += chars[Math.floor(rnd() * chars.length)]; let q; try { q = ZW.qrEncode(t, ecl); } catch (e) { break; } if (q.version !== lastVer) { lastVer = q.version; out.push({ ecl, ver: q.version, text: t, size: q.size, rows: q.modules.map(r => r.map(v => v ? 1 : 0).join('')) }); } } }
require('fs').writeFileSync(process.argv[2], JSON.stringify(out)); console.log(out.length, 'Codes');
