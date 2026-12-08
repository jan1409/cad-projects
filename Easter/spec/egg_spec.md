# Parametric Easter Egg: shape, bayonet, print rules, checks

Source of truth: the SolidCraft model `Easter/solidcraft/easter_egg.sc`, a snapshot of
`D:\CreativeProjects\Solidcraft_Models\Easter_egg_v1.sc` (SolidCraft 0.55, 2026-12-05). The scripts in
`Easter/solidcraft/egg_gen/` build it headless (see their README). `geom.py` holds the same equations in Python and
gives the expected volumes. Idea: a closable egg that scales, opened by a bayonet. Patterns: smooth and twisted fins
(configuration rows "Glatt" and "Rippen"); facets and surface textures exist only in the browser generator (see
"Surface: textures and facets"). The browser generator
`Easter/web/` ports the model to replicad (see "Browser generator"). Jan's reference photos are in `_input/easter/`
(product photos of others, never published).

Decisions (2026-12-05): height 60–160 mm (default 100); facets closed; fit test of the bayonet first, then patterns
and the site; single colour per half first. Standing rule: every part prints without support, overhangs ≤ 45°, fits
tested. Fit test result (2026-12-05): detent di 0.2 with radial play cr 0.25 (see "Fit test").

## Shape

Two half-ellipses meet at the widest point, the split plane z = zs. There the outline is vertical, so the seam is a
plain circle and the jump in curvature lies exactly on it. Frame: egg axis = Z, foot on z = 0. The sketches lie in the
XZ plane (sketch x = radius, sketch y = height) and are revolved about Z.

Inputs (.sc names): `H` 100, `k` 0.75 (width / height), `s` 0.42 (split height / H), `t` 1.6 (wall), `d` 0 (pattern
depth, 0 = smooth; row "Rippen": 2.5), `aov` 45° (overhang of the foot cone); fins: `nf` 36, `tw` 110°, `wf` 2.0
(see "Twisted fins"). Page inputs: height = H, width = 100·k, split = 100·s, wall = t, depth = d, fins = nf,
twist = tw, fin_width = wf.

```
b  = k·H/2            radius at the split         zs = s·H          split plane
a1 = zs               lower semi-axis             a2 = H − zs       upper semi-axis
R0 = b − d            core radius (pattern base; the pattern depth runs out to 0 at the poles)
outline   r = b·sin θ,  z = zs − a·cos θ      (a = a1 below, a2 above the split; θ from the axis)
cavities  semi-axes (a1 − t, R0 − t) below = (A1, B1), (a2 − t, R0 − t) above = (A2, B2)
```

**Foot:** where the lower ellipse leans `aov` from vertical, a tangent cone runs down to a flat foot. The core (R0)
has its own foot cone (thtc, rtc, ztc, rfc, the same formulas with R0), parallel to the envelope's.

```
tht = atan(b / (a1·tan aov)),  rt = b·sin tht,  zt = zs − a1·cos tht,  rf = rt − zt·tan aov   (foot radius)
```

Foot Ø: 17.2 / 28.6 / 45.8 mm at H 60 / 100 / 160 (aov 45°). With aov 50° it is 25.0 mm at H 100.

## Print orientation and overhangs

- **Lower half (Unterteil):** stands on its foot, opening and collar up. Outside: the foot cone (aov) and the ellipse
  above it, which never leans more than aov. Inside: a bowl (faces up). From the cavity ellipse at θ = thc a 45° cone
  runs to the collar's inner wall, ending hw = 1 mm below the split:
  `thc = atan(A1/B1) + asin((ri − hw)/√(A1² + B1²))`.
- **Lid (Deckel):** lies on its rim (the split plane), dome up. Outside: faces up. Inside: the bore (vertical), then the
  cavity ellipse from the bore top (θ = thb) up to θ = thi, then a **45° cone to the apex (0, H − t)**:
  `thi = 2·atan(A2/B2)` (the chord from there to the apex is exactly 45°). It replaces a bridged ceiling; the price is a
  thicker cap at the top (solid in the slicer).
