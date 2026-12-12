# bunny_gen: numbers and sheets of the parametric Easter bunny

Phases H0 (equations, checks and silhouette sheets), H1 (fit test, `gen_fit.py` / `check_fit.py`) and H2 (SolidCraft
master, `gen.py` / `check_sc.py` / `check_print.py`, built like `../egg_gen/`), 2026-12-07. The browser generator (H3, `Easter/web/bunny/`)
is checked against this folder's numbers and `check_print.py`'s STEPs (`Easter/web/node/bunny_check.mjs`). The
print-in-place chain legs (2026-12-10, spec "Legs"): `legs.py` / `check_legs.py`, the master's rows "… Beine".

Equations, print rules and check results are in `Easter/spec/bunny_spec.md`; the page parameters in
`Easter/spec/bunny_params.json`. The scripts use the venv: shapely and matplotlib, plus Pillow for the photos on the
sheets.

| Script | Writes | What |
|---|---|---|
| `geom.py` | – | parameters (`DEFAULTS`, `STYLE`), derived sizes (`derive`), r-z profiles, ears (frame, fold, tongue, pockets, bosses), feet, tail, legs (`legs`: joint sizes, fitted hip axis, paw outline and domes), checks and Pappus volumes |
| `silhouettes.py` | `Easter/export/bunny_h0/bunny_silhouette_{egg,round,range}.png` | one sheet per style, plus the shape ranges |
| `gen_fit.py` | `Easter/export/fit_test_bunny/`: laid STLs, `assembled/` (STLs, STEP), `fit_test_bunny.sc`, `measure.json` | H1 fit test built headless in SolidCraft (~16 s): the egg lid at H 100 with both pockets (lp 12 right, 10 left), the keyed ring, six ear stubs (ear_fit 0.10 / 0.15 / 0.20, 1 / 2 / 3 notches) |
| `check_fit.py` | `Easter_bunny_fit_test_plate.3mf`, `fit_test_sections.png` | checks of the fit test (~30 s, exit code 1 on a failure): an independent manifold3d model from `geom.py` against SolidCraft's volumes and meshes, the ears seated and pulled out, the bayonet dropped in all pin positions, overhang patches, the plate sliced in PrusaSlicer with organic and grid supports |
| `gen.py` | `s1_params.json` … `s5_finish.json` (with `s2_legs.json`), `all.json` | the H2 master as solidcraft-cli commands: parameters (primary, fitted, derived), lower part (feet or the legs' hips), legs (links, paws, pads: bodies of their own), lid, ears (fold, tongue, pockets), print faces, colours, the rows "Ei-Hase" / "Kugelkopf" / "Ei-Hase Beine" / "Kugelkopf Beine"; `--params style=round H=120 feet=legs` prints a params file for other values |
| `env_json.py` | – | `geom.derive` as JSON for one or more cases (`'{"case": {geom params}}'`): the reference of `Easter/web/node/bunny_check.mjs` step 1 (the browser port's `bunnyEnv`) |
| `ref.py` | – | independent manifold3d model of the four bodies from `geom.py` (area-true revolves, the ear outline, fold with bend and foot, tongue; `with_legs`: the hips on the lower part and the leg bodies of `legs.py`) |
| `legs.py` | – | independent manifold3d model of the legs from `geom.py`'s sizes: knuckles, tongues, slots, pins and sockets, rods, paw with toe domes, pads (area-true circles and spheres, the paw's rim a hull of balls); `rot_about` turns a part about a joint axis |
| `check_legs.py` | – | joint checks over the size range of both styles (~1–2 min per case): no overlap as printed, the first layer's gap, the downward swing (≥ 90°) and the upward stop (≤ 20°), every part's steepest facet (≤ 47°), genus |
| `legs_fit.py` | `Easter/export/fit_test_legs/Easter_bunny_legs_fit_test_v3.3mf`, `.stl` | fit test v3 of the leg joints: four legs on short blocks (grooves 1–4), 1 the old joint (play 0.25 everywhere) as the control, 2 / 3 / 4 with `leg_c` 0.30 / 0.35 / 0.40; checks that every joint is free by its play and swings ≥ 90° |
| `check_sc.py` | `Easter/solidcraft/easter_bunny.sc` (and `Easter_bunny_v1.sc` if missing) | builds the master and holds its bodies against `ref.py` over 65 parameter sets in the four rows (22 + 22, legs 12 + 9; 4 at a time, ~30 min; `--quick` defaults only, `--no-build`); with legs also the eight leg bodies, and no body more |
| `check_print.py` | `Easter/export/bunny_h2/<case>/`: laid STLs, `assembled/` (STLs, STEP), plate 3MF | 17 cases (rows at H 100 / 150 / 220, fold 60° / 90°, steep shoulder, base 40 / 80 %, supporting tail; legs at H 100 / 150 / 220, round, round base 40 % with the tail): watertight, laid on the bed (the legs as assembled: they print where they are), ≤ 256 mm, overhang patches and ridges, PrusaSlicer organic and grid supports; at the defaults and folds also the ears seated / pulled out and the keyed bayonet, with legs no overlap as printed (`--no-slice`, `--no-export`, case names) |

`python geom.py` prints a report:

- sizes, ear placement and tongue;
- the checks: leans, walls, clamps;
- the volumes of the bodies of revolution;
- problems.

`silhouettes.py` draws front and side views, a half section coloured by lean in the print pose, the sizes
H 100 / 150 / 220 side by side, the ear in its print pose and the folded ear across its fold line. The reference
photos from `_input/easter/` go on the sheets as well. They are other makers' photos, so the sheets stay in the
git-ignored `export/` and are never published.

```
B=Easter/solidcraft/bunny_gen   # from the repo root
.venv/Scripts/python.exe $B/geom.py style=round H=150 kn=0.4
.venv/Scripts/python.exe $B/silhouettes.py            # style=egg|round|both, out=<dir>
.venv/Scripts/python.exe $B/gen_fit.py && .venv/Scripts/python.exe $B/check_fit.py   # --no-slice skips PrusaSlicer
.venv/Scripts/python.exe $B/check_sc.py && .venv/Scripts/python.exe $B/check_print.py  # H2 master
.venv/Scripts/python.exe $B/check_legs.py                    # the legs' joints ("egg H100" etc.: case names)
```

`check_sc.py` copies the snapshot to Jan's master only while `D:\CreativeProjects\Solidcraft_Models\Easter_bunny_v1.sc`
does not exist. After that, copy it over by hand, and only after asking: Jan may have changed his file.

Rules the code keeps:

- Every profile piece is closed-form, and the pieces meet at vertical tangents: belly, neck, head equator. `gen.py`
  must build the same curves as SolidCraft equation curves.
- Three clamps instead of errors. Each records what it changed, and the page will say so:
  - the opening is ≥ 30 mm: the egg body widens `k`, the round head widens its neck `kn`. The round head's neck
    also widens while its shoulder leans more than 60° (`clamp_why` says which limit acted);
  - the ear root moves toward the pole until the pocket walls are ≥ 1.2 mm, the pockets 1.2 mm apart, the
    pocket's mouth covered by the ear's root (`mouth_room` ≥ 0.5) and the boss blocks 1 mm over the collar
    (`boss_clear`);
  - the tail moves onto the lid when the lower part is too flat.
- The pocket has the fixed play `pocket_play`; `ear_fit` changes the tongue only (`tongue_outline`). The boss round a
  pocket is a block from the pocket into the lid wall with a 45° underside rising from the wall (`bosses`), never a
  shape hanging from the ceiling: printed on its rim, its lowest point would be an island.
- PrusaSlicer's organic supports shrink a small island to one stub layer on the bed. `check_fit.py` therefore also
  slices with grid supports and allows them only under the ring's detent bumps (0.5 mm wide, as the egg's).
  `check_print.py` slices the legs for the grid pass on a plate of their own: where a bump's support spills past
  the rim down to the bed beside a hip, its first-layer pad reached under the thigh link (egg_legs_H100), and
  PrusaSlicer 2.9.6 crashed on the "gcode path conflicts" between the two objects. The organic pass slices the
  whole plate.
