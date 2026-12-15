# Gridfinity Rugged Case – browser generator

A standalone web page that builds the case with OpenCascade (replicad, WASM) and exports the print set.
No Fusion and no Onshape needed. It runs the same geometry as the Fusion port, and is verified against the Onshape
original by exact B-rep booleans: [VALIDATION.md](VALIDATION.md).

- **Published (private):** https://claude.ai/artifact/Pq6FKQCp2CJHJzkV4yBBk4
  - Downloads go through the viewer's save dialog. There the print set comes as a ZIP (STL is not on the artifact
    download list), plus the window SVG and the build sheet.
- **Home server:** part of the generator site (`../../site/`, overview page + self-updating container on port 8642).
- **Local:** `npm install` at the repo root (npm workspaces), then here `node tools/bundle.mjs`, `node tools/serve.mjs`,
  and open http://localhost:8642/. Works offline except the Google Fonts (system fallbacks). Locally the single STLs
  download directly as well.

## Layout
| Path | Purpose |
|---|---|
| `src/case.js` | the geometry: port of `../fusion/cad/_case.py` + `10_base.py` … `50_window.py`, reads `../spec/case_params.json` |
| `src/expr.js`, `src/geom2d.js` | spec expression evaluator (no eval) and the rounded-polygon math (same as the Fusion port) |
| `src/strings.js` | English and German texts of all three pages and their build sheets (language core: `../../site/shared/i18n.js`) |
| `app/index.html`, `app/app.js` | the page: parameters, live datasheet, footprint, three.js preview, downloads |
| `app/worker.js` | builds the parts in a Web Worker (loads the gzipped kernel, returns preview meshes and print STLs) |
| `node/build.mjs` | the same build headless: `node node/build.mjs 5x4x6 [--wt 1.6] [--gap 0.2] [--force] [--lang de]` → `../export/web/<tag>/` (STLs, `case.step`, print set) |
| `tools/bundle.mjs` | assembles `dist/` (page, modules, spec, vendor files, gzipped kernel as `vendor/opencascade-gz.wasm`) |
| `tools/serve.mjs` | static server for `dist/` |

## Gridfinity boxes (bins)
Two site models, Standard Box and Box with Label, share one page. The site build writes `model.json` with the variant
next to it. Spec: `../spec/bin_spec.md` and `bin_params.json`. Validation: [BIN_VALIDATION.md](BIN_VALIDATION.md).

