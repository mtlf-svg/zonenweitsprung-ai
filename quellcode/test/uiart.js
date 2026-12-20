// Im Claude-Fenster (Host claudeusercontent) zeigt der Dialog den Hinweis statt einer Verbindung
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
(async () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../dist/standalone.html')); const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(html); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--host-resolver-rules=MAP x.claudeusercontent.com 127.0.0.1'] }), pg = await b.newPage(); await pg.goto('http://x.claudeusercontent.com:' + srv.address().port + '/'); await pg.click('#btnLink');
  const r = await pg.evaluate(() => ({ art: !document.getElementById('lkArt').hidden, pick: document.getElementById('lkPick').hidden, link: document.getElementById('lkArtLink').href })); console.log(JSON.stringify(r)); const good = r.art && r.pick && /mtlf-svg\.github\.io/.test(r.link); console.log(good ? 'ALLES OK' : 'FEHLER'); await b.close(); srv.close(); process.exit(good ? 0 : 1);
})();
