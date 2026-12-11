# printertable-web: the printer table generator

Section "Workshop" of the site. Nothing here needs a kernel but the STEP file; the table is boxes and one profile outline.

| Path | Content |
|---|---|
| `src/table.js` | `tableEnv(spec, inputs)`: the sizes, what does not fit (`problems`), warnings, weight and tipping; `tableParts(env)`: every part as prisms |
| `src/shopping.js` | shopping list, cutting plan (bars), frame heights, work list, building steps, CSV, DXF |
| `src/sources.js` | a dealer for each line of the shopping list |
| `src/manual.js` | the build sheet: one HTML file with everything inside, for screen and A4 print |
| `src/step.js` | the parts as replicad solids, for the STEP file; the parts' colours |
| `src/strings.js` | every text, English and German |
| `table/` | the page: `index.html`, `app.js` (form, 3-D view, lists), `worker.js` (STEP), `card.png` |
| `../spec/table_params.json` | parameters, presets, constants; the rules behind them: `../spec/table_spec.md` |

```
node node/table_test.mjs [--step] [--write]     # presets + 600 random tables; runs in npm test with --step
node node/table_check.mjs [file.sc]             # body by body against the SolidCraft master (needs SolidCraft's CLI)
node node/table_build.mjs [key=value …] [--preset id] [--lang de] [--out dir]
```

- A table that cannot be built names its problem; the page then keeps the last view and locks the downloads.
- Dealers: only pages that were read and whose part fits (slot 8 I type, castor 100 mm high …); no link is better than a guess
  (16 mm boards: "DIY store"; castors of another height: none). When you check them again, change the date in `table.listNote`.
- Build sheet: the page takes the pictures from its own 3-D scene (`stepPictures` in `app.js`, one per step, new parts blue);
  `table_build.mjs --out` writes it without pictures. Every part must come on in exactly one of `buildSteps` (the test checks
  that, and that the steps together need what the list says).
- Holes that the 3-D part leaves out go into `cut.drill` (the spool cheeks' bar holes, the doors' hinges and handles): the DXF and the build sheet show them.
- `table_test.mjs` compares boxes, so a part that is not a box must be split in `boxes()` (notched plates, for example).
- item shows prices only after signing in: the user types prices in, and they stay in the browser (`localStorage`).
- Weights and tipping are estimates (`estimate` in the parameters), and the page says so.
- Printed parts (`print/*.stl`, `assets` in `site/models.json`): made by `../solidcraft/fittings_gen/check.py`, never by hand; `printFiles`
  picks the ones a table needs. Here they are simplified outlines (`HINGE`, `BOW`, `MAGNET` in `table.js`).
- Dryboxes and spools stand in the view and count for weight and tipping, not on the shopping list.
- `card.png`: SolidCraft snapshot of the row "Umhausung oben" with the drawer out, through `tools/card_image.py`.
