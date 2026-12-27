# Parametric printer table: construction rules

Master: `D:\CreativeProjects\Solidcraft_Models\Printer_table_v1.sc` (snapshot `../solidcraft/printer_table.sc`), built by
`../solidcraft/table_gen/gen.py`, checked by `check_sc.py` (108 cases, 2026-12-25). Decisions, parts and prices: `../concept/KONZEPT.md` (German).

Axes: origin on the floor in the middle, X = L (front width), Y = B (depth, front at −Y), Z up. All mm.

| Parameter | Default | Meaning |
|---|---|---|
| `LA`, `B`, `H` | 800, 800, 900 | width (the whole table's, with the enclosure), depth (the frame's), height to the table top's upper face |
| `L` | `LA − 2·ts` | the frame's width; `ts` = `max(ob·ta, uw·tw, ua·ta)`, the side panels' thickness (Jan, 2026-12-25) |
| `uw`, `ua`, `to` | row, row, 1 | wooden / acrylic walls below; 1 = the table top covers the lower walls (no top enclosure): `tx` at the sides and the back |
| `fs` | 1 | the drawer fronts' margin at each side, measured from the whole width (4: room between cabinets side by side) |
| `hu` | 850 | clear height of the top enclosure |
| `sd` | 150 | height per drawer, ≥ 100; with brackets the top one ≥ 120 |
| `ov` | `1 + tf` = 17 | how far the table top stands out at the front: flush with the drawer fronts (Jan, 2026-12-25) |
| `c2`, `hf`, `k1`, `k2` | row, 160 | drawer cabinet: 1 = drawer 2 has its own height `hf`; heights of drawers 1 and 3 (`k1`, they share the rest) and 2 (`k2`) |
| `hm` | `zO − nd·2·sd − nx·hx` | upper face of the middle plate |
| `tp`, `ta`, `tw` | 18, 5, 6 | thickness of the plates, the acrylic, the wooden walls |
| `hc`, `gw` | 100, 45 | castor height; post end to the bottom frame (room for the brackets) |
| `hx` | 265 | height of a drybox drawer |
| `a1` to `a5` | 0 | how far drawer 1, drawer 2, the spool pull-out, the drybox drawer, the cabinet's drawer 3 stand open (display only) |
| `ob`, `nd`, `nx` | row | 1 = posts run through; two drawers; a drybox drawer (set by the configuration rows) |

Rows: Basis, Filament-Tisch, Schubladen, Drybox-Schublade, Umhausung oben, Unterbau geschlossen, Unterbau Plexiglas, Vollausbau,
Schubladenschrank, Schubladen eigene Höhen. Each switches timeline folders (Mittelebene, Schubladen, Drybox-Schublade, Schubladenschrank, Spulenauszug, Umhausung oben, Wände unten Sperrholz, Wände unten Plexiglas, Unterbau geschlossen).

## Frame

- Posts (4): `H − tp − hc`; with the top enclosure `H + hu + 40 − hc`.
- Beams butt between the posts: `L − 80` (2 per level), `B − 80` (2 per level, plus 2 per drawer and 2 for the spool pull-out).
- One bracket 40×40 per beam end, **under** the beam (above it lies a plate). That is why the bottom frame sits `gw` above the post ends.
- Post ends: M8 thread in the core bore (⌀6.8) for castors or feet.
- Alternative without brackets (Jan taps and drills himself): M8 thread in the beam's core, M8 button head in the post's
  slot, ⌀7 access hole through the post. Same geometry; suppress the folder "Winkel". The generator's parameter `joint` = `screw`; not drawn in the master.

## Plates, drawers, acrylic