- `checks` tests every boundary face of both half sections in the print pose (`face_leans`). Run the parameter
  grid after every change to the profile; it must report 0 problems. The grid is in the spec under "Checks".
- `python -I` cannot import `geom` from here: the scripts put their own folder on `sys.path`.
- Master (`gen.py`): the fitted numbers are row values, so a check set rebuilds with `gen.params_for` (primary values
  plus the fitted ones geom.py finds for them). The fold, the feet and the tail's part stay as the row has them; sets
  that would put the tail on the lid are skipped (the master always joins it to the lower part).
- Face and edge picks (print faces, the ears' rounds and chamfers) are points at the egg row's defaults; SolidCraft
  follows them by name after that. Print faces hold in both rows: the lid's rim is the blank cylinder's face, and a
  folded ear's tip comes from a copy, so the base's back face keeps the plain name `F…:start`.
- Pick every edge a round or chamfer takes: a chain through joints that are tangent or nearly so (the ear's tip, its
  root at v = 0) comes and goes with the parameters. A feature on a face-linked sketch (a revolve or extrude of a
  body face) needs SolidCraft 0.59: 0.58 kept the face's first-build outline through a parameter change (the fold's
  bend at H 220: 940 mm³ short); 0.59 follows it (`check_sc.py`, 2026-12-09).
