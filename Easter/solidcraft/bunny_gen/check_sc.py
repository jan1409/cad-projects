"""Build the SolidCraft master from all.json and hold its bodies against references, over parameter sets in all
configuration rows: the lower part and the lid against the mesh model of ref.py, the ears against the browser port
(Easter/web/node/bunny_ears_ref.mjs: ear B's rounds and drafted dish, built as gen.py builds them), the legs' links,
paws and pads (rows "... Beine") against legs.py.

  .venv/Scripts/python.exe check_sc.py             gen.py, build Easter/solidcraft/easter_bunny.sc, check all sets
  .venv/Scripts/python.exe check_sc.py --no-build  check the existing .sc
  .venv/Scripts/python.exe check_sc.py --quick     only each row's defaults
  .venv/Scripts/python.exe check_sc.py --no-build Ei-Hase   only the sets of the rows named
  .venv/Scripts/python.exe check_sc.py --match=tail_support  only the sets whose values (as JSON) contain the text

Each set is a rebuild of the saved master with other parameters (one parameters.change script, eval --in): the set's
primary values and the fitted ones geom.py finds for them (gen.params_for). The fold choice, the feet and the tail's
part stay as the row has them, so the sets keep the tail on the lower part. Each ear's dish follows geom.py's dish_kind
for the set (straight, with corners below the fold line, or none: narrow ears, a fold too low): the row is saved once
per dish state with the other dish suppressed. Volumes must agree within 0.2 mm3 plus 1e-5 of the volume (the profile
arcs and the ear's offset curves are fit splines), and every body must be closed.
"""
import json
import os
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geom  # noqa: E402

CLI = r"C:\Program Files\SolidCraft\solidcraft-cli.exe"
NODE_REF = os.path.normpath(os.path.join(HERE, "..", "..", "web", "node", "bunny_ears_ref.mjs"))
SC = os.path.normpath(os.path.join(HERE, "..", "easter_bunny.sc"))
JAN = r"D:\CreativeProjects\Solidcraft_Models\Easter_bunny_v1.sc"
BODIES = ("Unterteil", "Deckel", "Ohr_rechts", "Ohr_links")
LEG_BODIES = tuple(f"{k.format(sn)}" for sn in ("rechts", "links")
                   for k in ("Bein_{}_1", "Bein_{}_2", "Pfote_{}", "Ballen_{}"))