- The width `LA` is the whole table's: with an enclosure (top panes, lower walls) the frame is `2·ts` narrower, so tables side by
  side touch with their panels (the castors' swivel plates, ⌀50 on the 40 posts, stand out 5 mm). With lower walls and no top
  enclosure the table top covers the walls (`to`): `(L + 2·tx) × (B + ov + tx)`, flush at the sides and the back.
- Plates `L × B`; corners notched 41×41 around the posts (the table top only when the posts run through). The table top stands
  out `ov` at the front (`L × (B + ov)`); over it the upper door starts 2 mm above the plate instead of 10 mm below its top (when `ov` > `gd`). ⌀6.6 holes over
  the beams' slots, `ph` = 100 from the posts' inner faces (Jan, 2026-12-25: one drill template and one slot-nut strip for every size; the roof alike).
- Drawers: the slide (45 high) sits on a beam of its own, centre `hp` = 65 above the drawer zone's bottom; its brackets hang
  under it, 5 above the zone's bottom. Box outside `L − 106`, its walls end 10 below the zone's top (`h − 25`); the top drawer's
  50 below it (`h − 65`), under the brackets of the table frame's front beam. Then the top one's slide sits lower, `hp` =
  `min(65, h − 75)`, below the table frame's brackets, its own brackets hanging up to 15 into the zone below, beside the drawer
  there (that one ≥ 100: its beam ends 15 below). The box's walls cover the slide by 2.5. So every drawer ≥ 100 and with brackets the top one ≥ 120
  (140 when a plate lies right below it: one drawer and no drybox drawer). Screwed (no brackets): every box `h − 25`, `hp` 65.
  Slide length `floor((B − 50)/50)·50`, 250–700. Fronts lie in front of the posts (they hide the brackets), 3 mm apart, and span the
  whole width less `fs` at each side (over the enclosure's edges); the top front reaches up to 3 mm below the table top and hides
  the top frame. Handles in the middle of the front, but their screws at least 12 mm inside the box's front wall (low top drawers, the lowest front of a cabinet).
- Drawer layout (generator `layout`; Jan, 2026-12-25): `fixed` (all `sd`, a middle plate below), `even` (they fill the base down
  to the bottom plate, equal heights) or `custom` (any drawers with their own height `h1`–`h6`, the others share the rest evenly; with all
  of them fixed, as `fixed`). Drybox drawers keep 265 and sit below. When they fill the base: no middle plate, no spool pull-out, no lower
  doors (the closed base is walls only), and the lowest front reaches down to the bottom frame's underside. Minimum heights: see Drawers.
  Master: folder "Schubladenschrank" with three drawers (rows Schubladenschrank: even, with plywood walls; Schubladen eigene Höhen: drawer 2 `hf`).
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

## Printer cabinet (Jan, 2026-12-26)

A second printer below the table top: a printer shelf (a full frame with a notched plate, its top `hS`), one printer on it and one on
the table top. The printers are not fixed (CORE One, CORE One L, later maybe MK4S): the page shows the compartment's clear size
(`L − 80` between the posts, `B`, `zO − hS` up to the table frame) and which listed printers fit with 30 mm above them (Prusa's FAQ,
2026-12-26: CORE One 415 × 470 × 555 with the display, 22.5 kg; CORE One L 469 × 521 × 635, 21.9 kg). The compartment is at least 200.

- Below the shelf (generator `shelf_under`, master `fi` / `dx` / `fo`): nothing, a filament drawer or a drybox drawer; no other pull-outs or
  middle plates then. The drawer sets the shelf's height: as low as it goes (`shelf_auto`), the drawer's zone from the bottom plate
  up to the shelf frame's underside, or higher (`hs`; a filament drawer grows with it, a drybox drawer hangs below the shelf). Without a
  drawer the shelf lies at `hs` (at least 60 above the bottom plate).
- Filament drawer: 200 mm spools stand upright, axes along the width, pitch 72 × 205: `floor((L − 130)/72)` per row,
  `floor((SL − 24)/205)` rows (9 × 3 at 800 × 800). Bottom 12 mm, so its walls are 6 lower than a drawer's; zone `9 + 12 + 200 + 50`
  = 271 with brackets (the spools' tops 50 below the shelf frame, under its brackets, as a top drawer's walls), `+10` instead of `+50`
  screwed. Full (27 spools, about 34 kg, plus the box) it is above 45 kg: the page warns and says how many spools the slides carry.
- Drybox drawer below the shelf: as above (zone 265). Both fronts reach up to 3 mm below the shelf's top (a lip in front of the
  printer) and, when the drawer stands on the bottom plate, down over the bottom frame.
- Lower walls and doors: the walls run from the bottom frame to the table top as before; the lower door (now also "none": walls
  only) stands in front of the compartment, from 1 mm below the shelf's top (2 mm above the drawer's front) or, without a drawer,
  from 15 over the shelf's beam, to 15 over the table frame. Its lower magnet holders stand on the shelf, the upper ones hang under
  the table frame. The back wall gets a cable hole ⌀60 (drilled, not drawn), its centre 50 above the shelf, in the middle.
- A wooden back wall that is wider and higher than 1220 at once does not fit on one sheet: the page says so (height now up to 1500).
- Tipping counts both printers (`load`, `load2`). From `H ≥ 1.5·B` without a wall mount the page warns: a printer high up sways.
- Wall mount (`anchor`, `gap`): two printed brackets (`jigs_spec.md`) on the uppermost surface's two back screws (the plates' bolts,
  `ph` from the posts): table top, roof, or the top frame itself (then a slot nut). Profile: flat leg 8 from 20 in front of the screw
  to the wall, wall leg 8 × 60, gusset `min(14, reach − 15)` that keeps clear of the washer; reach = 20 + the plate's or walls'
  overhang at the back + `gap`. Screw M6 through the bracket and what it stands on, 8–12 into the slot; a 6 mm wall screw with plug.
  With the mount the tipping warning is left out.
