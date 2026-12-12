# Parametric Easter Bunny: shape, bayonet, ears, print rules, checks

Status: phase H0 done; Jan approved the proportions on 2026-12-07, with the shoulder limit (see "Opening and
shoulder clamp"). H1, the fit test, passed on Jan's print (see "Fit test (H1)"): ear_fit 0.15 is the default. H2, the
SolidCraft master, is built and checked (see "SolidCraft master (H2)"); Jan approved the fold range 60°–120°, default
120°, on 2026-12-08 (see "Fold"). H3, the smooth browser generator, is pushed (16d5fc7, 2026-12-08). H4, the surfaces
(textures, text, face, colours), is built and checked (see "Surfaces (H4)"); not pushed yet, Jan's test print of both
textured default bunnies is the checkpoint. The numbers come from
`Easter/solidcraft/bunny_gen/geom.py`. It holds every equation in closed form, the checks and the expected volumes of
the bodies of revolution. Later phases:

- H1: fit test of the ear plug and the keyed bayonet;
- H2: SolidCraft master `D:\CreativeProjects\Solidcraft_Models\Easter_bunny_v1.sc`, rows "Ei-Hase" / "Kugelkopf",
  snapshot `Easter/solidcraft/easter_bunny.sc`, built by `bunny_gen/gen.py`;
- H3: browser generator `Easter/web/bunny/`, smooth bunnies (2026-12-08);
- H4: surfaces (ribs, structures, text, face, colours on the skin), 2026-12-08;
- H5: the finish.

Plan: `C:\Users\jan.poepke\.claude\plans\mein-n-chstes-projekt-orientie-snappy-dragon-of-88a9d699-ace7-48f1-b081-2ca35be7ef3d.md`.

The bunny is the second object of the `easter` section. It opens like the Easter egg, with the same bayonet and the
clearances from its fit test (`egg_spec.md`), and stays parametric with ribs, structures and optional text.

Reference photos are in `_input/easter/`. They are other makers' product photos and are never published:

- `Osterhase_Beispiel1.jpg`: round head, ribbed top, smooth lower part in its own colour;
- `Osterhase_Beispiel2.png`: slender egg body, fine ribs over a textured band, half-sphere feet, one folded ear;
- `Osterhase_Beispiel3.png`: round head, ribs all over.

The shapes are our own generic geometry. Site name: "Parametric Easter Bunny" / "Parametrischer Osterhase".

Decisions (Jan, 2026-12-07):

- The ears are separate parts, printed flat and plugged into the head.
- Both styles split at the belly, the widest point.
- The site has one generator with two cards (`variant` egg / round).
- v1 extras, each switchable: feet, tail, coloured inner ear, face.

Standing rule: no support, overhangs ≤ 45°, fits tested.

Silhouette sheets: `bunny_gen/silhouettes.py` writes `Easter/export/bunny_h0/bunny_silhouette_{egg,round}.png`. Each
sheet has:

- front and side views, and a half section coloured by lean in the print pose;
- the sizes H 100 / 150 / 220 side by side;
- the ear in its print pose, and the folded ear across its fold line;
- the reference photo, so the sheets stay in the git-ignored `export/`.

A third sheet, `bunny_silhouette_range.png`, shows each shape parameter at the ends of its range, at H 150, with the
clamps that acted.

## Frame and parts

- **Body axis:** Z, foot on z = 0. Front = −Y (face, feet), ears at ±X, tail at +Y.
- **Unterteil (lower part):** foot to the split z = zs, with the bayonet collar.
- **Deckel (lid):** split to the top, with the ear pockets.
- **Ohr links / Ohr rechts (ears):** printed flat. They are mirror images; only a folded ear differs.
- **Lid model:** closed and locked; the pin angles are measured in this position.

## Shape

The body is a solid of revolution. Its outline r(z) is made of pieces that meet at stations with a **vertical
tangent**: the belly maximum (= split), the neck minimum and the head's equator. So the outline is C1, the split is a
plain circle (as on the egg), and every point is a closed-form expression of the parameters: SolidCraft equation
curves, no constraint solving (lesson of the tree v2).

Inputs shared by both styles (geom.py names, with the page names from `bunny_params.json` in brackets):

| Name | Default | Meaning |
| --- | --- | --- |
| `H` (height) | 150, range 100–220 | body height without the ears |
| `t` (wall) | 1.8 | wall thickness; choices 1.8 / 2.0 / 2.4 |
| `aov` | 45° | the foot's steepest lean |
| `base` (base) | 60 %, range 40–80 | base diameter / belly diameter (see "Base and foot") |
| `foot_h` | 0.5 | the foot is the lower ellipse's tangent from at least this high |

### Egg body (`style` egg)

The egg's profile. `k` (width, %) 0.50, range 0.40–0.65; `s` (split, %) 0.40, range 0.35–0.45.

```
b = k·H/2   zs = s·H   lower semi-axis a1 (see "Base and foot")   upper a3 = H − zs   (head: rH = b, zE = zs)
outline  r = b·sin θ,  z = zs − a·cos θ       (a = a1 below, a3 above; θ from the axis)
```

### Round head (`style` round)

Inputs:

| Name | Default | Range | Meaning |
| --- | --- | --- | --- |
| `kb` (belly) | 0.55 | 0.45–0.65 | belly Ø / H |
| `sr` (belly_at) | 0.33 | 0.28–0.38 | split / H |
| `kn` (neck) | 0.45 | 0.35–0.60 | neck Ø / belly Ø |
| `kh` (head) | 0.72 | 0.60–0.85 | head Ø / belly Ø |
| `eh` (head_top) | 1.0 | 0.85–1.15 | top height / head radius |
| `aon` (chin) | 40° | 30–45° | lean of the head's underside |

```
b = kb·H/2   zs = sr·H   rN = kn·b   rH = max(kh·b, rN + 0.1·b)   a3 = eh·rH   zE = H − a3
cosine blend  r(u) = r1 + (r0 − r1)·(1 + cos πu)/2,  z = z0 + h·u   (vertical tangent at both ends,
              max slope dr/dz = (r0 − r1)·π/(2h) at u = ½)
flare (neck → head equator):  hf = (rH − rN)·π / (2·tan aon)   → its max lean is exactly aon
zN = zE − hf     shoulder (belly → neck): cosine from (b, zs) to (rN, zN), hs = zN − zs
outline: foot, lower half-ellipse (b, a1), shoulder, flare, quarter ellipse (rH, a3) to the pole
```

- The shoulder's lean `atan((b − rN)·π/(2·hs))` is 35.5° at the defaults. It may exceed 45° on the outside, because
  the lid's outside narrows going up there, but at most `max_shoulder` 60° (next section).
- The head must be at least 10 % wider than the neck, otherwise the flare height is 0.

### Opening and shoulder clamp

Two limits, one lever:

- **Opening:** `2·ri` must reach `min_open` 30 mm, so small eggs and sweets fit through it (both styles).
- **Shoulder (round head):** it may lean at most `max_shoulder` 60° from vertical.

Why:

- A big head on a thin neck above a high, wide belly leaves a short, almost flat shoulder. The 45° shadow then shrinks
  the bore: kb 0.65, sr 0.38, kn 0.35, kh 0.85 at H 100 gave a 4 mm shoulder at 83° and an opening of 3 mm.
- With the opening alone clamped, the same set at H 150 still had a 10 mm shoulder at 78°. Jan found it too extreme
  at the H0 checkpoint: it was the only panel on the range sheet he rejected.
- A head cap alone (kh ≤ 0.80) would not help, because kb 0.65, sr 0.38, kn 0.35, kh 0.80 still gives 75°. Every
  panel Jan approved stays at or below 46°.

How:

- `derive` widens the round head's **neck** (`kn`) in steps of 0.005 until both limits pass, at most to kh − 0.1. A
  wider neck shortens the step and lengthens the shoulder (the flare gets lower), so the lean falls on both counts.
- The egg body has no shoulder. For the opening it widens its **width** `k` instead.
- `clamped`, `clamp_why` (opening / shoulder) and `kn_wanted` / `k_wanted` record what happened, and the page names
  it.
- Example: kb 0.65, sr 0.38, kn 0.35, kh 0.85 at H 150 gets kn 0.52, a 60° shoulder and an opening of 62 mm.
- In the grid, 28 of the 162 round-head sets are clamped: 16 for the opening and 21 for the shoulder (some for both).

### Base and foot (both styles)

Jan's test prints (2026-12-09): without feet the bunny tipped over very easily, and even with feet it tipped
backwards. Until then the foot was the egg's: the lower half-ellipse (b, zs) with a tangent cone where it leans `aov`,
a base of 0.29·b (egg) / 0.36·b (round). Now the lower half-ellipse is stretched downward so that the bed cuts it at
the base radius `base`·b ("Standfläche", default 60 %, range 40–80 %, Jan's choice).

```
a1 = zs / √(1 − base²)           the ellipse (b, a1) about (0, zs) passes base·b at z = 0
tht = max(atan(b / (a1·tan aov)), acos((zs − foot_h) / a1))
rt = b·sin tht   zt = zs − a1·cos tht   slope = b·cos tht / (a1·sin tht)   rf = rt − zt·slope
```

- **Foot:** the ellipse's tangent from tht down to the bed, from where the ellipse leans `aov` or foot_h (0.5 mm) high,
  whichever is higher. So the outline is one line and one arc in every case, and the master keeps one topology. Where
  the ellipse leans at most aov at the bed, the tangent over the last 0.5 mm is the ellipse within microns, and the
  base is base·b.
- **Lean at the bed:** `atan((b/zs)·(1 − base²)/base)`, 33.7° (egg) and 41.6° (round) at the defaults. It reaches 45°
  at `base = (√(c² + 4) − c)/2` with c = zs/b: 0.48 (egg), 0.57 (round head) at the defaults. Below that the 45° foot
  cone takes over and the base comes out wider than asked; the page says so (`baseWider`, e.g. round 40 % → 45 %).
- **Cavity:** the ellipse (A1, B1) = (a1 − t, b − t) about (0, zs) above a flat floor t high, from
  `thf = acos((zs − t)/A1)`; the 45° chamfer to the collar (`thc`) stays.
- **Default bunnies:** base Ø 30 / 45 / 66 (egg H 100 / 150 / 220), 33 / 50 / 73 (round); before: 14 / 22 / 32 and
  20 / 30 / 44.
- **Grid** (the 270 sets of "Checks" × base 40 / 60 / 80 % × tail support off / on, 2026-12-09): 0 problems. The 45°
  foot widens the base in 201 sets at 40 % (most round heads), in none at 60 % and 80 %.
- **Tipping angle** of the assembled bunny at H 150 (all four parts at one density, the centre of mass against the
  convex hull of the bed contact; scratch script `stability.mjs`, 2026-12-09). Before → base 60 %:

| | egg, no feet | egg, feet | round (no feet) |
| --- | --- | --- | --- |
| backwards | 6.8° → 14.2° | 8.6° → 15.6° | 9.1° → 15.1° |
| forwards | 6.5° → 14.0° | 21.2° → 21.4° | 9.7° → 15.8° |
| sideways | 7.5° → 14.9° | 18.5° → 18.3° | 9.4° → 15.4° |
| backwards, tail as a support | 17.8° | 19.3° | 19.5° (21.2° with feet) |

## Print orientation and overhangs

- **Unterteil:** stands on its foot (and the feet), opening up.
  - Outside: the foot (the ellipse's tangent, at most 45°), then the ellipse.
  - Inside: a flat floor t high, then the cavity ellipse (A1, B1) = (a1 − t, b − t). It ends in a 45° cone to the
    collar's inner wall (`thc`, as the egg).
- **Deckel:** stands on its rim (the split plane), head up, the same way round as assembled.
  - **Outside:** the outline may widen going up by at most 45°. Only the round head's underside widens, and its
    flare is built with a lean of exactly `aon` ≤ 45°.
  - **Inside:** the cavity may narrow going up by at most 45°.
- **Egg lid cavity:** the offset ellipse (A2, B2) = (H − zs − t, b − t), then the egg's 45° ceiling cone to the apex
  (0, H − t).
- **Round lid cavity:** offset **radially** by `tr = t / cos(min(45°, max(shoulder lean, aon)))`.
  - A normal offset loops where the shoulder is steep (shapely failed with "side location conflict"). The radial
    offset is a function of z, so it cannot loop.
  - Up to 45° lean the normal wall stays ≥ t.
  - Steeper stretches get the 45° shadow and are thicker there.
  - The head cavity is the ellipse (rH − tr, a3 − t).
- **Shadow:** the cavity wall must satisfy `r(z) ≤ r(z') + (z' − z)` for every z' above z (`shadow45`).
  - In CAD this is a 45° cone through the point where the steep stretch ends. For a cosine shoulder steeper than 45°,
    that point is closed-form: `u2 = 1 − asin(2h/(π·d))/π` with d = b − rN, h = hs.
  - The lid's bore must stay inside that cone too: `rb = min(curve(zb) − tr, r2 − tr + z2 − zb)`.
  - The ceiling is the 45° cone to (0, H − t), as on the egg.
- **Check:** every boundary face of both half sections, inside and out, bayonet included. A face's lean comes from
  its outward normal (`face_leans`); the faces on the bed are skipped. The limit is 45°, and every part passes at
  exactly 45.0°.
- **Feet:** the upper halves of ellipsoids. They face up everywhere and are vertical at the bed.
- **Tail:** a ball on a tangent 45° cone (teardrop), or standing on the bed (37° there), see "Tail".
- **Ears:** flat, back on the bed, the inner ear up. For the folded ear see "Fold".

## Bayonet

Same parts and constants as the egg (`egg_spec.md` "Bayonet", `BAYONET` in geom.py):

- collar hc 8 / tc 2.6 on the lower part;
- L-grooves, detent bumps (di 0.2), radial play cr 0.25;
- three pins inside the lid rim.

Only `rb` (the lid bore radius at zb = zs + hb, hb = hc + cz) comes from the body:

- Egg: on the cavity ellipse, `rb = B2·√(1 − (hb/A2)²)`, as the egg.
- Round: on the radially offset shoulder, limited by the 45° cone (see above).

The other radii follow `rb`, as on the egg: `ro = rb − cr`, `ri = ro − tc`, `rim = b − rb − ce` (≥ min_wall 1.2).

**Keyed pins:** the pins sit at **0° / 110° / 235°** instead of 0/120/240.

- Feet, tail, face and text have a front, so the lid must lock in one position only (ears to the side, face to the
  front).
- Every wrong position (lid turned by 110°, 125°, 235° or 250°) leaves exactly one pin 15° off its slot. 15° at the
  collar is 5.9 mm at H 100 (ro 22.6), about one pin width (wp 6), so that pin sits on the collar top.
- Each pin's L-groove spans `dp + dst + lock + de`: 56.6° at H 100, 50.7° at H 150, 47.1° at H 220.
- The material between neighbouring grooves at the collar outside is `(gap − span)·ro`, at the smallest gap of 110°:
  21.2 / 36.5 / 58.0 mm at H 100 / 150 / 220 (egg body).
- The groove profile, clearances and detent stay the tested ones.
- H3 checks this with `bunny_assembly.mjs`: the lid is free in one position only, the other two collide.

## Ears

### Outline (ear B, 2026-12-08)

Jan found the H3 ears angular and not like real bunny ears (2026-12-08, with photos). Ear B, his choice of three
proposals: a slender neck above the root, the widest point at half the length, a round tip, an axis that bends
slightly outward, a fuller outer side, round front edges and a dished inner ear.

The outline lies in the ear plane (a across, outward for both ears; v along from the root, 0, to the tip, L). Side
s = +1 is the outer side, −1 the inner one:

```
L = ear_len·H (0.45)   W = max(ear_w·L, ear_wmin) (ear_wmin 12)   vc = ear_c·L (0.50, widest)   A = L − vc
h(v) = wb/2 + (W − wb)/2 · sin(π/2 · min(v, vc)/vc)^neck + W/2 · √(1 − q²) − W/2,   q = (max(v, vc) − vc)/A
       the lower part (neck 1.25: a slender neck above the root) spliced at vc with the upper half-ellipse; both
       are flat there, so value and slope join
a_s(v) = cx(v) + s·k_s·h(v),   cx = ear_curve·v²/L (0.07: the axis bends outward),   k_s = 1 + s·ear_asym (0.06)
upper part by τ: v = vc + A·cos τ,   a = cx(v) + s·k_s·W/2·sin τ   (τ from π/2 at vc to 0 at the tip)
below v = 0 the root sides a = ±k_s·wb/2 continue down to v = −sink (see "Seat")
```

- **Root width:** `wb0 = min(W, max(ear_base·W, 2·wf + 3 + 2·ec))` (ear_base 0.46): at least the pocket's mouth +
  3 mm + the back chamfer at both sides. It widens where the mouth needs it (see "Seat").
  - At most W: a root wider than the widest point turns sin^neck's amplitude negative, and the lower part bends
    inward at v = 0 with curvature without bound. No round fits there (the sweep's H 100 ear 30 % failed: W 12,
    wb 12.04). The room at the mouth still counts the chamfer below v = 0, where the root sides stay upright: on the
    safe side.
- **Thickness:** `ear_t` 4 mm.
- **Edges:** a round `er = min(ear_er 2, ear_t/2, 0.6·ρ)` on the front edge and a 45° chamfer
  `ec = min(ear_ec 1.5, 0.6·ρ)` on the back edge; `ρ = ((1 − asym)·W/2)²/A` is the tip's least curvature radius (the
  inner half-ellipse's). The round runs from root side to root side, down the root sides into the head. The chamfer
  runs along the outline from `ear_root_plain` 0.5 mm above v = 0 on one side to the same height on the other, and
  ends there in a flat end (a concave corner). Below it the ear stays plain and the root sides upright, because there
  the chamfer met the head's trim face in a convex corner that leaned 62°, and PrusaSlicer supported it (H4 checks of
  ear B). The root edge stays sharp. The chamfer lies on the bed: the back edge looks soft and shows no elephant's
  foot.
- **SolidCraft and the edge chains:** the outline's pieces meet tangent or nearly so: at the tip, and at v = 0, where
  sin^neck (neck > 1) leaves the root side tangent and the fitted spline a few degrees off. Whether SolidCraft's
  chain runs through such a joint changes with the parameters: with only one edge picked, the chamfer of narrow ears
  stopped at the tip (ear_w 30 %: 32 mm³ too much) or ran down the root sides (H 100, ear 30 %: 4.7 mm³). So
  `gen.py` picks every piece (both lower parts, both half-ellipses, for the round the root sides too), and the
  chamfer works on the ear above `ear_root_plain` split off (`solid.split_body`), the rest joined again after it.
  - Not at v = 0 itself: where W = wb the lower part runs on almost straight from the root side, and SolidCraft's
    booleans refused a plane through that seam (a fill under the chamfer as well as the split: "partially coincident
    edges", a vertex gap of 5.5e-5 > 4e-5 mm).
  - The port builds the same: the loft chamfered all round, below `ear_root_plain` the plain outline prism instead.

### Inner ear: the dish

A dish in the front face, its wall `dish_al` 25° from the face, with a round at its floor and at its rim. Its depth is
the page's "Inner ear": flat or 1.4 mm (the H3 recess was 1 mm with vertical walls). It can be painted in its own
colour: the colour changes only in the ear's top layers.

```
κ = min(1, (W − 2·rim − 2)/(2·rc))     narrow ears: rc, depth and rounds scale by κ; no dish below κ 0.4
rim 3.5 (outline to the dish's top edge)   rc 7 (least half-width at its ends)   depth dd = ear_dish·κ (1.4)
floor round rf = 4·κ   rim round rr = 5·κ   floor inset ins = dd / tan 25°
sides: the outline's offsets by rim from vb to vt, where the dish is 2·rc wide (vb ≥ dish_v0·L = 0.12·L, vt ≤ 0.98·L)
caps: cubic Béziers between the sides' ends, leaving along the sides' tangents, control length k = (2/3)·chord;
      the top cap's k = (2/3)·chord / (1 + max(0, cos(φ/2) − cos 72.5°)), φ its turn, cos(φ/2) = √((1 − t0·t1)/2)
```

- **Cap length:** 2/3 of the chord is right for a half circle (φ 180°). At a wide ear's tip the sides converge, and
  the top cap turns by 70° only (H 220, ear 60 % × 45 %). There the 2/3 handles bulged it into a bump of radius
  2.8 mm, the floor's offset by ins (3 mm) turned it into a cusp, and the floor round failed. So below φ 145° the top
  cap's handles shorten.
  - The handles of a true arc, (2/3)·chord / (1 + cos(φ/2)), would change every cap. SolidCraft refused them at
    the defaults: the floor round at the bottom cap (142–152° over the range), and the rim round at the top cap
    (149°). Above 145° the caps therefore stay as they were.
  - Least radius of the floor edge at the top cap, over H 100–220 × ear length 30–60 % × width 30–45 % with a full
    dish (κ 1): 1.91 mm (2/3 throughout: 0.01). The defaults have 2.05 mm.

- **SolidCraft:** a sketch on the front face and a drafted cut (`taper −(90° − al)`). At the defaults it refused a
  floor round of 5 at the straight top (about the floor edge's radius / sin al); 4 and 4.5 passed, so rf is 4.
- **Dish in the master** (Jan, 2026-12-08): the master's dish has no rounds; the browser generator keeps them. The
  checks against the master build the port's ears the same way (`makeEar(…, { dishRounds: false })`). SolidCraft
  0.58.0 refuses the two rounds across the range:
  - After a parameter change to a smaller dish (H 150 → 100) both fail: the floor round with `trim_leaks`, the rim
    round with an edge gap of 4.06e-5 against the tolerance 4e-5. The same values built from scratch pass. The
    tapered cut keeps the faces of its first build: its wall is split into many faces (241 at H 150, 176 when built
    fresh at H 100), and after the change it still has 241.
  - At H 220 the floor round fails even in a fresh build (`CalcFilletIntFillet` at the joint of the bottom cap and a
    side); after a change to H 220 the rim round fails (cusps, repeated control points).
  - Tried, all refused: the rounds swapped; the floor round on a separate tool body; rf × 0.85; curve tolerance
    1e-4; a ruled loft for the wall (without connectors it joins the wrong points and the wall sags, 4.6 mm³ at the
    defaults; with connectors at 1/8 of each curve it is exact, but both rounds fail at the faces' seams, "Fillet
    Corner").
  - Reported upstream with a synthetic script (a plate, the dish outline from 25 numbers, the cut, both rounds, one
    `parameters.change`): `Easter/export/solidcraft_issue/` (`issue.md`, `repro.json`, `control.json`,
    `larger.json` for the fresh H 220 failure). When SolidCraft builds them, the rounds go back into the master.
- **Folded ear:** the dish ends `dish_rimf` 2 mm short of the fold line. One cap would bulge far past a tilted line, so
  the dish ends in two arcs of radius `rcf` (5·κ) with a straight run between them, parallel to the line. Each arc's
  centre lies on its side's offset by rim + rcf, rim + rcf short of the line. A straight top that keeps rimf from the
  line anyway stays.
  - In the master, the run is the two arcs' common tangent: it is parallel to the line through their centres and lies
    rcf toward the fold line, and each arc is a three-point arc from its side to the run. The centres' places along the
    sides (`dvr`, `dvl`) are fitted numbers with 6 digits. They miss "rim + rcf short of the line" by up to 3e-5 mm.
    A run placed from the fold line (until 2026-12-08) therefore met the arcs in a kink of 1e-4–1e-3°. Where the kink
    pointed one way, the taper cut left a face of no width at the joint (egg defaults, egg_fold90_75), and the STL had
    non-manifold edges. The run now lies 2.000 ± 0.00006 mm from the line, and the arcs meet it within 1e-11°.
- **No dish** (`dish_kind` none): the page's "Flat"; κ < 0.4 (W under 14.6 mm); a folded ear whose corners find no
  room above vb or leave a run under 0.5 mm. At the default ear the folded ear's dish needs fold_at ≥ 45 %; at 40 %
  it is flat.
- `dish_kind` per ear (straight / corner / none) chooses the dish; SolidCraft's rows suppress the other dish's
  features.
- **Port:** the chamfer is a ruled loft between the outline moved in by ec on the back face and the outline ec up; the
  dish tool a ruled loft between its floor and top outlines. Every rail is a B-spline through the same parameters
  (`GeomAPI_PointsToBSpline`, degree 3–5, C2, 1e-4), so the rulings join matching points and both come out exact. At
  the defaults the port's ears (without the dish rounds) agree with SolidCraft's to 0.01 mm³.

### Pose on the head

- **Root point:** on the head ellipse (rH, a3) at the angle `ear_at` from the top pole. The style defaults are egg
  38° and round 28°.
- **Ear frame (a, v, w):** the axes (across, along, out of the front face) start as (X, Z, −Y). Three rotations
  follow in this order:
  - **turn** `ear_turn` 10° about the ear's own axis, front face outward;
  - **lean** `ear_lean` 5°, top to the back;
  - **splay** `ear_splay` 12°, top outward.
- The ear at −X is the mirror image in X.

### Fold

Choices: none / left / right / both, seen from the front.

- **Fold line:** passes (0, fold_at·L) in the ear plane and rises outward at `fold_tilt` 15°. At 15° the tip hangs
  forward and a little outward, like a lop ear. At 35° (ear B until 2026-12-09) it stood out sideways as a flat
  paddle; Jan's test print, 2026-12-09, chose 15° from renders at 0°, 15° and 35°. (45° until ear B: the round tip's
  edge round overhung where the steeper line crossed it.)
- **Fold:** the tip turns toward the front face by `fold_ang` about an axis `fold_r` above the front face
  (`fold_map`). So the bend has inner radius fold_r and outer radius fold_r + ear_t. fold_r is 10 since 2026-12-09
  (ear B: 6, before that 1.5).
- **Bend:** the ear is cut at the fold line (the tip from a copy), and the bend is the base's cut face revolved by
  fold_ang about the fold axis. So the ear's front round and back chamfer go on round the bend, and its flanks carry
  on from the ear's sides.
  - The fold line crosses the outline at an angle θ, which stretches the back chamfer in the cut by 1/sin θ.
    Revolved, that flatter chamfer leans `asin(cos φ / √(1 + sin²θ))` from vertical at φ above the bed, over 45°
    near the bed (47–49° at fold_at 60–75 %, where PrusaSlicer supported it at 75 %).
  - So the cut face's back chamfers become 45° in the cut plane first: from the side's foot (l0 / l1, ec above the
    back face) ec inward to the back face. At the joint the bend's back ends then stand up to `ec·(1/sin θ − 1)` out
    of the ear's chamfer (0.2–0.6 mm, at the bed).
  - The port replaces the chamfer edges in the cut face (`bendSection`). The master revolves the cut face and joins a
    revolved triangle on each end: (l − ec + 0.02, 0), (l + 0.08, ec + 0.06), (l − 2ec, 0) in the cut plane, which
    also lies in the cut face (its chamfer starts ec/sin θ inward). Its 45° edge passes 0.02 mm under the side's foot
    (l, ec), and its corner sticks out of the side by 0.08 mm (a sliver ridge round the bend, 0.04 mm high at the
    side, 0.04 mm³ per end). The port runs the side down to ec − 0.02 and the 45° line from there. The checks
    against the master build the port's bend the master's way (`makeEar(…, { masterFold: true })`: the cut face
    revolved and the triangles joined, ridges and all); then the folded ears agree within 0.014 mm³ and 0.005 mm²
    (8.5 mm² of ridge area without it).
  - Why the offset: l0 / l1 are fitted numbers, µm off the face's real corner. With the edge (or the triangle's
    corner) through the corner, SolidCraft 0.59 refused the join ("a merged vertex needs tolerance 1.6e-5 … 8.2e-5":
    the default with the corner on it; long ears and fold 60° / 90° with the corner 0.02 mm out but the edge still
    through it, `check_sc.py`, 2026-12-09).
  - From 2026-12-08 to 2026-12-09 the bend was a plain section (the chord l0 − 0.05 … l1 + 0.05 by ear_t): sharp
    edges and blocks at both ends, which Jan found too technical in the test print. It had replaced the cut face's
    revolve because SolidCraft 0.58 kept that face's first-build outline through a parameter change to a larger ear
    (H 220: the bend short by 940 mm³). SolidCraft 0.59 follows it (`check_sc.py`, 44 sets, 2026-12-09).
  - Tried and dropped (2026-12-09): a crease (the bend and the tip turned 45° about the back face's line on the bed,
    no foot) left convex corners of 61°, which PrusaSlicer supported; a foot made of the whole section carried down
    the 45° tangent broke the fuse (open edges).
  - Before the plain section (until the H4 checks of ear B): a 45° collar under the chamfer. Where its flank met the
    chamfer, the corner leaned 54.7° (two 45° faces whose normals differ by θ meet in a ridge leaning
    `90° − atan(cos(θ/2))`, here θ = 90°), and PrusaSlicer supported it.
- **Print:** the base lies on the bed and the tip rises at fold_ang. Its faces lean `|90° − fold_ang|` from vertical,
  which would allow 45°–135°. But where the tip's front (or back) face meets a side wall that leads outward as the tip
  rises, the convex corner leans more than its faces: where the fold line crosses the ear obliquely, one side of the
  tip starts obliquely (the ridge rule, `site/shared/texture/overhang.js` `ridgeCheck`). Measured on the master's
  laid ears (H2, `check_print.py`, fold line at 45°): ridges ≤ 45° for **60°–120°** at fold_at 40 / 55 / 75 %, 49°
  at 55° and 125°, 52° at 130° (fold_at 40 %), where PrusaSlicer adds supports under the tip. So the range is
  **60°–120°, default 120°** (changed in H2 from 45°–135° / 130°). The round bend at 15° keeps every ridge ≤ 47° over
  that range (H 100 / 150 / 220, fold_at 40 / 55 / 75 %, 60° and 120°).
- **Pose on the bunny:** the tip hangs forward and a little outward and shows its back.
- **45° foot under the bend:** a round outer bend would overhang near the bed, like a bottom fillet: the first layers
  step out by 0.6–0.8 mm. So the outer bend runs as an arc only from 45° on. Below that, a 45° line meets the bed at
  `√2·Ro − (ear_t + fold_r)` from the bend start, with Ro = fold_r + ear_t.
  - The foot is as wide as the section's back (l0 + ec − 0.02 to l1 − ec + 0.02, where the 45° chamfers end) and
    lies at radii over Ro − 0.3, from 0.3 mm behind the fold line. It reaches up to `(ear_t + fold_r)(1 − 1/√2)`
    (4.1 mm at the defaults). Its ends are upright: a 45° chamfer there would meet the 45° foot in a ridge of 54.7°.
  - Cut to the cut face's own width (before the band), it narrowed with the front round above ear_t − er. At each end
    a strip of the bend's outer arc 0.2–0.3 mm wide then hung at 48–51°.
- **Inner ear:** on a folded ear the dish ends short of the fold line (see "Inner ear: the dish"). In the risen tip
  a dish's upper end wall would face down; the tip shows its back on the bunny anyway.

### Seat

- **Shift** (ear B): the pocket's mouth lies off the root's middle (the tongue shifts inward for the wall, and its
  inner corner leaves a steep head higher up). The ear, not its tongue and not the pocket, moves by
  `ear_shift = (min outer room − min inner room)/2` along −a, so its root has the same room at both sides: 2.0 mm at
  the egg's defaults. The room is measured within the outline as the chamfer and the round move it in at each
  corner's w (`ear_inset`).
- **Root widening:** where the balanced room stays under 0.5 mm (splayed ears: the tongue stands at an angle to the
  ear, so the mouth and the tongue's top spread across), the root widens in 0.05 mm steps up to 0.65·W; beyond that,
  `ear_at` clamps (see "Plug").
- **Sink:** the ear's root edge reaches down to `v = −sink`, so every point of the root edge lies inside the head:
  `sink = max entry depth over the root corners (after the shift) + 1 mm`. At the defaults it is 7.7 mm (egg H 150).
- **Root face:** the ear is trimmed by the head surface, so it sits flush. In the print pose this face leans about
  9° (turn and lean), which is harmless.

### Plug: tongue and pocket

- **Tongue:** the plug star's barbed tongue (`plugstar_spec.md`): two prongs with a slit and a 30°/45° barb.
  - Dimensions: tk 3, wt 6.2, sw 2.2, bd 0.8, bl 0.8, lp 10. The fit test's right ear had lp 12; both work, and
    10 needs 2 mm less depth in the head.
  - It lies flush with the ear's back face (w from −ear_t/2 to −ear_t/2 + tk).
  - It is part of the ear, printed flat.
- **The fit sits on the ear** (decided in H1): the pocket always has `pocket_play` 0.15 per side; the plug star's
  numbers. The ear's tongue carries `ear_fit` (0.10 / 0.15 / 0.20; default 0.15, confirmed by the fit test):
  - it grows by `gr = pocket_play − ear_fit` per side, so the catch face moves gr deeper and the barb stays on the
    pocket shoulder's line (the same overlap as in the plug star);
  - the tongue's end stops `ear_fit` short of the pocket floor.
  - So one printed head takes ears of any fit, and a tighter or looser ear needs no new head. While passing the
    channel a prong bends `bd − ear_fit`; two barbs overlap a pocket wall by
    `2·tk·[(bd−f)·bl + (bd−f)²/2 + (bd−f)²·√3/2]` (f = ear_fit), which `check_fit.py` confirms on the meshes.
- **Top edge:** the tongue reaches 1 mm above the head surface at each side (`u_tin`, `u_tout`), so it is slanted.
  - The vertical tongue meets a steep head flank at a grazing angle. On slender eggs the parametric 38° are a 65°
    surface, and the tongue's inner corner leaves the head up to 13 mm higher than its outer one.
  - The pocket's flat top `u_top` lies 1 mm above the highest mouth corner.
- **Direction:** the tongue points **straight down in the lid's print pose**: body −Z projected into the ear plane.
  - So the pocket stands vertical in the printing lid, and both 45° catch shoulders print.
  - The tongue is therefore not parallel to the ear's axis: it is about 12° off (splay), as shown on the sheet.
- **Depths along the tongue (u):**
  - `u0` = the entry depth of the prongs' corners + 1.5. The prongs start below the head surface.
  - `ucat = u0 + lp` is the catch.
  - `uend = ucat + bd + bl + bd·√3`.
- **Shift:** the tongue moves inward, toward the head's axis, in 0.1 mm steps until the wall beside the pocket is
  ≥ `pocket_wall` 1.2.
  - The limit is `wb/2 − wf − 0.5`, so the tongue stays inside the root width.
  - The wall is measured from u0 + 1.5 on. The mouth is covered by the ear's root, so it needs no wall.
- **Ear root clamp:** `ear_at` moves toward the pole in 1° steps, as the egg clamps its twist, until three things hold:
  - the wall beside the pocket is ≥ 1.2 (no shift was enough otherwise);
  - the two pockets are ≥ 1.2 apart;
  - the ear's root covers the pocket's mouth and the tongue's top corners, 0.5 mm inside the ear's outline
    (`mouth_room`, after the shift and the widening). On steep flanks with much splay the mouth's inner corner pokes
    out beside the root otherwise;
  - the boss blocks clear the collar by 1 mm (see "Boss").
  - This happens to small or slender bunnies, for example egg H 100: ear_at 33° instead of 38°. The page says so.
  - Below about H 100 even the pole gives no wall, so the minimum height is **100**, not 80 as planned.
  - Narrow ears made the mouth clamp run out (slender eggs, ear_w 0.30, 20° splay). So the ear is at least
    `ear_wmin` 12 mm wide, and its root at least the mouth + 3 mm + both chamfers.
- **Boss** (changed in H1): a block around each pocket that reaches from the pocket out into the lid wall.
  - In the vertical plane through the axis along the pocket's direction (ρ outward, z up), it is the outline
    `(ρ_in, top) – (ρ_in, z_in) – (ρ_a, z_a) – (ρ_out, z_a) – (ρ_out, top)`, extruded across over the pocket's width
    plus 1.2 per side. Its sides are vertical.
  - Its underside is a **45° plane that rises from the wall towards the axis**. The lowest edge (ρ_a, z_a) lies
    0.5 mm inside the wall: ρ_a = cavity radius at z_a + 0.5. Printed on the rim, the block grows out of the wall
    layer by layer.
  - z_a is the highest height for which every pocket point keeps 1.2 above the 45° face (measured square to it):
    `z_a + ρ_a ≤ min(z_p + ρ_p) − √2·1.2`. ρ_in = the pocket's innermost point − 1.2.
  - Why: the H0 boss was a vertical cylinder ending in a 45° cone tip hanging from the ceiling. Its tip is an island
    in mid-air when the lid prints on its rim. PrusaSlicer's organic supports showed it only as one stub layer on the
    bed, its grid supports as a tower up to the tip (H1, egg H 100: tips 21.8 / 23.8 mm above the rim).
  - The block must clear the lower part's collar by `boss_gap` 1 mm: its underside over the collar (r ≤ ro, lowest
    at ro) stays ≥ 1 mm above the collar top zs + hc. At the defaults the gap is 27 / 55 mm (egg / round, H 150), 6.9 mm
    at egg H 100.
  - Short, wide lids (egg H 100, s 0.45, k ≥ 0.5): the cavity is a 45° cone almost down to the bore. The block's
    underside runs parallel to it and meets the wall only near the bayonet, so the gap shrinks to 0.25 mm. Then the
    ear root clamp moves the ears toward the pole until the gap is 1 mm (k 0.65: 31° instead of 35°). The H0 rule
    (lowest point ≥ 2 mm above zs + hb) came from the cone tip that hung above the opening; the block's lowest edge
    lies in the wall, so the collar is what it must clear.
  - Both blocks together fill 2.2–4.5 cm³ of the cavity at the default bunnies. They replace a solid head cap: the egg
    lid would be 98 cm³ instead of 39 + 4.3 cm³ at H 150.

## Feet

Two half-ellipsoids, cut at z = 0, at the front of the lower part. Fractions of the belly radius b:

- semi-axes ax 0.30 / ay 0.38 / az 0.32;
- centres at x = ±0.42, y = −0.55 (front).

They face up everywhere.

- **Since the base (2026-12-09):** the feet overlap the base on the bed (both styles, base 40–80 %): they add to the
  bed contact at the front. Before that:
- **Egg body:** the feet joined the foot cone from z ≈ 0.016·H (1.6 / 2.4 / 3.6 mm at H 100 / 150 / 220). Below that
  they stood beside the foot ring as separate islands, which printed fine: both grow straight up from the bed.
- **Round head:** the feet touched the foot cone right at the bed.
- **Default:** on for the egg body, off for the round head, which stands on its 50 mm base at H 150 (30 mm before).
- **Legs instead (2026-12-10):** the choice `feet` none / feet / legs; with legs there are no feet (see "Legs").

## Tail

A ball (radius `tail_r`·b = 0.22·b) at the back (+Y), on a tangent 45° cone whose apex points down. So it prints
without support: a teardrop.

- **Height:** wanted at `tail_z`·H = 0.27·H.
  - On the lower part the ball's top stays below zs − 2, away from the seam band.
  - On the lid the cone must enter the body above zs + 1.
- **Sink:** the ball sinks into the body by the smallest fraction k of its radius, k ≥ 0.2, for which the cone enters
  the body above the floor. It is found by bisection (`tail_fit`).
  - A ball sunk deeper than 0.7·r hardly shows ("tail sunk", a problem).
  - The default bunnies sink 0.30 r (egg) and 0.33 r (round), both on the lower part (0.46 r / 0.50 r before the
    base: the stretched lower ellipse is fuller at the tail's height).
- **Flat bowls:** where the lower part is too flat (round, wide belly, low split), the tail moves onto the lid. In
  the 270 grid sets: 27 at base 40 %, none at 60 % and 80 % (81 before the base, 2026-12-07).

### Tail as a support (option, 2026-12-09)

Jan's choice after the test prints ("Schwanz stützt", default off): the ball stands on the bed behind the lower part,
so the bunny cannot tip backwards.

- **Height:** the centre 0.6·r high, so the bed cuts the ball where it leans asin 0.6 = 37° (a contact circle of
  0.8·r). The 45° cone's tangent circle lies 0.1·r below the bed, so nothing is left of the cone.
- **Sink:** `tail_support_sink` 0.45 of r into the body at the centre's height (`r_out(zc) − 0.45·r`). Its contact
  merges with the base.
- **Profile:** the master and the port keep the tail's one profile: the arc ends `tze = min(r/√2, zc)` below the
  centre and the cone's line goes to `tzb = min(r·√2, zc)`. For a supporting tail (zc = 0.6·r) both are the bed, so
  the line runs along it; for a normal tail (zc ≥ r + 1) they are the tangent circle and the apex.
- **On the page:** shown while the tail is on. The tail stays on the lower part whatever its shape (no "tail on the
  head").

## Legs (2026-12-10)

Print-in-place chain legs instead of the feet: one choice `feet` none / feet / legs ("Füße": Keine / Füße / Bewegliche
Beine). Each leg is a chain of four parts: the hip on the lower part, two links and an upright paw, joined by three
joints (hip, knee, ankle). The legs print where they are, on the bed in front of the lower part, and move freely
once printed: the bunny sits with its legs stretched out or lets them hang from a shelf's edge.

- **Decisions (Jan, 2026-12-09):** 3 joints; the paw upright at the leg's end, its sole facing forward (heel on the
  bed); pads raised, in their own filament (`pad_filament`, default 2; 0: the lower part's); the legs replace the
  feet.
- **Fit test v1 (2026-12-09):** play 0.25 mm the best of 0.15 / 0.20 / 0.25 / 0.30; leg length (pitch 15 at H 150)
  and paw (17 × 29 × 6) right, to grow with H.
- **Organic v2 (printed 2026-12-10, fits, look accepted):** ball knuckles, teardrop rods, a toe-lobed paw with toe
  domes on its back.
- **Full print (2026-12-11): the joints fused.** The egg at H 150 with legs, sliced by Jan (CORE One, 0.4 mm nozzle,
  Prusament PLA, 0.2 mm BALANCED: outer walls 120 mm/s, seam aligned). Its G-code has no support, no brim and no bridge
  in the joints, and the flow is right; but the play was too small:
  - beads of two parts run 0.23–0.25 mm apart in a layer, but only 0.12–0.15 mm from the next layer's, because a 45°
    face comes nearer by the layer height. That holds for the pins, their sockets and the slot's back, which lies over
    the tongue in about 20 layers;
  - the aligned seam of a link stacks up in its slot's corner, so its blobs stand in the gap layer by layer (the fit
    test had the same seam: it makes the play tighter, it is not the only cause).
  - Which settings the fit tests were printed with is not known, so what made the difference is not proven.
- **Two plays (2026-12-11):** the pins get c (parameter `leg_play`: 0.30 / 0.35 / 0.40, default 0.30),
  all other faces cf = c + 0.15 (they guide nothing), and the pins grow to 1.6 / 1.4 so that they still reach 0.9 mm
  into the cheeks. In the sliced legs the least distance to the next layer's bead goes from 0.13 to 0.27 mm.
  Fit test v3 (`legs_fit.py`): 1 the old joint as the control, 2 / 3 / 4 c 0.30 / 0.35 / 0.40, marked by grooves.
- **Fit test v3 (printed 2026-12-12, CORE One, 0.2 mm BALANCED, Prusament PLA):** 1 (the old joint) very tight and
  stiff, 2 (c 0.30, cf 0.45) the best of all. So the default is 0.30; the page offers 0.35 and 0.40 for printers
  whose joints fuse.

### Frame and sizes

Leg frame: u = −y forward (away from the bunny), w = x − side·xs across, z up, bed z = 0. Joint k (0 hip, 1 knee,
2 ankle) has its axis along w at u_k = A + k·pitch, z = a. The sizes grow with s = H/150, the joint's inside with
sj = max(s, 0.8): below H 120 the joints keep their H 120 size, the plays stay.

| Size | Formula | H 100 | H 150 | H 220 |
|---|---|---|---|---|
| a, axis height | 4·sj | 3.20 | 4.00 | 5.87 |
| wt, tongue width | 4.4·sj | 3.52 | 4.40 | 6.45 |
| c, the pins' play | `leg_play` | 0.30 | 0.30 | 0.30 |
| cf, the other faces' play | c + 0.15 | 0.45 | 0.45 | 0.45 |
| Rk, knuckle | √((a − 0.2)² + (a + cf)² + (wt/2 + cf)²) + 0.02 | 5.24 | 6.44 | 9.27 |
| pitch | max(15·s, 2(Rk + cf) + 1.4) | 12.77 | 15.19 | 22.00 |
| rp / hp, pins | 1.6 / 1.4 · max(sj, 1) | 1.60 / 1.40 | 1.60 / 1.40 | 2.35 / 2.05 |
| paw w × h × t | 17·s × 29·s × max(6·s, 4.5) | 11.3 × 19.3 × 4.5 | 17 × 29 × 6 | 24.9 × 42.5 × 8.8 |
| xs, the legs' centre planes | paw_w/2 + 1.5·s | 6.67 | 10.00 | 14.67 |
| A, hip axis (egg / round) | fitted, see "Hip" | 20.8 / 23.2 | 29.2 / 32.7 | 42.4 / 47.5 |
| sole from the bunny's axis (egg / round) | ub + paw_t | 57.8 / 60.2 | 74.5 / 78.0 | 107.9 / 113.0 |

Parameters: `shape.leg` in `bunny_params.json` (with its `_comment`); `geom.legs`, `legs.py` and `src/bunny_legs.js`
(`legSizes`) compute the same numbers (`bunny_check.mjs` step 1).

### Joint

- **Knuckle:** a sphere Rk about the joint centre, cut by the bed. The proximal part P owns its outer slices
  |w| ≥ wt/2 + cf (the cheeks, with conical sockets) and its middle behind the slot; the distal part D owns the tongue
  |w| ≤ wt/2 with double-cone pins. The innermost cheek face cuts the bed-truncated sphere off its centre: with
  Rk = a√2 that cut leaned more than 45° at the bed; Rk = √(2a² + (wt/2 + cf)²) makes it 45°, and Rk is a little more:
  the cheeks and the middle meet at z 0.2, in the first layer. When they met only at z 0.5 (the first try with two
  plays), PrusaSlicer's grid put supports beside the cheeks' tips in the first layer.
- **Tongue** (x = u − u_k, y = z − a): the circle Rcam = 1.225·a in front and on top, a 45° cam line on the back
  tangent to the circle Rs = a at 135° (it meets the circle Rcam at top_ang = 135° − acos(a/Rcam) = 99.7°), the arc Rs
  to 180°, a 45° chamfer to the bed, the bed, a 45° tangent up to the circle's 315° point.
- **Slot** (cut from P over |w| ≤ wt/2 + cf): the line Rs + cf behind the cam line, the arc Rs + cf to 180°, the wall
  x = −(Rs + cf) down through the bed, everything in front; up to hip_top = Rk + 0.5 over the axis.
- **Stops:** the cam line meets the slot's 45° line after 6.5–18° up (most at small sizes), so the legs cannot fold
  upward; the slot's wall stops them after 94–99° down, so they hang straight from a shelf's edge (`check_legs.py`).
- **Pins:** double cones with 45° flanks, radius rp at the tongue's face, hp high. **Sockets:** 45° cones of radius
  r0 = rp − cf + c√2 at the cheek face (the pin's cone offset by c), to the flat tip rp − hp. Both print as 45°
  overhangs.
- **D's end:** the rod cut back by the sphere Rk + cf outside the tongue band; the tongue's bottom side edges
  chamfered on the rod's flank planes |w| = wb + z, from 0.2 mm behind the back chamfer's foot to
  lim = √((Rk + cf)² − a²) + 0.5 in front of the axis.
  - Where the side chamfers start, they meet the back chamfer in a 45°/45° corner (54.7°) 0.2 mm high. It ends within
    the first layer and prints on the bed: the ridge checks leave out ridges that end at or below 0.2 mm
    (`ridgeCheck`'s `layer1`, `check_print.py`'s `LAYER1`).
  - A bevel over the full height met the other 45° faces in ridges of 55–66° that PrusaSlicer supported (v2
    prototype), so the cheeks have none.

### Links and hip

- **Rods:** a teardrop section, a circle Rl = (a + wb)/√2 about the axis line with 45° flanks down to the flat bottom
  |w| ≤ wb = wt/2 − 0.6 (they continue the tongue's bottom chamfers). Link k: D's end at u_k, P's end (knuckle, slot,
  sockets) at u_{k+1}.
- **Hip:** the rod from the bunny's axis (u = 0) and the knuckle at A are joined to the lower part before its cavity is
  cut (the cavity takes the rod's inner part); slot and sockets are cut after the grooves.
  - **A** is the least distance that keeps the body 0.3 mm (`clear`) off the slot: the body's front in the slot's band,
    √(r_out(z)² − xin²) at the band's inner edge xin = xs − wt/2 − c, against the slot's back boundary, up to hip_top.
  - **Problem "legs":** the hip's rod must lie at least 0.5 mm inside the body (`rod_inside`: r_out(z) minus the rod's
    outer edge xs + half its width, over its height). 10.4 / 13.0 mm at H 150 (egg / round); 0.14 mm on the egg at
    H 100, width 40 %, base 40 % (the page reports it).

### Paw

- **Outline** (w, z in the paw's plane, `paw_layout`): the heel circle Rh = 0.3·pw at zh = Rh/√2 (the bed cuts it at
  45°) and the palm circle pw/2 joined by their outer tangents (12.5° from vertical); three toe lobes (radius 0.21·pw,
  0.07·pw beyond the palm, at 140° / 90° / 40°); every concave corner closed by a notch circle 0.06·pw.
- **Plate:** the outline extruded from the back face u = ub = u_2 + Rk + cf + 2·s (the neck) to the sole ub + paw_t,
  its rim rounded rf = 1.5·s on both faces, cut by the bed, fused to the ankle's D end by a rod that reaches to
  ub + rf + 0.5.
- **Domes** (`dome_axes`): an ellipsoid cap of footprint fa × fb that meets its face at 45° and stands at most h high:
  semi-axes A = fa√2, B = fb√2 and C = min(h/(1 − 1/√2), A, B) normal to the face, its centre C/√2 inside the face.
  - toes, on the back: three, 0.13·pw × 0.21·pw, 0.12·pw inside the lobes' centres, 1 mm high, reaching 0.02 into the
    plate;
  - pads, on the sole: three beans 0.115·pw × 0.14·pw, 0.06·pw inside the lobes' centres, and a heel pad
    0.23·pw × 0.36·(zt − zh) at 58 % from the heel to the palm, 1 mm high.
- **Pads:** in the master a body of their own per paw (`Ballen_rechts` / `Ballen_links`), standing on the sole. In the
  port they are fused into the paw (0.02 into it) and painted by position: the triangles beyond the sole
  y = −(ub + paw_t), where nothing else of the bunny reaches (`padFlags`).

### Master and generator

- **Master:** rows "Ei-Hase Beine" and "Kugelkopf Beine", the egg and round rows with legs and without feet; the leg
  features (stage `s2_legs`, the hips in `s2_lower`) are suppressed in the other rows. Bodies `Bein_rechts_1`,
  `Bein_rechts_2`, `Pfote_rechts`, `Ballen_rechts` and the same `_links`; the hips belong to `Unterteil`.
- **Generator** (`src/bunny_legs.js`): `legSizes` (the port of `geom.legs`), `hipAdd` / `hipSub`, `legSolids`. The
  lower part goes out with its legs as one object (`group`; one mesh in the 3MF, the pads painted with
  `pad_filament`). With a surface, the hips are mesh-boolean attachments of the skinned lower part (added rod and
  knuckle, trimmed by the inside; slot and sockets cut) with keep-outs around them, and the legs are appended to it
  as they print (`bunny_skin.js`); a text on the belly starts above the hips.
- **Page:** the choice under extras, `pad_filament` shown with legs; the build sheet says that the legs print in
  place, how to free them (bend each joint up and down until it moves easily), and that the pads have their own filament.

### Checks (2026-12-10, joints again with the two plays 2026-12-11 and the default 0.30 2026-12-12)

- **Joints** (`check_legs.py`: `legs.py`'s mesh model on `ref.py`'s lower part, 15 cases of both styles: H 100 / 150 /
  220, base 40 / 80 %, widths, the supporting tail, `leg_play` 0.35 / 0.40): no overlap as printed, 0.86–0.96 mm
  between the parts in the first layer, 94–99° down, 6.5–18° up, genus 0, no facet steeper than 45.1° (pads 42°). Exception: `legs.py` makes the
  paw's rim as a hull of balls, and the hulls leave strips 0.005 mm wide between neighbouring balls that lean up to
  70° (they come and go with the resolution). So the paw fails only on a patch wider than a line (0.6 mm), as in
  `check_print.py`.
- **Master against the model** (`check_sc.py`): 21 sets of the two legs rows; every leg body within 0.22 mm³ (H 220;
  0.07 at H 150, 0.02 at H 100), no body more. One set has the problem "legs" (egg H 100, width 40 %, base 40 %).
- **Print** (`check_print.py`: egg and round at H 150, egg at H 100 and H 220, round at base 40 % with the tail):
  every leg body watertight and on the bed, the legs together at most 48.4° (H 220; 47.8° at H 150) without a patch
  wider than 0.6 mm or a leading ridge; PrusaSlicer with the legs beside the lower part: no organic support, grid support only under the
  detent bumps; no body overlaps another. Two lessons from it:
  - Each paw goes on the plate with its pads as one object (manifold union): the pads alone hang in the air, and
    PrusaSlicer crashed on them.
  - Below the split, a grid-support move passes only within 1.5 mm in plan of a detent bump's support (3 mm more in
    the first layer, the profile's `raft_first_layer_expansion`): a bump's column runs down past the rim and on the
    H 100 egg lands on the bed beside the left hip (none when the plate is turned by 10°).
  - There its first-layer pad reached under the thigh link's first layer, and PrusaSlicer 2.9.6 crashed on the
    "gcode path conflicts" between the two objects (the model is not at fault: the manifold model has no overlap
    there). So the grid pass slices the legs on a plate of their own (2026-12-11).
- **Port against the master** (`bunny_check.mjs`, the five legs cases): all twelve bodies pass; the leg bodies
  within 0.003 mm³ and 0.05 µm (the lower part with its hips within 0.04 mm³ and 0.5 µm). The master's pads are one
  body of four separate domes, four solids in the STEP: the check collects all that lies beyond the sole.
- **Generator** (`bunny_build.mjs`, sweep 14 of 14, three with legs): the lower part with its legs one closed object,
  its pads painted; the legs take 6–9 s of the build.
- **Surfaces** (`bunny_texture_check.mjs … --slice --slice-colours`): the egg's ridges and the round bunny's grooves
  with text and face, each with legs and relief in filament 2: 0 supports; 578 / 321 tool changes (estimate 572 / 316).
- **Browser** (headless Chrome, both cards with legs, with and without a surface): builds, the legs in the
  datasheet, the pads' filament among the colours, the pads painted in the downloaded 3MF.
- **`npm test`:** the largest round bunny with legs, the round surface with legs and the pads in filament 4, two build
  sheets with legs.

## Face, surfaces, colours (H4)

See "Surfaces (H4)" at the end: what was built, and how it is checked.

## Checks (H0 and H1, 2026-12-07)

`geom.checks` reports these problems:

- `head underside`: the outside leans more than 45°;
- `section overhang`: any face of either half section leans more than 45°;
- `rim`: the lid rim is below min_wall;
- `pocket`: the wall beside a pocket is below 1.2, or the two pockets are closer than that;
- `boss`: a boss block comes closer than 1 mm to the collar top, even after the ear root clamp;
- `mouth`: the ear's root does not cover the pocket's mouth even after the ear root clamp;
- `tail sunk`;
- `opening`: below min_open even after the clamp;
- `shoulder`: steeper than max_shoulder even after the clamp.

Test runs (rerun after H1's changes: fit on the ear, mouth clamp, ear widths, boss blocks; 2026-12-07):

- **Grid, 270 sets, 0 problems:**
  - H 100 / 150 / 220;
  - egg: k 0.4 / 0.5 / 0.65 × s 0.35 / 0.40 / 0.45;
  - round: kb 0.45 / 0.55 / 0.65 × sr 0.28 / 0.33 / 0.38 × kn 0.35 / 0.45 / 0.6 × kh 0.6 / 0.72 / 0.85;
  - steepest face in print 45.0° on both halves, steepest shoulder 59.9°, smallest opening 30.0 mm;
  - least boss gap over the collar 1.07 mm (egg H 100, k 0.65, s 0.45, ear root 31°); the deepest 45° block
    face is 30.7 mm high.
- **Random, 1200 sets over the page ranges (H 100–220), 0 problems with walls 1.8–2.4.**
  - Ranges: H, wall, ear length / width / tip / splay / widest point, ear_at, eh 0.85–1.15, aon 30–45°.
  - With wall 1.6, two slender egg bodies (k ≈ 0.40) had a lid rim < 1.2. So the wall choices start at 1.8.
  - The ear root was clamped in 128 of the 1200 sets (11 %), by at most 27°.
  - Before ear_wmin and the wider root, 17 slender eggs with narrow ears left the pocket's mouth uncovered
    (`mouth`); before the collar rule, 2 grid and 2 random short, wide eggs failed the H0 boss rule.
- **Below H 100 (379 sets, H 80–100):** 15 sets have pockets that collide (round heads, even with the ear root at
  12°), and one wide egg's boss tip (the H0 cone) reaches the bayonet. Before the opening clamp, one round head had no opening at
  all. So the minimum height stays 100.
- **Default bunnies:**

| | egg H 100 | egg H 150 | egg H 220 | round H 100 | round H 150 | round H 220 |
| --- | --- | --- | --- | --- | --- | --- |
| belly Ø / split | 50 / 40 | 75 / 60 | 110 / 88 | 55 / 33 | 82 / 50 | 121 / 73 |
| foot Ø (before the base; now 30 / 45 / 66 / 33 / 50 / 73) | 14 | 22 | 32 | 20 | 30 | 44 |
| opening Ø (2·ri) | 40 | 65 | 100 | 40 | 69 | 109 |
| lid rim | 1.54 | 1.46 | 1.41 | 4.05 | 3.36 | 2.89 |
| lid height | 60 | 90 | 132 | 67 | 100 | 147 |
| ears L × W | 45 × 17 | 68 × 26 | 99 × 38 | 45 × 17 | 68 × 26 | 99 × 38 |
| height with ears | 134 | 197 | 288 | 142 | 212 | 311 |
| ear_at used / wanted | 33 / 38 | 38 | 38 | 28 | 28 | 28 |
| pocket wall | 1.21 | 1.20 | 1.20 | 2.16 | 2.35 | 2.45 |
| volume lower / lid, cm³ | 13 / 16 | 28 / 39 | 59 / 96 | 16 / 24 | 32 / 62 | 66 / 161 |
| both boss blocks, cm³ | 4.1 | 4.3 | 4.5 | 2.5 | 2.9 | 2.2 |
| boss block over the collar | 6.9 | 27 | 56 | 30 | 55 | 91 |
| mouth covered by the ear | 0.91 | 2.5 | 6.5 | 1.06 | 3.4 | 6.7 |

Notes on the table:

- The volumes are the bodies of revolution, without boss blocks, grooves, pins, feet and tail; the blocks are the
  part of them that fills the cavity (manifold3d).
- Every part fits the X1C's 256 mm bed, even at H 220: the tallest part is the round lid at 147 mm, the longest ear
  99 mm.
- Round heads have thick rims (2.9–4.1 mm) because the steep shoulder makes the bore smaller. The opening is then
  narrower than the belly suggests, which is acceptable.

## H0 checkpoint (Jan, 2026-12-07)

Approved as proposed:

1. The minimum height is 100 mm instead of 80: below that the ear pockets of round heads collide.
2. The ear root moves toward the top on small or slender bunnies (egg H 100: 33° instead of 38°).
3. On flat bowls the tail sits on the lid.
4. The folded ear's angle can be 45–135°, default 130°. (Changed in H2 to 60–120°, default 120°: the tip's corner
   ridges, see "Fold".)
5. The wall starts at 1.8 mm (1.6 leaves slender lid rims under 1.2).
6. The head underside is at most 40° by default (45° possible): slightly more conical than in the photos.
7. The opening is at least 30 mm.
8. The keyed bayonet with pins at 0° / 110° / 235°.

Changed: the range sheet's extreme round head ("Halsklemme": big head, thin neck, high wide belly) was too extreme.
The shoulder is now limited to 60°, and the neck widens beyond that (see "Opening and shoulder clamp").

Still open, unrelated to the bunny: the script `egg:check` in `Easter/web/package.json` names a missing
`node/egg_check.mjs`.

## Fit test (H1, 2026-12-07)

Built headless in SolidCraft by `bunny_gen/gen_fit.py`, checked by `bunny_gen/check_fit.py`. Files in the git-ignored
`Easter/export/fit_test_bunny/`: one STL per part laid on its print face, the plate
`Easter_bunny_fit_test_plate.3mf` (all eight parts, Prusa XL bed), `assembled/` (STLs and a STEP in the body frame),
`fit_test_bunny.sc`, and the sheet `fit_test_sections.png` (cuts through both seated tongues).

Everything comes from the egg body at **H 100**, the smallest size. The plan named the default size, but H 100 is the
hard case: the pocket walls are at their least (1.21 mm), the ear root is clamped (33° instead of 38°) and the keyed
pins sit only 5.9 mm off their wrong slots.

| Part | File | What it tests |
| --- | --- | --- |
| Deckel | `Passtest_Hase_Deckel.stl` | the whole lid (60 mm, 19.0 cm³): both pockets in their boss blocks, the three keyed pins (0° / 110° / 235°). The right pocket (+X, seen from the front) has the plug star's 12 mm prongs, the left one 10 mm |
| Unterteilring | `Passtest_Hase_Unterteilring.stl` | the lower part's band from 5 mm below the split (13 mm, 5.0 cm³): collar, keyed grooves, detents |
| 6 ear stubs | `Passtest_Hase_Ohr_{rechts,links}_Feder{12,10}_Spiel{0.10,0.15,0.20}_{n}Kerbe(n).stl` | the ear up to its widest point with the tongue; ear_fit 0.10 / 0.15 / 0.20 marked by 1 / 2 / 3 notches in the top edge. Each side's stubs only fit their own pocket |

Not a separate head piece and ring pair, as first planned: the pockets' place, depth and walls depend on the whole
head (grazing exit, boss block, bayonet below). A cut-off piece would not test the same walls.

Checks (all pass):

- **Port:** an independent manifold3d model built from `geom.py` against SolidCraft's bodies: lid 19 037.27 vs
  19 036.92 mm³ (+0.34, with the 720-step revolve), stubs within 0.01 mm³; both differences ways round stay below the
  limit. All bodies closed, STLs watertight.
- **Ears, seated:** stub and lid overlap by 0.001 mm³ (tessellation). **Pulled out:** the largest overlap on the way
  equals the two-barb interference above (7.38 / 6.58 / 5.83 mm³ for ear_fit 0.10 / 0.15 / 0.20).
- **Bayonet:** locked 0.000 mm³; at the entry position the lid drops onto the collar freely (also turned ±0.8°, the
  slots' slack). Turned by +110°, +125°, +235° or +250°, a pin meets the collar top 0.75–2.75 mm above the seat: the
  lid closes in one position only.
- **Overhangs** (laid STLs, the egg's patch rule: triangles beyond aov + 2° grouped by shared vertices, a patch counts
  when wider than 0.6 mm): none on any part. The lid's steepest specks (52°) are tessellation at the ceiling apex and
  where the boss blocks meet the wall.
- **PrusaSlicer** (XL 0.4, 0.20 mm STRUCTURAL, Generic PLA, automatic supports): 0 support, **1 h 52 min, 32.7 g**.
  With grid supports: only under the ring's detent bumps, as on the egg's printed fit rings (0.5 mm wide undersides,
  `egg_spec.md` "Print"). The lid sliced alone with grid supports, also turned 5°: 0.

What Jan checks on the print:

1. Bayonet: the lid drops in at one position only, turns to lock, clicks over the detents and holds.
2. Ears: push each stub into its pocket (right stubs right, left stubs left). How hard is it to push in, does it click,
   does it sit flush and without play, can it be pulled out with a firm pull?
3. Twist the closed head by an ear: the ear must not loosen.
4. Result: the default `ear_fit` (0.10 / 0.15 / 0.20) and the prong length (12 or 10 mm).

Result (Jan's print, 2026-12-07):

- **Bayonet:** very good. It clicks into place and holds.
- **Ears:** all of them work. The stubs with 2 notches (ear_fit 0.15) seat and hold best. Turned by an ear, the
  closed head does not loosen them. So **ear_fit 0.15 stays the default**.
- Jan named no difference between the prong lengths, so lp stays 10 (2 mm less depth than the plug star's 12).

## SolidCraft master (H2, 2026-12-07)

Built headless by `bunny_gen/gen.py` (405 commands, ~22 s): snapshot `Easter/solidcraft/easter_bunny.sc`, Jan's
master `D:\CreativeProjects\Solidcraft_Models\Easter_bunny_v1.sc`.

- **Bodies:** Unterteil (foot cone, collar, keyed grooves, detents, feet, tail), Deckel (head, keyed pins, both ear
  pockets in their boss blocks), Ohr_rechts and Ohr_links (flat ear, inner ear, fold, barbed tongue). Each body has
  its print face (`body.print_face`) in both rows: lower part on its foot, head on its rim, ears on their backs.
- **Rows:** "Ei-Hase" (egg body, left ear folded, feet, tail) and "Kugelkopf" (round head, straight ears, tail, no
  feet). A row sets the style's numbers (k/s or kb/sr, kn, rb, the ear root's place), the fitted numbers and the
  suppressions (the other style's revolves, feet, fold groups).
- **Parameters:** the primary ones (the page's), the fitted ones (geom.py finds them by search: ear root clamp, root
  sink, tongue shift and depths, boss blocks, tail place) and the derived ones (expressions). For other primary values,
  `gen.py --params style=round H=120` writes the matching params file for `solidcraft-cli run --in easter_bunny.sc
  --params-file p.json`.
- **Construction:** profile arcs are equation curves. The head is a blank cylinder intersected with the style's
  revolve, so its rim is the cylinder's face in both rows. Each ear is built flat in its own frame, folded there (the
  tip from a copy of the ear, the bend a plain section revolved, the 45° foot), turned into place, trimmed by the
  head's hull, and its tongue joined; the pockets are cut from the head.
- **Limits:** the tail always sits on the lower part. Where geom.py puts it on the lid (flat lower parts: 27 of the
  270 grid sets at base 40 %; round kb 0.65 / sr 0.28 at 60 % before the base), the master does not follow; the
  browser generator does. The rows fold the left ear or
  none; a right fold is the right ear's fold group unsuppressed. `fold_tilt` stays 45°.

Found and fixed while building it:

- The 45° foot under the bend was only ±W wide; the oblique fold line's chord reaches past that (10 mm³ missing).
- Print faces picked on a folded ear or on a style's revolve were lost in the other row; see "Construction".
- The inner ear of a folded ear ends before the fold, and the fold range is 60°–120° (see "Fold").

Checks (all pass):

- **`check_sc.py`:** the master against `ref.py`, an independent manifold3d model from geom.py, over 44 parameter sets
  (22 per row, among them round kb 0.62 / 0.65 and sr 0.30 / 0.28 next to the tail's limit, narrow and long ears,
  round `ear_dish` 0, base 40 / 80 % and the supporting tail, also at H 220 k 0.65 base 80 %): every body closed,
  volumes within 0.2 mm³ + 1e-5·V. Each set is one `parameters.change` on the saved row with its dish state
  (straight, corner or none, switched by suppression), as a user changes the values. The ears are held against the
  browser port (`node/bunny_ears_ref.mjs`, exact B-rep volumes; a mesh model cannot follow ear B's rounds and drafted
  dish to 0.2 mm³), built as the master builds them (`dishRounds: false`: the master's dish has no rounds;
  `masterFold: true`: the fold's triangles with their ridges). Largest differences (2026-12-09, SolidCraft 0.59): lid
  0.29 mm³ (round kb 0.65), lower part 0.14 (H 220 k 0.65 base 80 % with the supporting tail), left ear 0.014, right
  ear 0.007.
- **`check_print.py`**, 12 cases, files in `Easter/export/bunny_h2/<case>/` (laid STLs, assembled STLs and STEP, plate
  3MF): every part watertight, laid flat on z 0, within the X1C's 256 mm; no overhang patch beyond 47° wider than
  0.6 mm (except the tessellated tip of the lid's 45° ceiling cone); no leading corner ridge beyond 47°; PrusaSlicer
  (XL, 0.20 mm STRUCTURAL) with organic supports: 0; with grid supports: only under the detent bumps. Where the
  grid falls on the plate, its footprint round a bump's support can reach a few hundredths past the rim's edge; that
  strip then runs down along the lower ellipse to a foot (egg H 100: 379 moves, none with the part turned by 2° or
  ±5°). The check counts such moves with the bump: below it, in plan within 1.5 mm of the bump support's moves. At the rows'
  defaults and both fold cases: each ear seated without overlap and pulled out against its two barbs only (6.58 mm³);
  the bayonet locked without overlap, free at the entry position, blocked when turned by 110°, 125°, 235° or 250°.

| Case | Values | Plate (4 parts, XL) | Folded ear laid (mm) |
| --- | --- | --- | --- |
| egg | defaults (H 150, fold 120° at 55 %) | 4 h 36 min, 91.9 g | 31 × 73 × 45 |
| egg_H100 | H 100 | 2 h 24 min, 43.5 g | 21 × 58 × 37 |
| egg_H220 | H 220 | 9 h 5 min, 193.5 g | 45 × 94 × 56 |
| egg_fold60 | fold 60° at 40 % | 4 h 33 min, 91.1 g | 28 × 79 × 41 |
| egg_fold90_75 | fold 90° at 75 % | 4 h 30 min, 90.9 g | 26 × 86 × 29 |
| round | defaults (H 150) | 4 h 45 min, 98.9 g | – |
| round_H100 | H 100 | 2 h 24 min, 46.0 g | – |
| round_H220 | H 220 | 9 h 31 min, 211.1 g | – |
| round_steep | kb 0.65, sr 0.40, kn 0.35 | 6 h 8 min, 138.3 g | – |
| egg_base40 | base 40 % | 4 h 35 min, 90.8 g | 31 × 73 × 45 |
| round_base80 | base 80 % | 4 h 53 min, 102.4 g | – |
| egg_tailsup | tail as a support | 4 h 37 min, 91.8 g | 31 × 73 × 45 |

The rows of 2026-12-09: base 60 %, the round fold (15°, r 10). Before (base 0, the plain-section fold): egg 4 h 36 min,
90.2 g, ear 38 × 74 × 34; round 4 h 44 min, 96.9 g.

(Ear B, 2026-12-08: the folded ear's dish without rounds, as in the master.)

The H 220 plates are 356–362 mm long, so they are sliced as they are; each part alone fits the X1C. Checkpoint: Jan looks
at the master in SolidCraft.

## Browser generator (H3, 2026-12-08)

One page, two cards: `Easter/web/bunny/` (`index.html`, `app.js`, `worker.js`, `card_egg.png`, `card_round.png`),
registered in `site/models.json` as `easter-bunny-egg` and `easter-bunny-round` (`variant` egg / round; the page applies
`bunny_params.json`'s `variants.<v>.defaults` and keeps its inputs per variant). The geometry is `Easter/web/src/bunny.js`,
a port of geom.py's numbers and gen.py's construction; the bayonet is `src/bayonet.js`, shared with the egg (the egg's
volumes stayed bit-identical after the split).

- **Page:** body, ears and extras; colours (head, ears, inner ear: filaments 1–4, the lower part is filament 1); a
  datasheet with the clamps' notes ("widened", "earsMoved", "tailOnLid") and the problems; three workers (lower part,
  head, ears with their fit parts) build in about 4–10 s.
- **Downloads:** a ZIP with an STL per part, the 3MF for the chosen slicer and the build sheet; the 3MF alone (all four
  parts on one plate, ears laid flat, packed onto the 256 mm bed or else the 360 mm bed); the build sheet (Markdown, in
  the page's language, with the assembly steps); the fit test ZIP (collar ring, head ring, head cap with both pockets,
  two ear stubs, their 3MF). Colours: the head and the ears as whole objects, the inner ear painted (its recess faces
  carry flags through meshing and welding, `innerEarFlags` / `printMesh`).
- **The tail on the head:** where geom.py puts the tail on the lid (flat lower parts), the generator follows; the
  SolidCraft master does not (see H2 "Limits").
- **Fold:** (ear A) the bend and the 45° foot took the chord from the corners of the base's cut face (`cutChord`), as
  SolidCraft revolved the face itself. A chord from the sampled outline missed the B-rep edges by microns and wrecked
  the fuse (egg_fold90_75: an ear of 347 mm³, open edges in the sweep). Since 2026-12-08 the bend is a plain section
  0.05 mm wider than the chord at each end (see "Fold"), well off the ear's edges.
- **Card images:** `node/bunny_card.mjs variant=egg|round`: the default bunny closed, ears plugged in, as a coloured STEP
  rendered by `solidcraft-cli render` (front right, a little above), cropped by `tools/card_image.py`.

Checks:

- **`node/bunny_check.mjs`** (`npm run bunny:check`, needs the venv and `check_print.py`'s exports):
  1. `bunnyEnv` against `geom.derive` (`bunny_gen/env_json.py`) for the 17 cases of `bunny_cases.mjs`: 460–469
     numbers each within 1e-6 (2026-12-10, with the legs' sizes; 229–238 before).
  2. the four bodies (with legs twelve) against SolidCraft's assembled STEP, one process per case. Booleans between two solids whose
     faces coincide within microns (our Bézier pieces against SolidCraft's fit splines) break down in OpenCascade:
     empty or whole results, minutes per cut, `SetFuzzyValue` crashes. So the bodies are compared without booleans:
     exact integrals (`VolumePropertiesGK` to 1e-9, CG and inertia flags on; `SurfaceProperties`; moments of inertia
     about 6 axes) within 0.2 mm³ + 1e-5·V (times the body's size for the centre, its square for the inertia), and a
     two-way deviation on about 600 boundary samples (B-rep vertices and mesh nodes) measured with replicad's
     `DistanceQuery`, at most 5 µm. The solver can miss a spline face's nearest point for one exact point (egg, right
     ear: 129 µm there, 0–0.9 µm 1 µm beside it); it never reports less than the true distance, so a sample over 5 µm
     is measured again 1 µm beside it along the axes, d(p) ≤ d(q) + 1 µm. The ears are built as the master's
     (`dishRounds: false`, `masterFold: true`). All 12 cases pass (2026-12-09): deviations at most 1.9 µm (the egg's
     right ear, that bound), else 1.15 µm; volumes within 0.13 mm³. The five legs cases pass too (2026-12-10, see
     "Legs"). About 17–28 min per case (the deviation queries on SolidCraft's splines): run the cases in parallel
     (`node node/bunny_check_case.mjs <case>`).
- **`node/bunny_build.mjs --sweep`** (`npm run bunny:sweep`, report `Easter/export/web/bunny_sweep.md`): 14 sets, both
  styles at the corners of the ranges (H 100 / 220, widths, belly, neck, head, chin, ear sizes, spacing 20 / 45, splay
  0 / 25, folds left / right / both at 60° / 90° / 120°, fit 0.10, feet and tail on and off, three with legs). For every part and fit
  part: closed, mesh volume within 0.2 % of the B-rep's, on z 0, the lower part zs + hc and the head H − zs tall,
  within 256 mm; no overhang patch beyond 47° wider than 0.6 mm; no leading ridge beyond 47° (`ridgeCheck`); the inner
  ears painted; the 3MF reads back (objects, triangles, paint codes); the plate on its bed without overlaps. 14 of 14
  pass (2026-12-10). Two rules came out of it:
  - Triangles on the exact 45° cone under the tail are left out of the overhang check: chords of an unevenly
    tessellated cone lean 47–50° (round H 220, belly 65: 47.7° at the cone's foot). The head's ceiling cone was left
    out as well until 2026-12-08 (see "Ceiling cone" below).
  - What lies wholly below half the first layer (z < 0.1 mm) counts as on the bed. The head can bulge 0.04–0.08 mm
    into an ear's back face near the root (round H 220, spacing 20, splay 25: a ridge at 84.5° 0.08 mm above the bed);
    the slicer's first slice is solid there.
  PrusaSlicer (XL, 0.20 STRUCTURAL) on both of these cases' parts: organic supports 0; grid supports only under the
  detent bumps. (Not so for the browser lids at the default sizes: see "Ceiling cone".)
- **Ceiling cone (fix, 2026-12-08):** read correctly (PrusaSlicer writes `E.0329`; the egg's texture check read only E
  values with a leading digit), PrusaSlicer's automatic supports (the profile's style, snug) filled the inside of the
  browser lids at the default sizes: egg 254 support lines, round 31, a column at r 17–24.5 mm up to the ceiling cone.
  The SolidCraft lid slices with none. OCC meshes the ceiling cone, trimmed beside the ear pockets, into skewed
  triangles (the third corner beyond the opposite chord): up to 49.8° at the defaults, 59.3° on the smallest round
  bunny, where PrusaSlicer supports from 49° (`support_material_threshold` 40° above the horizontal, + 1°). A finer
  mesh does not cure it (round: 51.0° at angular tolerance 0.03). So `printMesh` flips edges (`coneFlips`): between two
  triangles of one B-rep face whose four corners lie on one 45° cone about Z, where that lowers the worst of the two
  leans and of the leading ridges of the five edges involved (without the ridges, two H 100 bunnies got a 47.1° /
  47.4° ridge). The points stay, the faces keep their borders, the volume changes by 0.006 %; the worst facet is
  45.5°, both default lids slice with 0 supports in the snug, grid and organic styles, and the sweep passes 11 of 11
  with the ceiling cone counted. Every part of six of its bunnies (both defaults, both styles at H 100 and H 220)
  slices with 0 supports, but one fit part: the head cap of the smallest egg bunny's fit test gets a needle of support
  (snug and grid, 134 lines; organic none) under the ceiling cone's apex. The last hole under the apex (radius
  0.05 mm) is closed by `slice_closing_radius` (0.049), so the layer above bridges the hole below it, 0.25 mm in
  radius, past the 0.23 mm the threshold allows. It depends on the layer phase only: a first layer 0.05 mm thicker, or
  a closing radius of 0.01, gives 0 supports, and a print without supports bridges the 0.5 mm hole. A slicing
  artifact, left as it is.
- **`npm test`:** both default bunnies, the smallest egg bunny with both ears folded at 60°, the largest round bunny
  with a right fold; the bunny texts in both languages, the build sheet for 6 settings in both languages.
- **In the browser** (headless Chrome against the built site): both cards build, the preview opens, every download
  arrives; a painted 3MF carries the paint codes of filaments 2, 3 and 4.

## Surfaces (H4, 2026-12-08)

Textures, a text and a face on both bunnies, in the browser only (as the egg's T3–T6): `Easter/web/src/bunny_skin.js`
with the shared texture module (`site/shared/texture/`, passed in as `T`) and manifold-3d (passed in as `MF`).

- **Spike (H4a):** manifold-3d 3.2.1 (WASM, Apache-2.0) joins a skin of about 430 000 triangles per part with the
  feet, the tail and the ear pockets, closed, the vertex properties kept. The fallback (attachments only in smooth
  zones joined at flat rings) was not needed.
- **Parts:** OpenCascade builds the *plain* parts (`makeLower` / `makeLid` with `plain`: the lower part without feet
  and tail, the lid without tail and pockets, but with its boss blocks and pins). Their remainder (`bunnyRemainder`:
  everything but the outer surface, one boundary loop in the split plane) gets the skin, one ring grid for both parts
  (`bunnyProfile` at L = 0.35 mm: egg 495 rows, round 531, 768 columns at the widest), so the seam rows are the same
  points. Under a texture the grid keeps all 768 columns and halves only where the texture has faded out (`skin.js`
  `keep`). Jan's screenshots of 2026-12-08 showed the ribs offset along two rings, at z 24 and z 114 on the egg body,
  where the column count halved: 13 to 6.5 points per rib. The fix took the skins from 0.55 to 0.69 M triangles (egg)
  and from 0.53 to 0.77 M (round). Then, by mesh booleans: lower = skin ∪ ((feet ∪ tail) − trim), lid = (skin ∪ (tail − trim)) − pockets. The
  trim is the part's inside deeper than t − 0.4 mm under the smooth surface (`trimMesh`, a revolved mesh), so the feet
  and the tail cannot fill the cavity and no faces of the two meshes coincide. manifold keeps float32 points: the bed
  and the split plane are snapped back to their exact heights.
- **Profile:** `bunnyProfile` resamples the meridian (foot cone, lower ellipse, then the egg's lid ellipse or the
  round head's shoulder, neck flare and head ellipse) to K = 4096 points and then to rows at most L apart. Heights move
  radially (as on the egg: the 45° rule stays exact); above the equator (round) or the seam (egg) they blend toward the
  normal (30°–60° elevation), so the head's top keeps its relief. Not shared with the egg (`profile.js` of the plan was
  left out: the egg's code stays as it is).
- **Textures:** every texture of the egg (`texture` / `texture2`, the same names and scales; `site/test.mjs` checks),
  plus two rib forms in `procedural.js`, which the egg offers too: U-grooves (`grooves`: round-bottomed grooves 40 % of
  a cell wide) and sharp ribs (`ridges`: a triangle wave to the power 1.6). N cells around, any integer:
  N = max(⌈9 / scale⌉, round(2π·r / (scale·tex_size))), with r the belly's radius; the round bunny's zones "lid" and
  "two" take the head's radius. Vertical ribs do not change along the height, so they keep their full depth on the
  head's 45° underside; other textures get flatter there (the ramp caps).
- **Zones** (`tex_zone`): "both" runs on across the seam (the keyed bayonet closes in one position only, so it
  matches); "lid", "lower" and "two" (a second texture below) fade out over 2.5 mm (`ZONE_FADE`) toward the seam.
  Defaults: egg body sharp ribs 4 mm, 1.0 mm on the head with diamonds below (photo 1); round head U-grooves 6 mm,
  1.2 mm all over (photo 2).
- **Keep-outs:** the texture is scaled by a mask (`height.js` `mask`): flat within 0.6 mm (`KEEP.gap`) of the feet,
  the tail and the ears' blades (up to the fold), the full texture 2.5 mm (`KEEP.ramp`) further out. Distances: the
  feet as ellipsoids (first order), the tail as its ball and 45° cone, the ears as slabs |a| ≤ half width, |w| ≤ ear_t / 2
  in the ear's frame, from the root edge in the head (v ≥ −ear_sink) up to the fold. (Unbounded below, a slab ran on
  through the body and came out at the front of the smallest round bunny's lower part: a flat patch there, which
  `raiseUnderneath` lifted again by 0.28 mm, so the check reported it; the defaults were not touched.)
- **Text:** on the belly's front (−Y) between the feet's tops + 2 mm (or the foot cone's tangent row) and 1.5 mm under
  the seam; `text_pos` 0–100 % goes down from the seam. Too tall: smaller, down to 3 mm, else left out (notes
  `stampShrunk`, `stampTall`); wider than half the belly: `textWraps`; below the feet: moved up (`stampMoved`).
- **Face:** three motifs in `motifs.js` (`face: true`): eyes and nose, eyes nose and mouth, closed eyes (53 motif units
  across the eyes). Width across the eyes = `face_size` · 0.95 · rH (round) or 0.7 · b (egg). The nose sits 18 % of the
  head's arc above the equator (round) or 42 % of the lid's arc above the seam (egg), never on the 45° underside.
- **Colours:** `bunnyPaintParts` as the egg's `eggPaint`: the lid's filament, the relief from `colour_edge` (specks
  under 0.5 mm² dropped) and the text and face, cut along their edges. The ears stay their own objects (filament per
  ear, the inner ear painted). The plate's colour changes count all four parts.
- **Page:** a bunny with a surface (`env.skinned`) builds its plain parts; the build key includes that, so between
  smooth and a surface the page builds again. The workers send the remainders, the attachments as meshes and the ears
  to `bunny/texture_worker.js`, which loads manifold (`vendor/manifold.js`; the wasm is fetched and passed in, a module
  worker is no Emscripten environment) and applies every surface and colour input live. The fit test comes from the
  plain parts; its head cap is cut by the pockets afterwards (the same volume as the full lid's cap: egg 29 132.6523 vs
  29 132.6524 mm³, round equal). Headless Chrome against the built site: first build with the surface 10 s (egg) /
  15.5 s (round); a text or a face 2.2–2.5 s, a colour 0.4–0.5 s; the ZIP (about 21–23 MB) in 4 s; all STLs watertight.

Checks: `node/bunny_texture_check.mjs [variant=egg|round] [texture=all|patterns|maps|…] [text=… face=…]
[relief_filament=… stamp_filament=…] [--slice] [--slice-colours] [--out dir]` (`npm run bunny:texture`):

- untextured, skin and attachments within 0.2 % of the full B-rep, or within the remainder's area times the mesh
  tolerance (0.01 mm) if that is more: the skin's points lie on the surface, the remainder's chords inside the cavity
  (the large slim egg bunny's lid, H 220, width 40: 0.218 %). Egg 0.078 % / 0.111 %, round 0.101 % / 0.049 %;
- per texture: closed, heights ≥ 0, flat within the keep-outs (0.000 mm), the ears clear of the relief (0.60–0.61 mm,
  at least 0.2), the seam outlines of both parts the same points, as printed on the bed no skin patch beyond
  aov + 0.5°, no patch of the remainder and the attachments beyond aov + 2° (bunny_build.mjs's rule: chords across a
  narrow ring of the round bunny's 45° shoulder cone lean 45.7° at belly 65, neck 35), no leading ridge. Both styles
  pass every procedural texture, pattern and map;
- `--slice`: PrusaSlicer (XL, 0.20 STRUCTURAL, PETG, automatic supports in the profile's style, snug) supports
  nothing, outside or inside (a copy rotated by 5° as well, both must have some to fail): the egg default (sharp ribs,
  diamonds below) and the round bunny with a text, the mouth face, relief 2 and text 3: 0 support lines on every part;
- over the sweep's other 9 sets (`bunny_build.mjs --sweep`: H 100–220, both styles, every fold, feet and tail on and
  off; the smallest round bunny with a text and eyes), with `--slice`: all pass, 0 support lines on every part. This
  run found the unbounded ear slab of "Keep-outs" and set the two rules above;
- colours: each painted part closed with the same volume, every triangle on its side of each edge, no speck left;
  `--slice-colours` (PrusaSlicer as CORE One L INDX): egg with text, eyes, relief 2, text 3: 584 tool changes
  (estimate 576); round with text, mouth, relief 2, text 3: 444 (estimate 440);
- `npm test`: both default bunnies' surfaces and the round one with text, face and colours; the bunny's texture,
  face and font choices against the egg's and `motifs.js`; the build sheet with surfaces in both languages.
- The supports parser of `egg_texture_check.mjs` and `bunny_texture_check.mjs` read only E values with a leading digit;
  PrusaSlicer writes `E.0329`, so almost no support move was counted. Both read them now.

**The ceiling cone** (see "Ceiling cone" under the H3 checks): `bunnyRemainder` flips the remainder's cone triangles as
`printMesh` does, and `bunny_texture_check.mjs --slice` fails on supports inside as well.