- Both parts carry a `body.print_face`, so exports are laid on the right face.
- The inner cones and chamfers are fixed at 45°; `aov` only shapes the foot.
- The detent bumps' undersides are flat, but only 0.5 mm wide (cg + di past the groove floor, over the groove's 45°
  flank): about one line, which prints (the fit test rings did).
- With fins: the fin side faces and the fins' leading edges, see "Twisted fins".
- PrusaSlicer finds no support anywhere at its default threshold; at 40° only the deliberate 45° faces show up (see
  Checks).

## Bayonet

The **collar** stands on the lower half (it prints growing up), the **pins** sit inside the lid's bore. The lid is
modelled closed, pin 1 at φ = 0. Seen from above, the lid locks clockwise (φ falls): the pin comes down the entry slot
at φ = lock, turns −lock along the groove, rides over the detent bump and stops at the end stop.

Constants (they do not scale with the egg): collar height `hc` 8 above the split, thickness `tc` 2.6, lead-in chamfer
`cc` 0.6; `np` 3 pins, width `wp` 6 (at the bore), depth `hp` 1.0, tip height `hpz` 1.6, centre `zp` 3.5 above the
split, root `pr` 0.3 inside the lid wall; `lock` 40°; clearances `cr` 0.25 (radial, collar to bore), `cz` 0.3 (axial,
pin to groove flanks), `cg` 0.3 (pin tip to groove floor), `cs` 0.3 (pin to slot sides and end stop); detent `di` 0.2,
`rd` 0.8, `dg` 0.1; lid bore entry chamfer `ce` 0.5.

```
hb  = hc + cz                     bore height above the split (the bore ends where it meets the cavity ellipse:)
rb  = B2·√(1 − (hb/A2)²)          bore radius       thb = acos(−hb/A2)
ro  = rb − cr                     collar outside    ri = ro − tc        collar inside = opening
rg  = rb − hp − cg                groove floor
dp  = wp/2 / rb                   pin half angle    de = (wp/2 + cs)/ro  slot half angle    dst = cs/ro
zlb = zs + zp − hpz/2 + cg − cz   groove floor bottom,  hlb = hpz − 2·cg + 2·cz  its height
rdc = rb − hp + di − rd           detent bump centre radius,  phid = dp + (rd + dg)/rdc  its angle
```

- **Pin** (lid, `PinSk`): a trapezoid in r-z with 45° flanks, (rb + pr, zp − hpz/2 − hp − pr) → (rb − hp, zp − hpz/2) →
  (rb − hp, zp + hpz/2) → (rb + pr, zp + hpz/2 + hp + pr), revolved over 2·dp. Its underside leans 45°, so it prints
  on the lid without support.
- **Groove leg** (collar, `LegSk`): the pin's profile grown by cz on the flanks and cg at the tip, carried out to
  ro + 1, revolved from −(dp + dst) (end stop) to lock + de (beyond the entry slot). Its upper flank leans 45°.
- **Entry slot** (`SlotSk`): the sector lock ± de between rg and ro + 1, cut from zlb up through the collar top.
- **Detent** (`Detent`): a vertical cylinder rd on the groove floor, height hlb, at (rdc, phid); it reaches di past the
  pin tip, so the pin (and the lid rim) must spring di to pass it. In the locked state the pin sits between the end
  stop (gap cs) and the bump (gap dg).
- Pattern: leg, slot and detent ×np (`Bayonet`), pin ×np (`Pins`).

Walls (H 100): groove floor rg − ri = tc + cr − hp − cg = **1.55** at every size; lid rim beside the bore chamfer
R0 − rb − ce = 1.76 / 1.49 / 1.34 at H 60 / 100 / 160 (smooth); collar above the groove 2.65. Opening Ø (2·ri): 34.8 /
65.3 / 110.6 mm (smooth). The rim grows with t (rb = (R0 − t)·√…) and shrinks with d: the page refuses an egg whose rim
would be under min_wall 1.2 (e.g. H 60, width 68 %, split 40 %, wall 1.2, depth 3.5: 1.15). The cavity ellipse is not a
true offset of the outline: its wall is about 0.97·t at the thinnest (1.16 for t 1.2).

