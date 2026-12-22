

# ATHREON

**A smarter approach to long jump measurement.**

ATHREON is an experimental web-based athletics performance platform. Its current measurement module focuses on long jump measurement through smartphone video, camera technology and intelligent image processing.

## Overview

- Browser-based application
- Smartphone camera support
- Automated measurement approach
- Designed for sports and educational environments
- No additional installation required

## Live Application

[Open ATHREON](https://mtlf-svg.github.io/zonenweitsprung-ai/)

## Project Status

Currently under active development. Features, accuracy and compatibility are continuously being improved and tested.

## Vision

Our goal is to make long jump measurement more accessible, efficient and reliable.

**Every Movement. Measured.**



## Zweites Handy (optional)

Die Videoanalyse läuft immer lokal auf dem Handy. Nur wenn man ein zweites Handy verbindet, werden kleine Daten
(Weite, Übertreten-Urteil, ein verkleinertes Absprungbild) über einen öffentlichen MQTT-Vermittler im Internet
ausgetauscht. Sie sind mit dem Raum-Code (AES-GCM) verschlüsselt, der Vermittler sieht nur verschlüsselte Bytes.
Es wird kein Video übertragen. Öffentliche Vermittler sind kostenlos und ohne Zusicherung; in der App lässt sich
unter „Einstellungen“ ein eigener Vermittler (`wss://…`) eintragen. Getestet nur gegen einen Test-Vermittler.

## Konto (optional)

Wer sich anmeldet, hat seine Ergebnisliste (Name, Weite, Genauigkeit, Übertreten, Maßband) auf jedem Gerät. Videos, Bilder und Einstellungen werden nicht gespeichert.
Es gibt zwei Wege, beide ohne Einladungscode:

- **Name und Passwort:** Die Liste wird im Browser verschlüsselt (AES-GCM, Schlüssel aus dem Passwort per PBKDF2). Der Server (`quellcode/server`, eine Vercel-Funktion mit privatem Blob-Speicher)
  bekommt nur Geheimtext und kann Namen und Weiten nicht lesen. Es gibt kein „Passwort vergessen“: Geht das Passwort verloren, sind die Daten im Konto nicht mehr lesbar.
- **Google oder Apple:** Schnell und ohne Passwort. Der Server prüft das Anmelde-Token des Anbieters und legt die Liste mit einem Serverschlüssel verschlüsselt ab. Hier kann der Server die Liste lesen.
  Wer Schülernamen speichert, nimmt besser Name und Passwort. Die Knöpfe erscheinen, sobald auf dem Server die Kennungen von Google bzw. Apple eingetragen sind.

Ohne Konto bleibt alles wie bisher nur auf dem Gerät. Unter „Einstellungen“ lässt sich ein eigener Konto-Server eintragen (Anleitung: `quellcode/server/README.md`).
