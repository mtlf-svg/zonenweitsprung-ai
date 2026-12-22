# Konto-Server (Zonenweitsprung AI)

Eine Vercel-Funktion (`api/acct.js`) speichert pro Konto genau eine Datei mit dem Sprungkatalog. Speicher: Vercel Blob (privat). Für Tests: `ZW_STORE=mem`.

## Zwei Arten von Konten

1. **Name + Passwort (Ende-zu-Ende):** Der Browser leitet aus Name und Passwort (PBKDF2, 250 000 Runden) zwei Werte ab: einen Datenschlüssel, der den Browser nie verlässt, und ein Anmelde-Token. Der Server bekommt nur das Token und Geheimtext (AES-GCM) und kann nichts lesen. Es gibt kein „Passwort vergessen“.
2. **Google oder Apple:** Der Browser holt ein ID-Token beim Anbieter, der Server prüft es (Signatur, Aussteller, Empfänger, Zeit, Nonce) und gibt eine eigene Sitzung (30 Tage) zurück. Die Liste wird mit einem Serverschlüssel (aus `AUTH_SECRET`) verschlüsselt abgelegt. Der Server selbst kann sie lesen. Die E-Mail-Adresse wird nicht gespeichert.

## Umgebungsvariablen

| Name | Zweck |
|---|---|
| `AUTH_SECRET` | Pflicht für Google/Apple: mindestens 32 zufällige Zeichen (Sitzungen und Serverschlüssel). Nicht ändern, sonst sind Sitzungen und Daten dieser Konten weg. |
| `GOOGLE_CLIENT_ID` | OAuth-Client-ID (Typ „Webanwendung“) aus der Google Cloud Console. Ohne sie gibt es keinen Google-Knopf. |
| `APPLE_CLIENT_ID` | Services-ID aus dem Apple Developer Portal (Sign in with Apple, braucht Apple Developer Program). Ohne sie gibt es keinen Apple-Knopf. |
| `ALLOW_ORIGINS` | Erlaubte Webseiten, kommagetrennt. Standard: GitHub Pages dieses Projekts. |
| `REQUIRE_INVITE=1` und `INVITE` | Optional: Name+Passwort-Konten nur mit Einladungscode. |
| `BLOB_READ_WRITE_TOKEN` | Kommt mit dem verbundenen Blob-Speicher. |

## Google einrichten
Google Cloud Console → Projekt → „APIs & Dienste“ → „OAuth-Zustimmungsbildschirm“ (extern, Name der App, Support-E-Mail) → „Anmeldedaten“ → „OAuth-Client-ID“ → Typ „Webanwendung“ → bei „Autorisierte JavaScript-Quellen“ die Adresse der App eintragen (z. B. `https://mtlf-svg.github.io`). Die Client-ID (`…apps.googleusercontent.com`) ist nicht geheim.

## Apple einrichten
Apple Developer Program (99 US-Dollar im Jahr) → Identifiers → neue „Services ID“ → „Sign in with Apple“ aktivieren → Domain (`mtlf-svg.github.io`) und Return-URL (`https://mtlf-svg.github.io/zonenweitsprung-ai/`) eintragen. Die Services-ID ist die `APPLE_CLIENT_ID`.

Tests: `node test/server1.js`, `node test/oidc1.js`
