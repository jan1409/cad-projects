"""Build the SolidCraft master from all.json and hold its bodies against the mesh model of ref.py, over parameter sets
in both configuration rows.

  .venv/Scripts/python.exe check_sc.py             gen.py, build Easter/solidcraft/easter_bunny.sc, check all sets
  .venv/Scripts/python.exe check_sc.py --no-build  check the existing .sc
  .venv/Scripts/python.exe check_sc.py --quick     only each row's defaults
  .venv/Scripts/python.exe check_sc.py --no-build Ei-Hase   only the sets of the rows named

Each set is a rebuild of the saved master with other parameters (solidcraft-cli eval --params-file): the set's
primary values and the fitted ones geom.py finds for them (gen.params_for). The fold choice, the feet and the tail's
part stay as the row has them, so the sets keep the tail on the lower part. Volumes must agree within 0.2 mm3 plus
1e-5 of the volume (the profile arcs are fit splines, as the egg's), and every body must be closed.
"""
import json
import os
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geom  # noqa: E402

CLI = r"C:\Program Files\SolidCraft\solidcraft-cli.exe"
SC = os.path.normpath(os.path.join(HERE, "..", "easter_bunny.sc"))
JAN = r"D:\CreativeProjects\Solidcraft_Models\Easter_bunny_v1.sc"
BODIES = ("Unterteil", "Deckel", "Ohr_rechts", "Ohr_links")
TOL = 0.2
SETS = {
    "Ei-Hase": [
        {}, {"H": 100}, {"H": 220}, {"k": 0.40}, {"k": 0.65}, {"s": 0.35}, {"s": 0.45},
        {"H": 100, "k": 0.65, "s": 0.45}, {"H": 220, "k": 0.40, "s": 0.35}, {"t": 2.4},
        {"ear_len": 0.35, "ear_w": 0.30, "ear_tip": 1.0}, {"ear_len": 0.55, "ear_tip": 2.0, "ear_splay": 24.0},
        {"ear_lean": 15.0, "ear_turn": 0.0}, {"fold_ang": 60.0, "fold_at": 0.75}, {"fold_ang": 90.0, "fold_at": 0.40},
        {"ear_fit": 0.10, "lp": 12.0},
    ],
    "Kugelkopf": [
        {}, {"H": 100}, {"H": 220}, {"kb": 0.45}, {"kb": 0.62}, {"sr": 0.30}, {"sr": 0.40}, {"kn": 0.35},
        {"kn": 0.60}, {"kh": 0.60}, {"kh": 0.85, "eh": 1.2}, {"eh": 0.8, "aon": 45.0}, {"aon": 30.0},
        {"kb": 0.65, "sr": 0.40, "kn": 0.35},                   # steep shoulder: the cavity keeps to the 45 deg line
        {"t": 2.4, "H": 120}, {"ear_splay": 24.0, "ear_turn": 20.0},
        {"kb": 0.65}, {"sr": 0.28},                             # skipped: geom.py puts the tail on the lid
    ],
}


def run(args):
    r = subprocess.run([CLI] + args, capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(f"solidcraft-cli {args[0]}: {r.stderr[-3000:]}")
    return r.stdout


def build():
    r = subprocess.run([sys.executable, os.path.join(HERE, "gen.py")], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(r.stderr)
    t0 = time.time()
    run(["run", os.path.join(HERE, "all.json"), "--save", SC, "--quiet"])
    print(f"built {SC} in {time.time() - t0:.0f} s")
    if not os.path.exists(JAN):
        shutil.copyfile(SC, JAN)
        print("copied to", JAN)
    else:
        print("left", JAN, "as it is (copy easter_bunny.sc over it by hand to update Jan's master)")


def main():
    import gen
    import ref
    if "--no-build" not in sys.argv:
        build()
    quick = "--quick" in sys.argv
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    tmp = os.path.join(HERE, "_check")
    os.makedirs(tmp, exist_ok=True)
    bad = 0
    for row, sets in SETS.items():
        if only and row not in only:
            continue
        row_sc = os.path.join(tmp, "row.sc")
        act = os.path.join(tmp, "act.json")
        json.dump({"commands": [{"command": "config.activate", "params": {"row": row}}]}, open(act, "w"))
        run(["run", act, "--in", SC, "--save", row_sc, "--quiet"])
        print(row)
        for p in sets[:1] if quick else sets:
            full = {**gen.ROWS[row], **p}
            g, params = gen.params_for(full)
            _, probs = geom.checks(g)
            if g["tail_part"] != "lower":
                print(f"  {json.dumps(p):48s} skipped: the tail moves onto the lid")
                continue
            pf, out = os.path.join(tmp, "p.json"), os.path.join(tmp, "eval.json")
            json.dump(params, open(pf, "w"), indent=1)
            t0 = time.time()
            proc = subprocess.Popen([CLI, "eval", row_sc, "--quiet", "--params-file", pf, "--json-out", out],
                                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            refs = {k: m.volume() for k, m in ref.bodies(g).items()}
            _, err = proc.communicate()
            if proc.returncode:
                print(f"  {json.dumps(p):48s} FAIL solidcraft: {err[-600:]}")
                bad += 1
                continue
            got = {b["name"]: b for b in json.load(open(out))["bodies"]}
            row_txt, ok_all = [], True
            for name in BODIES:
                b = got.get(name)
                if b is None:
                    row_txt.append(f"{name} missing")
                    ok_all = False
                    continue
                dv = b["volume_mm3"] - refs[name]
                ok = abs(dv) < TOL + 1e-5 * refs[name] and b["closed"]
                ok_all &= ok
                row_txt.append(f"{name[:6]} {b['volume_mm3']:9.1f} {dv:+7.3f}{'' if ok else ' FAIL'}")
            bad += not ok_all
            extra = f"  (geom: {', '.join(probs)})" if probs else ""
            print(f"  {json.dumps(p):48s} " + "  ".join(row_txt) + f"  {time.time() - t0:.0f} s{extra}")
    shutil.rmtree(tmp, ignore_errors=True)
    print("all sets ok" if not bad else f"{bad} FAIL")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
