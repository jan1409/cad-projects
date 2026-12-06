# Surface textures for the browser generators

A texture skin for parametric models: a height field laid onto a model's outer surface, made printable without
supports, then joined to the rest of the model's OpenCascade mesh. The Easter egg (`Easter/web/`) uses it first.
The code is our own: no code or images from other texture tools.

The modules are plain JavaScript on typed arrays. They run in a page's workers and in Node. `site/build.mjs` serves
them as `vendor/texture/`. Only a page's workers and app import them; they pass the functions to the model's own
modules as `T`, the way they pass replicad as `R`. The site copies those modules flat into `src/`, so they cannot
import `vendor/` themselves.

## Pipeline (surfaces of revolution)

1. **Profile.** The model samples its meridian at most `L` mm apart, as rows `{r, z, s, nr, nz, dr, dz}`: radius,
   height, arc length, the outward normal, and the direction a height moves a point. The egg's version is
   `egg.js eggProfile`.
2. **Grid** (`skin.js`). `ringGrid(rows, L)` places `nEq = 3·m·2^q` columns where the part is widest. Rows that get
   narrower halve their column count, at most once per row, through 2:1 transition strips. A row with `r = 0` is a
   pole. `gridTriangles` gives a watertight mesh with 3-fold symmetry and no welding.
3. **Heights** (`height.js`). `revolvedHeights(g, layer, anchor, edges)` samples a texture at `u = θ·N/2π`, where `N`
   is the number of cells around (a multiple of 3). The row coordinate `v` comes from the arc length: "uniform" gives
   rows of equal height, "conformal" gives square cells that shrink toward the ends. Then the print rules apply,
   once, on the final heights:
   - The texture fades out where a cell would get narrower than `wmin`.
   - A ramp cap lowers the amplitude where a ramp under a raised feature would get longer than `ramp` mm.
   - `raiseUnderneath` fills the overhangs.
4. **Overhang rule** (`overhang.js`). Points move radially, so `ρ = r + h`, and the 45° rule is exact and linear
   between two rows: `ρ(above) − ρ(below) ≤ tan(44°)·Δz`. `budgets` clamps the budget at 0 where the base surface
   already leans further (the egg's 45° foot cone). Every grid triangle has one edge within a row and one between
   rows, so the per-edge rule bounds every triangle. `raiseUnderneath` sweeps from the top down and lifts a lower
   point to (upper point − budget), which grows a ramp under each feature.
5. **Join** (`join.js`). The model labels the face groups of its OCC mesh (`labelGroups`). `weldGroups` keeps the
   ones that stay and welds them exactly by float32 bits. That remainder must have one boundary loop per joint
   (`boundaryLoops`). `assembleRevolved` adds the skin rows, zips each loop to a skin row in its plane (`zipRings`,
   merged by angle) and closes flat ends with a fan. The result is laid out as remainder, then skin, then joints, and
   reports the skin's vertex and triangle range. `assemblePiece` does the same for any closed skin piece with named
   end rings (`joints`: loop and ring; `fans`: ring and height); facets use it directly.
6. **Files** (`io.js`). Streaming binary STL and painted 3MF go into a streaming ZIP (fflate is passed in), so a
   million triangles never exist as one string. The 3MF matches `paint3mf.js threemfEntries` byte for byte; the
   "texture module" step of `site/test.mjs` checks that.
7. **Preview** (`preview.js`). The skin is sent as one indexed, smooth piece. The rest is sent as separate triangles,
   with normals averaged only across edges under 30°. A facet skin (`skin.flat`) is sent flat-shaded (crease 0.5°).
   All buffers are transferable.

## Facets (a structure, not a texture)

`facets.js facetNet(rows, seam, n0, {depth, invert, limit, ridge, margin})` builds a closed polyhedron of plane
triangles straight from the meridian, without a grid or a height field:

- **Rings** run along the meridian, spaced by arc length from the seam to each end, (√3/2)·w apart, where
  w = 2π·r(seam)/n0. A ring holds n = 3·max(1, round(2πr/3w)) vertices (a pole holds 1). Each ring is turned half
  a step against its neighbour, and the strips between rings are merged by angle per third of the turn, so the net
  repeats every 120°.
- **Lined-up rings.** Toward an end where the surface itself overhangs (the egg's 45° foot cone), a turned strip
  would lean past the limit. From the first ring where that happens, the rings copy their neighbour's count and
  angles. That gives plane trapezoids whose faces lean less than their edges (on the 45° cone: ≤ 44.84°).
- **Cells.** Each triangle sinks to a point in its middle (`invert`: rises). It goes as deep as `depth` allows while
  its faces stay within `limit`, its spokes pass the corner-ridge rule, and a sunk point stays `margin` outside the
  smooth surface.
- **Clearance.** Every vertex moves out by H = clear (+ depth when sunk). `clear` is solved on the displaced net, so
  nothing lies inside the smooth surface: wall, collar and bayonet keep their thickness.
- `facetPiece(net, k0, k1)` cuts the net at a ring (the egg's seam), and `assemblePiece` joins each piece to its
  OCC remainder.

**Corner-ridge rule** (`overhang.js ridgeCheck`, `facets.js ridgeOk`). A slicer supports a convex edge between two
down-facing faces when its slope is beyond 45°, even if both faces are fine. The rule only counts the edge when its
horizontal run per unit height lies inside the cone of the two faces' horizontal normals, so it is the lowest part
of the corner. A ring edge (horizontal) is not a ridge: its faces carry it.

## Textures

`procedural.js`: `TEXTURES[id] = {name: {en, de}, aspect, h(u, v)}`. Each `h` returns a value in 0..1 and repeats
with period 1 in `u` and `v`. `aspect` is a cell's height over its width. A model's spec lists the same ids with the
same names; `site/test.mjs` checks that. Steps that face down are allowed, because the overhang rule fills ramps
under them. Planned additions: vector motifs (SVG to a distance field) and grey-scale maps (CC0, uploads).

## Checks

`Easter/web/node/egg_texture_check.mjs` checks:

- the skin against the exact solid of revolution
- the halves against the B-rep
- closed meshes, seam rows that are the same points in both halves, and 120° symmetry
- no folds and no overhang beyond 44.5°
- the width, the height and the bed contact
- with `pattern=facets`: the measured amplitude against `facetClearBound`, corner ridges (`ridgeCheck`) and the
  clearance from the smooth surface (≥ −0.001 mm, sampled every 0.5 mm)

With `--slice` it also runs PrusaSlicer's automatic supports. Only a support outside the smooth envelope counts as a
failure. PrusaSlicer flickers at the egg's untextured, exactly-45° inner surfaces, and those supports are listed as
notes.
