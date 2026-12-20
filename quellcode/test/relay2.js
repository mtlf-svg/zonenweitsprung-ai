// Ein Vermittler hängt (antwortet nie): Beitritt und Verbindung dürfen trotzdem nicht warten oder zurückfallen.
const ZW = require('../src/core.js'); require('../src/link.js'); require('../src/relay.js'); const { start } = require('./mockbroker.js');
const wait = ms => new Promise(r => setTimeout(r, ms)); let fails = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHLER ') + m); if (!c) fails++; };
(async () => {
  const good = await start(0), hung = await start(0, { hang: true }), urls = [hung.url, good.url], code = ZW.relayNewCode();
  const A = new ZW.Relay({ name: 'A', brokers: urls }), B = new ZW.Relay({ name: 'B', brokers: urls }), seen = [];
  B.onState(s => seen.push(s)); const t0 = Date.now();
  await Promise.all([A.join(code), B.join(code)]); ok(Date.now() - t0 < 3000, 'Beitritt dauert nicht auf den hängenden Vermittler: ' + (Date.now() - t0) + ' ms');
  const t1 = Date.now(); while (Date.now() - t1 < 5000 && !(A.state === 'open' && B.state === 'open')) await wait(50);
  ok(A.state === 'open' && B.state === 'open', 'beide offen, ' + (Date.now() - t0) + ' ms nach Start');
  await wait(9500); ok(A.state === 'open' && B.state === 'open' && A.peer && B.peer, 'bleibt offen, auch nachdem die 8 s des hängenden Vermittlers abgelaufen sind: ' + A.state + '/' + B.state);
  ok(Object.values(A.status).some(x => x.s === 'ok') && Object.values(A.status).some(x => x.s === 'fail'), 'Status zeigt ok und Fehler: ' + JSON.stringify(Object.values(A.status)));
  A.close(); B.close(); good.srv.close(); hung.srv.close(); console.log(fails ? 'FEHLGESCHLAGEN: ' + fails : 'ALLES OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