Closed, the parts do not touch (SolidCraft `inspect.interference`: none at H 60, 100, 160).

## Twisted fins

nf fins of width wf stand on the core (R0 = b − d) and end at the envelope (b): their height is d at the widest point
and runs out to 0 towards the top pole (the two ellipses meet there); on the foot cones (parallel) it stays about d.

- **Fin solid** (`FinSk`, `Fins`): one closed outline in the plane z = zf (−1, below the foot): the cap circle rcap with
  nf strips of width wf out to b + 1, i.e. per fin three lines and an arc of the cap circle, patterned nf times
  (`sketch.pattern.circular`, count nf). It is swept once up the axis to H − zf with a twist; the rate is tw/H
  (`twist = tw·(H − 2·zf)/H`), positive = counter-clockwise going up, fin 1 along +X at z = zf.
  `rcap = nf·(wf + gf)/(2π)` (gap gf 1.0 between the fins at the cap), `xi = √(rcap² − wf²/4)`, `af = 360°/nf`.
  Inside rcap the fins merge into a smooth cap (the bottom of the lower half and the top of the lid).
- **Fins on the egg:** envelope halves (`LowerEnv`, `UpperEnv`: the outline with b and its foot cone) ∩ fin solid
  (`FinsLow`, `FinsUp`), joined to the cores (`JoinLow`, `JoinUp`) before the cavities and grooves are cut. The bayonet
  lies above the split, so the fins do not touch it. The lid is modelled closed: the fins of both halves line up when
  it is locked, and in all three locked positions because nf is a multiple of np.
- **Limits:**
  - fin count: rcap ≤ cap_max·R0 (0.55): `nf ≤ 3·floor(2π·cap_max·R0/(wf + gf)/3)` (H 60: 21, H 100: 36 at wf 2);
  - fin side faces lean atan(r·τ) from vertical (τ = tw/H in rad/mm): ≤ aov at the widest point, |tw| ≤ H·tan(aov)/b;
  - **leading edges** (found by PrusaSlicer, 2026-12-05): on the lower half the descending side face of a fin meets the
    envelope, which slopes dr/dz (1 on the 45° foot cone); their edge leans atan(√(slope² + (r·τ)²)), so any twist
    leans it beyond 45°, most near the top of the foot cone. Limit `acl` 48°: twmax = H·min over the envelope from
    tht to 90° of √(tan²acl − slope²)/(b·sin θ). It is the binding limit everywhere: 110.8° at k 0.75 / s 0.42, 94.3°
    at k 0.82 / s 0.40, 135.1° at k 0.68 / s 0.45 (independent of H). The old default 120° gave 48.4° (PrusaSlicer
    0.20 mm STRUCTURAL: no support, but at its edge), the old maximum (H 160, k 0.82, 139°) 50.3°: support near the
    top of the foot cone. The page clamps the twist and says so.
- **Volume** does not depend on the twist (every slice is a rotated copy of the outline): `geom.py` integrates the
  area of (fin outline ∩ envelope disc) − core disc over z.

Expected volumes at H 100 (mm³, geom.py): smooth lower 22806.589, lid 44402.451; fins (d 2.5) lower 26882.633, lid
43494.426.

## SolidCraft model

Timeline (stages = script files): `s1_params` (65 parameters: inputs and derived values, all with comments) →
`s2_core` (`LowerRevolve` → body "Unterteil" on the core outline, `CollarRevolve`, `LidRevolve` → body "Deckel") →
`s3_fins` (`LowerEnv`, `UpperEnv`, `Fins`, `FinsLow`, `FinsUp`, `JoinLow`, `JoinUp`) → `s4_hollow` (`LowerHollow`,
`Leg`, `Slot`, `Detent`, `Bayonet`, `LidHollow`, `Pin`, `Pins`) → `s5_finish` (print faces, colours, configuration).

