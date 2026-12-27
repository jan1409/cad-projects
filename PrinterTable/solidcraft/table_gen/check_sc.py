"""Checks of the printer table master (PrinterTable/export/table.sc, or --in FILE), headless:
every configuration row at several sizes: no failing feature, no two parts overlapping, the cut lists against
their formulas. Exit code 1 on a failure. `--quick`: the default size only."""
import json
import os
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

sys.stdout.reconfigure(encoding="utf-8")
HERE = os.path.dirname(os.path.abspath(__file__))
CLI = r"C:\Program Files\SolidCraft\solidcraft-cli.exe"
SC = sys.argv[sys.argv.index("--in") + 1] if "--in" in sys.argv else os.path.join(HERE, "..", "..", "export", "table.sc")
DEF = dict(LA=800, B=800, H=900, hu=850, sd=150, tp=18, ta=5, tw=6, p=40, hc=100, gw=45, hs=450, gap=20)
ROWS = ["Basis", "Filament-Tisch", "Schubladen", "Drybox-Schublade", "Umhausung oben", "Unterbau geschlossen", "Unterbau Plexiglas", "Vollausbau",
        "Schubladenschrank", "Schubladen eigene Höhen", "Druckerschrank Filament", "Druckerschrank Drybox", "Druckerschrank offen",
        "Platten von unten", "Druckerschrank von unten"]
BELOW = {"Platten von unten": 2, "Druckerschrank von unten": 2}                  # plates screwed from below: 8 brackets each
CABINET = ("Schubladenschrank", "Schubladen eigene Höhen")
PRINTER = {"Druckerschrank Filament": 271, "Druckerschrank Drybox": 265, "Druckerschrank offen": None, "Druckerschrank von unten": 271}   # the zone below the shelf (None: at hs)
SIZES = [{}, dict(LA=500, B=700, H=800, hu=400), dict(LA=1500, B=1000, H=1200, hu=1000), dict(LA=800, B=600, H=900, sd=140),
         dict(LA=1200, B=650, H=1000, sd=220, tp=22, ta=4, tw=8, hu=600), dict(tp=12, ta=6, tw=3, hc=97, H=750),
         dict(a1=650, a2=300, a3=550, a4=700, a5=450), dict(ov=0, hu=700), dict(ov=30, tp=16),      # pulled out; table tops
         dict(sd=120, hf=100, a1=500, a2=500), dict(fs=4, to=0, tw=8, H=760),                    # low drawers; fronts' margin, table top within the walls
         dict(H=1200, a6=650, a7=650, gap=0), dict(H=1400, hs=700, gap=100, tp=21)]                # printer cabinets: pulled out, wall brackets
FLAGS = ("to",)                                                                                  # parameters without a unit
# the pull-out's own minimum: 600 mm slides between the fronts of posts and back
OK = {"Filament-Tisch": lambda g: g["B"] >= 650 and g["H"] - g["tp"] - 40 - 480 >= g["hc"] + g["gw"] + 40 + g["tp"] + 20}


def ok(row, g):
    if row in PRINTER:                                                            # the shelf above its drawer (or at hs), 200 clear above it
        zF = g["hc"] + g["gw"] + 40 + g["tp"]
        hS = g["hs"] if PRINTER[row] is None else zF + PRINTER[row] + g["tp"] + 40
        return hS >= zF + 60 + g["tp"] + 40 and g["H"] - g["tp"] - 40 - hS >= 200
    if row in ("Basis", "Filament-Tisch"):
        return OK.get(row, lambda g: True)(g)
    if row in CABINET:                                                            # three drawers down to the bottom plate, the top one >= 120
        room = g["H"] - g["tp"] - 40 - (g["hc"] + g["gw"] + 40 + g["tp"])
        return room / 3 >= 120 if row == "Schubladenschrank" else (room - g.get("hf", 160)) / 2 >= 120
    if g["sd"] < 120 and row != "Drybox-Schublade":
        return False
    zO, zU, pulls = g["H"] - g["tp"] - 40, g["hc"] + g["gw"], 265 if row == "Drybox-Schublade" else 2 * g["sd"]
    return zO - pulls - g["tp"] - 40 - 45 >= zU + 40 + g["tp"] + 60       # room below the middle level


