# Gridfinity battery boxes (for Jan's 6 × 5 Rugged Case)

Jan's request (2026-12-13): AA and AAA cells for his Rugged Case 6 × 5 × 6, set "like bottles in a crate" with room to
take them out again, plus one plain box along the whole right side. Jan printed the whole set, and it fits well
(2026-12-15). After that he also wanted the AA standing, so there are two layouts: `lie6` and `stand7`.

| What | Where |
|---|---|
| Parameters, parts (`parts`) and layouts (`layouts`) | `battery_params.json` |
| Geometry | `../web/src/battery.js` |
| Builds | `../web/node/battery_build.mjs` |
| Fit in the closed case | `../web/node/battery_case_fit.mjs <layout>` |

## Decisions

- **Layout `lie6` (2026-12-13): the case stays 6 units high, and AA lie flat.** An upright AA (50.5 max) needs about 52.6 above the case floor. A
  6-unit case has 45.3 up to the lid frame and 47.8 up to the window. AAA (44.5) fit standing up when their pocket
  floors sink into the feet (z 0.8). The other option was to reprint the base 7 units high. Jan chose to keep it.
- **Layout `stand7` (2026-12-15): the base is reprinted 7 units high, and AA stand.**
  - The lid, window, latch and seal of a 7-high case are exactly those of the 6-high one, moved up 7. They depend
    only on top − split, and `battery_case_fit.mjs` checks this with exact cuts. Jan keeps his lid.
  - `aa_stand_5x3x3` replaces the two trays. It holds a 2 × 2 block of AA per cell, 60 AA instead of 40.
  - The pockets are round like the AAA box (Jan's choice). The other option was square cells with thin walls, like his
    earlier crate.
  - The AAA box and the accessory box stay as they are.
  - The 7-high base is `Gridfinity_Rugged_Case_6x5x7_Base.stl`: `node node/build.mjs 6x5x7 --parts Base` builds it into
    `export/web/6x5x7/print/`, and the generator site gives the same file.
- **Layout (front = −Y, the latches):**
  - The right column (+X) holds a plain 1 × 5 × 6 accessory box.
  - The back holds an AAA box 5 × 2 × 3 with 90 AAA.
  - The front holds two AA trays 5 × 3 × 3, stacked, with 2 × 20 AA.
  - Jan confirmed this split (40 AA, 90 AAA) on 2026-12-13. Other splits would be, for example, a 5 × 5 tray with
    30 AA, or a 5 × 1 AAA box with 45 AAA.
- **AAA web of 0.5 mm** (Jan: 0.4–0.5 is enough). This gives 3 × 3 = 9 per cell instead of 4. The middle cell of each
  3 × 3 block is easiest to take out after a neighbour is out.
- **AA trays are 3 units (21 mm) high, so two stack.** The lower tray's cells are held down by the upper tray's feet.
  The upper tray's cells are held down by the lid.

## Common rules

- Every box is a standard box from `src/bin.js` (no magnets). Its floor slab is raised to the fill top
  F = T − 0.85 (T = 7h), the same rule as the tool insert: a box stacked on top seats at T − 0.35.
- All fits use the IEC 60086 maximum sizes: AA Ø14.5 × 50.5 (R6/LR6), AAA Ø10.5 × 44.5 (R03/LR03). Clearance is 0.3 on
  the diameter radius.
- **Overhangs:**
  - The only overhangs are the standard Gridfinity feet, and their 45° faces print without support.
  - With `--dont-support-bridges` off, PrusaSlicer's automatic supports also catch the 0.5 mm bridges between the
    feet. That is why the check runs with `--dont-support-bridges`.
  - What remains are the notches where two feet meet the outer wall. The reference box `reference/bins/std_3x2x6.step`
    has the same notches, and they print without support like any Gridfinity box.
  - Count only G1 moves with X or Y. A de-retraction (`G1 E.8`) right after a support section looks like a single
    support move inside the part.

## Standing cells (AAA box, AA box)

- **Block:**
  - Each cell holds an n × n block of round pockets: Ø = d + 2·clearance, pitch = Ø + web.
    - AAA, 3 × 3: Ø 11.1, pitch 11.6.
    - AA, 2 × 2: Ø 15.1, pitch 15.6. A 3 × 3 block would reach 23.15, and the foot allows 17.80.
  - The block is centred on the cell.
  - The pockets run from `floor_z` 0.8 (inside the foot, 0.8 above its underside) up through F.
- **Limits per cell:**
  - Pocket reach ≤ foot half-width at z 0.8 minus `foot_wall`: AAA 17.15, AA 15.35, limit 17.80.
- **Lid, for a case `case_z` units high:**
  - The lid frame underside is at 7·case_z + 3.3, and the window seat at 7·case_z + 8.8 − 1.2 − window_t − window_gap.
    The window seat is conservative: the cells measured 0.2 more play.
  - A cell that ends less than `lid_margin` below the frame stands into a window opening. Its reach must then be at
    most half the opening (35.7) minus `lid_margin`, which is 17.35 (AAA in a 6-high case: 16.85).
  - Every cell must end at least `lid_margin` below the window seat.
  - Example: AA end at 0.8 + 50.5 = 51.3. That is 3.5 above the window of a 6-high case (47.8), and `standEnv` reports
    it as a problem. It is 1.0 below the frame of a 7-high case (52.3).
- **Height:**
  - AAA end at 0.8 + 44.5 = 45.3, which is the frame underside of a 6-high case.
  - Every cell stands under a window opening anyway, so the measured play is to the window.
- **Grip:** F = 20.15 (3 units), so each AAA sticks out 25.15 mm and each AA 31.15 mm.
- `clearance` can be an array per block row; the fit piece uses `[0.2, 0.3, 0.4]`.

## Lying cells (AA tray)

- **Troughs** run along Y, two per cell at x = ±a from the cell centre.
  - a = min(pitch/2, ax − R − chamfer − cell offset) = 8.8. The outermost cells limit it.
  - Section: a half-round R = d/2 + clearance = 7.55, then vertical sides, then a 0.6 chamfer at F.
  - Trough floor zt = 5.0 (bridge) + 0.6 = 5.6, so the floor stays solid over the gaps between the feet.
  - Length = l + 2·end_gap = 51.5.
- **Seesaw:**
  - Under one end of each trough sits a pit: the trough section dropped 3 mm over 12.5 mm.
  - Pressing that end into the finger dish turns the cell by atan(3/12.5) about the pit edge, and the other end rises
    about 9.6 mm out of the trough.
  - The pit lies inside one foot (pit bottom 2.6 ≥ the foot's lower chamfer), at least `pit.foot_wall` 0.8 from the
    foot's outline.
- **Relief:**
  - The trough end at the pit leans outward by 0.28 mm per mm of height, so the cell's turning upper corner does not
    jam.
  - It starts 0.6/0.28 below zt and reaches E = 0.6 + 0.28·(F + 1 − zt) = 4.95 at the top.
  - Each cell row gets one relief over both troughs of the cell, so no thin fin is left between them.
- **Finger dish:**
  - One stadium per cell and row, Ø18, 4 deep, centred 7 mm beyond the pit end, over both troughs.
  - At the outermost troughs it stops flush with their outer side.
- **Rows** (`placeRows`):
  - Rows run along Y.
  - Up to two rows: exhaustive search in 0.1 steps. More rows: greedy.
  - The search maximises the pit's slack inside a foot. The score is min(slack, 3) − 0.01·|centre|.
  - Facing ends keep the sum of their reliefs apart (at least `row_gap_min`).
  - 5 × 3 gives 2 rows. Their pit ends are at the outer ends, so the cells rise in the middle of the tray.
- **Stack:**
  - The upper tray seats on the lower tray's lip at 20.65.
  - The lower tray's cells (top 20.1) are 0.55 below the upper tray's feet.

## Checks (2026-12-13, AA box and 7-high base 2026-12-15)

**Build** (`node node/battery_build.mjs`): all parts are closed meshes and watertight (`stl_check.py`).

| Part | Contents | Volume | PrusaSlicer, XL, PLA, 15 % infill |
|---|---|---|---|
| `aaa_box_5x2x3` | 90 AAA | 174.2 cm³ | 8 h 37 min, 128 g |
| `aa_stand_5x3x3` | 60 AA standing (layout `stand7`) | 305.2 cm³ | 8 h 56 min, 167 g |
| `aa_tray_5x3x3` (print 2) | 20 AA | 284.9 cm³ | 7 h 41 min, 166 g |
| `accessory_box_1x5x6` | — | 74.6 cm³ | 2 h 43 min, 62 g |
| `fit_aaa_1x1x3` | 9 AAA, clearance 0.2 / 0.3 / 0.4 per row | 17.7 cm³ | 58 min, 14 g |
| `fit_aa_1x2x3` | 2 AA, one seesaw | 46.2 cm³ | 1 h 9 min, 26 g |
| Case base 6 × 5 × 7 | — | 287.4 cm³ | 12 h 14 min, 272 g (6 high: 11 h 22 min, 255 g) |

The 7-high base has the same support spots as the 6-high base Jan printed: 7549 moves in the same 38 places, all
below z 3.4.

The AA box has the same supports as the AA tray: only the foot notches at the outer wall.

**Closed case** (`node node/battery_case_fit.mjs <layout>`, window 1.6). Reports go to
`export/battery/case_fit_<layout>.md`.

Positions (case frame):

| Part | Position |
|---|---|
| Accessory box | (105, 0) |
| AAA box | (−21, 63) |
| AA box or AA trays | (−21, −42); the trays at z 0 and z 20.65 |

Results in both layouts:

- Every box is free of the lid and the base when lifted 0.01 mm.
- In `lie6` the upper tray stands on the lower one: free at 0, touching 0.06 lower.
- The maximum-size cells overlap nothing in their pockets, nor the lid or the window.
- In `stand7` the lid, window, latch and seal are identical to the 6-high case (both exact cuts 0).

Lifting the cells until they touch:

| Layout | Cells | Touch after | Against | Stay in because |
|---|---|---|---|---|
| `lie6` | AAA | 2.75 mm | window | pockets are 19.35 deep |
| `lie6` | Lower AA | 0.60 mm | upper tray | — |
| `lie6` | Upper AA | 4.60 mm | lid | troughs are 14.55 deep |
| `stand7` | AAA | 9.75 mm | window | pockets are 19.35 deep |
| `stand7` | AA | 3.75 mm | window | pockets are 19.35 deep |

## Open

- The `lie6` set is printed and fits (2026-12-15).
- `stand7`: print the 7-high base and `aa_stand_5x3x3`. The AA pockets use the AAA box's clearance 0.3, so there is
  no separate fit piece.
- Not yet on the site (`models.json`): these are one-off STLs for Jan's case. A generator page would expose x/y, the
  cell type, n per cell and the web.
