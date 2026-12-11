# Parametric printer table: construction rules

Master: `D:\CreativeProjects\Solidcraft_Models\Printer_table_v1.sc` (snapshot `../solidcraft/printer_table.sc`), built by
`../solidcraft/table_gen/gen.py`, checked by `check_sc.py` (41 cases, 2026-12-11). Decisions, parts and prices: `../concept/KONZEPT.md` (German).

Axes: origin on the floor in the middle, X = L (front width), Y = B (depth, front at −Y), Z up. All mm.

| Parameter | Default | Meaning |
|---|---|---|
| `L`, `B`, `H` | 800, 800, 900 | width, depth, height to the table top's upper face |
| `hu` | 850 | clear height of the top enclosure |
| `sd` | 150 | height per drawer, ≥ 140 |
| `hm` | `zO − 2·sd` | upper face of the middle plate |
| `tp`, `ta` | 18, 5 | plate and acrylic thickness |
| `hc`, `gw` | 100, 45 | castor height; post end to the bottom frame (room for the brackets) |
| `a1`, `a2`, `a3` | 0 | how far drawer 1, drawer 2, the spool pull-out stand open (display only) |
| `ob` | row | 1 = posts run through (set by the configuration rows) |

Rows: Basis, Filament-Tisch, Schubladen, Umhausung oben, Unterbau geschlossen, Vollausbau. Each switches timeline folders
(Mittelebene, Schubladen, Spulenauszug, Umhausung oben, Unterbau geschlossen).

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
- Panels lie outside the frame, rectangles with ⌀7 holes over the slots. In the slots they would hit the brackets.
  The upper side panels start at the table top's underside, the lower ones end there.
- Doors lie 4 mm in front of the posts (foam tape), left edge 31 mm from the table's side, on printed hinges.
- Printed parts are orange in the master: hinges and handles. They are placeholders in shape; the real ones come with the fit test.

## Open

- The generator checks tipping (`tableEnv`); open: magnets, castor screw, cable outlets, hinge design, plate screws as parts.
