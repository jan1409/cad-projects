# Parametrischer Druckertisch aus Aluminiumprofilen: Konzept

Stand 2026-12-11. Bild der vier Ausbaustufen: `entwuerfe.png`.

## Entscheidungen (Jan, 2026-12-11)

| Thema | Entscheidung |
|---|---|
| Profil | Nut 8, 40×40 leicht, für Pfosten und Träger |
| Verbindung | Winkel 8 40×40 mit Nutensteinen: Profile nur sägen. Ausnahme: M8-Gewinde unten in den vier Pfosten für Rollen oder Füße |
| Auszüge | beide Arten wählbar: Schubladen und gestufter Spulenauszug |
| Umhausung oben | Pfosten laufen durch, Scheiben außen angeschraubt, Plexiglastür vorn |
| Unterbau | als zweite Option rundum geschlossen, Plexiglastür vorn; Seiten und Rückwand aus Sperrholz (günstiger, Jan 2026-12-11) oder Plexiglas |

Jan macht Gewinde, Bohrungen und Druckteile selbst: solche Lösungen immer mitdenken, Kaufteile nur wo nötig.

Umhausung oben und geschlossener Unterbau sind zwei getrennte Schalter und lassen sich kombinieren.

## Parameter (Vorschlag)

| Parameter | Vorgabe | Bereich |
|---|---|---|
| Länge L (Breite von vorn, mit Umhausung) | 800 | 500–1500 mm |
| Breite (Tiefe) B | 800 (passend für den Prusa XL) | 400–1000 mm |
| Höhe H bis Oberkante Tischplatte | 900 | 500–1200 mm |
| Untergestell | Rollen | Rollen / Stellfüße |
| Tischplatte, Bodenplatte | ja / ja | je ja/nein, Dicke 12–22 mm (18) |
| Mittelplatten | 0 | 0–3, Höhe einzeln |
| Schubladen | 0 | 0–6, je mindestens 100 mm (mit Winkeln die oberste 120); Aufteilung: feste Höhe (100–250), gleichmäßig bis zum Boden, oder eigene Höhen für beliebige Schubladen (der Rest teilt sich den Platz) |
| Spulenauszug | nein | 1–3 Reihen, Rollen pro Reihe aus L berechnet |
| Umhausung oben | nein | lichte Höhe 400–1000 mm, Tür links / rechts / zweiflügelig |
| Unterbau geschlossen | nein | Tür links / rechts / zweiflügelig |
| Scheibendicke | 4 | 4–6 mm |

## Aufbau (Maße mit p = 40, t = Plattendicke, hc = Höhe der Rollen)

- Pfosten: 4 Stück. Länge `H − t − hc`, mit Umhausung oben `H + hu − hc`.
- Je Ebene 2 Längsträger `L − 2p` und 2 Querträger `B − 2p`, stumpf zwischen den Pfosten.
- Ebenen: unten, oben, je Mittelplatte eine, über den Auszügen keine zusätzliche, mit Umhausung eine Haubenebene.
- Auszüge: je Schublade ein Paar Querträger als Schienenträger (Vollauszug 45 mm hoch, rund 13 mm je Seite).
  Schubladenkasten außen also `L − 2p − 26`.
- Platten liegen auf den Trägern; Boden- und Mittelplatten bekommen 40×40-Ausklinkungen an den Pfosten,
  die Tischplatte nur bei durchgehenden Pfosten.
- Scheiben liegen außen auf den Profilen (M6 in die Nutensteine): in der Nut säßen sie den Winkeln im Weg. Türen und
  Schubladenfronten liegen vor den Pfosten. Genaue Regeln: `../spec/table_spec.md`.

## Ergebnis des Machbarkeitstests (SolidCraft 0.61, ohne Fenster)

- `frame.member` mit eigener Profilskizze baut Pfosten und Träger aus Linien, deren Enden Ausdrücke sind.
- Umstellen von 800×600×900 auf 600×500×750 und 1200×800×1000 baut fehlerfrei neu (Entwurf mit beiden Umhausungen).
- `assembly.bom` gibt Stücklisten als CSV aus; die Einkaufsliste der Seite wird dagegen geprüft.
- Der Profilquerschnitt im Entwurf ist vereinfacht (Fläche 9,1 statt 6,46 cm²): für den Master den echten nehmen.

## Kippen: muss der Generator prüfen

Beispiel Entwurf B: 30 volle Rollen wiegen mit Auszug rund 40 kg (Annahme). Ganz ausgezogen liegt ihr Schwerpunkt etwa
250 mm vor den Vorderrollen. Der leere Tisch (rund 31 kg) hält nur gut drei Viertel davon: **er kippt**. Mit 15 kg Drucker
obenauf steht er knapp (Faktor 1,15), mit 30 kg Faktor 1,5.

Vorschlag: Der Generator rechnet den Faktor mit und warnt unter 1,5. Abhilfe je nach Wahl: zwei Auszüge statt einem,
Teilauszug, Stellfüße vorn oder Gewicht auf der Bodenplatte. Der Schienentyp muss die Last tragen.

