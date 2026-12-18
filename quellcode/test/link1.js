// Verbindung zwischen zwei Seiten (zwei Handys): Angebot, Antwort, Kanal, große Nachricht, Uhrabgleich
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctxA = await b.newContext(), ctxB = await b.newContext();
  const A = await ctxA.newPage(), B = await ctxB.newPage(); const errs = [];
  for (const [n, p] of [['A', A], ['B', B]]) { p.on('console', m => { if (m.type() === 'error') errs.push(n + ': ' + m.text()); }); p.on('pageerror', e => errs.push(n + ' PAGEERROR: ' + e.message)); }
  for (const p of [A, B]) { await p.goto('about:blank'); await p.addScriptTag({ path: path.resolve(__dirname, '../src/link.js') }); }
  const stun = process.argv[2] !== 'nostun';
  await A.evaluate(s => { window.L = new ZW.Link({ stun: s, name: 'Haupt' }); window.got = []; L.onMessage(m => got.push(m)); window.states = []; L.onState(x => states.push(x)); }, stun);
  await B.evaluate(s => { window.L = new ZW.Link({ stun: s, name: 'Zweit' }); window.got = []; L.onMessage(m => got.push(m)); window.states = []; L.onState(x => states.push(x)); }, stun);
  const t0 = Date.now();
  const offer = await A.evaluate(() => L.createOffer()); console.log('Angebot', offer.length, 'Zeichen', Date.now() - t0, 'ms');
  const answer = await B.evaluate(c => L.acceptOffer(c), offer); console.log('Antwort', answer.length, 'Zeichen', Date.now() - t0, 'ms');
  await A.evaluate(c => L.acceptAnswer(c), answer);
  await A.waitForFunction(() => L.state === 'open', null, { timeout: 15000 }); await B.waitForFunction(() => L.state === 'open', null, { timeout: 15000 });
  console.log('verbunden nach', Date.now() - t0, 'ms');
  await A.waitForFunction(() => L.peer && L.rtt != null, null, { timeout: 8000 }); await B.waitForFunction(() => L.peer && L.rtt != null, null, { timeout: 8000 });
  console.log('A sieht', await A.evaluate(() => JSON.stringify({ peer: L.peer, rtt: L.rtt, off: L.offset }))); console.log('B sieht', await B.evaluate(() => JSON.stringify({ peer: L.peer, rtt: L.rtt, off: L.offset })));
  // kleine und große Nachricht (60 kB, mehrere Stücke)
  await A.evaluate(() => { L.send({ k: 'x', a: 1 }); L.send({ k: 'big', d: 'ü'.repeat(60000) }); });
  await B.waitForFunction(() => got.length >= 2, null, { timeout: 8000 });
  console.log('B bekam', await B.evaluate(() => got.map(m => m.k + ':' + (m.d ? m.d.length : m.a)).join(',')));
  await B.evaluate(() => L.send({ k: 'back', v: [1, 2, 3] })); await A.waitForFunction(() => got.length >= 1, null, { timeout: 8000 });
  console.log('A bekam', await A.evaluate(() => JSON.stringify(got)));
  // falsche Codes
  for (const bad of ['', 'zzzz', 'pAAAA', 'x1234']) console.log('Fehlertest', JSON.stringify(bad), await A.evaluate(async c => { try { await L.acceptAnswer(c); return 'KEIN FEHLER'; } catch (e) { return e.message; } }, bad));
  await A.evaluate(() => L.close()); await B.waitForFunction(() => L.state === 'closed', null, { timeout: 8000 }); console.log('B Zustand nach Trennen: closed');
  console.log('parse', await A.evaluate(() => JSON.stringify([ZW.linkParse('https://x.y/z/#zl=abcDEF_-12'), ZW.linkParse('#za=Qq'), ZW.linkParse('nichts')])));
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
