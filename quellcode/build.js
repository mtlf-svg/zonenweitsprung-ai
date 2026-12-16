// Baut dist/fragment.html (für Artifact) und dist/standalone.html (eigenständig, für lokale Tests und Download)
const fs = require('fs'), path = require('path');
const rd = f => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const js = ['core.js', 'zone.js', 'synth.js', 'app.js'].map(rd).join('\n;\n');
if (/<\/script/i.test(js)) throw new Error('</script im JS');
const css = rd('app.css'), body = rd('app.body.html');
const head = `<title>Zonenweitsprung AI</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="claude:search" content="Messwerkzeug für Weitsprung im Schulsport: Smartphone-Video eines Sprungs aufnehmen oder auswählen, Sprungzone kalibrieren, die Sprungweite in Zentimetern mit Genauigkeitsangabe berechnen lassen. Sprungliste, Genauigkeitstest mit Maßband-Vergleich, eingebaute Simulation zum Ausprobieren. Beim Messen läuft das Video in einem verschiebbaren Fenster, das sich wo möglich als eigenes Fenster lösen lässt. Maßband-Optik mit Teal und Gelb, helles und dunkles Design.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Barlow+Condensed:wght@600;700&display=swap">
<style>${css}</style>`;
const frag = `${head}\n${body}\n<script>\n${js}\n</script>\n`;
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'fragment.html'), frag);
const standalone = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style></head><body>${frag}</body></html>`;
fs.writeFileSync(path.join(__dirname, 'dist', 'standalone.html'), standalone);
console.log('fragment', (frag.length / 1024).toFixed(0), 'kB; standalone', (standalone.length / 1024).toFixed(0), 'kB');
