# CAD_Projects

Workspace for 3D-printing designs. Each object lives in its own folder (`Gridfinity/`, …); `tools/` is shared.
Printers: Prusa XL (360 × 360 mm bed) and Bambu Lab X1C with AMS (256 mm, colour prints). Units: mm everywhere.

## Layout
- `tools/` – shared helpers (stdlib Python unless noted)
  - `fusion_mcp.py` – client for Fusion's built-in MCP server (`ping`, `run`, `screenshot`, `doc`, `read`)
  - `fusion_lib.py` – Fusion API helpers (mm wrappers, `Sk` sketch helper, extrude/fillet/chamfer, `set_par`, `report`); prepend it to part scripts
  - `onshape_api.py` – Onshape REST client (`whoami`, `quota`, `elements`, `features`, `configuration`, `variables`, `parts`, `stl`, `step`)
  - `onshape_summarize.py` – readable summary of a Part Studio feature tree
  - `onshape_sketches.py` – sketches of a feature tree in mm (entities, dimensions, plane); `--png` renders them (venv)
  - `stl_check.py` – size, volume, watertightness, bed contact (`--bed 360x360`)
  - `stl_section.py` – planar sections of STLs overlaid in a PNG, `--vertices` prints exact outlines (venv); use it to overlay generated parts on references
  - `fusion_view.py` – set the Fusion camera (eye/target, `--hide`, `--show-only`, `--ortho`) and take a screenshot (`--transparent`)
  - `card_image.py` – transparent screenshot → cropped, palette-quantised site image (venv, Pillow); `threemf.py` – minimal 3MF writer
  - `slice_paint_check.py` – slices a painted 3MF with the PrusaSlicer / Bambu Studio / OrcaSlicer CLI and lists the filament per layer;
    `--expect` a reference or `--bands`, `--gcode` reads a G-code or `.gcode.3mf`; `--printer c1l-indx` (PrusaSlicer:
    CORE One L INDX instead of the XL), `--summary` prints the tool changes, time and grams as JSON
- `<Object>/` – `onshape/` (source snapshots), `reference/` (ground-truth exports), `spec/`, `fusion/cad/`, `web/`,
  `models/<slug>/` (tracked download files for the site), `export/` (git-ignored)
- `Skadis/` – IKEA SKÅDIS accessories, hook tabs: `spec/skadis_spec.md` (grid research), `spec/*_params.json`,
  `fusion/` (script-built models, see its README), `models/` (roll holder, fit test)
- `Christmas/` – parametric Christmas models (site section `christmas`), designed in SolidCraft: `solidcraft/` (master
  `.sc` snapshots), `spec/tree_spec.md` (equations, decoded paint rule, 3MF format), `spec/star_spec.md` (26-point star:
  skirts, snaps, lamp socket, lamp table), `reference/`, `web/` (npm workspace: tree generator with painted 3MF and
  three tops: flat, sharp, star; star generator `star/`; plug-together star `plugstar/`, see the README). The star's site name is "Parametric Christmas Star": never the original's brand name.
  Plug-together star ("Steckstern"): bipyramid points on a hidden snap connector, `spec/plugstar_spec.md`; master `Plug_star_v1.sc`.
  Star with core (`corestar/`, `spec/corestar_spec.md`): points print standing and snap into a printed frame core, two-part
  top point, lamp plate; master `Christmas_star_core_v1.sc`, built by `solidcraft/core_gen/` (the magnet star stays as it is).
