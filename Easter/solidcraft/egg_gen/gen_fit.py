"""Bayonet fit test at H 100, cut from the master: one lid ring and three lower rings whose detent bump reaches
di = 0.1 / 0.2 / 0.3 mm past the pin tip (1 / 2 / 3 notches in the collar top). Radial clearance stays cr = 0.25.

  .venv python gen_fit.py   -> Easter/export/fit_test/*.stl + Easter_fit_test_plate.3mf
"""
import json
import os
import subprocess
import sys

import numpy as np
import trimesh

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, HERE)
from geom import derive  # noqa: E402
from threemf import write_3mf  # noqa: E402

CLI = r"C:\Program Files\SolidCraft\solidcraft-cli.exe"
SC = os.path.join(HERE, "..", "easter_egg.sc")
OUT = os.path.join(ROOT, "Easter", "export", "fit_test")
BAND = 5.0   # lower ring: shell band below the split
TOP = 3.0    # lid ring: above the bore top
DETENTS = (0.1, 0.2, 0.3)


def cmd(c, p):
    return {"command": c, "params": p}


def lower_ring(di, notches, path):
    g = derive({"di": di})
    rmid = (g["B1"] * (1 - (BAND / g["A1"]) ** 2) ** 0.5 + g["b"] * (1 - (BAND / g["a1"]) ** 2) ** 0.5) / 2
    c = [cmd("solid.box", {"length": "2*b + 10 mm", "width": "2*b + 10 mm", "height": f"zs - {BAND - 2:g} mm",
                           "center": [0, 0, f"(zs - {BAND + 2:g} mm)/2"], "operation": "cut", "targets": ["Unterteil"],
                           "name": "FitCutLower"})]
    for j in range(notches):  # open-topped notches in the collar's outer top edge, clear of the grooves (180 deg)
        a = f"(180 deg + {6 * j} deg)"
        c.append(cmd("solid.box", {"length": "1.2 mm", "width": "1 mm", "height": "3 mm",
                                   "center": [f"(ro - 0.2 mm)*cos{a}", f"(ro - 0.2 mm)*sin{a}", "zs + hc"],
                                   "operation": "cut", "targets": ["Unterteil"], "name": f"Notch{j + 1}"}))
    c.append(cmd("body.print_face", {"body": "Unterteil", "point": [round(rmid, 3), 0, round(g["zs"] - BAND, 3)]}))
    c.append(cmd("file.export", {"path": path, "bodies": ["Unterteil"], "lay_on_print_faces": True, "quality": "fine"}))
    return c


def lid_ring(path):
    return [cmd("solid.box", {"length": "2*b + 10 mm", "width": "2*b + 10 mm", "height": f"H + 2 mm - zs - hb - {TOP:g} mm",
                              "center": [0, 0, f"(zs + hb + {TOP:g} mm + H + 2 mm)/2"], "operation": "cut",
                              "targets": ["Deckel"], "name": "FitCutLid"}),
            cmd("file.export", {"path": path, "bodies": ["Deckel"], "lay_on_print_faces": True, "quality": "fine"})]


def run(cmds, params, tag):
    script = os.path.join(OUT, f"_{tag}.json")
    json.dump({"commands": cmds}, open(script, "w"), indent=1)
    args = [CLI, "run", script, "--in", SC, "--quiet", "--results", "--json-out", script + ".out"]
    for k, v in params.items():
        args += ["--param", f"{k}={v} mm"]
    r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(f"{tag}: {r.stderr[-1500:]}")
    os.remove(script)
    os.remove(script + ".out")


def main():
    os.makedirs(OUT, exist_ok=True)
    parts = []
    p = os.path.join(OUT, "Passtest_Deckelring.stl")
    run(lid_ring(p), {}, "lid")
    parts.append(("Deckelring", p))
    for n, di in enumerate(DETENTS, start=1):
        p = os.path.join(OUT, f"Passtest_Unterteilring_{n}Kerbe{'n' if n > 1 else ''}_Rast{di:g}.stl")
        run(lower_ring(di, n, p), {"di": di}, f"lower{n}")
        parts.append((f"Unterteilring {n} ({di:g})", p))
    objs = []
    for i, (name, p) in enumerate(parts):  # 2 x 2 on the bed centre (PrusaSlicer XL 360 x 360)
        m = trimesh.load(p)
        m.apply_translation(-np.r_[m.bounds.mean(axis=0)[:2], m.bounds[0][2]])
        m.apply_translation([180 + (i % 2 - 0.5) * 90, 180 + (i // 2 - 0.5) * 90, 0])
        objs.append((name, m.vertices, m.faces))
        print(f"{name:24s} {m.extents.round(2)}  V {m.volume / 1000:6.2f} cm3  watertight {m.is_watertight}")
    write_3mf(os.path.join(OUT, "Easter_fit_test_plate.3mf"), objs, title="Easter egg bayonet fit test")
    print("plate", os.path.join(OUT, "Easter_fit_test_plate.3mf"))


if __name__ == "__main__":
    main()
