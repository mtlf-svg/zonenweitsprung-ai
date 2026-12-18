// Zuordnung des Ergebnisses der zweiten Kamera (Absprungzeit, Uhrabgleich) und Anzeige bei Widerspruch
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch(); const pg = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); const errs = [];
  pg.on('pageerror', e => errs.push(e.message)); await pg.goto('file://' + path.resolve(__dirname, '../dist/standalone.html')); await pg.waitForTimeout(300);
  const out = await pg.evaluate(() => {
    const { LK, peerFor, fusedText } = window.__app; const T = 1000000;
    LK.link = { state: 'open', offset: 5000, toLocal(x) { return x - 5000; }, peer: { name: 'iPhone' } };   // anderes Gerät geht 5 s vor
    LK.inbox = [{ id: 'a', name: 'iPhone', wallTake: T + 5000 + 600, wallEnd: T + 5000 + 9000 }, { id: 'b', name: 'iPhone', wallTake: T + 5000 + 30000, wallEnd: T + 5000 + 40000 }, { id: 'c', name: 'iPhone', wallTake: null, wallEnd: T + 5000 + 9500 }];
    const own = { wallTake: T, wallEnd: T + 9000 }, r1 = peerFor(own);
    const r2 = peerFor({ wallTake: T + 30500, wallEnd: T + 40000 });
    const r3 = peerFor({ wallTake: T + 90000, wallEnd: T + 99000 });           // nichts passend in der Absprungzeit → Rückfall Auswertungszeit unmöglich (>120 s?) 
    const r4 = peerFor({ wallTake: null, wallEnd: T + 9100 });                 // ohne Absprungzeit: nächstliegende Auswertungszeit
    const f = (F, P) => fusedText(F, P, 'iPhone');
    return { r1: r1 && [r1.p.id, r1.exact], r2: r2 && [r2.p.id, r2.exact], r3: r3 && [r3.p.id, r3.exact], r4: r4 && [r4.p.id, r4.exact],
      konflikt: f({ state: 'clear', margin: -0.20, u95: 0.09 }, { state: 'foul', margin: 0.15, u95: 0.09 }),
      einzeln: f({ state: 'unknown', margin: null, u95: null }, { state: 'foul', margin: 0.2, u95: 0.1 }),
      beideUnklar: f({ state: 'unclear', margin: 0.04, u95: 0.09 }, { state: 'unclear', margin: 0.06, u95: 0.09 }),
      keine: f({ state: 'unknown' }, { state: 'unknown' }) };
  });
  console.log(JSON.stringify(out, null, 1)); console.log('errors:', JSON.stringify(errs)); await b.close();
})();
