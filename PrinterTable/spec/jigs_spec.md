# Assembly aids of the printer table (Jan, 2026-12-25: for building cabinets in series)

Printed tools and helpers. The universal ones are print files from the fittings master (`../solidcraft/table_fittings.sc`, built by
`../solidcraft/fittings_gen/`); the drill templates depend on the table and are built by the page (`../web/src/jigs.js`, replicad in
the page's worker), checked against the master's body "Bohrschablone" (`../web/node/jig_check.mjs`, exact booleans). The page's
option `jigs` (default on) puts them into the ZIP and the build sheet.

## Plate screws (the rule they need)

Every plate (and the roof pane) is screwed over the beams' top slots, `ph` = 100 mm from the posts' inner faces (before: at ±L/4,
±B/4). So the holes lie at fixed distances from the corners at every size: 140 / 20 mm from a plain plate's corner. No hole in
the middle of long sides: it would need measuring again; the plates rest on the beams, 8 screws near the corners hold them.

## Drill template (one per kind of corner)

Only for plates with holes: with plates from below (`plate_fix`, `table_spec.md`) the bottom plate's, and the table top's
back template when the wall brackets stand on it (its back holes only; `drill_template_top_back.stl`).

- An L-shaped plate 8 mm thick with two guide holes ⌀6.8 (for a 6.6 mm drill; countersink afterwards), and two fences 6 thick that
  reach 12 below it along the plate's two edges. Template frame: the corner at the origin, edges along +x and +y.
- Holes at (sx + 140, sy + 20) and (sx + 20, sy + 140); sx, sy: how far the plate stands out beyond the frame at that side and at
  that front / back. Bottom and middle plates: 0, 0 (also notched: the fences start 45 beyond the corner, past the 41 mm notch).
  Table top: sides `tx` (over the lower walls), front `ov`, back `tx`.
- With sx = sy a template fits all four corners (turned); else the page makes a left and a mirrored right one (the table top's
  front corners) and one for its back. Names: `drill_template_plates.stl`, `drill_template_top.stl`, `drill_template_top_front_left.stl`, …
- Prints upside down (its top on the bed, the fences up): only vertical walls, no supports; about 2 h and 58 g (Prusa XL, 0.2 mm).
- `node table_test.mjs` puts every template on every plate's corner: its holes meet the plate's holes, its fences lie on the edges.

## Slot-nut strip (`slot_nut_strip.stl`)

115 × 7.8 × 2.5 mm (width as the hinge's ribs `nb`, 2.5 deep in the slot opening like them), holes ⌀6.8 at 55 and 100 mm from
its end. It lies in the beam's top slot above the slot nut, its end against the post: the nut goes under the hole 100 mm from
the post, the plate's screw passes through. The other hole serves the door magnets' screws (95 mm from the table's side).
It stays in (one per screw: the shopping list counts them). 8 min, 2.3 g.

## Wall bracket (`wall_bracket_<gap>mm.stl`, built by the page per table; Jan, 2026-12-26)

Two per table, on the uppermost surface's two back screws (the plates' bolts at `ph` from the posts), against tipping. An L of 8 mm
legs, 40 wide: the flat leg from 20 in front of the screw back over the plate's (or the walls') edge to the wall, the wall leg 60
high, a gusset `min(14, reach − 15)` in the corner that stays clear of the screw's washer. Its reach follows the distance to the
wall (`gap`) and the overhang at the back, so the page builds it (`anchorSolid` in `web/src/jigs.js`, profile `anchorProfile` in
`table.js`). Printed lying on its side (profile on the bed, the width up): the layers lie in the plane it bends in. Holes M6
(6.6, through the flat leg) and for a 6 mm wall screw (6.5, through the wall leg, its centre 38 above the surface) are teardrops
with their tips up, so no support. Checked by `web/node/anchor_check.mjs` (exact volume and holes for ten tables, STLs into
`export/jigs/`) and `solidcraft/fittings_gen/check.py --jigs` (overhangs ≤ 45°, PrusaSlicer XL PETG without supports: about 18 g).

## Open

- A box jig for the slides' inner rails was planned and dropped: Jan no longer needs it (2026-12-25).
- Untested in print: whether the strip fits over Jan's slot nuts (a raised nut top would need a thinner strip).