- Master: folders "Druckerboden", "Filament-Schublade", "Drybox unter Druckerboden", "Druckerfach Türen", "Wandbefestigung"; rows
  Druckerschrank Filament (walls of plywood, doors, brackets), Druckerschrank Drybox, Druckerschrank offen (`hs`, acrylic, doors).

## Plates from below (Jan, 2026-12-27)

- Option `plate_fix` (`top` default / `below`): the table top, the printer shelf and the middle plates are held from below by printed
  plate brackets (`fittings_spec.md` "Plate bracket"), one under each of the plate's 8 bolt positions (`ph` from the posts), on the
  beam's inner face: tongue in the inner slot, M6×20 into a swivel-in slot nut, a pan head wood screw 4 × `l` up into the plate
  (`l` = 16 / 20: at most `tp + 2`, at least 10 in the wood). The plates have no holes then, the table top but its two at the back
  when the wall brackets stand on it (they bolt through it into the top slot). Drill templates only for plates with holes.
- The bottom plate (nothing to reach it from below) and the acrylic roof stay screwed from above.
- The plate lies on the beams as before: its load goes into them, the brackets only hold it down and in place.
- Master: the holes in folders "Tischplatte von oben" (six), "Tischplatte hinten" (two), "Mittelplatte von oben", "Druckerboden von
  oben"; the brackets (profile without tongue and holes, as the generator) in "Winkel Tischplatte", "Winkel Mittelplatte", "Winkel
  Druckerboden"; rows "Platten von unten" (drawers) and "Druckerschrank von unten" (filament drawer, wall brackets).

## Lists of tables (Jan, 2026-12-27)

- Page tab "Lists" (`web/table/lists.js`, data and plans `web/src/collect.js`, `web/src/nest.js`): save the table set up on the
  left under a name; lists hold saved tables (by reference: overwriting one changes every list) with a count each; codes A, B …
  by position, every part labelled `<code>-<part code>` (B-P3). Stored in the browser (`printer-table-lists`), export/import as JSON
  (import: tables and lists by id join ours, the file's stock and rests replace ours).
- Shopping list of a list: the tables' rows summed (same text and values = same row); profiles and boards come from the plans as
  whole bars and sheets. Small parts (screws, slot nuts, brackets, magnets, washers, inserts) get a reserve, 5 % and at least 2 by
  default, then round up to a pack size the user enters (inserts: 50). Prices: the table list's, by row id; bars and sheets: the stock's.
- Bars (Jan: buy whole bars, a mix of lengths): stock lengths with prices (2 / 3 / 6 m), kerf 3, optional end cut; rests in store
  first (best fit), then first or best fit decreasing per opening length, the emptiest bar emptied into the others, each bar as the
  cheapest length that holds it; cost = price, else the others' price per mm, else the length (least length bought).
- Sheets (Jan: he saws himself, grain matters): per material (wood of each thickness, MDF, acrylic; 6 mm drawer bottoms and walls
  share poplar plywood) stock sizes with prices, grain along the length; table top and plates, fronts, wooden walls and spool cheeks
  keep the grain, the other parts may turn (no grain: MDF, acrylic, coated chipboard; switchable). Guillotine cuts only (track or
  table saw): Jylänki's guillotine packing over several orders (fixed and seeded shuffles), split rules and placement scores; each
  bought sheet repacked onto a cheaper size if one holds it. Kerf 4, trim 10 round a new sheet (rests: none). The cuts are recorded in
  a sawable order and numbered; a rest narrower than the blade makes an "edge" cut. Offcuts ≥ 100 mm show as rests.
- Rests in store (Jan: enter them, use them first): profile pieces and offcuts per material; "after sawing" takes the used ones out
  and puts the new ones in (bars from 200 mm, offcuts from 150 mm on both sides).
- Checks (`node/list_test.mjs`, in `table_test.mjs`): list = sum of the tables' lists (reserve, packs), every profile and board of every
  copy placed once inside its bar or sheet with a kerf between, fixed parts not turned, the cuts replayed in order free every piece
  (`node/nest_check.mjs`), rests reused, the store survives junk and a round trip, CSV and print plan in both languages.

## Open

- The generator checks tipping (`tableEnv`); open: castor screw, cable outlets, plate screws as parts, the fittings' fit test.
