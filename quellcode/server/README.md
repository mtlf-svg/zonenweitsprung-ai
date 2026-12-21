# Konto-Server (Zonenweitsprung AI)

Eine Vercel-Funktion (`api/acct.js`) speichert pro Konto genau eine Datei: den **verschlüsselten** Sprungkatalog.

- Der Browser leitet aus Name und Passwort (PBKDF2, 250 000 Runden) zwei Werte ab: einen Datenschlüssel, der den Browser nie verlässt, und ein Anmelde-Token. Der Server bekommt nur das Token und Geheimtext (AES-GCM).
- Der Server kann Namen, Weiten und Fotos nicht lesen. Es gibt kein „Passwort vergessen“.
- Speicher: Vercel Blob (privat). Für Tests: `ZW_STORE=mem`.
- Umgebungsvariablen: `INVITE` (optional, Einladungscode zum Registrieren), `ALLOW_ORIGINS` (Standard: GitHub Pages), `BLOB_STORE_ID` (kommt mit dem verbundenen Blob-Store).
- Test: `node test/server1.js`