- `Easter/` – parametric Easter models (site section `easter`), designed in SolidCraft. Egg with a bayonet
  (`spec/egg_spec.md`, `spec/egg_params.json`): master `Easter_egg_v1.sc` (snapshot `solidcraft/easter_egg.sc`, rows
  "Glatt" / "Rippen": twisted fins), built and checked by `solidcraft/egg_gen/` (see the README; ellipses are equation
  curves). Browser generator `web/` (npm workspace: `src/egg.js`, page `egg/`, `node/egg_build.mjs` checks incl.
  overhangs and fin edges, `node/egg_card.mjs`); `src/paint3mf.js` is a copy of Christmas's (`npm test` keeps them equal).
  Twisted fins: a fin's leading edge on the 45° foot cone leans more than its faces, so the twist is capped by `acl` 48°.
  Reference photos in `_input/easter/` (others' product photos: never publish).
  Surfaces (browser only, `egg_spec.md` "Surface"): textures and facets from the shared module `site/shared/texture/`
  (README; served as `vendor/texture/`, passed to `egg.js` as `T`), joined by `egg/texture_worker.js` without a
  rebuild; checks `node/egg_texture_check.mjs [pattern=facets] [--slice]`. Facets are a polyhedron of plane triangles
  that lies wholly outside the smooth egg. A slicer also supports convex corner ridges that lean past 45° between two
  faces that are fine (`ridgeCheck`): check edges, not only faces.
  T4: zones, text stamps (OFL fonts in `site/shared/texture/fonts/`, built by `build_fonts.mjs`), own motifs, and 11
  Hero Patterns (CC BY 4.0, Steve Schoger: credit on the page and in the build sheet; `scale` per pattern, also in
  `egg_params.json`). Stamps never cross the seam (they shrink or are left out).
  T5: grey-scale maps from ambientCG (CC0, `site/shared/texture/maps/`) and picture uploads (stay in the browser);
  `raster.js` is our own PNG reader: pass fflate's `unzlibSync` (PNG data is zlib), not `inflateSync`.
  T6 colours (`egg_spec.md` "Colours"; for Jan's CORE One L INDX tool changer): `site/shared/texture/paint.js` cuts the
  mesh along the colour edges (`isoSplit`: the shape stays the same), paints lid, relief and stamps, drops relief
  specks < 0.5 mm² and estimates the colour changes (within 4 changes of the slicers; check with
  `egg_texture_check.mjs relief_filament=2 --slice-colours`).
  Bunny (`spec/bunny_spec.md`, `spec/bunny_params.json`; styles egg / round): opens with the egg's bayonet, keyed
  (pins 0/110/235°); flat-printed ears plug in with the plug star's barbed tongue (fit test: ear_fit 0.15, lp 10).
  Master `Easter_bunny_v1.sc` (snapshot `solidcraft/easter_bunny.sc`, rows "Ei-Hase" / "Kugelkopf"), built and
  checked by `solidcraft/bunny_gen/` (README: `gen.py`, `check_sc.py` against the manifold3d model `ref.py`,
  `check_print.py` laid exports, overhangs, PrusaSlicer, assembly).
  Browser generator `web/bunny/` (two cards via `variant` egg / round; `src/bunny.js`, bayonet in `src/bayonet.js`
  shared with the egg): `node/bunny_build.mjs [--sweep]`, `node/bunny_check.mjs` (port vs SolidCraft: env numbers via
  `bunny_gen/env_json.py`, bodies by exact integrals + two-way deviation, since booleans between µm-coincident faces
  fail), `node/bunny_card.mjs`. The overhang check skips the tail's exact 45° cone (chords tessellate to 47–50°) and
  what lies below z 0.1 (half the first layer). OCC meshes the lid's trimmed ceiling cone into skewed triangles up to
  59°, and PrusaSlicer supports from 49° (threshold 40° + 1°); a finer mesh does not help, so `printMesh` (and, for
  surfaces, `bunnyRemainder`) flips edges on 45° cones about Z (`coneFlips`, worst 45.5°).
  Ear B (`bunny_spec.md` "Ears": organic outline, drafted dish, fold tilted 15°): the port builds the outline from
  B-spline rails through the same parameters (ruled lofts). The back chamfer stops `ear_root_plain` 0.5 mm above
  v = 0: where it met the trim face at an angle, the corner leaned 62° (`ridgeCheck`), and PrusaSlicer supported it.
  The fold's bend is the base's cut face revolved (round edges), its back chamfers made 45° in the cut plane (port:
  `bendSection`; master: a revolved triangle per end, 0.02 mm clear of the face's corner). Base ("Standfläche",
  `base` 40–80 %, spec "Base and foot"): the lower ellipse stretched to pass base·b at the bed; option "Schwanz
  stützt" (`tail_support`): the tail ball stands on the bed behind (Jan's test prints, 2026-12-09). The master's dish
  has no rounds (SolidCraft 0.58 refuses them over the range; the generator keeps them): the checks against it build
  the port's ears with `makeEar(…, { dishRounds: false, masterFold: true })` (masterFold: the fold's triangles with
  the master's 0.08 mm sliver ridges).
  Repro and issue text for SolidCraft: `Easter/export/solidcraft_issue/` (spec: "Dish in the master").
  Surfaces (H4, `bunny_spec.md` "Surfaces"): `src/bunny_skin.js` puts the egg's texture skin, a text on the belly and a
  face (motifs `face_*`) on the plain parts (`makeLower` / `makeLid` with `plain`); feet, tail and ear pockets come on by
  manifold-3d mesh booleans in `bunny/texture_worker.js` (`vendor/manifold.js`: pass the wasm in as `wasmBinary`, a
  module worker is no Emscripten environment), with keep-outs around them (`height.js` `mask`). Smooth bunnies stay
  OCC B-reps; between smooth and a surface the page builds again. Checks: `node/bunny_texture_check.mjs [variant=…]
  [text=… face=… relief_filament=2] [--slice] [--slice-colours]`.
  Legs (`bunny_spec.md` "Legs", choice `feet` none / feet / legs; Jan's fit tests 2026-12-09/10): print-in-place
  chains (hip on the lower part, two links, upright paw; ball knuckles with double-cone pins) that print where they
  are, in front of the lower part. Play 0.25 everywhere fused in Jan's full print (at 45° faces the next layer's bead
  is only 0.13 mm away): now two plays, `leg_play` 0.30 for the pins (fit test v3, 2026-12-12), + 0.15 for all faces that guide nothing. Mesh model `bunny_gen/legs.py`, joint checks `check_legs.py`; master
  rows "Ei-Hase Beine" / "Kugelkopf Beine" (bodies `Bein_*`, `Pfote_*`, `Ballen_*`: the pads apart); port
  `src/bunny_legs.js` (pads fused into the paw, painted by position beyond the sole, `pad_filament`). A 45°/45° corner
  that ends within the 0.2 mm first layer prints on the bed (`ridgeCheck`'s `layer1`). PrusaSlicer crashes on an
  object that floats (the pads alone): slice them in their paw's object. It also crashes when one object's support
  paths cross another object's ("gcode path conflicts"): `check_print.py` slices the legs apart for its grid pass.
- `PrinterTable/` – parametric 3D-printer table of aluminium profiles (slot 8, 40 × 40; site section `workshop`), for building,
  not printing. Master `Printer_table_v1.sc` (snapshot `solidcraft/printer_table.sc`, ten rows), built and checked by
  `solidcraft/table_gen/`; rules `spec/table_spec.md`, parts and roadmap `concept/KONZEPT.md` (German). Printed hinge, handle and
  door magnet: `spec/fittings_spec.md`, master `solidcraft/table_fittings.sc`, built by `solidcraft/fittings_gen/` (STLs → `web/print/`).
  Assembly aids (`spec/jigs_spec.md`): plate screws 100 mm from the posts, so one slot-nut strip fits every size; corner drill
  templates built per table by the page (`web/src/jigs.js`, checked by `web/node/jig_check.mjs` against the fittings master). Generator `web/`
  (README): shopping list with dealers (`src/sources.js`), cutting plan, step-by-step build sheet (`src/guide.js`: part codes,
  steps with drilling, inserting, heights; close-ups with dimensions from the page's 3-D scene), checklist and A4 label sheet
  (`src/manual.js`), DXF, STEP; `node/table_test.mjs` (in `npm test`), `node/table_check.mjs` (against the master). It warns about tipping: a
  full spool pull-out can tip an empty table. Printer cabinet (Jan, 2026-12-26; spec "Printer cabinet"): a printer shelf with a
  filament drawer (spools upright), a drybox drawer or nothing below it, doors in front of the lower printer, printed wall brackets
  built per table (`src/jigs.js`, `node/anchor_check.mjs`); master rows "Druckerschrank …". Plates from below (`plate_fix`, Jan
  2026-12-27): printed plate brackets (fittings master, `print/plate_bracket.stl`) in the beams' inner slots, wood screws up into the
  plate; bottom plate and roof stay from above; master rows "… von unten". Lists (Jan 2026-12-27): saved tables in lists with counts → combined shopping list (reserve, packs), bar
  plan (cheapest mix of stock lengths) and guillotine sawing plan per board material with grain and rests in store (`web/table/lists.js`,
  `web/src/collect.js`, `web/src/nest.js`, checks `node/list_test.mjs` in `table_test.mjs`). The photos that inspired it are others' product photos: never publish.
- `_input/` – design input from Jan (photos, sliced plates), git-ignored: phone photos carry GPS EXIF data
- `Gridfinity/web/` – browser generators: Rugged Case (`app/`), boxes (`bin/`), baseplates (`baseplate/`), tool insert (`insert/`),
  label jig (`jig/`: UV printing jig for 10 label plates, xTool O1 Omni 330 × 420 mm), battery boxes (`battery/`: AA, AAA,
  9 V standing in pockets sunk into the feet or packed densely across the cells, or AA lying on a seesaw;
  `spec/battery_spec.md`, Jan's case sets in
  `battery_params.json` `layouts`, checked by `node/battery_case_fit.mjs`)
- `.venv/` – uv venv (`.venv/Scripts/python.exe`): numpy, trimesh, manifold3d, shapely, networkx, scipy, rtree, matplotlib, ezdxf
- `Gridfinity/fusion/` – the Fusion port of the case: `build.py <XxYxZ>`, `validate.py`, `print_export.py` (see its README)
- `site/` – generator website: overview page, `models.json` registry, `build.mjs`, `test.mjs`, self-updating server + Docker
  (see its README and DEPLOY.md), Cloudflare Worker config `wrangler.json` (CLOUD.md)
- `.github/workflows/` – `site.yml` (push to `main` → test → release `site-<version>` → Cloudflare deploy), `server-image.yml` (→ `ghcr.io/jan1409/cad-site`)
- npm workspaces (`Gridfinity/web`, `Christmas/web`, `Easter/web`, `PrinterTable/web`, `site`): run `npm install`, `npm test`, `npm run build` and `npm run serve` at the repo root; packages are hoisted to the root `node_modules`

## Fusion
- Fusion exposes an MCP server at `http://127.0.0.1:27182/mcp`, registered user-wide as `fusion`. Its tools only load when Fusion runs
  before the Claude Code session starts. Otherwise use `python -I tools/fusion_mcp.py ...`; it is the same server over direct HTTP.
- Scripts must define `def run(_context: str)`; `print()` output comes back. Build: `python -I tools/fusion_mcp.py run tools/fusion_lib.py <Object>/fusion/cad/<nn_part>.py`.
- Gotchas: new "Untitled" docs are Part documents → call `ensure_hybrid_design()` before adding components.
  `Appearances.itemByName` throws on unknown names, so iterate instead. STL/3MF export of an occurrence ignores its transform.
- API conventions (checked by `Gridfinity/fusion/cad/01_selftest.py`):
  - A **positive** taper angle widens the profile along the extrusion.
  - The xZ plane normal is **+Y**.
  - Sweep paths need `comp.features.createPath(curve, True)`; `adsk.fusion.Path.create` fails in sub-components.
  - Sketch arcs are stored CCW, so `endSketchPoint` is not necessarily where you ended the arc; pick the point by position.
- Verify against references with exact B-rep booleans (`adsk.fusion.TemporaryBRepManager`; see `Gridfinity/fusion/cad/93_bdiff.py`),
  not STL diffs, because Onshape STL tessellation noise (~0.1 cm³) hides real differences.
- Faces that end µm away from a fillet tangent leave sliver faces, and Fusion's STL is then not watertight.
  Let overlapping bodies end well inside each other.
- Unsaved build documents are all called "Untitled": tag them with design attributes (`gridfinity/role`, `gridfinity/ref`) and find them by tag.
- More gotchas (`Skadis/fusion/README.md`): hidden occurrences export as empty files; a component that had several
  occurrences keeps its name after deletion ("Plug (1)"); in parametric designs `occ.transform2` needs a position
  snapshot (`design.snapshots.add()`); `Occurrence.boundingBox` is empty, use a proxy body's box.
- Sketch axes: x-plane sketch x → −Z, y → +Y; y-plane sketch x → +X, y → −Z (text on the front face needs a 180° flip).

## SolidCraft
- Jan designs new parametric models in SolidCraft (`D:\CreativeProjects\Solidcraft_Models`); snapshots of the master `.sc`
  go into `<Object>/solidcraft/`. MCP server `solidcraft` (app on 127.0.0.1:27878, tools load only when the app runs);
  call `skill_reference {"skill":"solidcraft-modeling"}` before building.
- `C:\Program Files\SolidCraft\solidcraft-cli.exe` runs headless: `run <script.json> --in design.sc --out x.step [--save y.sc]`
  rebuilds with other parameters in ~2 s (`{"commands":[{"command":"parameters.change","params":{"changes":{"H":"150"}}}]}`),
  `eval` measures, `script` dumps the timeline, `render ... --transparent` makes card images. `.sc` is a ZIP with `document.json`.
- Constraint-solved sketch fillets start from the saved solution and can flip on another parameter path (v2 tree:
  H 120 → 168 → 235 differs from 120 → 235). New sketches: points as closed-form expressions (`tree_sc_v3.mjs`).
- `--params-file` / `--param` set the values one by one, each a rebuild: for many values use one `parameters.change`
  (`eval script.json --in design.sc`; a bunny set: 5 min instead of 44). An equation curve is fitted with control
  points once; after a parameter change a tapered cut of it keeps its first build's faces (241 instead of a fresh
  176), and fillets on it can fail where a fresh build passes. A sketch linked to a body face (what a revolve or
  extrude of a face makes) kept its first-build outline through a parameter change in 0.58; 0.59 follows it. A join
  fails ("merged vertex needs tolerance") where a vertex or an edge of one body lies µm from the other's vertex (a
  fitted number): keep 0.02 mm clear. Pick every edge of a round or chamfer: chains through (nearly) tangent joints come and go with the
  values. A taper cut of a profile with a kink of 1e-3° (a tangent joint placed from 6-digit fitted numbers)
  leaves a face of no width, and the STL is non-manifold: construct tangencies exactly (e.g. a common tangent from
  the arcs' centres). Test a master at both ends of the range through a parameter change, not only fresh builds.
- Scripted builds (bunny master): rotation axes (`solid.move`, revolve `dir`) and the `solid.scale` origin must be
  numbers (angles may be expressions). A revolve/extrude of a body face makes a hidden sketch with the first free
  default name (`Sketch1`): rename it and suppress it with its feature. `split_body` keeps the name on the +normal
  side ("Name (1)" for the other), and so does a box cut that splits a body; a repeated `body_name` is renamed
  silently, and a combine's `body_name` does not rename its target. `body.print_face` is one per body for
  all rows: pick a face whose persistent name exists in every row (a face split in two gets a `#[…]` suffix).
- Variants of one design are configuration rows (`config.row` / `config.activate`, they work headless too); new rows can
  be scripted onto Jan's file with `timeline.add` + commands (`Christmas/web/node/tree_sc_v3.mjs`), leaving his file as it is.
- Browser generators port the `.sc` equations to replicad and are checked against `solidcraft-cli` STEPs with exact
  booleans (`Christmas/web/node/tree_check.mjs`). SolidCraft writes no slicer paint.
- replicad's `measureVolume` integrates spherical faces coarsely (0.15 mm³ off): exact checks use
  `oc.BRepGProp.VolumePropertiesGK(shape, props, 1e-9, false, false, false, false, false)`. Long Node runs with many
  builds end in failing booleans (the WASM heap only grows): one child process per probe or set.

## Painted 3MF (multi-colour)
- Paint per triangle, whole triangles only (split the mesh at the colour boundaries first): state n = filament n, code
  1 `4`, 2 `8`, 3 `0C`, 4 `1C` (uppercase hex). Bambu Studio / Orca: `paint_color`; PrusaSlicer: `slic3rpe:mmu_segmentation`
  (+ `slic3rpe:Version3mf`/`MmPaintingVersion` = 1), and it falls back to `paint_color`. Write no `Application` metadata and no
  `Metadata/` configs (a partial config replaces the user's presets). Writer: `Christmas/web/src/paint3mf.js`.
- Slicer CLIs: PrusaSlicer needs `--center 180,180` (objects at the origin are "outside"); Bambu's CLI cannot use its
  system presets (inherited values stay unresolved, two filament files crash it), so `slice_paint_check.py` slices a copy
  wrapped as a Bambu project with complete settings (`Christmas/reference/bambu_x1c_2pla_project_settings.config`).
  OrcaSlicer is the Microsoft Store install (`C:\Program Files\WindowsApps\OrcaSlicer.OrcaSlicer_<version>_x64__…`): pass it
  absolute paths (it does not start in the caller's folder) and tag projects as it does (`BambuStudio-02.08.01.55` + `OrcaSlicer`).

## Onshape
- `onshape_api.py` reads `ONSHAPE_ACCESS_KEY` / `ONSHAPE_SECRET_KEY` from the env, or from the Windows user registry if VS Code wasn't restarted.
- **Free plan → small yearly API quota.** Use `--anon` for public documents (feature trees, elements); check usage with `quota`.
  Configuration, variables, parts and exports need the keys. Part IDs can change between configurations, so list `parts` per config.
- The official Onshape Labs FeatureScript MCP is registered user-wide as `onshape` (OAuth via `/mcp`).

## Browser generators
- Kernel: `replicad` 1.1.0 + `replicad-opencascadejs` 1.1.0 (OpenCascade WASM, 23 MB raw, 7 MB gzipped). The same
  geometry module runs in Node (validation) and in a Web Worker (page). Example: `Gridfinity/web/` (see its README).
- OpenCascade pitfalls:
  - Never fuse/cut with a compound of overlapping solids; fuse pairwise and group disjoint cut tools.
  - replicad's fuse/cut end with UnifySameDomain, which can throw after a successful boolean: keep a raw
    `BRepAlgoAPI_Fuse/Cut` fallback. Prefer volume overlap to face-only contact between pieces.
  - Test the whole parameter range (a sweep), not just the reference sizes: only 3×3 failed.
  - The fillet always follows tangent chains, so cut special edge rounds explicitly.
  - Don't end faces exactly on a fillet tangent (sliver faces → non-watertight STL).
  - replicad's `translate`/`rotate` and `makeCompound` consume their input; `clone()` first.
- claude.ai Artifact hosting:
  - Artifacts can't fetch from CDNs at runtime, so ship the libraries and the kernel as the page's own files (`files`).
  - `.gz` is not a served type; the gzipped kernel goes as `.wasm`, and the worker gunzips it (DecompressionStream).
    Limit: 15 MB per binary file.
  - Downloads need the `downloads` capability. Its allowlist has no STL/3MF, so offer a ZIP (fflate) plus SVG/MD.
- Generator site (home server, `http://<server>:8642`): the GitHub repo is `jan1409/cad-projects` (private).
  - A push to `main` publishes a release, and the container installs it within 15 min (or via "Check for updates").
  - From outside: the same build on the Cloudflare Worker `cad-site` (`https://cad-site.<subdomain>.workers.dev`, static files
    only) behind Cloudflare Access (e-mail list, one-time code; free up to 50 users). `site.yml` deploys it after the release
    when the secret `CLOUDFLARE_API_TOKEN` exists (`site/CLOUD.md`). Limits: 25 MiB per file, 20,000 files (`npm test` checks).
  - The overview page has sections (`site/sections.json`: Gridfinity, SKÅDIS models, Christmas, Easter, Workshop; later SKÅDIS parametric); every
    `models.json` entry names its `section` and a `kind`: `generator` (default) or `download`.
  - A generator page needs a `<!--site:nav-->` marker in its `index.html` and must reference the shared libraries as
    `./vendor/…`. Register it in `site/models.json` and add a smoke build to `site/test.mjs`.
  - Download models (ready-made, e.g. from Fusion) all use `site/download/`; their content is `<Object>/models/<slug>/`
    (`model.json`, `card.png`, `images/`, `files/` with STL/3MF/STEP ≤ 10 MB, every file listed). The `model registry`
    test checks them; see `site/README.md`.
  - Card images: transparent Fusion screenshot, cropped and palette-quantised (~40 KB). For web-only models, export a
    coloured STEP (`R.exportSTEP([{shape, color}])`), import it into a temporary Fusion doc, then screenshot it.
  - Several models can share one app: `variant` in `site/models.json` → `model.json` next to the page (Gridfinity boxes).
  - English and German: `site/shared/i18n.js` (→ `vendor/i18n.js`) picks the language (`?lang=`, stored choice, browser)
    and re-renders in place on `langchange`. Every visible text is `{en, de}`: in `models.json`, the spec labels, and the
    `strings.js` dictionaries (`site/portal/`, `Gridfinity/web/src/`). German uses "du"; Rugged Case/Baseplate/Box stay.
    - Write whole sentences with `{placeholders}` (`{v:1}` = 1 decimal, comma in German), never glued fragments, and
      only literal keys: `npm test` checks that every key exists, is used, and has both languages.
    - File names stay English; build sheets are written at download time in the page's language.
    - Don't name a local `t`: it shadows the translator (an empty file list was the result once).
- Gridfinity boxes: official dimensions in `Gridfinity/spec/gridfinity_standard.md` (from gridfinity-rebuilt's
  `standard.scad`; the spec site only has drawings). Jan's Onshape box templates match them to 4 µm.
- Gridfinity baseplates: `Gridfinity/spec/baseplate_spec.md`. Check boxes against baseplates with `plate_fit.mjs`;
  it found that a box bridge from 4.75 hits the baseplate ridges (they reach 5.0), so boxes now bridge at 5.0.
- Stacking: a box set on top seats at T − 0.35 (T = 7n), its feet dip into the opening; anything inside must stay
  below that (`stack_fit.mjs`). That is why the label plate sits 0.5 mm below T (`plate_drop`; Onshape: flush).
- Gridfinity tool insert (`Gridfinity/spec/insert_spec.md`, `Gridfinity/web/insert/`): tools traced from a photo on a
  sheet of paper, entirely in the browser.
  - OpenCV.js (`@techstark/opencv-js`, one 13 MB file with embedded WASM): the module worker does
    `await import("./vendor/opencv.js")`, then `await globalThis.cv`. Node must `require` it (its Node branch calls require).
    `Mat.clone()` (5.0.0-release.1) shares the pixels with the original: copy with `src.copyTo(new cv.Mat())`.
  - Polished metal is about as bright as the paper: the tracer finds it through edges (Canny, closed into regions), not tone.
  - 2D offsets: `clipper-lib` 6.4.2. `clipper2-js` 1.2.4 returns broken offsets. The site ships it as
    `vendor/clipper.js` with `export default globalThis.ClipperLib` appended; modules get it through `setClipper()`.
  - Test the tracing on synthetic photos (`trace_check.mjs`), not only by eye: it found a 0.6 px corner bias.
- Reference STEPs: `node Gridfinity/web/node/step2stl.mjs` splits solids; compare exactly with replicad booleans
  (`bin_check.mjs`) – no Fusion needed for web-only models.

## Release checks
- `npm test` must pass before pushing; CI runs the same suite (geometry min/default/max, site build, server, updater against a fake GitHub).
- A test that blocks its process (`execFileSync`) for more than 5 s between requests to a Node server reuses keep-alive
  sockets the server has closed (ECONNRESET): yield to the event loop first (the updater test's `publish`).

## Conventions
- Run stdlib tools with `python -I`. `-I` ignores PYTHONIOENCODING, so the tools call `sys.stdout.reconfigure(encoding="utf-8")`.
- Bash heredocs mangle backslash escapes (Python and JS alike). Write non-trivial patch scripts with the Write tool first.
- GNU tar (Git Bash) reads `D:/…` as a remote host, so pass relative paths (and `cwd`).
- PrusaSlicer CLI: `--merge` segfaults, so build multi-object plate 3MFs yourself (`tools/threemf.py`) and slice with `--dont-arrange`;
  boolean options are bare flags (`--no-binary-gcode` for readable G-code; the XL writes binary G-code by default).
  `--support-material --support-material-auto` + counting `;TYPE:Support material` finds overhangs. Profiles: see `Skadis/fusion/README.md`.
  Its G-code writes extrusions as `E.0329` (no leading zero): match support moves with `/ E\.?\d/`, not `/ E\d/`.
  The profiles' organic supports shrink a small island (a cone tip hanging in a cavity) to one stub layer on the bed:
  also slice with `--support-material-style grid` and look at the support's heights (`bunny_gen/check_fit.py`).
  A support ring under one layer of a clean cone can be a slicing artifact: slice a copy with `--rotate 5` before changing the model.
  So can a grid-support column that holds nothing: the grid's footprint round a small support reaches past an edge and
  runs down to the next surface (bunny H 100: gone when turned by 2°).
- Validate every generated part against the references (`stl_check.py`, or trimesh volume/bbox diffs) before calling it done.
