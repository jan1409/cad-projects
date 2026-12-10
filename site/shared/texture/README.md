# Surface textures for the browser generators

A texture skin for parametric models: a height field laid onto a model's outer surface, made printable without
supports, then joined to the rest of the model's OpenCascade mesh. The Easter egg (`Easter/web/`) uses it first, the
Easter bunny (`Easter/web/src/bunny_skin.js`) second.
The code is our own: no code or images from other texture tools.

The modules are plain JavaScript on typed arrays. They run in a page's workers and in Node. `site/build.mjs` serves
them as `vendor/texture/`. Only a page's workers and app import them; they pass the functions to the model's own
modules as `T`, the way they pass replicad as `R`. The site copies those modules flat into `src/`, so they cannot
import `vendor/` themselves.

## Pipeline (surfaces of revolution)

1. **Profile.** The model samples its meridian at most `L` mm apart, as rows `{r, z, s, nr, nz, dr, dz}`: radius,
   height, arc length, the outward normal, and the direction a height moves a point. The egg's version is
   `egg.js eggProfile`, the bunny's `bunny_skin.js bunnyProfile` (its meridian's pieces meet with vertical tangents;
   heights move radially, blending to the normal only on the head). The two stay apart: no shared profile module.
2. **Grid** (`skin.js`). `ringGrid(rows, L)` places `nEq = 3·m·2^q` columns where the part is widest. Rows that get
   narrower halve their column count, at most once per row, through 2:1 transition strips. A row with `r = 0` is a
   pole. `gridTriangles` gives a watertight mesh with 3-fold symmetry and no welding.
   - Pass `keep: texturedRows(rows, zones)` (`height.js`), as the egg and the bunny do, and the textured rows keep all
     `nEq` columns. Halving happens only where the texture has faded out (cells under `wmin`).
   - Why: a texture has `N` cells around at every row, so its cells narrow with the radius. Halving under the texture
     samples each cell with half the points. The ribs then came out offset along the ring where the count changed
     (13 to 6.5 points per rib, Jan's screenshots, 2026-12-08).
   - The cost is more triangles: the default bunnies went from 0.55 to 0.69 M (egg body) and from 0.53 to 0.77 M
     (round head) skin triangles.
   - The callers' grid caches key on `keepKey(keep)`.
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

## Attachments (mesh booleans)

`join.js` zips the skin only to flat rings. What breaks the skin's rings (the bunny's feet, tail and ear pockets) comes
on afterwards by mesh booleans with manifold-3d 3.2.1 (Apache-2.0; `site/build.mjs` ships `vendor/manifold.js`,
`manifold.wasm` and its licence). The texture worker fetches the wasm itself and passes it in as `wasmBinary` (a module
worker is neither of Emscripten's web nor worker environments), then hands `{Manifold, Mesh}` to the model as `MF`.

- The skin's vertex fields ride along as properties: the texture's value, the stamps' ink and a skin flag. A
  triangle with the flag on all three corners is skin, for the smooth preview and the colours.
- Added solids are first trimmed by an inward offset of the outer surface (by the wall minus 0.4 mm), so they cannot
  fill the cavity and no faces of the two meshes coincide.
- manifold keeps float32 points: the model snaps the bed and the split plane back to their exact heights.
- The H4a spike: about 430 000 triangles per part, closed, the properties kept; both bunny parts with their booleans
  take about 2–3 s in a worker.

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
of the corner. A ring edge (horizontal) is not a ridge: its faces carry it. Edges that end at the bed (`zBed`), or
within the first layer if its height is given (`layer1`), are left out: that layer prints on the bed.

## Textures

`procedural.js`: `TEXTURES[id] = {name: {en, de}, aspect, h(u, v)}`. Each `h` returns a value in 0..1 and repeats
with period 1 in `u` and `v`. `aspect` is a cell's height over its width. Steps that face down are allowed, because
the overhang rule fills ramps under them.

`patterns.js`: vector patterns in the same form, from **Hero Patterns by Steve Schoger** (heropatterns.com,
**CC BY 4.0**: credit on the page and in the build sheet, "turned into a relief"). The tile's path data is copied
exactly from the SVGs (via the `hero-patterns` npm package's data URLs). `h` samples the tile's periodic distance
raster through a bevel. Each pattern has a `scale`: its tile is `scale` texture sizes wide, chosen so that the
thinnest strokes stay about 1 mm or wider at the default size of 6 mm. Only printable patterns are in the list.
The model counts its repeats around from the scale (the egg's spec has the same `scale` table), and `wmin` grows
with it.

`height.js surfaceHeights(g, {zones, stamps, ramp}, anchor, edges, {textures})` takes several textures in **zones**:
each covers the arc length `s0..s1` and fades in and out over `fade0` / `fade1` mm. Pass the texture table (procedural
plus patterns) as `textures`. Order: zones, then the `mask`, then stamps, then the ramp caps, then `raiseUnderneath`
once on the sum. `mask` (optional, 0..1 per grid vertex) scales the texture down where something sits on the surface:
the bunny's keep-outs around its feet, tail and ears (flat within 0.6 mm, the full texture 2.5 mm further out).

A model's spec lists the same ids with the same names; `site/test.mjs` checks that.

## Vector shapes, text and stamps

- `vector.js`: SVG path data (`M L H V C S Q T A Z`, relative and absolute) becomes closed polylines and then a
  **signed-distance raster** (negative inside; nonzero or evenodd; optional periodic tile). The distance only counts
  outline pieces where inside and outside differ, so overlapping sub-shapes leave no groove. `bevel(d, w)` gives the
  profile 1 inside, 0 outside, linear over `w`.
- `text.js textShape(font, text, {size})`: lines of text as polylines, `size` = the height of a capital in mm, with
  the font's pair kerning, lines centred.
- `fonts/`: glyph outlines and GPOS pair kerning, extracted once by `build_fonts.mjs` from `@fontsource` packages with
  opentype.js. Fredoka, Pacifico and Zilla Slab, all **SIL OFL 1.1** with no Reserved Font Name; `OFL.txt` ships with
  them. A font whose kerning sits in extension lookups (type 9, Bitter) is not read by opentype.js 1.3.4, so it was
  replaced. The worker fetches a font's JSON when a text first needs it.
- `motifs.js`: our own Easter motifs (bunny, chick, tulip, heart, flower; rosette and petals for a tip) as layers of
  polylines with a level each (0..1 of the stamp's height).
- `stamp.js`: a shape raised on a surface of revolution with a bevelled edge. On the side, its y runs up the
  meridian and its x around the part (upright strokes stay upright); on a tip, it is laid out from above. Around
  the shape the texture gives way to a flat **cover** margin (the texture's ground: 0, or its full height when
  inverted), and the stamp stands on that. `stampReach` tells how much arc length a stamp needs.

## Grey-scale maps and pictures

- `raster.js readPNG(bytes, unzlib)`: our own PNG reader (colour types 0/2/3/4/6, 1–16 bit, every filter, not
  interlaced; colour becomes luminance, transparency darkens). The zlib decompressor is passed in (fflate's
  `unzlibSync`: IDAT data is zlib, not raw deflate). `greyTexture(img, {scale, blur, mirror, invert})` makes a
  texture from a grey image: stretched to the full range, a periodic box blur (twice) against detail the mesh cannot
  carry, bilinear and periodic; `mirror` makes the cell the image and its mirror images, so any picture tiles
  without a seam.
- `maps.js`: five displacement maps from **ambientCG (CC0 1.0)**, in `maps/` as 8-bit grey PNGs (≤ 512 px, halved by
  2 × 2 means, which keeps them seamless): bark (Bark001), wicker (Wicker009A), quilted leather (Leather034C), stone
  (Rock030), wood (Wood049, turned 90° so the grain runs along the part). Each has a `scale` (its width in texture
  sizes); the egg's spec repeats them. The worker fetches a map when it is first used (`vendor/texture/maps/`).
  ambientCG's knit (Fabric085) was too fine to print.
- Uploads: the page draws the picture on a white ground (transparent parts count as white), at most `UPLOAD.size`
  px on its longer side, turns it grey, keeps it in localStorage as a grey PNG, and sends it to the worker
  (`imageTexture`: mirrored, `UPLOAD.scale`). Nothing leaves the browser.

## Colours (multi-material printers)

`paint.js` paints a part in several filaments for a tool changer (Prusa CORE One L INDX, XL) or one nozzle with an
AMS or MMU. Slicers paint whole triangles (CLAUDE.md "Painted 3MF"), so every colour edge must run along triangle
edges:

- `isoSplit(mesh, c, tau, {carry, snap})` cuts a mesh along the level line `c = tau` of a field over its vertices
  (linear along each edge). The cut points lie on the edges, so the shape does not change at all (the volume to
  1e-12). A vertex the line passes within `snap` (a fifth of the edge) counts as on the line: no slivers. Cut points
  are shared through an edge key, so the result is closed without welding; output triangles keep the input order
  (`origin`), so a model can find its skin range again.
- `paintRegions(mesh, ground, layers)` paints layers `[{c, tau, state, speck}]` in order of priority: the egg cuts
  the ink of its text and motifs (stamp.js, at 0.5) first, then the relief's texture value before the print rules
  (so the ramps underneath keep the ground's colour). It returns the states, `taken` (which layer painted each
  triangle) and every field on the new vertices.
- `dropSpecks` (a layer's `speck`, mm²): colour islands (`colourIslands`) of that layer smaller than the limit go to
  the neighbour they share the longest edge with, and so do holes of the ground smaller than the limit of every
  layer around them. Smallest first, so an island inside a hole goes with the hole. The egg's relief uses 0.5 mm²
  (a 0.8 mm dot, about two lines); the wood and stone maps left hundreds of 0.05 mm² specks before (wood, lid:
  720 islands → 306). Text and motifs keep every island (the dot on an i is about 0.6 mm²).
- `filamentLayers(objects, {layer, first})` slices the painted plate at every layer's middle (objects in their print
  pose, `dz`) and gives the filaments per layer as a bit mask; `colourChanges(masks)` counts the changes, starting
  each layer with the filament the last one ended with. On the egg it matched PrusaSlicer, Bambu Studio and
  OrcaSlicer within 4 changes (189/189, 286/286, 262/262; the page's file 365 against PrusaSlicer's 364; smooth
  with text 107 against 103–105: it counts a few more where a colour only grazes a layer).
- The preview groups each piece's triangles by filament (`previewBuffers(mesh, crease, states)` → `groups`), so
  three.js draws them with one material per filament.

## Checks

`Easter/web/node/bunny_texture_check.mjs` runs the bunny's version of the checks below: the untextured skin with its
attachments within 0.2 % of the B-rep, the keep-outs flat, the ears clear of the relief by 0.2 mm, the seam outlines
equal, overhangs and ridges as printed, `--slice` and `--slice-colours` (see `Easter/spec/bunny_spec.md` "Surfaces").

`Easter/web/node/egg_texture_check.mjs` checks:

- the skin against the exact solid of revolution
- the halves against the B-rep
- closed meshes, seam rows that are the same points in both halves, and 120° symmetry
- no folds and no overhang beyond 44.5°
- the width, the height and the bed contact
- with `pattern=facets`: the measured amplitude against `facetClearBound`, corner ridges (`ridgeCheck`) and the
  clearance from the smooth surface (≥ −0.001 mm, sampled every 0.5 mm)
- with text, motifs or a tip motif (`pattern=smooth` or a texture): no stamp on the seam row; notes (moved, made
  smaller, left out, text wraps, missing characters) are printed; `texture=patterns` runs every vector pattern,
  `texture=maps` every map, `texture=image image=file.png` a picture as the page would use it
- with two or more filaments (`lid_filament`, `relief_filament`, `stamp_filament`, `colour_edge`): the painted halves
  closed and with the same volume, every triangle on its side of each colour edge (but the specks), no speck left,
  the area per filament and the estimated colour changes; `--slice-colours [slicers=prusa,bambu,orca]` slices the
  painted 3MF (`tools/slice_paint_check.py --summary`, PrusaSlicer as a CORE One L INDX) and compares the slicer's
  tool changes with the estimate

With `--slice` it also runs PrusaSlicer's automatic supports. Only a support outside the smooth envelope counts as a
failure. PrusaSlicer flickers at the egg's untextured, exactly-45° inner surfaces, and those supports are listed as
notes.
