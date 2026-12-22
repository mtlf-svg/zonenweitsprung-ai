// Client-Konto gegen den echten Server-Code (Arbeitsspeicher). node test/acct1.js
process.env.ZW_STORE = 'mem'; process.env.INVITE = 'Sand-123'; process.env.REQUIRE_INVITE = '1';
const ZW = require('../src/core.js'); require('../src/acct.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FEHLER ') + m); if (!c) fails++; };
(async () => {
  const http = require('node:http'), { makeHandler } = await import('../server/api/acct.js'), { memStore } = await import('../server/lib/store.js');
  const srv = http.createServer(makeHandler(memStore())); await new Promise(r => srv.listen(0, r));
  const api = 'http://127.0.0.1:' + srv.address().port;
  const J = (t, name, m) => ({ t, name, m, u: 5, g: 'gut', mode: 'first', ref: null, sim: false });
  const A = new ZW.Acct({ api }), B = new ZW.Acct({ api }), C = new ZW.Acct({ api });
  let e; try { await A.register('Frau Müller', 'geheimes-pw', 'Sand-123'); } catch (x) { e = x; } ok(e && e.code === 'input', 'Name mit Leerzeichen/Umlaut abgelehnt: ' + (e && e.message));
  e = null; try { await A.register('mueller', 'kurz', 'Sand-123'); } catch (x) { e = x; } ok(e && e.code === 'input', 'zu kurzes Passwort abgelehnt');
  e = null; try { await A.register('mueller', 'geheimes-pw', 'falsch'); } catch (x) { e = x; } ok(e && e.code === 'invite', 'falscher Einladungscode');
  await A.register(' Mueller ', 'geheimes-pw', 'Sand-123'); ok(A.active && A.user === 'mueller', 'Registrierung, Name klein geschrieben');
  // Gerät A: 2 Sprünge
  const la = { jumps: [J(3000, 'Anna', 3.51), J(2000, 'Ben', 3.2)], dead: [] }; ZW.acctEnsureIds(la.jumps);
  let m = await A.sync(la); ok(m.jumps.length === 2 && A.rev === 1, 'erster Abgleich lädt 2 Sprünge hoch (Version ' + A.rev + ')');
  // Gerät B meldet sich an, eigene Liste leer + 1 neuer Sprung
  e = null; try { await B.login('mueller', 'falsch12345'); } catch (x) { e = x; } ok(e && e.code === 'login', 'falsches Passwort beim Login');
  await B.login('MUELLER', 'geheimes-pw'); ok(B.active, 'Login auf Gerät B (Name egal ob groß/klein)');
  const lb = { jumps: [J(4000, 'Cem', 4.02)], dead: [] }; ZW.acctEnsureIds(lb.jumps);
  m = await B.sync(lb); ok(m.jumps.length === 3 && m.jumps[0].name === 'Cem', 'B bekommt die 2 von A und behält seinen: ' + m.jumps.map(j => j.name).join(','));
  // A löscht Ben (Grabstein), gleichzeitig hat B nichts Neues
  const dead = [{ id: la.jumps[1].id, t: Date.now() }]; la.jumps.splice(1, 1);
  m = await A.sync({ jumps: la.jumps, dead }); ok(m.jumps.length === 3 - 1 + 0 || m.jumps.length === 2, 'A synchronisiert Löschung, bekommt Cem: ' + m.jumps.map(j => j.name).join(','));
  m = await B.sync({ jumps: m.jumps.concat([]).filter(j => j.name !== 'Anna').concat([]), dead: [] });
  ok(!m.jumps.some(j => j.name === 'Ben'), 'Ben bleibt gelöscht (Grabstein gilt auf allen Geräten)');
  // Server sieht nichts Lesbares
  const mem = globalThis.__zwmem; let raw = ''; for (const v of mem.values()) raw += v.s; ok(!/Anna|Cem|3\.51|4\.02|geheimes/.test(raw), 'Server speichert keinen Klartext (Name, Weite, Passwort)');
  // Konflikt: A schreibt, während B (alte Version) schreibt → Zusammenführen ohne Verlust
  const base = (await C.login('mueller', 'geheimes-pw'), C); const s0 = await C.sync({ jumps: [], dead: [] });
  const pa = A.sync({ jumps: s0.jumps.concat([Object.assign(J(5000, 'Dora', 3.9), { id: 'jDORA' })]), dead: [] }), pb = B.sync({ jumps: s0.jumps.concat([Object.assign(J(6000, 'Emil', 3.1), { id: 'jEMIL' })]), dead: [] });
  await Promise.all([pa, pb]); const fin = await C.sync({ jumps: [], dead: [] }); ok(fin.jumps.some(j => j.name === 'Dora') && fin.jumps.some(j => j.name === 'Emil'), 'gleichzeitiges Speichern von zwei Geräten verliert nichts: ' + fin.jumps.map(j => j.name).join(','));
  // Passwort ändern
  await A.changePassword('neues-passwort-1'); e = null; try { await B.sync({ jumps: [], dead: [] }); } catch (x) { e = x; } ok(e && e.code === 'login', 'altes Passwort auf Gerät B ungültig nach Änderung');
  const D = new ZW.Acct({ api }); await D.login('mueller', 'neues-passwort-1'); const fin2 = await D.sync({ jumps: [], dead: [] }); ok(fin2.jumps.length === fin.jumps.length, 'Daten nach Passwortwechsel noch da (' + fin2.jumps.length + ')');
  // Manipulierte Daten / falscher Schlüssel
  const X = new ZW.Acct({ api }); X.restore({ user: 'mueller', key: D.key.replace(/^./, c => c === 'A' ? 'B' : 'A'), auth: D.auth }); e = null; try { await X.sync({ jumps: [], dead: [] }); } catch (x) { e = x; } ok(e && e.code === 'decrypt', 'falscher Schlüssel: Entschlüsselung schlägt klar fehl');
  // Offline
  const O = new ZW.Acct({ api: 'http://127.0.0.1:1', timeoutMs: 2000 }); O.restore(D.session()); e = null; try { await O.sync({ jumps: [], dead: [] }); } catch (x) { e = x; } ok(e && e.code === 'offline', 'Server nicht erreichbar → offline');
  // Merge-Regeln
  const mm = ZW.acctMerge({ jumps: [{ id: 'a', t: 2 }, { id: 'b', t: 1 }], dead: [{ id: 'x', t: Date.now() - 200 * 864e5 }] }, { jumps: [{ id: 'x', t: 9 }, { id: 'c', t: 5 }], dead: [] }, Date.now());
  ok(mm.jumps.map(j => j.id).join() === 'x,c,a,b' && mm.dead.length === 0, 'alte Grabsteine (>180 Tage) werden vergessen');
  const big = []; for (let i = 0; i < 320; i++) big.push({ id: 'i' + i, t: i }); ok(ZW.acctMerge({ jumps: big, dead: [] }, { jumps: [], dead: [] }).jumps.length === 300, 'höchstens 300 Sprünge');
  const lg = [{ t: 1, name: 'A', m: 3, u: 5, g: 'gut' }, { t: 1, name: 'A', m: 3, u: 5, g: 'gut' }, { t: 2, name: 'B', m: 3, u: 5, g: 'gut' }]; ZW.acctEnsureIds(lg); ok(lg[0].id === lg[1].id && lg[0].id !== lg[2].id, 'alte Einträge bekommen stabile Nummern');
  srv.close(); console.log(fails ? 'FEHLER: ' + fails : 'ALLES OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ABBRUCH', e); process.exit(1); });
