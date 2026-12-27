# printertable-web: the printer table generator

Section "Workshop" of the site. Nothing here needs a kernel but the STEP file; the table is boxes and one profile outline.

| Path | Content |
|---|---|
| `src/table.js` | `tableEnv(spec, inputs)`: the sizes, what does not fit (`problems`), warnings, weight and tipping; `tableParts(env)`: every part as prisms |
| `src/shopping.js` | shopping list, cutting plan (bars), frame heights, work list, CSV, DXF |
| `src/guide.js` | the build guide: part codes (`partNames`: P1–P4, 2V/2F, PL2, S1-L …), label list, `buildSteps` (preparation, frame, pull-outs, shell, finish) and what each step needs (`needRows`) |
| `src/jigs.js` | the printed parts built per table: corner drill templates for the plates, wall brackets (spec: `../spec/jigs_spec.md`) |
| `src/sources.js` | a dealer for each line of the shopping list |
| `src/manual.js` | the build sheet (one HTML file with everything inside, for screen and A4 print), the checklist for repeated builds, the label sheet (A4, 3 × 8 labels of 70 × 36 mm) |
| `src/step.js` | the parts as replicad solids, for the STEP file; the parts' colours |
| `src/strings.js` | every text, English and German |
| `table/` | the page: `index.html`, `app.js` (form, 3-D view, lists), `worker.js` (STEP), `card.png` |
| `../spec/table_params.json` | parameters, presets, constants; the rules behind them: `../spec/table_spec.md` |

```
node node/table_test.mjs [--step] [--write]     # presets, 600 random tables, 300 printer cabinets; runs in npm test with --step
node node/table_check.mjs [file.sc]             # body by body against the SolidCraft master (needs SolidCraft's CLI)
node node/table_build.mjs [key=value …] [--preset id] [--lang de] [--out dir]   # steps to stdout; --out: BUILD_SHEET, CHECKLIST, LABELS
node node/jig_check.mjs [table_fittings.sc]      # the drill templates against the fittings master (exact booleans)
node node/anchor_check.mjs                       # the wall brackets: exact volume and holes; STLs for fittings_gen/check.py --jigs
```

- A table that cannot be built names its problem; the page then keeps the last view and locks the downloads.
- Dealers: only pages that were read and whose part fits (slot 8 I type, castor 100 mm high …); no link is better than a guess
  (16 mm boards: "DIY store"; castors of another height: none). When you check them again, change the date in `table.listNote`.
- Build sheet: a step is `{phase, title, lead, items, text, add, tools, drills, need, omit, drawings, view, check}` (`guide.js`).
  The page takes the pictures from its own 3-D scene (`stepPictures` in `app.js`): per step a close-up of `view.focus`, new
  parts blue, pull-outs that come on stand open, and `view.dims` drawn on top (arrows or a label at a point; a label sits to
  the left of its line's direction, so order a dimension's ends to put it where it does not cover anything).
  `table_build.mjs --out` writes the build sheet without pictures, the checklist and the labels. Every part must come on in
  exactly one step, and the steps together need what the shopping list says (`needRows`; sheets and profiles excepted):
  the test checks both, and that every named part has its own code and label.
- Holes that the 3-D part leaves out go into `cut.drill` (the spool cheeks' bar holes, the doors' hinges and handles): the DXF and the build sheet show them.
- `table_test.mjs` compares boxes, so a part that is not a box must be split in `boxes()` (notched plates, for example).
- item shows prices only after signing in: the user types prices in, and they stay in the browser (`localStorage`).
- Weights and tipping are estimates (`estimate` in the parameters), and the page says so.
- Printed parts (`print/*.stl`, `assets` in `site/models.json`): made by `../solidcraft/fittings_gen/check.py`, never by hand; `printFiles`
  picks the ones a table needs. Here they are simplified outlines (`HINGE`, `BOW`, `MAGNET` in `table.js`).
- Dryboxes and spools stand in the view and count for weight and tipping, not on the shopping list.
- Plates from below (`plate_fix`): parts `pbracket` (profile `plateBracketProfile`) under each bolt of the table top, shelf and
  middle plates; those plates keep no holes but the table top's two for the wall brackets. The bracket's STL is static
  (`print/plate_bracket.stl`, from `../solidcraft/fittings_gen`).
- Printer cabinet (`shelf`): the drawers hang below the printer shelf (`zK`) instead of the table top; `env.comp` is the compartment's
  clear size and the listed printers that fit (`printers` in the parameters' `shape`), `env.fil` the spools of the filament drawer.
- Lists of tables (tab "Lists", `table/lists.js`): saved tables in lists with counts → one shopping list, a bar plan and a sawing plan
  per board material (`src/collect.js`, `src/nest.js`; rules in `../spec/table_spec.md` "Lists of tables"). The plans are pure
  functions: `node/nest_check.mjs` replays every plan's cuts, `node/list_test.mjs` (run by `table_test.mjs`) checks the lists. Use only
  literal `t("table.…")` keys there too (the materials carry their row keys).
- `card.png`: SolidCraft snapshot of the row "Umhausung oben" with the drawer out, through `tools/card_image.py`.