| Path | Purpose |
|---|---|
| `src/bin.js` | geometry: wall + lip swept along the outline, ruled-loft feet, label ledge, scoop, plate; `binEnv` for the datasheet |
| `bin/index.html`, `bin/app.js`, `bin/worker.js` | the page (controls generated from the variant's parameters), worker, card images |
| `node/bin_build.mjs` | `node node/bin_build.mjs label 3 2 6 [--out dir]` builds and checks one box; `--sweep` runs 46 configurations |
| `node/bin_check.mjs`, `node/bin_diff.mjs` | exact comparison with the Onshape STEPs in `../reference/bins/`, and where they differ |
| `node/bin_case_fit.mjs` | interference check of boxes in a closed Rugged Case (which heights fit) |
| `node/step2stl.mjs` | splits a STEP into one STL per solid and prints volumes / bounding boxes |

Run the box pages through the site: `npm run build` and `npm run serve` at the repo root.

## Gridfinity baseplates
Two site models, Baseplate (size in cells) and Drawer Baseplate (size of a drawer), share one page like the boxes.
Spec: `../spec/baseplate_spec.md` and `baseplate_params.json`. Validation: [BASEPLATE_VALIDATION.md](BASEPLATE_VALIDATION.md).

| Path | Purpose |
|---|---|
| `src/baseplate.js` | `plateEnv` (cells, border strips, split into bed-sized pieces, shared parts) and `makePiece` (slab minus official pockets, magnet holes) |
| `baseplate/index.html`, `baseplate/app.js`, `baseplate/worker.js` | the page (controls generated from the spec, incl. segmented choices), worker, card images |
| `node/plate_build.mjs` | `node node/plate_build.mjs drawer width=500 depth=400 bottom=1 [--out dir]` builds and checks every piece; `--sweep` runs 35 configurations |
| `node/plate_fit.mjs` | boxes from `src/bin.js` on a baseplate: free when lifted 0.01 mm, both 45° faces hit when lowered 0.05 mm |

## Gridfinity label jig
UV printing jig for 10 label plates of the Box with Label, sized to the box width. Variant `jig` of `bin_params.json`,
rules and validation in `../spec/label_jig_spec.md`.

| Path | Purpose |
|---|---|
| `src/jig.js` | `jigEnv` (plate size, layout, printer fit; no kernel), `makeJig`, layout SVG, build sheet |
| `jig/index.html`, `jig/app.js`, `jig/worker.js`, `jig/card.png` | the page, worker, card image |
| `node/jig_build.mjs` | `node node/jig_build.mjs 3 [auto\|1\|2] [--gap mm] [--out dir]` builds and checks one jig (watertight, plates fit flush); `--sweep` runs 17 |

## Gridfinity tool insert
A standard box filled up to just below the stacking line, with a pocket per tool. The tools are traced from a photo
of them lying on a sheet of paper, all in the browser (OpenCV.js). Variant `insert` of `bin_params.json`, rules in
`../spec/insert_spec.md`. Validation: [INSERT_VALIDATION.md](INSERT_VALIDATION.md).

| Path | Purpose |
|---|---|
| `src/outline.js` | 2D in mm on Clipper (`setClipper`): offsets, booleans, finger cutouts, automatic layout (`arrange`) |
| `src/insert.js` | `insertEnv` (size, fill top, pockets, problems; no kernel), `makeInsert` (box from `src/bin.js` with `fill_top` minus pockets), check SVG, build sheet |
| `src/trace.js` | OpenCV pipeline: `findSheet` (corners), `rectify` (5 px/mm), `toolMask` (tone + edges), `paintMask` (brush), `maskTools` (outlines in mm) |
| `src/occ.js` | boolean helpers with the raw-boolean fallback, shared by `bin.js` and `insert.js` |
| `insert/index.html`, `app.js`, `worker.js`, `trace-worker.js`, `card.png` | the page (photo, layout editor, box, 3-D), geometry worker, OpenCV worker |
| `node/insert_build.mjs` | `node node/insert_build.mjs mixed [--x 7 --y 3] [--z 8] [--out dir]` builds a fixture set; `--sweep` runs 16 configurations |
| `node/stack_fit.mjs` | a box set onto standard, label and insert boxes: free when lifted 0.01 mm, on the lip when lowered 0.05 mm |
| `node/trace_check.mjs` | synthetic photos (perspective, shadows, light gradient, noise) traced and compared; `<photo.jpg>` traces a real one |
| `node/fixtures/tools.json` | hand-made tool outlines and sets for the checks |
| `node/fixtures/photos/` | Jan's photos (upright, 3000 px) with the expected sizes in `photos.json` |

## Gridfinity battery boxes
Boxes for AA, AAA and 9 V batteries, first for Jan's 6 × 5 Rugged Case. Rules are in `../spec/battery_spec.md`;
numbers, page inputs, parts and layouts in `../spec/battery_params.json`. Page: `battery/` (any size).

- Standing cells sit in pockets sunk into the feet (n × n per cell, 0.5 web): AAA 3 × 3, AA 2 × 2, 9 V one per cell
  (rectangular pocket). Standing AA and 9 V need a case 7 high.
- Lying AA sit in seesaw troughs: press one end, and the other rises.

| Path | Purpose |
|---|---|
| `src/battery.js` | `standEnv` / `makeStandBox` (standing cells per cell or dense: `denseLayout`, `pocketFloor`; lid limits by case height), `lieEnv` / `makeLieTray` (lying cells, row search), `partEnv` / `makePart` (named parts), `cellSolids` (maximum-size cells for the checks), `pageEnv` / `perCellMax` / `caseHeightFor` / `batteryBuildSheet` (the page) |
| `battery/` | generator page (`index.html`, `app.js`, `worker.js`, `card.png`); the site copies `bin_params.json` next to it as an asset |
| `node/battery_build.mjs` | `node node/battery_build.mjs [part]` builds the parts of `battery_params.json` into `../export/battery/`, one process per part; `--page key=value ...` builds one page box (e.g. `cell=9V x_count=1 y_count=5`) |
| `node/battery_card.mjs` | the page's card image: the generator's box with batteries, rendered by `solidcraft-cli` |
| `node/battery_case_fit.mjs` | `node node/battery_case_fit.mjs [stand7\|stand7_dense\|stand8_dense\|lie6]`: a layout in the closed case. Boxes, stacked trays and cells free, play of the cells, lid of a higher case = 6-high lid |

## Validation
`python -I Gridfinity/fusion/validate.py --web` builds every reference configuration with `node/build.mjs`, imports
`case.step` into Fusion and compares it exactly with the Onshape STEP (Fusion MCP server must be running).

## Things that differ from the Fusion build (and why)
- **Booleans**: OpenCascade needs non-self-interfering arguments. Pieces are fused pairwise (`fuseTree`), and cut tools
  are grouped so that each group's tools are disjoint (pockets as a checkerboard; lid cuts below / above / pocket).
- replicad's fuse/cut always run UnifySameDomain afterwards. That step threw for the 3×3 case although the boolean had
  succeeded, so `fuse`/`cut` in `case.js` fall back to the raw OpenCascade boolean (same solid, coplanar faces unmerged).
  The foot pads continue 0.5 mm above the underside plane into solid material, so they overlap the slab instead of
  only touching it (no geometry change).
- `node node/sweep.mjs` builds every footprint 3–8 × 3–8 (z 6) plus the height extremes and checks that all STLs are
  watertight (`../export/web/sweep.md`).
- **Rib top-edge rounds** are cut explicitly with r 1 corner tools. OpenCascade's fillet always follows tangent edge
  chains, runs down the lid's own edge round and fails. The tools start at s = +0.05; starting exactly on the lid's
  fillet tangent left sliver faces and a non-watertight STL.
- **Tapered extrusions** are ruled lofts between rounded rectangles: the same planes and cones as Fusion's taper.
- replicad's `translate`/`rotate` consume their input shape: clone first when the original is still needed.
- replicad's XZ plane has its normal along −Y; sketch there at y1 and extrude by (y1 − y0).