TOL = 0.2
SETS = {
    "Ei-Hase": [
        {}, {"H": 100}, {"H": 220}, {"k": 0.40}, {"k": 0.65}, {"s": 0.35}, {"s": 0.45},
        {"H": 100, "k": 0.65, "s": 0.45}, {"H": 220, "k": 0.40, "s": 0.35}, {"t": 2.4},
        {"ear_len": 0.35, "ear_w": 0.30}, {"ear_len": 0.55, "ear_splay": 24.0},
        {"H": 100, "ear_len": 0.30, "ear_w": 0.30},             # narrow ears: no dish
        {"ear_lean": 15.0, "ear_turn": 0.0}, {"fold_ang": 60.0, "fold_at": 0.75}, {"fold_ang": 90.0, "fold_at": 0.40},
        {"ear_fit": 0.10, "lp": 12.0},
        {"base": 0.40}, {"base": 0.80}, {"H": 100, "k": 0.40, "base": 0.40},   # base: the foot cone / a flat ellipse
        {"tail_support": True}, {"H": 220, "k": 0.65, "base": 0.80, "tail_support": True},
    ],
    "Kugelkopf": [
        {}, {"H": 100}, {"H": 220}, {"kb": 0.45}, {"kb": 0.62}, {"sr": 0.30}, {"sr": 0.40}, {"kn": 0.35},
        {"kn": 0.60}, {"kh": 0.60}, {"kh": 0.85, "eh": 1.2}, {"eh": 0.8, "aon": 45.0}, {"aon": 30.0},
        {"kb": 0.65, "sr": 0.40, "kn": 0.35},                   # steep shoulder: the cavity keeps to the 45 deg line
        {"t": 2.4, "H": 120}, {"ear_splay": 24.0, "ear_turn": 20.0}, {"ear_dish": 0.0},
        {"base": 0.40}, {"base": 0.80}, {"tail_support": True, "base": 0.40},
        {"kb": 0.65}, {"sr": 0.28},                             # the tail was on the lid here before the base
    ],
    "Ei-Hase Beine": [
        {}, {"H": 100}, {"H": 220}, {"base": 0.40}, {"base": 0.80}, {"k": 0.40}, {"k": 0.65}, {"tail_support": True},
        {"H": 220, "k": 0.65, "base": 0.80, "tail_support": True},
        {"leg_c": 0.35}, {"H": 100, "leg_c": 0.40},             # the joints' play
        {"H": 100, "k": 0.40, "base": 0.40},                    # too narrow: the hip rod reaches the surface (geom: legs)
    ],
    "Kugelkopf Beine": [
        {}, {"H": 100}, {"H": 220}, {"base": 0.40}, {"base": 0.80}, {"kb": 0.45}, {"kb": 0.65},
        {"tail_support": True, "base": 0.40}, {"H": 100, "kb": 0.45, "base": 0.40},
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
    import legs
    import ref
    legs.resolution(256)
    if "--no-build" not in sys.argv:
        build()
    quick = "--quick" in sys.argv
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    match = [a.split("=", 1)[1] for a in sys.argv[1:] if a.startswith("--match=")]
    tmp = os.path.join(HERE, "_check")
    os.makedirs(tmp, exist_ok=True)
    # every set's derived numbers first: the ears' reference runs in the background meanwhile (node, 3 at a time)
    todo = []
    for row, sets in SETS.items():
        if only and row not in only:
            continue
        for i, p in enumerate(sets[:1] if quick else sets):
            if match and not any(m in json.dumps(p) for m in match):
                continue
            full = {**gen.ROWS[row], **p}
            g, params = gen.params_for(full)
            todo.append((row, f"{row}/{i}", p, full, g, params))
    ears = subprocess.Popen(["node", NODE_REF, json.dumps({key: full for _, key, _, full, g, _ in todo
                                                           if g["tail_part"] == "lower"})],
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, cwd=os.path.dirname(NODE_REF))
    # the row saved once per dish state (each ear: straight, corner or none), the states side by side
    states, jobs = {}, []
    for row, key, p, full, g, params in todo:
        st = (row, g["dish_kind"][1], g["dish_kind"][-1])
        if st in states:
            continue
        cmds = [{"command": "config.activate", "params": {"row": row}}]
        for s in gen.SIDES:
            for kind, feats in (("straight", gen.FEAT[f"dishS{s}"]), ("corner", gen.FEAT[f"dishF{s}"])):
                cmds.append({"command": "timeline.suppress", "params": {"features": feats,
                                                                        "suppressed": g["dish_kind"][s] != kind}})
        states[st] = os.path.join(tmp, f"state{len(states)}.sc")
        act = os.path.join(tmp, f"act{len(states)}.json")
        json.dump({"commands": cmds}, open(act, "w"))
        jobs.append((st, ["run", act, "--in", SC, "--save", states[st], "--quiet"]))
    t0 = time.time()
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda job: run(job[1]), jobs))
    print(f"{len(jobs)} dish states saved in {time.time() - t0:.0f} s:",
          ", ".join(f"{r} {a} / {b}" for (r, a, b), _ in jobs))
    # SolidCraft's rebuilds (about 5 min each, mostly the ears' dish fillets) run 4 at a time; the mesh references
    # meanwhile. All values go in one parameters.change: --params-file sets them one by one, and each change rebuilds
    # the timeline (44 min instead of 5 for a set that moves most of the derived numbers)
    def sc_eval(job):
        i, key, st, params = job
        pf, out = os.path.join(tmp, f"p{i}.json"), os.path.join(tmp, f"eval{i}.json")
        json.dump({"commands": [{"command": "parameters.change", "params": {"changes": params}}]}, open(pf, "w"),
                  indent=1)
        t0 = time.time()
        r = subprocess.run([CLI, "eval", pf, "--in", st, "--quiet", "--json-out", out], capture_output=True, text=True)
        if r.returncode:   # say so at once: the table comes when every set is done
            failed = [ln.split(":")[0].strip() for ln in r.stderr.splitlines() if ln.startswith("  ") and ":" in ln]
            print(f"  {key}: solidcraft FAIL {', '.join(failed) or r.stderr[-200:]}", flush=True)
        return r.returncode, r.stderr, out, time.time() - t0

    bad, results = 0, []
    with ThreadPoolExecutor(4) as pool:
        futs = {key: pool.submit(sc_eval, (i, key, states[(row, g["dish_kind"][1], g["dish_kind"][-1])], params))
                for i, (row, key, p, full, g, params) in enumerate(todo) if g["tail_part"] == "lower"}
        refs_all = {key: {k: m.volume() for k, m in ref.bodies(g, with_legs=True).items()}
                    for _, key, _, _, g, _ in todo if key in futs}
        for row, key, p, full, g, params in todo:
            _, probs = geom.checks(g)
            if key not in futs:
                results.append((row, p, None, None, "skipped: the tail moves onto the lid", 0))
                continue
            code, err, out, dt = futs[key].result()
            if code:
                results.append((row, p, key, None, f"FAIL solidcraft: {err[-600:]}", 0))
                continue
            got = {b["name"]: b for b in json.load(open(out))["bodies"]}
            extra = f"  (geom: {', '.join(probs)})" if probs else ""
            results.append((row, p, key, (got, refs_all[key]), extra, dt))
    out_ears, err = ears.communicate()
    if ears.returncode:
        raise SystemExit(f"bunny_ears_ref.mjs: {err[-2000:]}")
    ear_refs = json.loads(out_ears)
    last = None
    for row, p, key, res, extra, dt in results:
        if row != last:
            print(row)
            last = row
        if res is None:
            print(f"  {json.dumps(p):48s} {extra}")
            bad += extra.startswith("FAIL")
            continue
        got, refs = res
        er = ear_refs.get(key, {})
        if "error" in er:
            print(f"  {json.dumps(p):48s} FAIL port: {er['error']}")
            bad += 1
            continue
        refs.update({k: er[k] for k in ("Ohr_rechts", "Ohr_links")})
        row_txt, ok_all = [], True
        for name in BODIES + (LEG_BODIES if "Bein_rechts_1" in refs else ()):
            b = got.get(name)
            if b is None:
                row_txt.append(f"{name} missing")
                ok_all = False
                continue
            dv = b["volume_mm3"] - refs[name]
            ok = abs(dv) < TOL + 1e-5 * refs[name] and b["closed"]
            ok_all &= ok
            if name in LEG_BODIES and ok:      # the legs: only the worst one, unless one fails
                continue
            row_txt.append(f"{name[:6]} {b['volume_mm3']:9.1f} {dv:+7.3f}{'' if ok else ' FAIL'}")
        if "Bein_rechts_1" in refs:
            dl = max(abs(got[n]["volume_mm3"] - refs[n]) for n in LEG_BODIES if n in got)
            row_txt.append(f"legs max {dl:.3f}")
        extra_bodies = sorted(set(got) - set(BODIES) - set(LEG_BODIES))
        if extra_bodies:
            row_txt.append(f"extra bodies {extra_bodies} FAIL")
            ok_all = False
        bad += not ok_all
        print(f"  {json.dumps(p):48s} " + "  ".join(row_txt) + f"  {dt:.0f} s{extra}")
    shutil.rmtree(tmp, ignore_errors=True)
    print("all sets ok" if not bad else f"{bad} FAIL")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