- A body joined to another must not put a vertex or an edge within µm of the other's vertex: SolidCraft refuses the
  join ("a merged vertex needs tolerance …"). Fitted numbers (6 digits) land there: keep a clear 0.02 mm off (the
  fold's triangles, spec "Fold").
- Tangent joints in a sketch that a taper cut takes are built tangent by construction, never from fitted numbers:
  6 digits leave kinks of 1e-3 deg, and the cut puts a face of no width there (non-manifold STL). The folded
  dish's run is the corner arcs' common tangent, placed from their centres (`frun`, `fe…`).
- Ear B: the outline, the dish and the fold are geom.py's (`ear_shape`, `ears`); the port's ears are the reference
  for SolidCraft's (`check_sc.py` runs `bunny_ears_ref.mjs`). A folded ear's dish ends `dish_rimf` short of the fold
  line in two corners (in the risen tip its end wall would overhang), or there is none.
- The master's dish has no rounds (the generator's has): SolidCraft 0.58 refuses them after a parameter change to a
  smaller dish and at H 220 even in a fresh build. Its references build the port's ears with `dishRounds: false`, and with `masterFold: true` for the fold's
  triangles and their sliver ridges.
  Repro and issue text: `Easter/export/solidcraft_issue/`; details in the spec, "Dish in the master".
- A check set is one `parameters.change` with all values (`eval script.json --in state.sc`). `--params-file` sets them
  one by one, each a rebuild: 44 min instead of 5 for a set when the dish still had its rounds.
- No back chamfer below `ear_root_plain` 0.5 mm above v = 0: the chamfer works on the ear above it split off
  (`RootSplit`), the rest joined again (`RootJoin`); at v = 0 itself SolidCraft's booleans refused the seam where the
  outline runs on straight (W = wb). A chamfer that met another down-facing face at an angle made a corner leaning
  54–62°, which PrusaSlicer supported.
- The fold's bend is the base's cut face revolved (round edges, as the ear's), with a revolved triangle on each
  end that makes the back chamfer 45° in the cut plane; the 45° foot under it is as wide as the section's back
  (spec "Fold"). From 2026-12-08 to 2026-12-09 it was a plain section, which Jan found too technical.
- The base (`base`, spec "Base and foot"): the lower ellipse's axial semi-axis a1 = zs/√(1 − base²); the foot is its
  tangent from `tht` (one line and one arc for every value), the cavity has a flat floor t high (`thf`).
- A supporting tail (`tail_support`) changes the fitted `tail_y` / `tail_zc` only: the tail's profile ends at the
  bed through `tze` / `tzb` (spec "Tail as a support"), so the row needs no feature of its own.
- Legs (spec "Legs"): every leg feature goes into `FEAT["legs"]` (suppressed in the rows without legs, the feet in
  the rows with them); the hip axis `lA` is a fitted row value. Feature names must be unique across the timeline,
  so each part has its prefix (`Hip`, `G1`, `G2`, `P`). A box cut that splits a body leaves the other piece as
  "Name (1)": D's end cuts with both caps of its clear sphere in one combine. A sphere's `body_name` names the body;
  a later combine's does not rename it (the first pad sphere is named `Ballen_<side>`). The pads are a body of their
  own on the sole (the port fuses them into the paw and paints them by position).