## Einkaufsliste

Eine Funktion `layout(parameter)` liefert alle Teile mit Lage und Länge. Daraus entstehen 3D-Ansicht und Einkaufsliste,
damit beide nie auseinanderlaufen. Die Liste enthält:

1. Profile: Artikelnummer, Stückzahl × Länge, Gesamtmeter
2. Verbinder: Winkelsätze, Nutensteine, Schrauben, Scheiben, Abdeckkappen (2 Winkel je Trägerende, im Master prüfen)
3. Rollen oder Stellfüße mit Befestigung
4. Platten: Zuschnitt mit Ausklinkungen (DXF zum Fräsen oder Sägen)
5. Plexiglas: Zuschnitt, Scharniere, Griff, Magnet, Dichtung
6. Auszüge: Schienenlänge, Schrauben, Zuschnitte der Kästen
7. Druckteile von uns: Leisten, Wangen des Spulenauszugs, Griffe, Kappen (stützenfrei, wie immer)

Downloads: CSV, Bauanleitung, DXF der Platten, STL der Druckteile, STEP des Tischs. Preisspalte zum Selbst-Eintragen,
weil item ohne Anmeldung keine Preise zeigt.

## Fahrplan

1. **Teile festlegen**: `spec/table_spec.md` + `spec/table_params.json`, jedes Kaufteil mit Artikelnummer und Maßen.
2. **SolidCraft-Master** `Printer_table_v1.sc` (2026-12-11 gebaut, `../solidcraft/`): Optionen als Konfigurationszeilen.
3. **Generator** `web/` (2026-12-11 gebaut, Jan prüft): neuer Abschnitt „Werkstatt“ auf der Seite, 3D-Ansicht, Einkaufsliste, Downloads, Deutsch/Englisch.
   Maße gegen den Master geprüft.
4. **Druckteile** (2026-12-11 gebaut): Scharnier, Griff, Türmagnet, `../spec/fittings_spec.md`; Jans Passungstest steht aus.
   Dazu auf Jans Wunsch die Schublade für Prusa USS Dryboxen. Später möglich: direkt aus der Schublade drucken (PTFE-Auslass der Box).
5. **Veröffentlichen**: `npm test`, Push nach Jans Freigabe (2026-12-11, 570465c).
6. **Nach Jans Aufbau** (2026-12-25): Tischplatte steht vorn bündig mit den Fronten über (17 mm), obere Front verdeckt den Rahmen,
   Aufteilung der Schubladen (gleichmäßig / eigene Höhen), Vorlage „Schubladenschrank“. Danach: Schubladen ab 100 mm (mit Winkeln die
   oberste ab 120), Fronten mit wählbarem Seitenrand (4 mm für Schränke nebeneinander), die Breite zählt mit der Umhausung, und die
   Tischplatte deckt die Wände des Unterbaus ab.
7. **Serienbau** (Jan, 2026-12-25): Griffe mit Gewindeeinsätzen M5 × 9,5 (Loch 6,5), Plattenlöcher 100 mm von den Pfosten, gedruckte
   Bohrschablonen je Ecke und Nutensteinleisten (`../spec/jigs_spec.md`). Eine Lehre für die inneren Schienen am Kasten braucht Jan nicht mehr.
8. **Bauanleitung** (2026-12-26): Schritt für Schritt mit Teilecodes, Nahaufnahmen mit Maßen, Checkliste und Etikettenbogen.
9. **Druckerschrank** (Jan, 2026-12-26): höher (bis 1500), ein Druckerboden für einen zweiten Drucker, darunter wahlweise keine
   Schublade, eine Filament-Schublade (Spulen hochkant) oder eine Drybox-Schublade; die Schublade bestimmt die Höhe des Bodens.
   Drucker offen (CORE One, CORE One L, später vielleicht MK4S): Die Seite zeigt die lichten Maße des Fachs und welcher passt.
   Seiten- und Rückwand optional, Türen optional (Tür unten „keine“), Kabeldurchlass in der Rückwand, gedruckte Wandhalter.
   Regeln: `../spec/table_spec.md`, Abschnitt „Printer cabinet“.
10. **Platten von unten** (Jan, 2026-12-27; die Wandhalter haben sich bewährt): wahlweise gedruckte Plattenwinkel (PC oder PA) in
   der inneren Nut der Träger, von unten Holzschrauben in die Platte, oben keine Schraubenköpfe. Für Tischplatte, Druckerboden und
   Mittelplatten; die Bodenplatte (von unten nicht erreichbar) und das Plexiglasdach bleiben von oben verschraubt. Die Platte liegt
   weiter auf den Trägern, die Winkel tragen kein Gewicht. Holzschrauben (Jans Wahl). Statik: `../spec/fittings_spec.md`, „Plate bracket“.
