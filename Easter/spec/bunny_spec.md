# Parametric Easter Bunny: shape, bayonet, ears, print rules, checks

Status: phase H0 done; Jan approved the proportions on 2026-12-07, with the shoulder limit (see "Opening and
shoulder clamp"). H1, the fit test, passed on Jan's print (see "Fit test (H1)"): ear_fit 0.15 is the default. H2, the
SolidCraft master, is built and checked (see "SolidCraft master (H2)"); Jan approved the fold range 60°–120°, default
120°, on 2026-12-08 (see "Fold"). H3, the smooth browser generator, is built and checked (see "Browser generator (H3)");
not pushed yet. The numbers come from
`Easter/solidcraft/bunny_gen/geom.py`. It holds every equation in closed form, the checks and the expected volumes of
the bodies of revolution. Later phases:

- H1: fit test of the ear plug and the keyed bayonet;
- H2: SolidCraft master `D:\CreativeProjects\Solidcraft_Models\Easter_bunny_v1.sc`, rows "Ei-Hase" / "Kugelkopf",
  snapshot `Easter/solidcraft/easter_bunny.sc`, built by `bunny_gen/gen.py`;
- H3: browser generator `Easter/web/bunny/`, smooth bunnies (2026-12-08);
- H4–H5: surfaces (ribs, structures, text, face, colours on the skin) and the finish.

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
| `aov` | 45° | lean of the foot cone |

### Egg body (`style` egg)

The egg's profile. `k` (width, %) 0.50, range 0.40–0.65; `s` (split, %) 0.40, range 0.35–0.45.

```
b = k·H/2   zs = s·H   lower semi-axis a1 = zs   upper a3 = H − zs   (head = the upper half-ellipse: rH = b, zE = zs)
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
outline: foot cone, lower half-ellipse (b, a1 = zs), shoulder, flare, quarter ellipse (rH, a3) to the pole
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

### Foot (both styles)

As on the egg: a tangent cone where the lower ellipse leans `aov`.

```
tht = atan(b / (zs·tan aov))   rt = b·sin tht   zt = zs − zs·cos tht   rf = rt − zt·tan aov
```

## Print orientation and overhangs

- **Unterteil:** stands on its foot (and the feet), opening up.
  - Outside: the foot cone (45°), then the ellipse.
  - Inside: the cavity ellipse (A1, B1) = (zs − t, b − t). It ends in a 45° cone to the collar's inner wall
    (`thc`, as the egg).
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
- **Tail:** a ball on a tangent 45° cone (teardrop), see "Tail".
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

### Outline

The outline lies in the ear plane (a across, v along from the root, 0, to the tip, L):

```
L = ear_len·H (0.45)   W = max(ear_w·L, ear_wmin)   vc = ear_c·L (0.42, widest point); ear_wmin 12
wb = max(ear_base·W, 2·wf + 3)            root width (ear_base 0.55; at least the pocket mouth + 3 mm)
lower part, 0 ≤ v ≤ vc:  a = wb/2 + (W − wb)/2 · sin(π/2 · v/vc)
upper part:              v = vc + (L − vc)·cos τ,  a = W/2 · sin(τ)^p   (τ from π/2 to 0; p = ear_tip 1 / 1.5 / 2)
below v = 0 the root width continues down to v = −sink (see "Seat")
```

- The ear is `ear_t` 4 mm thick.
- The inner ear is a recess `ear_rec` 1 mm deep in the front face, `ear_rim` 2.5 mm inside the outline, starting at
  v = 0.12·L. It can be painted in its own colour: the colour changes only in the top layers of the flat ear.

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

- **Fold line:** passes (0, fold_at·L) in the ear plane and rises outward at `fold_tilt` 45°.
- **Fold:** the tip turns toward the front face by `fold_ang` about an axis `fold_r` (1.5) above the front face
  (`fold_map`). So the bend has inner radius fold_r and outer radius fold_r + ear_t.
- **Print:** the base lies on the bed and the tip rises at fold_ang. Its faces lean `|90° − fold_ang|` from vertical,
  which would allow 45°–135°. But where the tip's front (or back) face meets a side wall that leads outward as the tip
  rises, the convex corner leans more than its faces: the fold line crosses the ear at 45°, so one side of the tip
  starts obliquely (the ridge rule, `site/shared/texture/overhang.js` `ridgeCheck`). Measured on the master's laid
  ears (H2, `check_print.py`): ridges ≤ 45° for **60°–120°** at fold_at 40 / 55 / 75 %, 49° at 55° and 125°, 52° at
  130° (fold_at 40 %), where PrusaSlicer adds supports under the tip. So the range is **60°–120°, default 120°**
  (changed in H2 from 45°–135° / 130°).
- **Pose on the bunny:** the tip falls forward and outward and shows its back.
- **45° foot under the bend:** a round outer bend would overhang near the bed, like a bottom fillet: the first layers
  step out by 0.6–0.8 mm. So the outer bend runs as an arc only from 45° on. Below that, a 45° line meets the bed at
  `√2·Ro − (ear_t + fold_r)` from the bend start, with Ro = fold_r + ear_t. The foot runs along the whole chord of the
  fold line, which crosses the ear obliquely (tilt 45°) and off its axis.
- **Inner ear:** on a folded ear the recess ends `ear_rim` short of the fold line, on a line parallel to it (as the H0
  sheets drew it). In the risen tip, the recess's upper end wall would face down: 60° at fold_ang 120°, a flat
  ceiling at 90°. The tip shows its back on the bunny anyway.

### Seat

- **Sink:** the ear's root edge reaches down to `v = −sink`, so every point of the root edge lies inside the head:
  `sink = max entry depth over the root corners + 1 mm`. At the defaults it is 11.3 mm (egg H 150).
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
    (`mouth_room`). On steep flanks with much splay the mouth's inner corner pokes out beside the root otherwise;
  - the boss blocks clear the collar by 1 mm (see "Boss").
  - This happens to small or slender bunnies, for example egg H 100: ear_at 33° instead of 38°. The page says so.
  - Below about H 100 even the pole gives no wall, so the minimum height is **100**, not 80 as planned.
  - Narrow ears made the mouth clamp run out (slender eggs, ear_w 0.30, 20° splay). So the ear is at least
    `ear_wmin` 12 mm wide, and its root at least the mouth + 3 mm.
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

- **Egg body:** the feet join the foot cone from z ≈ 0.016·H (1.6 / 2.4 / 3.6 mm at H 100 / 150 / 220). Below that they
  stand beside the foot ring as separate islands, which prints fine: both grow straight up from the bed.
- **Round head:** the feet touch the foot cone right at the bed.
- **Default:** on for the egg body, off for the round head, which stands on its 30 mm foot at H 150.

## Tail

A ball (radius `tail_r`·b = 0.22·b) at the back (+Y), on a tangent 45° cone whose apex points down. So it prints
without support: a teardrop.

- **Height:** wanted at `tail_z`·H = 0.27·H.
  - On the lower part the ball's top stays below zs − 2, away from the seam band.
  - On the lid the cone must enter the body above zs + 1.
- **Sink:** the ball sinks into the body by the smallest fraction k of its radius, k ≥ 0.2, for which the cone enters
  the body above the floor. It is found by bisection (`tail_fit`).
  - A ball sunk deeper than 0.7·r hardly shows ("tail sunk", a problem).
  - The default bunnies sink 0.46 r (egg) and 0.50 r (round), both on the lower part.
- **Flat bowls:** where the lower part is too flat (round, wide belly, low split), the tail moves onto the lid. This
  happens in 81 of the 270 grid sets.

## Face, surfaces, colours (H4)

- **Face:** stamp motifs in `site/shared/texture/motifs.js`, on the head's front, never on the 45° underside.
- **Ribs:** a skin texture, not OCC fins. Vertical ribs do not change along the height, so they keep their full depth
  on the head's underside too.
- **Zones:** the defaults follow the photos:
  - ribbed lid fading out toward the top, with a fine band below;
  - ribbed all over;
  - ribbed lid with a smooth lower part in its own colour.
- **Keep-outs:** smooth around the ear seats, feet and tail.
- **Colours:** as the egg's T6. The ears are their own objects in the 3MF, and the inner ear is painted.
- **Attachments on a textured skin:** feet, tail and ear slots break the skin's ring grid. They are joined with
  manifold-3d mesh booleans (spike H4a).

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
| foot Ø | 14 | 22 | 32 | 20 | 30 | 44 |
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
  tip from a copy of the ear, the bend revolved from the base's cut face, the 45° foot), turned into place, trimmed by
  the head's hull, and its tongue joined; the pockets are cut from the head.
- **Limits:** the tail always sits on the lower part. Where geom.py puts it on the lid (flat lower parts: round kb 0.65,
  sr 0.28), the master does not follow; that comes with the browser generator (H3). The rows fold the left ear or
  none; a right fold is the right ear's fold group unsuppressed. `fold_tilt` stays 45°.

Found and fixed while building it:

- The 45° foot under the bend was only ±W wide; the oblique fold line's chord reaches past that (10 mm³ missing).
- Print faces picked on a folded ear or on a style's revolve were lost in the other row; see "Construction".
- The inner ear of a folded ear ends before the fold, and the fold range is 60°–120° (see "Fold").

Checks (all pass):

- **`check_sc.py`:** the master against `ref.py`, an independent manifold3d model from geom.py, over 32 parameter sets
  (16 per row, among them round kb 0.62 and sr 0.30 next to the tail's limit; kb 0.65 and sr 0.28 are listed and
  skipped, the tail on the lid): every body closed, volumes within 0.2 mm³ + 1e-5·V. The largest difference is
  0.18 mm³ (round sr 0.40, lid); the ears agree within 0.004 mm³.
- **`check_print.py`**, 9 cases, files in `Easter/export/bunny_h2/<case>/` (laid STLs, assembled STLs and STEP, plate
  3MF): every part watertight, laid flat on z 0, within the X1C's 256 mm; no overhang patch beyond 47° wider than
  0.6 mm (except the tessellated tip of the lid's 45° ceiling cone); no leading corner ridge beyond 47°; PrusaSlicer
  (XL, 0.20 mm STRUCTURAL) with organic supports: 0; with grid supports: only under the detent bumps. At the rows'
  defaults and both fold cases: each ear seated without overlap and pulled out against its two barbs only (6.58 mm³);
  the bayonet locked without overlap, free at the entry position, blocked when turned by 110°, 125°, 235° or 250°.

| Case | Values | Plate (4 parts, XL) | Folded ear laid (mm) |
| --- | --- | --- | --- |
| egg | defaults (H 150, fold 120° at 55 %) | 4 h 32 min, 89.6 g | 39 × 70 × 27 |
| egg_H100 | H 100 | 2 h 20 min, 42.0 g | 27 × 55 × 21 |
| egg_H220 | H 220 | 8 h 57 min, 189.8 g | 56 × 94 × 36 |
| egg_fold60 | fold 60° at 40 % | 4 h 32 min, 89.4 g | 28 × 79 × 30 |
| egg_fold90_75 | fold 90° at 75 % | 4 h 29 min, 89.1 g | 29 × 82 × 18 |
| round | defaults (H 150) | 4 h 43 min, 97.1 g | – |
| round_H100 | H 100 | 2 h 23 min, 44.8 g | – |
| round_H220 | H 220 | 9 h 26 min, 207.6 g | – |
| round_steep | kb 0.65, sr 0.40, kn 0.35 | 6 h 5 min, 135.2 g | – |

The H 220 plates are 359 mm long, so they are sliced as they are; each part alone fits the X1C. Checkpoint: Jan looks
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
- **Fold:** the bend and the 45° foot take the chord from the corners of the base's cut face (`cutChord`), as SolidCraft
  revolves the face itself. A chord from the sampled outline missed the B-rep edges by microns and wrecked the fuse
  (egg_fold90_75: an ear of 347 mm³, open edges in the sweep).
- **Card images:** `node/bunny_card.mjs variant=egg|round`: the default bunny closed, ears plugged in, as a coloured STEP
  rendered by `solidcraft-cli render` (front right, a little above), cropped by `tools/card_image.py`.

Checks:

- **`node/bunny_check.mjs`** (`npm run bunny:check`, needs the venv and `check_print.py`'s exports):
  1. `bunnyEnv` against `geom.derive` (`bunny_gen/env_json.py`) for the 9 cases of `bunny_cases.mjs`: 154–160 numbers
     each within 1e-6.
  2. the four bodies against SolidCraft's assembled STEP, one process per case. Booleans between two solids whose
     faces coincide within microns (our Bézier pieces against SolidCraft's fit splines) break down in OpenCascade:
     empty or whole results, minutes per cut, `SetFuzzyValue` crashes. So the bodies are compared without booleans:
     exact integrals (`VolumePropertiesGK` to 1e-9, CG and inertia flags on; `SurfaceProperties`; moments of inertia
     about 6 axes) within 0.2 mm³ + 1e-5·V (times the body's size for the centre, its square for the inertia), and a
     two-way deviation on about 600 boundary samples (B-rep vertices and mesh nodes) measured with replicad's
     `DistanceQuery`, at most 5 µm. All 9 cases pass; the largest deviation is 1.15 µm.
- **`node/bunny_build.mjs --sweep`** (`npm run bunny:sweep`, report `Easter/export/web/bunny_sweep.md`): 11 sets, both
  styles at the corners of the ranges (H 100 / 220, widths, belly, neck, head, chin, ear sizes, spacing 20 / 45, splay
  0 / 25, folds left / right / both at 60° / 90° / 120°, fit 0.10, feet and tail on and off). For every part and fit
  part: closed, mesh volume within 0.2 % of the B-rep's, on z 0, the lower part zs + hc and the head H − zs tall,
  within 256 mm; no overhang patch beyond 47° wider than 0.6 mm; no leading ridge beyond 47° (`ridgeCheck`); the inner
  ears painted; the 3MF reads back (objects, triangles, paint codes); the plate on its bed without overlaps. 11 of 11
  pass. Two rules came out of it:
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
