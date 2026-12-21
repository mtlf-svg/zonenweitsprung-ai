// Baut dist/fragment.html (für Artifact) und dist/standalone.html (eigenständig, für lokale Tests und Download)
const fs = require('fs'), path = require('path');
const rd = f => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const js = ['core.js', 'zone.js', 'synth.js', 'link.js', 'relay.js', 'acct.js', 'qr.js', 'app.js'].map(rd).join('\n;\n');
if (/<\/script/i.test(js)) throw new Error('</script im JS');
const css = rd('app.css'), body = rd('app.body.html');
const head = rd('head.html').replace('<!--APP_CSS-->', () => css);   // Kopfbereich mit Titel, Metadaten, Schriften und den Stilen
const frag = `${head}\n${body}\n<script>\n${js}\n</script>\n`;
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
const standalone = `${rd('shell-top.html')}${frag}</body></html>`;
// Fragment für das Artifact: Titel und die Stilblöcke aus dem Kopf der eigenständigen Seite, damit beides gleich aussieht
const shellStyles = (rd('shell-top.html').match(/<style[\s\S]*?<\/style>/g) || []).join('\n');
fs.writeFileSync(path.join(__dirname, 'dist', 'fragment.html'), `<title>Zonenweitsprung AI</title>\n${shellStyles}\n${frag}`);
fs.writeFileSync(path.join(__dirname, 'dist', 'standalone.html'), standalone);
console.log('fragment', (frag.length / 1024).toFixed(0), 'kB; standalone', (standalone.length / 1024).toFixed(0), 'kB');