Configuration rows (`config.configure` over d and the fin features): **Glatt** (d = 0, fin features suppressed,
active) and **Rippen** (d = 2.5, fins on). A rebuild of the Rippen row takes about 4 min (`FinsLow`/`FinsUp` 40 s each,
`JoinLow`/`JoinUp` 30–45 s, `LowerHollow` 28 s); a feature pattern of the twisted fins instead of the sketch pattern
took more than 9 min and was dropped. **At H 160 the Rippen row is too slow in SolidCraft:** with k 0.82 it did not
finish within 20–45 min per set (57 fins at −130° and −90°, 36 fins at −90°), so large finned eggs come from the
browser generator (H 160 with 60 fins: 32 + 21 s). The full build of `all.json` takes about 9 min.

Every sketch point is a closed-form expression; there is no constraint solving (lesson from the tree v2 fillets).
**The ellipse arcs are equation curves** (`sketch.equation_curve`, x = `B*sin(t rad)`, y = `zs - A*cos(t rad)`,
tolerance 0.001 mm): fit splines that follow every parameter. The exact `sketch.ellipse` was dropped: trimming it
replaces it by an unbound piece (the parameters no longer move it), and an untrimmed ellipse loses its profile pick
when the parameters change. Consequence: the SolidCraft volumes are not exact. Their spline point count stays as first
built, so the lid's deviation grows with size (+0.18 mm³ at H 100, +1.4 mm³ at H 160). The port (phase 3) is
therefore compared with a tolerance of 0.2 mm³ + 1e-5·V, not to 1e-3.

## Browser generator

`Easter/web/src/egg.js` ports the model to replicad with the same names (`eggEnv` = the parameters, `makeLower`,
`makeLid`, `makeHalf`, `fitRing`); `Easter/web/egg/` is the page (two workers, one per half, in parallel),
`node/egg_build.mjs` the headless build and check, `node/egg_card.mjs` the card image (the generator's STEP rendered by
SolidCraft). Order per half: core (+ collar) → grooves and bumps → fins (envelope ∩ fin solid) → cavity; lid: core →
fins → hollow → pins.

- Booleans are raw OpenCascade (`BRepAlgoAPI_*` with `SetUseOBB`), without replicad's UnifySameDomain clean-up, which
  cost as much as the boolean on the twisted fins (default egg 60 s → 28 s in Node); the faces stay split, which the
  mesh does not mind.
- Ellipse arcs: `ellipseTo(end, B, A, 0, false, true)` (counter-clockwise about the split-plane centre); fins:
  `extrude(L, {twistAngle})` (MakePipeShell with an auxiliary helix, the same sense as SolidCraft's sweep).
- Build times (Node, one thread; the page runs both halves at once): smooth < 1 s; fins H 60 8 + 6 s, H 100 15 + 12 s,
  H 160 with 60 fins 32 + 21 s. On the page (Chromium, with fit rings and meshes): default egg 40 s, smooth 1.4 s.
- The STLs are closed with the vertices as written (PrusaSlicer: manifold, nothing repaired); the poles of revolved
  faces fan out into edges of 0.3–0.7 µm, so a check that welds at 1 µm sees false open edges (`tools/stl_check.py`
  welds exactly first). The multi-threaded kernel would be about 10× faster but needs cross-origin isolation
  (COOP/COEP) on the server: later.
- Mesh 0.01 mm / 0.1 rad: 138 000 triangles for the default egg, 241 000 at H 160 with 60 fins.
- Port vs geom.py (exact B-rep volumes, `VolumePropertiesGK`): smooth lower 22806.586 / lid 44402.458, fins 26882.632 /
  43494.432; vs SolidCraft (fins) 26882.613 / 43494.744 (the lid within the spline tolerance).
- Files: STL per half (as it prints), a 3MF with both halves (painted with the filaments of "Colours", T6; on a 256 mm
  bed side by side, or diagonally when two halves are wider than 236 mm), the build sheet, and a fit-test ZIP with the
  rings cut from the egg's own halves (collar + 5 mm shell, lid rim + 3 mm above the bore).

## Checks (2026-12-05)

- `egg_gen/check_sc.py`: rebuilds the .sc, then compares SolidCraft's volumes with `geom.py` (Pappus over shapely r-z
  sections) for 15 parameter sets (H 60/160, k 0.68/0.82, s 0.40/0.45, combined corners, t 1.2/2.4, cr 0.15/0.35,
  di 0.1/0.3): lower half within ±0.05 mm³, lid within the tolerance, all bodies closed. Row "Rippen" (d 2.5, rebuilt
  with tw 110°): default lower 26882.613 (−0.019), lid 43494.744 (+0.318); H 60 with 21 fins 9755.365 (−0.006) /
  11501.671 (+0.032). H 160 did not finish (see SolidCraft model).
