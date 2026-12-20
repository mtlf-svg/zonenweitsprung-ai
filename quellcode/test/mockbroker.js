// Minimaler MQTT-3.1.1-Vermittler über WebSocket (nur für Tests): CONNECT/Will, SUBSCRIBE (# und +), PUBLISH QoS0 mit Retain, PINGREQ, DISCONNECT.
const http = require('http'), crypto = require('crypto');
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
function matches(filter, topic) {
  const f = filter.split('/'), t = topic.split('/');
  for (let i = 0; i < f.length; i++) { if (f[i] === '#') return true; if (i >= t.length) return false; if (f[i] !== '+' && f[i] !== t[i]) return false; }
  return f.length === t.length;
}
const varint = n => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; o.push(b); } while (n > 0); return o; };
function wsFrame(buf) { const n = buf.length, h = n < 126 ? [0x82, n] : n < 65536 ? [0x82, 126, n >> 8, n & 255] : [0x82, 127, 0, 0, 0, 0, n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255]; return Buffer.concat([Buffer.from(h), buf]); }
function start(port, opt) {
  opt = opt || {};
  const retained = new Map(), clients = new Set(), log = { connects: 0, publishes: 0, maxPayload: 0, topics: new Set(), lastPayloads: [] };
  const srv = http.createServer((q, r) => { r.writeHead(426); r.end(); });
  const deliver = (topic, payload, retain) => {
    for (const c of clients) for (const f of c.subs) if (matches(f, topic)) { c.sendPublish(topic, payload, retain); break; }
  };
  const publish = (topic, payload, retain) => {
    log.publishes++; log.topics.add(topic); log.maxPayload = Math.max(log.maxPayload, payload.length); log.lastPayloads.push(payload); if (log.lastPayloads.length > 50) log.lastPayloads.shift();
    if (retain) { if (payload.length) retained.set(topic, payload); else retained.delete(topic); }
    deliver(topic, payload, false);
  };
  srv.on('upgrade', (req, sock) => {
    if (opt.refuse) { sock.destroy(); return; }
    const key = req.headers['sec-websocket-key'];
    sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(key + GUID).digest('base64') + '\r\nSec-WebSocket-Protocol: mqtt\r\n\r\n');
    const c = { sock, subs: [], will: null, clean: false, wsbuf: Buffer.alloc(0), mq: Buffer.alloc(0), frag: [], id: '' };
    clients.add(c);
    c.sendPkt = (first, body) => { try { sock.write(wsFrame(Buffer.concat([Buffer.from([first, ...varint(body.length)]), body]))); } catch (e) { /* */ } };
    c.sendPublish = (topic, payload, retain) => { const t = Buffer.from(topic), b = Buffer.concat([Buffer.from([t.length >> 8, t.length & 255]), t, Buffer.from(payload)]); c.sendPkt(0x30 | (retain ? 1 : 0), b); };
    const onMq = (hdr, b) => {
      const t = hdr >> 4;
      if (t === 1) {
        let p = 0; const pl = b[p++] << 8 | b[p++]; p += pl; const level = b[p++], flags = b[p++]; p += 2; const cl = b[p++] << 8 | b[p++]; c.id = b.slice(p, p + cl).toString(); p += cl;
        if (flags & 4) { const tl = b[p++] << 8 | b[p++], topic = b.slice(p, p + tl).toString(); p += tl; const ml = b[p++] << 8 | b[p++]; c.will = { topic, payload: b.slice(p, p + ml), retain: !!(flags & 0x20) }; }
        log.connects++; if (opt.hang) return; c.sendPkt(0x20, Buffer.from([0, opt.rc || 0]));
      } else if (t === 8) {
        const id = b.slice(0, 2); let p = 2; const rc = [];
        while (p < b.length) { const fl = b[p++] << 8 | b[p++], f = b.slice(p, p + fl).toString(); p += fl + 1; c.subs.push(f); rc.push(0); }
        c.sendPkt(0x90, Buffer.concat([id, Buffer.from(rc)]));
        for (const [topic, payload] of retained) for (const f of c.subs) if (matches(f, topic)) { c.sendPublish(topic, payload, true); break; }
      } else if (t === 3) {
        const tl = b[0] << 8 | b[1], topic = b.slice(2, 2 + tl).toString(), qos = hdr >> 1 & 3; let p = 2 + tl; if (qos) p += 2;
        publish(topic, b.slice(p), !!(hdr & 1));
      } else if (t === 12) c.sendPkt(0xD0, Buffer.alloc(0));
      else if (t === 14) { c.clean = true; sock.end(); }
    };
    const onData = d => {
      c.wsbuf = Buffer.concat([c.wsbuf, d]);
      for (;;) {
        const w = c.wsbuf; if (w.length < 2) return;
        const fin = !!(w[0] & 128), op = w[0] & 15, masked = !!(w[1] & 128); let len = w[1] & 127, p = 2;
        if (len === 126) { if (w.length < 4) return; len = w.readUInt16BE(2); p = 4; } else if (len === 127) { if (w.length < 10) return; len = Number(w.readBigUInt64BE(2)); p = 10; }
        if (w.length < p + (masked ? 4 : 0) + len) return;
        const mk = masked ? w.slice(p, p + 4) : null; if (masked) p += 4; const pl = Buffer.from(w.slice(p, p + len)); if (mk) for (let i = 0; i < pl.length; i++) pl[i] ^= mk[i & 3];
        c.wsbuf = w.slice(p + len);
        if (op === 8) { sock.end(); return; }
        if (op === 9) { sock.write(Buffer.concat([Buffer.from([0x8A, pl.length]), pl])); continue; }
        if (op === 2 || op === 0) { c.frag.push(pl); if (fin) { c.mq = Buffer.concat([c.mq, ...c.frag]); c.frag = []; drain(); } }
      }
    };
    const drain = () => {
      for (;;) {
        if (c.mq.length < 2) return; let mul = 1, len = 0, i = 1, d;
        do { if (i >= c.mq.length) return; d = c.mq[i++]; len += (d & 127) * mul; mul *= 128; } while (d & 128);
        if (c.mq.length < i + len) return; const hdr = c.mq[0], body = c.mq.slice(i, i + len); c.mq = c.mq.slice(i + len); onMq(hdr, body);
      }
    };
    sock.on('data', onData);
    const gone = () => { if (!clients.has(c)) return; clients.delete(c); if (!c.clean && c.will) publish(c.will.topic, c.will.payload, c.will.retain); };
    sock.on('close', gone); sock.on('error', gone);
    c.kill = () => sock.destroy();
  });
  return new Promise(res => srv.listen(port, '127.0.0.1', () => res({ srv, port: srv.address().port, retained, clients, log, url: 'ws://127.0.0.1:' + srv.address().port + '/mqtt', killAll() { for (const c of [...clients]) c.kill(); }, close() { for (const c of [...clients]) c.kill(); srv.close(); } })));
}
module.exports = { start };
if (require.main === module) start(+process.argv[2] || 18830).then(b => console.log('Vermittler auf', b.url));