11. **Sammellisten** (Jan, 2026-12-27; der Plattenwinkel passt): Schränke speichern, in Listen mit Stückzahl legen, daraus eine
   Gesamteinkaufsliste, ein Stangenplan für alle Profile und ein Sägeplan je Plattenmaterial. Jans Wahl: selbst sägen, Faserrichtung
   beachten (Sichtteile behalten sie); Kleinteile mit Reserve und Packungsgröße; Stangen als günstigste Mischung der Längen; Reste
   im Lager eintragen und zuerst verbrauchen. Regeln: `../spec/table_spec.md`, „Lists of tables“. Später: gemeinsamer Etikettenbogen,
   Druckteile mit Gramm und Druckzeit, Bestellliste nach Händler.

## Teilekatalog

Recherche vom 2026-12-11; „?“ = nicht auf einer Produktseite geprüft. Link zu einem item-Artikel:
`https://www.item24.com/de-de/x-<ID>`, ID = Artikelnummer ohne Punkte und führende Nullen (0.0.026.18 → 2618).

| Teil | item-Artikel | Daten |
|---|---|---|
| Profil 8 40x40 leicht | 0.0.026.33 | 1,74 kg/m, Nut 8 offen, Lippe 4,5, Tiefe 12,25, Kernbohrung ⌀6,8, Ecke R4 |
| Winkelsatz 8 40x40 | 0.0.411.15 | Winkel, Kappe, 2 Schrauben M8x18, 2 Scheiben, 2 Nutensteine |
| Nutenstein 8 St, einschwenkbar | M8 0.0.026.18, M6 0.0.026.23, M5 0.0.420.05 ? | nachträglich einsetzbar |
| Abdeckkappe 8 40x40 | 0.0.026.01 | schwarz |
| Lenkrolle D75, Doppelbremse | 0.0.420.16 | Höhe 97, Loch ⌀10,5, 60 kg |
| Lenkrolle D100, Doppelbremse | 0.0.602.40 | 80 kg, Höhe ? |
| Stellfuß D40 M8x60 | 0.0.364.68 | in die Kernbohrung, 1500 N |
| Scharnier 8 Scheibe/Profil | 0.0.488.96 | Spalt 4 mm, Schrauben nur für die Profilseite dabei |
| Griff PA 120 | 0.0.391.35 | dazu 2 Nutensteine V M5 0.0.480.54 + M5x14 0.0.655.04 |
| Kugelschnäpper / Magnetverschluss | 0.0.388.20 / 0.0.196.48 | 75 N / 45 N |
| Einfassprofil 8, 4–6 mm | 0.0.495.06 | hält die Scheibe in der Nut, Meterware |

Vollauszug: 45–46 mm hoch, 12,7 mm je Seite, 40–45 kg, Längen 250–750 mm in 50-mm-Schritten
(Hettich KA 5632, SO-TECH KV1-45-H45). Scheibe in der Nut: lichte Öffnung + 18 mm, Passungstest nötig.

Rollen: Gewinde M8 (⌀6,8 ist das Kernloch dafür). Schraube und Scheibe zum Loch ⌀10,5 im Master festlegen.

### Offene Preise (kompatibel, I-Typ Nut 8)

| | Dold Mechatronik (brutto) | Motedis (netto) |
|---|---|---|
| Profil 40x40 leicht | 17,90 €/m | 15,92 €/m auf Maß |
| Schnitt | 1,00 € (vermutlich je Stück) | nicht genannt |
| Winkelsatz mit Kappe | 3,17 € | Einzelteile |
| Lenkrolle 75 mit Bremse | 5,36 € ? (100 mm hoch) | 4,94 € (100 mm hoch) |

Überschlag mit Dold, 800×600×900, 1 bis 2 Winkel je Trägerende, ohne Platten, Plexiglas, Auszüge, Versand:
Basis (A) 8,1 m, 12 Schnitte, 16–32 Winkel: rund 230–280 €. Vollausbau oben (C) 17,7 m, 24 Schnitte, 40–80 Winkel: rund
490–620 €. Zum Vergleich: das Vorbild „PrintBase 700“ kostet ab 435 € ? (700 × 700, MDF-Platte, ohne Umhausung).

### Drucker (B × T × H in mm)

| Drucker | Maße | Gewicht | Folge |
|---|---|---|---|
| Prusa XL mit Gehäuse | 700 × 720 × 900 | 44–49 kg | Tischtiefe ab 750; in unserer Umhausung 800 × 800 |
| Prusa XL ohne Gehäuse | 504 × 660 × 535 ? | 28–34 kg | Tischtiefe ab 700, in unserer Umhausung 800 |
| CORE One | 415 × 470 × 555 (mit Display) | 22,5 kg | Druckerfach ab 585 lichte Höhe |
| CORE One L | 469 × 521 × 635 | 22 kg | passt auf 600 Tiefe, in der Umhausung knapp; Druckerfach ab 665 lichte Höhe |
| X1C mit AMS | 389 × 389 × 681 | 19 kg | Umhausung rund 850 hoch, damit der AMS-Deckel aufgeht |

Abstände hinten und seitlich (Luft, Kabel) haben wir für CORE One L und X1C nicht gefunden.
