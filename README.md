# Zonenweitsprung AI

Weitsprung per Smartphone-Video messen. Die Auswertung läuft komplett lokal im Browser, es werden keine Videos hochgeladen.

- App: `index.html` (eine einzelne Datei, wird über GitHub Pages ausgeliefert)
- Live-Kamera: funktioniert nur über https, also auf der Pages-Adresse
- Quellcode: `quellcode/` (Bauen mit `node build.js` im Ordner `quellcode`, Ausgabe in `dist/`)

## Genauigkeit

Das Ziel ist ±5 cm. Belegt ist das bisher nur an simulierten Sprüngen mit bekannter Weite, nicht an echten Sprüngen mit Maßband. Die App gibt zu jedem Ergebnis eine Unsicherheit und eine Güteeinstufung an und warnt bei unklarer Landung. Vor dem Einsatz bitte 10 bis 20 echte Sprünge mit Maßband gegenprüfen (Reiter „Genauigkeit“).
