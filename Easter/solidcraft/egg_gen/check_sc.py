"""Build the master from all.json and compare SolidCraft's volumes with geom.py over parameter sets, in both rows.

  .venv python check_sc.py            build Easter/solidcraft/easter_egg.sc, then check the sets below
  .venv python check_sc.py --no-build  check the existing .sc
Each set is a rebuild with other parameters (solidcraft-cli eval --param); the saved .sc keeps its defaults. The
"Rippen" row (twisted fins) takes about 4 minutes per set, so it checks fewer sets.
"""
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geom import FINS, derive, volumes

HERE = os.path.dirname(os.path.abspath(__file__))
CLI = r"C:\Program Files\SolidCraft\solidcraft-cli.exe"
SC = os.path.join(HERE, "..", "easter_egg.sc")
UNITS = {"k": "", "s": "", "np": "", "nf": "", "aov": " deg", "lock": " deg", "tw": " deg"}
SETS = [
    {},
    {"H": 60}, {"H": 160},
    {"k": 0.68}, {"k": 0.82}, {"s": 0.40}, {"s": 0.45},
    {"H": 60, "k": 0.68, "s": 0.45}, {"H": 160, "k": 0.82, "s": 0.40},
    {"t": 1.2}, {"t": 2.4}, {"cr": 0.15}, {"cr": 0.35}, {"di": 0.1}, {"di": 0.3},
]
# no H 160 set: SolidCraft did not finish the fin row at H 160 / k 0.82 (57 fins at -130 and -90 deg, 36 fins at
# -90 deg) within 20-45 min per set (2026-12-05); the browser generator's sweep covers H 160 with 60 fins
FIN_SETS = [{}, {"H": 60, "nf": 21}]
TOL = 0.2  # mm3, plus 1e-5 of the volume: the equation curves are fit splines (their point count stays as first built)


def run(args):
    r = subprocess.run([CLI] + args, capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(r.stderr[-2000:])
    return r.stdout


def main():
    if "--no-build" not in sys.argv:
        run(["run", os.path.join(HERE, "all.json"), "--save", SC, "--quiet"])
        print("built", os.path.normpath(SC))
    fins_sc = os.path.join(HERE, "_rippen.sc")
    act = os.path.join(HERE, "_act.json")
    json.dump({"commands": [{"command": "config.activate", "params": {"row": "Rippen"}}]}, open(act, "w"))
    run(["run", act, "--in", SC, "--save", fins_sc, "--quiet"])
    os.remove(act)
    bad = 0
    for row, sc, sets, base in (("Glatt", SC, SETS, {}), ("Rippen", fins_sc, FIN_SETS, FINS)):
        print(row)
        bad += check(sc, sets, base)
    os.remove(fins_sc)
    print("all sets ok" if not bad else f"{bad} FAIL")
    return bad


def check(sc, sets, base):
    bad = 0
    for p in sets:
        args = ["eval", sc, "--json-out", os.path.join(HERE, "_eval.json")]
        for k, v in p.items():
            args += ["--param", f"{k}={v}{UNITS.get(k, ' mm')}"]
        run(args)
        got = {b["name"]: b for b in json.load(open(os.path.join(HERE, "_eval.json")))["bodies"]}
        V, _ = volumes(derive({**base, **p}))
        row = []
        for name, key in (("Unterteil", "lower"), ("Deckel", "lid")):
            b = got[name]
            dv = b["volume_mm3"] - V[key]
            ok = abs(dv) < TOL + 1e-5 * V[key] and b["closed"]
            bad += not ok
            row.append(f"{name} {b['volume_mm3']:11.3f} d {dv:+8.3f}{'' if ok else ' FAIL'}")
        print(f"{json.dumps(p):38s} " + "  ".join(row))
    os.remove(os.path.join(HERE, "_eval.json"))
    return bad


if __name__ == "__main__":
    sys.exit(main())
