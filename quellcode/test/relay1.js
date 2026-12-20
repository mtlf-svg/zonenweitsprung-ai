// Relay-Test in Node: zwei Relay-Objekte über zwei Mock-Vermittler. Prüft Beitritt, Gegenstelle, Ergebnis (inkl. 60 kB), Zwischenspeicher,
// Verlassen, abrupten Abbruch (Will), Ausfall eines Vermittlers, falschen Code und dritte Partei.
const ZW = require('../src/core.js'); require('../src/link.js'); require('../src/relay.js');
const { start } = require('./mockbroker.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FEHLER ') + msg); if (!c) fails++; };
const until = async (f, ms, step) => { const t = Date.now(); while (Date.now() - t < (ms || 4000)) { if (f()) return true; await wait(step || 25); } return false; };
(async () => {
  const b1 = await start(0), b2 = await start(0), urls = [b1.url, b2.url];
  const code = ZW.relayNewCode();
  const A = new ZW.Relay({ name: 'Handy A', brokers: urls }), B = new ZW.Relay({ name: 'Handy B', brokers: urls });
  const gotA = [], gotB = [], stA = [], stB = [];
  A.onMessage(m => gotA.push(m)); B.onMessage(m => gotB.push(m)); A.onState(s => stA.push(s)); B.onState(s => stB.push(s));
  const nA = await A.join(code); await new Promise(r => setTimeout(r, 400)); ok(nA >= 1 && A.conns.length === 2 && Object.values(A.status).every(x => x.s === 'ok'), 'A erreicht beide Vermittler (Status ok): ' + nA + '/' + A.conns.length);
  ok(A.state === 'waiting', 'A wartet: ' + A.state);
  // A sendet schon ein Ergebnis, bevor B da ist (wird gespeichert)
  A.send({ k: 'res', id: 'r1', wallEnd: 111, name: 'A', dist: { m: 3.5, u95: 0.04, grade: 'gut' } });
  await wait(150);
  await B.join(code);
  ok(await until(() => A.state === 'open' && B.state === 'open', 5000), 'beide verbunden (A: ' + A.state + ', B: ' + B.state + ')');
  ok(A.peer && A.peer.name === 'Handy B' && B.peer && B.peer.name === 'Handy A', 'Gegenstelle erkannt');
  ok(await until(() => gotB.some(m => m.k === 'res' && m.id === 'r1'), 3000), 'B bekommt das zuvor gespeicherte Ergebnis von A');
  ok(gotB.filter(m => m.id === 'r1').length === 1, 'genau einmal (Doppel über zwei Vermittler ignoriert): ' + gotB.filter(m => m.id === 'r1').length);
  ok(B.rtt != null && Math.abs(B.offset) < 200, 'Uhr-Versatz klein: ' + Math.round(B.offset) + ' ms, rtt ' + B.rtt);
  // großes Ergebnis mit Bild
  const big = 'x'.repeat(60000); B.send({ k: 'res', id: 'r2', wallEnd: 222, img: big, dist: { m: 3.6 } });
  ok(await until(() => gotA.some(m => m.id === 'r2' && m.img && m.img.length === 60000), 4000), '60-kB-Ergebnis kommt unversehrt an');
  const clearText = b1.log.lastPayloads.some(p => Buffer.from(p).includes('3.6') || Buffer.from(p).includes('Handy'));
  ok(!clearText, 'beim Vermittler liegt nur Unlesbares (kein Klartext)');
  // falscher Code liest nichts
  const C = new ZW.Relay({ name: 'Fremd', brokers: urls }); await C.join(ZW.relayNewCode()); await wait(500);
  ok(C.state === 'waiting' && !C.peer, 'fremder Code: kein Partner');
  C.close();
  // dritte Partei im selben Raum: wird aufgenommen (bis zu 3 Handys), die vierte wird abgewiesen
  const D = new ZW.Relay({ name: 'Dritter', brokers: urls }); await D.join(code); await wait(1800);
  ok(D.peerList.length === 2 && A.peerList.length === 2 && B.peerList.length === 2, 'drei Handys sehen sich: A' + A.peerList.length + ' B' + B.peerList.length + ' D' + D.peerList.length);
  const V4 = new ZW.Relay({ name: 'Vierter', brokers: urls }); const stV = []; V4.onState((s, i) => stV.push(s + (i && i.busy ? ':busy' : ''))); await V4.join(code); await wait(1800);
  ok(V4.peerList.length === 0 && stV.some(s => /busy/.test(s)) && A.peerList.length === 2, 'vierte Partei wird abgewiesen (belegt): ' + stV.join(','));
  V4.close(); D.close(); await wait(800); ok(A.peerList.length === 1, 'A bleibt nach dem Gehen von D bei B: ' + A.peerList.length);
  ok(A.peer && A.peer.name === 'Handy B', 'A bleibt bei B');
  // Vermittler 1 fällt aus: Verbindung bleibt über Vermittler 2
  b1.killAll(); await wait(300); b1.srv.close();
  A.send({ k: 'res', id: 'r3', wallEnd: 333, dist: { m: 3.7 } });
  ok(await until(() => gotB.some(m => m.id === 'r3'), 3000), 'Ergebnis kommt trotz Ausfall eines Vermittlers an');
  ok(A.state === 'open' && B.state === 'open', 'Zustand bleibt verbunden: ' + A.state + '/' + B.state);
  // B bricht abrupt ab (App geschlossen): Eintrag wird über Will gelöscht
  b2.killAll(); await wait(100);
  ok(await until(() => A.state === 'lost' || A.state === 'waiting', 3000), 'A merkt den Abbruch (alle Vermittler weg): ' + A.state);
  A.close(); B.close(); await wait(300); b1.close(); b2.close();
  // sauberes Verlassen
  const b3 = await start(0); const E = new ZW.Relay({ name: 'E', brokers: [b3.url] }), F = new ZW.Relay({ name: 'F', brokers: [b3.url] }); const c2 = ZW.relayNewCode();
  await E.join(c2); await F.join(c2); await until(() => E.state === 'open' && F.state === 'open');
  F.close(); ok(await until(() => E.state === 'waiting', 2000), 'E merkt das saubere Verlassen von F: ' + E.state);
  ok(b3.retained.size === 1, 'Beim Vermittler bleibt nur der Eintrag von E: ' + b3.retained.size);
  E.close(); await wait(400); ok(b3.retained.size === 0, 'Nach dem Verlassen bleibt nichts liegen: ' + b3.retained.size);
  // Wiederverbinden nach Abbruch
  const G = new ZW.Relay({ name: 'G', brokers: [b3.url] }), H = new ZW.Relay({ name: 'H', brokers: [b3.url] }); const c3 = ZW.relayNewCode();
  await G.join(c3); await H.join(c3); await until(() => G.state === 'open' && H.state === 'open');
  b3.killAll(); await wait(200);
  ok(await until(() => G.state === 'open' && H.state === 'open', 12000, 100), 'beide verbinden sich nach Abbruch von selbst wieder: ' + G.state + '/' + H.state);
  G.close(); H.close(); await wait(300); b3.close();
  // nicht erreichbar
  const X = new ZW.Relay({ name: 'X', brokers: ['ws://127.0.0.1:1/mqtt'] }); let thrown = ''; try { await X.join(ZW.relayNewCode()); } catch (e) { thrown = e.message; } X.close(true);
  ok(/Kein Vermittler/.test(thrown), 'Fehlermeldung, wenn kein Vermittler erreichbar: ' + thrown);
  console.log(fails ? 'FEHLGESCHLAGEN: ' + fails : 'ALLES OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