def formulas(row, g):
    on = {"Schubladen": 1, "Platten von unten": 1, "Umhausung oben": 1, "Unterbau geschlossen": 1, "Unterbau Plexiglas": 1, "Vollausbau": 1, "Drybox-Schublade": 1}.get(row, 0) + (row in PRINTER)
    top = row in ("Umhausung oben", "Vollausbau")
    drawers = 6 if row in CABINET else (0 if PRINTER[row] is None else 2) if row in PRINTER else 4 * on if row != "Drybox-Schublade" else 2
    t = max(g["ta"] if top else 0, g["tw"] if row in ("Unterbau geschlossen", "Vollausbau", "Schubladenschrank", "Druckerschrank Filament")
            else g["ta"] if row in ("Unterbau Plexiglas", "Druckerschrank offen") else 0)
    L = g["LA"] - 2 * t                                                           # the frame: the width is the whole table's
    n = {}
    n["Pfosten"] = (4, g["H"] + g["hu"] + 40 - g["hc"] if top else g["H"] - g["tp"] - g["hc"])
    n["Längsträger"] = (4 + 2 * on + 2 * top, L - 80)
    n["Querträger"] = (4 + 2 * on + 2 * top + drawers + 2 * (row == "Filament-Tisch"), g["B"] - 80)
    n["Winkel"] = (2 * (n["Längsträger"][0] + n["Querträger"][0]), None)
    n["Plattenwinkel"] = (8 * BELOW.get(row, 0), None)
    return n


def case(row, size):
    g = {**DEF, **size}
    with tempfile.TemporaryDirectory() as d:
        s, out = os.path.join(d, "s.json"), os.path.join(d, "o.json")
        steps = [{"command": "config.activate", "params": {"row": row}}]
        if size:
            steps.append({"command": "parameters.change", "params": {"changes": {k: str(v) if k in FLAGS else f"{v} mm" for k, v in size.items()}}})
        steps += [{"command": "inspect.measure", "params": {}}, {"command": "inspect.interference", "params": {}}]
        json.dump({"commands": steps}, open(s, "w", encoding="utf8"))
        r = subprocess.run([CLI, "run", s, "--in", SC, "--results", "--quiet", "--json-out", out], capture_output=True, text=True,
                           encoding="utf8")
        if r.returncode:
            return [f"run failed: {r.stderr[-300:]}"], 0
        res = json.load(open(out, encoding="utf8"))
        res = res["results"] if isinstance(res, dict) else res
    bodies, inter = res[-2]["bodies"], res[-1]
    bad = [f"overlap {i['a']} / {i['b']}: {i.get('volume_mm3', i.get('volume', 0)):.2f} mm³" for i in inter["interferences"]]
    bad += [f"unchecked {u}" for u in inter.get("unchecked", [])]
    for kind, (count, length) in formulas(row, g).items():
        mine = [b for b in bodies if b["name"].startswith(kind + " ")]
        if len(mine) != count:
            bad.append(f"{kind}: {len(mine)} instead of {count}")
        for b in mine:
            box = b.get("bbox") or b["bounding_box"]
            size_ = sorted(box["max"][i] - box["min"][i] for i in range(3))
            if length is not None and (abs(size_[2] - length) > 1e-3 or abs(size_[0] - 40) > 1e-3 or abs(size_[1] - 40) > 1e-3):
                bad.append(f"{b['name']}: {size_} instead of 40 x 40 x {length}")
    bad += [f"{b['name']}: not closed" for b in bodies if b.get("closed") is False]
    return bad, len(bodies)


def main():
    todo = [(r, s) for s in (SIZES[:1] if "--quick" in sys.argv else SIZES) for r in ROWS if ok(r, {**DEF, **s})]
    fails = 0
    with ThreadPoolExecutor(4) as ex:
        for (row, size), (bad, n) in zip(todo, ex.map(lambda t: case(*t), todo)):
            print("FAIL" if bad else "ok  ", f"{row:22}", size or "Vorgabe", f"{n} Körper")
            for b in bad[:12]:
                print("      ", b)
            fails += bool(bad)
    print(f"{len(todo)} cases, {fails} failed")
    sys.exit(1 if fails else 0)


main()