- STL exports (H 60 / 100 / 160, both parts) are watertight (`tools/stl_check.py`).
- PrusaSlicer 2.9.6 CLI, Prusa XL 0.4, `0.20mm STRUCTURAL @XLIS 0.4`, Generic PLA, `--support-material
  --support-material-auto`: **0 lines of support** for both parts at all three sizes. At threshold 40° still 0; the
  faces flagged at 44° are the deliberate 45° ones (foot cone, cavity chamfer, groove and pin flanks, lid ceiling cone).
- Print time / filament (STRUCTURAL): H 60 lid 32 min / 9.0 g, lower 35 min / 9.2 g; H 100 lid 1 h 32 min / 32.0 g,
  lower 1 h 17 min / 25.6 g; H 160 lid 4 h 45 min / 110.5 g, lower 3 h 17 min / 69.6 g.
- `node node/egg_build.mjs --sweep` (9 corners: H 60/100/160, k 0.68/0.82, s 0.40/0.45, t 1.2/2.0, smooth, 12–60
  fins, twist 0 and ±max, fin width 1.6/2.4, depth 1.5/3.5): every half and fit ring closed, mesh volume within 0.2 %
  of the B-rep, on z = 0 at the computed height, no down-facing triangle beyond aov + 2° (the tessellated foot cones
  reach 46.4°) except the detent bumps, no convex down-facing edge beyond acl + 1°, the 3MF reads back, both halves on
  a 256 mm bed apart. `site/test.mjs` runs three of them.
- PrusaSlicer (as above) on the generator's STLs, also turned 5° about Z: 0 support for default (lower 2 h 16 min /
  30.8 g, lid 2 h 35 min / 36.4 g), H 60 (k 0.68, 18 fins, −125°: 44 min / 9.5 g, 48 min / 10.3 g) and H 160 (k 0.82,
  s 0.45, t 2, 60 fins of 2.4 × 3.5, 100°: 8 h 35 min / 111.7 g, 9 h 55 min / 143.5 g).
- PrusaSlicer slicing artefact (2026-12-05): the default lid at the old twist of 120° got a thin support ring under one
  layer of its 45° inner cone (z ≈ 33.8) at 0.20 and 0.25 mm layers, at any threshold down to 10°, but not at 0.15 or
  0.30 mm, nor after turning it 5° or scaling it by 0.01 %; the mesh there is clean (sections, normals, one body). It
  is not an overhang; with 110° it is gone. Check suspicious support with a turned copy.

## Fit test

`egg_gen/gen_fit.py` cuts rings from the H 100 master: one lid ring (rim up to 3 mm above the bore, 11.3 mm high) and
three lower rings (collar + 5 mm of shell, 13 mm high) with detent di = 0.1 / 0.2 / 0.3, marked by 1 / 2 / 3 notches in
the collar top. The radial clearance stays cr = 0.25. Files: `Easter/export/fit_test/` (STLs and
`Easter_fit_test_plate.3mf`, 2 × 2 on the XL bed centre). Sliced: 0 support, 30 g, 56 min (SPEED) or 1 h 36 min
(STRUCTURAL).

