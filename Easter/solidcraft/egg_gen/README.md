# egg_gen: how easter_egg.sc is built

Python scripts (venv: shapely, trimesh, numpy) that write SolidCraft command scripts and check the result. The master
`Easter/solidcraft/easter_egg.sc` is built headless from an empty design; `D:\CreativeProjects\Solidcraft_Models\Easter_egg_v1.sc`
is a copy for Jan. Equations, print rules and check results: `Easter/spec/egg_spec.md`.

| Script | Writes | What |
|---|---|---|
| `geom.py` | – | parameters (`DEFAULTS`), derived sizes (`derive`), r-z sections and expected volumes (Pappus); `python geom.py H=160` prints them |
| `gen.py` | `s1_params.json` … `s5_finish.json`, `all.json` | parameters, cores and collar, twisted fins, cavities and bayonet (grooves, bumps, pins), print faces, colours, configuration rows "Glatt" / "Rippen" |
| `check_sc.py` | `easter_egg.sc`, `_rippen.sc` | `solidcraft-cli run all.json --save`, then volumes of both bodies against `geom.py`: 15 parameter sets in "Glatt", 2 in "Rippen" (default, H 60 with 21 fins; about 30 min, the fin rows take minutes each; at H 160 SolidCraft did not finish the fin row within 20–45 min) |
| `gen_fit.py` | `Easter/export/fit_test/` | fit test from the master at H 100: lid ring, three lower rings (detent 0.1 / 0.2 / 0.3, 1–3 notches), plate 3MF |

```
E=Easter/solidcraft/egg_gen   # from the repo root; the scripts find their files themselves
.venv/Scripts/python.exe $E/gen.py && .venv/Scripts/python.exe $E/check_sc.py && .venv/Scripts/python.exe $E/gen_fit.py
```

Rules the scripts keep:

- Every sketch point is an expression over the parameters (no constraint solving). The ellipse arcs are
  `sketch.equation_curve`s (tolerance 0.001 mm): exact `sketch.ellipse`s lose their parameter binding when trimmed and
  their profile pick when the parameters change.
- `geom.py` and `gen.py` describe the same profiles; change both together, then run `check_sc.py` (tolerance
  0.2 mm³ + 1e-5·V, because the equation curves are fit splines).
- `geom.py`'s `twmax` and `Easter/web/src/egg.js`'s `twMax` are the same rule (fin faces ≤ aov at the widest point,
  leading edges ≤ acl on the lower half); the .sc does not enforce it, so keep `tw` within it.
- Exports for slicing: `file.export` with `lay_on_print_faces: true` (lower half on its foot, lid on its rim).
- Support check: PrusaSlicer CLI with `--support-material --support-material-auto` (`--center 180,180` for single parts,
  `--dont-arrange` for the plate), count `;TYPE:Support material`; it must stay 0. Slice suspicious parts again with
  `--rotate 5`: PrusaSlicer 2.9.6 sometimes supports one layer of a clean 45° cone (see the spec).
