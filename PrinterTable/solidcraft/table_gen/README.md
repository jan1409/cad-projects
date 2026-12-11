# table_gen: the printer table master

```
cd PrinterTable/solidcraft/table_gen            # needs SolidCraft's CLI
python -I gen.py                                # writes all.json (solidcraft-cli commands)
"/c/Program Files/SolidCraft/solidcraft-cli.exe" run all.json --save ../../export/table.sc --quiet
python -I check_sc.py [--quick] [--in FILE.sc]  # rows × sizes: overlaps, cut lengths, counts; exit code 1 on a failure
```

`D:\CreativeProjects\Solidcraft_Models\Printer_table_v1.sc` is Jan's copy: after the first one, replace it only after asking.
The numbers are in `../../spec/table_spec.md`.