**Result (Jan, 2026-12-05, PLA):** the ring with 2 notches (di 0.2) was best in every respect: it slid onto the collar
most easily without wobbling, clicked noticeably, turned fairly easily without play, and held best in the shake test.
Defaults: **cr 0.25, di 0.2**. The page's fit-test ZIP cuts the same two rings from the egg being built.

## Open points

- Foot Ø 28.6 mm at H 100 (aov 45°): smaller with aov 50° (25.0 mm), at the cost of a 50° overhang. A steeper foot
  cone (aov 40°) would give a bigger foot (Ø 32.5) but allow more twist (the leading edges lean less).
- The outer lid rim and the foot have no elephant-foot chamfer: a chamfer at the rim would show as a groove along the
  seam. Only the bore entry (fit-relevant) has one (ce).

## Surface: textures and facets (2026-12-06)

Browser only: the shared module `site/shared/texture/` (see its README) replaces the smooth egg's outer surface. The
OCC workers build the smooth egg ("Glatt", checked against the B-rep). A third worker, `egg/texture_worker.js` (no
OCC), cuts the outer skin away and joins its own skin, so a surface change takes 0.1–2 s and needs no rebuild. Both
halves get the same seam ring, so the surface runs through the seam in all three lock positions (counts around are
multiples of 3). Collar, bayonet, bore, cavity and foot disc are not touched. Under a texture the grid keeps all its
columns and halves only where the texture has faded out (`skin.js` `keep`, since 2026-12-08). Before that, the ribs
came out offset at r ≈ 0.7·b, where the column count halved (found on the bunny).

- **Textures** (`pattern` texture): eight procedural patterns (`texture`), `tex_size` (mm per cell), `tex_height`,
  `tex_slant`, `tex_map` (uniform / conformal), `tex_invert` (relief down from +A, so the wall stays ≥ t and the egg
  gets 2A wider), `tex_ramp` (longest ramp under a raised feature, default 4 mm; 0 = no cap). Points move radially,
  and ramps fill every overhang (`raiseUnderneath`).
- **Test print (Jan, 2026-12-06):** a textured egg. The ramps at the bottom look very good, the pattern meets well at
  the seam, and the bayonet still closes well. The ramp default stays 4 mm.
- **Facets** (`pattern` facets): a polyhedron of plane triangles (`facets.js facetNet`). `facet_size` is the side at
  the widest point (5–16 mm, 8: 30 around at H 100). `facet_depth` (0 / 0.6 / 1 / 1.5 / 2 mm) is the sink of each
  triangle to a point in its middle; 0 = plain facets. `facet_invert` raises the points instead. Toward the foot the
  last rings line up (plane trapezoids on the 45° foot cone). Each cell sinks only as far as its faces (≤ 44°) and
  spokes (corner-ridge rule) allow, so the relief gets flatter toward the foot. All vertices lie outside the smooth egg:
  the walls keep their thickness, and the egg gets up to 2·amp wider (amp ≤ `facetClearBound(b, N)` + depth; the
  worker reports the measured value, and the build sheet uses it).
- Default facets at H 100: N 30, 19 rings (2 lined up), 786 cells (714 sunk), amp 1.55 mm; about 0.1 s in the page.
  Downloads: STL lower 38 k / lid 8 k triangles, both closed (`tools/stl_check.py`).
- Checks (`node node/egg_texture_check.mjs pattern=facets`, H 60 / 100 / 160, sizes 5–16, depth 0–2, raised): closed,
  seam ring repeats every 120° and is the same in both halves, no face over aov + 0.5°, no corner ridge over
  aov + 0.5°, nothing inside the smooth egg (≥ −0.001 mm), width and height within `printSizes`, on the bed.
  PrusaSlicer (as in "Checks", automatic supports): **0 support** for all 16 variants at all three sizes.
  `site/test.mjs` runs one set at H 60.

