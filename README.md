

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
