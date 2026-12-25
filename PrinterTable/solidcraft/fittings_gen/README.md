# fittings_gen: the printer table's printed parts

```
cd PrinterTable/solidcraft/fittings_gen         # needs SolidCraft's CLI
python -I gen.py                                # writes all.json (solidcraft-cli commands)
"/c/Program Files/SolidCraft/solidcraft-cli.exe" run all.json --save ../../export/table_fittings.sc --quiet
../../../.venv/Scripts/python.exe check.py      # STLs into ../../web/print, checks, fit-test 3MF into ../../export; [--no-slice] [--jigs]
```

- Numbers and reasons: `../../spec/fittings_spec.md`. Holes that lie across the print have a 45° roof (`drop`).
- The chamfer at the bed is 0.4 mm: at 0.5 PrusaSlicer's grid supports put a layer under it.
- The table's master and generator draw the same outlines, simplified (`../table_gen/gen.py`, `../../web/src/table.js`): change all three.
- `D:\CreativeProjects\Solidcraft_Models\Printer_table_fittings_v1.sc` is Jan's copy: replace it only after asking.
