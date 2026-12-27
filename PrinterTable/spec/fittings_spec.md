# Printed fittings of the printer table: hinge, handle, door magnet, slot-nut strip, drill template, plate bracket

Master `../solidcraft/table_fittings.sc` (`D:\CreativeProjects\Solidcraft_Models\Printer_table_fittings_v1.sc`), built and checked by
`../solidcraft/fittings_gen/`. The print files lie in `../web/print/` (tracked; the page offers them). All print as they lie, without
supports, PETG or ASA (the enclosure gets warm). Not printed yet: Jan's fit test decides about the numbers marked *.

| File | Size | Print (Prusa XL, 0.2 mm) |
|---|---|---|
| `hinge_post_{4,5,6}mm.stl` (by pane thickness `ta`) | 35 × 24.5 to 26.5 × 34 | 34 min, 8 g |
| `hinge_door.stl` | 51 × 14 × 26 | 25 min, 6 g |
| `handle.stl` | 142 × 36 × 16 | 45 min, 16 g |
| `door_magnet.stl` | 12.5 × 29.6 × 20 | 19 min, 4 g |
| `slot_nut_strip.stl` | 115 × 7.8 × 2.5 | 8 min, 2.3 g |
| `plate_bracket.stl` | 34.5 × 29.8 × 24 | 23 min, 5.7 g (PETG; print PC or PA) |

The slot-nut strip and the drill template (body "Bohrschablone", parameters `jx`, `jy`; the page builds its own, checked against it)
are assembly aids: `jigs_spec.md`.
| `fit_test.stl` | 44 × 16.5 × 15 | 23 min, 6 g |

Frame: u = mm from the table's side inwards (post 0 to 40, slot at 20), e = mm in front of the post (pane from `gd` 4 to `gd + ta`).

## Hinge

- Two prisms that print standing, the same for left and right (turn them over). The post part is below, the door part rests on it
  with a washer between; the pin is an M5×70 cap screw from above with a lock nut. 34 + 1 + 26 = 61 mm high.
- Axis at u 31.5, e = `gd + ta + 7.5`; knuckle radius 6.5, bore 5.3*. The pane's hinge edge is at u 31.
- Post part: M6×20 into a slot nut (9 mm under the head), two ribs 7.8* wide and 2.5 deep in the slot against turning.
- Door part: 6 mm leaf on the pane's outside, two M5×20 at u 46 and 66 (15 and 35 mm from the pane's edge), washer and lock nut inside.
- Opens 180° (checked in the plane every 0.5°): pane to post part 1.0 mm, to the post 4.0 mm. At 90° the pane stands at u 39 to 45,
  so it leaves the opening clear; past 93° it reaches beyond the table's side.

## Handle

Bow for doors and drawers, 128 mm between its screws, prints on its side. Holes ⌀6.5, 14 deep, for heat-set inserts M5 × 9.5
(CNC Kitchen; 6.5 is Jan's proven size, 2026-12-25; before: ⌀4.2 core holes, tapped M5). Walls round them: 3.75 along the handle, 4.75
across. Doors: M5×16 with a washer from inside (10–11 mm into the handle); drawers: M5×40 through box wall and front (12 mm): both
pass the insert, the hole's 14 mm hold them.

## Door magnet

A holder for a ⌀10 × 3 magnet (pocket 10.2*), front 2.6 mm ahead of the posts; steel washers (M6, ⌀18 × 1.6) glued onto the pane meet it.
Two per leaf: one hangs under the beam above the door, one stands on the plate (or beam) below; M6 into the slot. At the side that
opens: 95 mm from the table's side (clear of the brackets), with two doors 17 mm beside the middle.

## Fit test

Three sizes, wider from the cut-off corner on: pin 5.2 / 5.3 / 5.4, magnet 10.1 / 10.2 / 10.3, rib 7.6 / 7.8 / 8.0.

## Plate bracket (plates screwed from below; Jan, 2026-12-27)

- An L that lies on its side for printing (the profile on the bed, 24 wide: all faces upright, layers in the plane of bending).
  Frame [u, d]: u from the beam's inner face inwards, d down from the beam's top (the plate's underside).
- Upright leg u 0–9, d `pg`–30, against the beam's inner face; tongue `nb` (7.8*) × 2.5 into the inner slot round d 20, through it
  ⌀6.4 for an M6×20 button head into a swivel-in slot nut (9 under the head, 11 in the slot, as the hinge).
- Flat leg d `pg`–`pg` + 5, u to 32, under the plate; gusset 5 in the corner; ⌀4.5 at u 24 for a pan head wood screw 4 × 16 / 20
  (countersunk heads would wedge the hole open).
- `pg` 0.2*: its top lies 0.2 below the beam's top, so the plate always rests on the beams (profile and print ± a few tenths); the wood
  screw pulls the flat leg up against the plate. Bending the leg 0.2 at u 24 (15 from the upright leg, 24 × 5, PC E ≈ 2 GPa) needs about
  90 N, 13 MPa in the leg: a light preload that may relax without harm.
- Statics: the plate's and the printer's weight go straight into the beams; the brackets carry none of it. Sideways: a printer shakes
  with some 10 N, friction of printer and plate on the beams holds some 150 N. Lifting: the whole table (64 kg) by its top, 8 brackets,
  80 N each: 80 × 15 = 1200 Nmm on 24 × 5² / 6 = 100 mm³, 12 MPa: PC holds 50–60, PA-CF more. The wall brackets bolt through the table
  top into the frame, not through these. Creep under the M6 (PA more than PC: it takes up water): tighten once more after a few days.
- PrusaSlicer (XL, 0.2 mm, PETG): no supports, 23 min, 5.7 g.