## Surface: zones, text, motifs, patterns (T4, 2026-12-06)

- **Zones** (`tex_zone`): the texture on the whole egg, on the lid only, on the lower half only, or two textures
  (`texture2` on the lower half). Different halves fade to 0 over `ZONE_FADE` = 2.5 mm toward the seam, so the seam
  row stays plain and the halves still meet in every lock position. A second texture gets its own count around.
- **Text and motifs** (section "Text and motifs", on smooth and textured eggs): `text` (up to 3 lines, 60 characters),
  `text_font` (Fredoka "Rund", Pacifico "Schreibschrift", Zilla Slab "Serifen", OFL), `text_size` (capital height
  4–20 mm), `motif` (bunny, chick, tulip, heart, flower; `motif_size` 10–40 mm, `motif_count` 1–3 around),
  `stamp_place` (lid / lower half), `stamp_pos` (0–100 % of that half's range), `stamp_height` (0.6–1.5 mm), `tip`
  (star rosette or petals on the lid's tip, `tip_size`).
  - Stamps stand on the texture's ground inside a flat margin (1 mm plus 0.6 mm fade), with a 0.5 mm bevel; the
    ramps under them follow the same rule as the texture's (`tex_ramp`, or 4 mm on a smooth egg).
  - They keep `STAMP.gap` = 1.5 mm off the seam: a stamp only fits the seam in one lock position. The lid's range
    ends at 82 % of its arc (higher up the circles get too small); the lower half's starts at the foot cone's tangent.
  - The text faces the page's first view (`STAMP.front` = −60°); the motifs share the rest of the turn, or the whole
    turn without a text.
  - Notes on the page: moved (to stay off the seam), made smaller (too tall for the half, down to 3 mm), left out,
    text wraps (wider than the circle), missing characters.
- **Vector patterns** (texture gallery, after the procedural ones): 11 printable Hero Patterns by Steve Schoger
  (CC BY 4.0; credit on the page and in the build sheet): polka dots, little stars, circle blossoms, houndstooth,
  arches, circle checks, crosses, step waves, Moroccan, tic-tac-toe, clouds. Each tile spans `scale` sizes
  (`egg_params.json texture.scale`, the same as `patterns.js`), so its strokes stay ≥ ~1 mm at the default size.
- Checks (`egg_texture_check.mjs`, with `--slice`, all **0 support**):
  - H 60 smooth with text, 3 chicks and petals;
  - H 160 hexagons inverted with Pacifico text, 2 bunnies and rosette;
  - H 100 diamonds with waves below and the stamps on the lower half;
  - ribs on the lower half only, with the stamps at the lid's top limit;
  - every pattern at H 60 / 100 / 160 (160 inverted, 1.2 mm).

  `site/test.mjs` runs two stamp sets at H 60. Its texture module test covers the distance field, motifs, fonts and
  patterns; the build sheets cover stamps and zones.

## Surface: maps and pictures (T5, 2026-12-06)

- **Height maps** (texture gallery, after the patterns): bark, wicker, quilted leather, stone, wood: displacement
  maps from ambientCG (CC0; named on the page and in the build sheet anyway), `site/shared/texture/maps/`. Each map
  spans `scale` sizes (4–8), so its weave, ridges or quilting come out about one default size apart.
- **Your picture** (tile "Your image"): any picture the browser can open, up to 20 MB, read down to 512 px on its
  longer side, grey on a white ground; bright = raised ("Invert" turns that round), mirrored so it tiles without a
  seam, 6 sizes per tile. It stays in the browser (localStorage) and comes back on the next visit.
- Checks (`egg_texture_check.mjs texture=maps --slice`; H 160 also with `texture=image image=…`): all maps at
  H 60 / 100 / 160 (160 at 1.2 mm) and a picture at H 160 are closed and keep to the overhang rule. PrusaSlicer adds
  **no support on the skin**. `site/test.mjs` runs wicker and bark at H 60, the PNG reader against PNGs of every
  colour type and filter, the maps' range and tiling, and the build sheets with a map and a picture.

## Colours (T6, 2026-12-07)

For multi-material printers: Jan's Prusa CORE One L INDX (a tool changer: no wipe tower, a purge of about 15 mm³ and
about 15 s per change) and the Bambu X1C with AMS. Inputs (section "Colours"): `lid_filament` (1–4: the lid's
ground; the lower half is filament 1), `relief_filament` (ground or 1–4: the texture's raised areas), `colour_edge`
(20–80 %: from which share of the texture's height a point counts as raised), `stamp_filament` (ground or 1–4: text
and motifs, the tip motif too). The colour pickers show the filaments in use (four defaults in `colors`).

- **Edges along the triangles:** the worker cuts the joined halves along the level lines of the stamps' ink (0.5) and
  of the texture's value at `colour_edge` (`site/shared/texture/paint.js`, README "Colours"). The cut points lie on
  the edges, so the shape is the same to 1e-12 of its volume. The colour field is the texture before the print rules,
  so the ramps underneath raised areas keep the ground's colour. Multi-level motifs are inked over their whole area.
- **Specks:** islands of the relief colour under 0.5 mm² (and holes of the ground in it) take the colour around them;
  the wood and stone maps left hundreds of 0.05 mm² specks, text and motifs keep theirs.
- **Colour changes:** the page slices the painted halves at every layer's middle as they print (0.2 mm) and counts
  the changes; each layer starts with the filament the last one ended with. The estimate matched the slicers within
  4 changes: blossoms on the lid with text, motifs and a rosette at H 70 in two filaments: PrusaSlicer, Bambu Studio,
  OrcaSlicer 189/189; in three (text and motifs in filament 3) 286/286 (Bambu, Orca 284); wood at H 100 262/262; the
  page's download 365 against PrusaSlicer's 364; smooth with text in filament 2 at H 70 107 against 105 (PrusaSlicer)
  and 103 (Bambu, Orca): it counts a few more where a colour only grazes a layer.
- **Samples at H 70** (INDX, PrusaSlicer): smooth with text and motifs 1 h 20 min, 105 changes, 27.6 + 1.2 g;
  blossoms on the lid with text and motifs in a third filament 2 h 25 min, 286 changes; wood 3 h 24 min, 194 changes;
  hexagons with the lid in its own colour and the relief in a third 3 h 18 min, 377 changes. The X1C with AMS takes
  4 h 41 min to 15 h 10 min for the same files and 82–226 g of filament against 29–34 g on the INDX (the rest is
  flushed).
- **Cost (that egg at H 70):** CORE One L INDX 2 h 17 min with 27.0 + 4.1 g (1 h 29 min in one colour), the X1C with
  AMS 8 h 19 min and 65.7 + 59.4 g (the flushes). So the page recommends a tool changer for a coloured relief; text
  and motifs alone need far fewer changes, and a lid in its own colour needs none when the halves print one at a
  time (the page says so when only the lid has a colour).
- **Files:** the STLs stay uncut; the 3MF carries the paint for Bambu Studio / Orca (`paint_color`) or PrusaSlicer
  (`slic3rpe:mmu_segmentation`), and the build sheet gets a section "Colours" (what prints in which filament, the
  changes, tool changer vs one nozzle, filament n = tool n). A colour-only change repaints in the worker without a new
  skin.
- **Checks:** `egg_texture_check.mjs` with colour inputs (closed, same volume, every triangle on its side, no speck
  left, area per filament, estimate) and `--slice-colours [slicers=prusa,bambu,orca]`: every filament printed, the
  slicer's tool changes within 5 % of the estimate (`tools/slice_paint_check.py --summary`, PrusaSlicer as
  `--printer c1l-indx`). `site/test.mjs` checks `isoSplit`, `paintRegions`, `dropSpecks`, `colourChanges`, the preview
  groups, the build sheets with colours, and two coloured stamp eggs.
