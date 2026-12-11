# Parametric printer table: construction rules

Master: `D:\CreativeProjects\Solidcraft_Models\Printer_table_v1.sc` (snapshot `../solidcraft/printer_table.sc`), built by
`../solidcraft/table_gen/gen.py`, checked by `check_sc.py` (55 cases, 2026-12-11). Decisions, parts and prices: `../concept/KONZEPT.md` (German).

Axes: origin on the floor in the middle, X = L (front width), Y = B (depth, front at −Y), Z up. All mm.

| Parameter | Default | Meaning |
|---|---|---|
| `L`, `B`, `H` | 800, 800, 900 | width, depth, height to the table top's upper face |
| `hu` | 850 | clear height of the top enclosure |
| `sd` | 150 | height per drawer, ≥ 140 |
| `hm` | `zO − nd·2·sd − nx·hx` | upper face of the middle plate |
| `tp`, `ta`, `tw` | 18, 5, 6 | thickness of the plates, the acrylic, the wooden walls |
| `hc`, `gw` | 100, 45 | castor height; post end to the bottom frame (room for the brackets) |
| `hx` | 265 | height of a drybox drawer |
| `a1` to `a4` | 0 | how far drawer 1, drawer 2, the spool pull-out, the drybox drawer stand open (display only) |
| `ob`, `nd`, `nx` | row | 1 = posts run through; two drawers; a drybox drawer (set by the configuration rows) |

Rows: Basis, Filament-Tisch, Schubladen, Drybox-Schublade, Umhausung oben, Unterbau geschlossen, Unterbau Plexiglas, Vollausbau. Each switches timeline folders
(Mittelebene, Schubladen, Drybox-Schublade, Spulenauszug, Umhausung oben, Wände unten Sperrholz, Wände unten Plexiglas, Unterbau geschlossen).

## Frame

- Posts (4): `H − tp − hc`; with the top enclosure `H + hu + 40 − hc`.
- Beams butt between the posts: `L − 80` (2 per level), `B − 80` (2 per level, plus 2 per drawer and 2 for the spool pull-out).
- One bracket 40×40 per beam end, **under** the beam (above it lies a plate). That is why the bottom frame sits `gw` above the post ends.
- Post ends: M8 thread in the core bore (⌀6.8) for castors or feet.
- Alternative without brackets (Jan taps and drills himself): M8 thread in the beam's core, M8 button head in the post's
  slot, ⌀7 access hole through the post. Same geometry; suppress the folder "Winkel". The generator's parameter `joint` = `screw`; not drawn in the master.

## Plates, drawers, acrylic

- Plates `L × B`; corners notched 41×41 around the posts (the table top only when the posts run through). ⌀6.6 holes over
  the beams' slots at `±L/4` and `±B/4`.
- Drawers: the slide sits on a beam of its own, centre 65 above the drawer zone's bottom. Box outside `L − 106`, box
  height `sd − 65`, slide length `floor((B − 50)/50)·50`, 250–700. Fronts lie in front of the posts (they hide the brackets).
- Spool pull-out: rows 175 apart and 110 higher each, zone 480 high, slides 600; spools per row `floor((L − 130)/72)`. Needs B ≥ 650.
- Drybox drawer (below the drawers, above the middle plate): zone 265, bottom 12 mm (about 35 kg of dryboxes), walls 88, full front, handle at the
  slides' height. The boxes stand upright, pitch 93 along the width and 224 along the depth: 7 × 3 at 800 × 800. 24 mm stay free
  above them (brackets hang 40 below the table frame; a box at the wall clears their slope by 3 mm).
- Prusa publishes no sizes of the USS Drybox. Used: 91 × 220 × 219 mm (upright: width, depth, height). Sources: photos with a caliper
  (https://imgur.com/a/RltY2P2: 90.3 mm thick with its rib, about 220 × 219) and the manual collection notice-facile.com (220 × 219 × 91).
  Full, one weighs about 1.65 kg (estimate). Slides for 45 kg carry about 21 of them; the page warns beyond.
- Panels lie outside the frame, rectangles with ⌀7 holes over the slots. In the slots they would hit the brackets.
  The upper side panels start at the table top's underside, the lower ones end there.
- The closed base's sides and back are plywood by default (Jan, 2026-12-11: hardly seen, and cheaper) or acrylic; its doors stay acrylic.
  Same holes; the back covers the sides' edges, so it is `L + 2·tw` wide. Poplar plywood 4, 6 or 8 mm, or white MDF 3 mm; M6×16, at 8 mm M6×20.
  Bought as sheets of 2440 × 1220 mm (`sheetsFor` in `shopping.js` counts them): one is enough for 800 × 800 × 900. Prices read that day:
  6 mm plywood 52.05 € and 3 mm MDF 20.50 € per sheet (Hornbach), 5 mm acrylic for the three panels about 130 € (Plattenzuschnitt24).
- Doors lie 4 mm in front of the posts (foam tape), left edge 31 mm from the table's side, on printed hinges.
- Printed parts are orange in the master: hinges, handles, magnet holders. Their outlines are simplified here; the parts: `fittings_spec.md`.

## Open

- The generator checks tipping (`tableEnv`); open: castor screw, cable outlets, plate screws as parts, the fittings' fit test.
