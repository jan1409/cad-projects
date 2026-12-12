"""Print and assembly checks of the SolidCraft master (Easter/solidcraft/easter_bunny.sc, built by check_sc.py).

For every case (a configuration row and parameter values) solidcraft-cli rebuilds the master and exports each body
twice: laid on its print face (body.print_face) and as assembled, plus an assembled STEP, into
Easter/export/bunny_h2/<case>/; the legs' bodies (rows "... Beine") only as assembled: they print where they are,
in front of the lower part (bunny_spec.md "Legs"). Then:

1. Meshes: every body closed (watertight), the laid ones on the bed (z 0), no part larger than the X1C's 256 mm build
   volume; the laid volume equals the assembled one (within 1e-5 of it: the tessellations differ).
2. Overhangs: check_fit.py's rule on the laid STLs: down-facing triangles off the bed leaning more than aov + 2 deg,
   grouped into patches; a patch wider than 0.6 mm (one line) fails. Except the apex of the lid's 45 deg ceiling cone:
   an exact 45 deg cone whose tip tessellates into 47-50 deg facets within 1 mm of the axis (0.75 mm wide at round
   H 220; the slicer leaves it alone, as on the fit test). And the ridge rule (site/shared/texture/overhang.js
   ridgeCheck): no convex edge between two down-facing faces that leads outward as a corner and leans more than
   aov + 2 deg (a folded ear's tip, bunny_spec.md "Fold"); a ridge that ends within the 0.2 mm first layer prints on
   the bed (the legs' tongues: their side chamfers start 0.2 behind the back chamfer's foot). The legs' bodies are
   checked together, on the bed z 0.
3. PrusaSlicer (XL, 0.20 mm STRUCTURAL) on one plate per case: automatic organic supports, none at all; grid supports
   only under the lower part's detent bumps (0.5 mm wide flat undersides, as the egg's and the fit test's): between
   the split and the bump, from the bump out to the outer wall, within 12 deg of it. The legs go on the plate where
   they are next to the lower part (none under them).
4. Assembly (the rows' defaults): each ear seated in its pocket without overlap, pulled out along its tongue it meets
   the lid with its two barbs only; the keyed bayonet: the lid locked on the lower part without overlap, lowered from
   above in its entry position it drops onto the collar, turned by 110 / 125 / 235 / 250 deg a pin meets the collar.
   With legs: no body overlaps another as printed (but a paw's pads, which stand on its sole).

  .venv/Scripts/python.exe check_print.py [--no-slice] [--no-export] [case ...]
"""
import json
import math
import os
import re
import subprocess
import sys

import manifold3d as mf
import numpy as np
import trimesh

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "tools"))
import geom  # noqa: E402
import gen  # noqa: E402
from check_fit import LEDGE, PRUSA, PRUSA_ARGS, overhang_patches, support_moves, barb_overlap  # noqa: E402
from threemf import write_3mf  # noqa: E402

CLI = r"C:\Program Files\SolidCraft\solidcraft-cli.exe"
SC = os.path.normpath(os.path.join(HERE, "..", "easter_bunny.sc"))
OUT = os.path.join(ROOT, "Easter", "export", "bunny_h2")
BODIES = ("Unterteil", "Deckel", "Ohr_rechts", "Ohr_links")
LEG_BODIES = tuple(k.format(sn) for sn in ("rechts", "links") for k in ("Bein_{}_1", "Bein_{}_2", "Pfote_{}", "Ballen_{}"))
BED = 256.0
LAYER1 = 0.2                                     # the first layer: a ridge ending in it prints on the bed
CASES = {
    "egg": ("Ei-Hase", {}),
    "egg_H100": ("Ei-Hase", {"H": 100}),
    "egg_H220": ("Ei-Hase", {"H": 220}),
    "egg_fold60": ("Ei-Hase", {"fold_ang": 60.0, "fold_at": 0.40}),
    "egg_fold90_75": ("Ei-Hase", {"fold_ang": 90.0, "fold_at": 0.75}),
    "round": ("Kugelkopf", {}),
    "round_H100": ("Kugelkopf", {"H": 100}),
    "round_H220": ("Kugelkopf", {"H": 220}),
    "round_steep": ("Kugelkopf", {"kb": 0.65, "sr": 0.40, "kn": 0.35}),
    "egg_base40": ("Ei-Hase", {"base": 0.40}),
    "round_base80": ("Kugelkopf", {"base": 0.80}),
    "egg_tailsup": ("Ei-Hase", {"tail_support": True}),
    "egg_legs": ("Ei-Hase Beine", {}),
    "egg_legs_H100": ("Ei-Hase Beine", {"H": 100}),
    "egg_legs_H220": ("Ei-Hase Beine", {"H": 220}),
    "round_legs": ("Kugelkopf Beine", {}),
    "round_legs_base40": ("Kugelkopf Beine", {"base": 0.40, "tail_support": True}),
}
ASSEMBLY = ("egg", "round", "egg_fold60", "egg_fold90_75", "egg_legs", "round_legs")
fails = []


def check(ok, msg):
    print(("  ok   " if ok else "  FAIL ") + msg)
    if not ok:
        fails.append(msg)


def cli(args):
    r = subprocess.run([CLI] + args, capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(f"solidcraft-cli {args[0]}: {r.stderr[-3000:]}")
    return r.stdout


def export(case, row, p):
    """Rebuild the master with the case's values and export it: laid and assembled STLs, assembled STEP."""
    d = os.path.join(OUT, case)
    os.makedirs(os.path.join(d, "assembled"), exist_ok=True)
    g, params = gen.params_for({**gen.ROWS[row], **p})
    # each ear's dish as geom.py's dish_kind has it (straight, corner or none), switched before the values change
    cmds = [{"command": "config.activate", "params": {"row": row}}]
    for s in gen.SIDES:
        for kind, feats in (("straight", gen.FEAT[f"dishS{s}"]), ("corner", gen.FEAT[f"dishF{s}"])):
            cmds.append({"command": "timeline.suppress",
                         "params": {"features": feats, "suppressed": g["dish_kind"][s] != kind}})
    cmds.append({"command": "parameters.change", "params": {"changes": params}})
    for b in BODIES + leg_bodies(g):
        if b in BODIES:
            cmds.append({"command": "file.export_stl", "params": {"path": os.path.join(d, f"{b}.stl"), "bodies": [b],
                                                                  "quality": "fine", "lay_on_print_faces": True}})
        cmds.append({"command": "file.export_stl", "params": {"path": os.path.join(d, "assembled", f"{b}.stl"),
                                                              "bodies": [b], "quality": "fine"}})
    cmds.append({"command": "file.export", "params": {"path": os.path.join(d, "assembled", f"bunny_{case}.step")}})
    sp, res = os.path.join(d, "_export.json"), os.path.join(d, "_export_result.json")
    json.dump({"commands": cmds}, open(sp, "w"), indent=1)
    cli(["run", sp, "--in", SC, "--quiet", "--results", "--json-out", res])
    out = json.load(open(res))
    items = out if isinstance(out, list) else out.get("results", [])
    warn = [w for x in items if isinstance(x, dict) for w in (x.get("result") or x).get("warnings", []) or []
            if "print face" in w or "as it lies" in w]           # (the mesher's triangle-shape notes are left out)
    os.remove(sp)
    return g, warn


def leg_bodies(g):
    return LEG_BODIES if g["legs"] else ()


def load(case, name, assembled=False):
    return trimesh.load_mesh(os.path.join(OUT, case, "assembled" if assembled else "", f"{name}.stl"))


def to_mf(t):
    return mf.Manifold(mf.Mesh(np.asarray(t.vertices, np.float32), np.asarray(t.faces, np.uint32)))


def vol(m):
    return m.volume() if hasattr(m, "volume") and callable(m.volume) else float(m)


def meshes(case, g):
    print(" 1. meshes")
    for b in BODIES:
        m, a = load(case, b), load(case, b, True)
        ok = m.is_watertight and a.is_watertight and abs(m.bounds[0][2]) < 1e-3 and             abs(m.volume - a.volume) < 0.05 + 1e-5 * a.volume
        big = max(m.extents)
        check(ok and big < BED, f"{b:10s} laid {np.round(m.extents, 1)} mm, {m.volume:9.1f} mm3 (assembled "
                                f"{a.volume:9.1f}), watertight {m.is_watertight}/{a.is_watertight}, bed z "
                                f"{m.bounds[0][2]:+.4f}")
    for b in leg_bodies(g):
        a = load(case, b, True)
        on_bed = abs(a.bounds[0][2]) < 1e-3 or (b.startswith("Ballen") and a.bounds[0][2] > -1e-3)
        check(a.is_watertight and on_bed, f"{b:14s} {np.round(a.extents, 1)} mm, {a.volume:8.1f} mm3, watertight "
                                          f"{a.is_watertight}, lowest z {a.bounds[0][2]:+.4f}")


def ridges(m, limit, bed=None):
    """Port of site/shared/texture/overhang.js ridgeCheck: convex edges (fold >= 20 deg, >= 0.05 mm) between two
    down-facing faces, off the bed, that lead outward as a corner (the edge's run per layer lies in the cone of the two
    faces' horizontal normals) and lean more than `limit` deg off vertical: (count, worst deg, length mm). Edges that
    end within the first layer (LAYER1 above the bed: the lowest point, or `bed`) print on the bed."""
    n = m.face_normals
    fa, ea = m.face_adjacency, m.face_adjacency_edges
    nf, ng = n[fa[:, 0]], n[fa[:, 1]]
    ok = (nf[:, 2] < -1e-3) & (ng[:, 2] < -1e-3) & ((nf * ng).sum(1) <= math.cos(math.radians(20)))
    ok &= m.face_adjacency_convex
    pu, pv = m.vertices[ea[:, 0]], m.vertices[ea[:, 1]]
    e = pv - pu
    el = np.linalg.norm(e, axis=1)
    z_bed = m.bounds[0][2] if bed is None else bed
    ok &= (el >= 0.05) & (np.maximum(pu[:, 2], pv[:, 2]) > z_bed + LAYER1 + 1e-6)
    e = np.where(e[:, 2:3] < 0, -e, e)
    ok &= e[:, 2] > 1e-9 * el
    ez = np.where(ok, e[:, 2], 1.0)
    mx, my = e[:, 0] / ez, e[:, 1] / ez
    run = np.hypot(mx, my)
    ok &= run > math.tan(math.radians(limit))
    det = nf[:, 0] * ng[:, 1] - nf[:, 1] * ng[:, 0]
    ok &= np.abs(det) >= 1e-12
    det = np.where(np.abs(det) < 1e-12, 1.0, det)
    a = (mx * ng[:, 1] - my * ng[:, 0]) / det
    b = (nf[:, 0] * my - nf[:, 1] * mx) / det
    ok &= (a >= 0) & (b >= 0)
    if not ok.any():
        return 0, 0.0, 0.0
    return int(ok.sum()), math.degrees(math.atan(run[ok].max())), float(el[ok].sum())


def overhangs(case, g):
    lim = g["aov"] + 2.0
    print(f" 2. overhangs (laid STLs, beyond {lim:g} deg)")
    apex = g["z_ap"] - g["zs"]                     # the lid's ceiling cone tip, laid on its rim
    for b in BODIES:
        m = load(case, b)
        wide, npatch, worst = overhang_patches(m, lim)
        tip = [w for w in wide if b == "Deckel" and apex - 1.5 <= w[1] <= apex]
        wide = [w for w in wide if w not in tip]
        nr, rworst, rlen = ridges(m, lim)
        check(not wide and not nr,
              f"{b:10s} steepest {worst:5.1f} deg; {npatch} patch(es), {len(wide)} wider than {LEDGE} mm"
              f"{' ' + str([(round(float(w), 2), round(float(z), 1)) for w, z in wide[:6]]) if wide else ''}"
              f"{f' (+ the ceiling cone tip, {tip[0][0]:.2f} mm)' if tip else ''}; "
              f"ridges beyond {lim:g} deg: {nr}{f' (worst {rworst:.1f}, {rlen:.1f} mm)' if nr else ''}")
    if leg_bodies(g):                    # the legs as they print, all on the bed z 0
        m = trimesh.util.concatenate([load(case, b, True) for b in leg_bodies(g)])
        wide, npatch, worst = overhang_patches(m, lim)
        nr, rworst, rlen = ridges(m, lim, bed=0.0)
        check(not wide and not nr,
              f"{'legs':10s} steepest {worst:5.1f} deg; {npatch} patch(es), {len(wide)} wider than {LEDGE} mm"
              f"{' ' + str([(round(float(w), 2), round(float(z), 1)) for w, z in wide[:6]]) if wide else ''}; "
              f"ridges beyond {lim:g} deg: {nr}{f' (worst {rworst:.1f}, {rlen:.1f} mm)' if nr else ''}")


def plate(case, g, slice_it=True):
    print(" 3. PrusaSlicer")
    objs, x, axis = [], 10.0, None
    for b in BODIES:
        m = load(case, b)
        if b == "Unterteil":            # the laid lower part only moves (its print face is its foot): find its axis
            a = load(case, b, True)
            shift = m.bounds[0] - a.bounds[0]
        lo, hi = m.bounds
        m.apply_translation([x - lo[0], 180 - (lo[1] + hi[1]) / 2, -lo[2]])
        if b == "Unterteil":
            axis = np.array([x - lo[0] + shift[0], 180 - (lo[1] + hi[1]) / 2 + shift[1]])
            move = shift + np.array([x - lo[0], 180 - (lo[1] + hi[1]) / 2, -lo[2]])
            for lb in leg_bodies(g):     # the legs where they print, next to the lower part; each paw one object
                if lb.startswith("Ballen"):  # with its pads (they hang in the air on their own)
                    continue
                leg = load(case, lb, True)
                if lb.startswith("Pfote"):
                    u = (to_mf(leg) + to_mf(load(case, lb.replace("Pfote", "Ballen"), True))).to_mesh()
                    leg = trimesh.Trimesh(np.asarray(u.vert_properties)[:, :3], np.asarray(u.tri_verts), process=False)
                leg.apply_translation(move)
                objs.append((lb, leg.vertices, leg.faces))
        x += m.extents[0] + 8.0
        objs.append((b, m.vertices, m.faces))
    if x > 350:
        print(f"  (plate {x:.0f} mm long: sliced as it is, PrusaSlicer reports parts outside the bed)")
    path = os.path.join(OUT, case, f"bunny_{case}_plate.3mf")
    write_3mf(path, objs, title=f"Easter bunny {case}")
    if not slice_it:
        return
    gc = os.path.join(OUT, case, "_plate.gcode")
    legs_ = [o for o in objs if o[0].startswith(("Bein", "Pfote"))]
    for style in ("default", "grid"):
        extra = [] if style == "default" else ["--support-material-style", "grid"]
        # grid: the legs on a plate of their own. Where a detent bump's spill (below) meets the bed beside a hip, its
        # first-layer pad (raft_first_layer_expansion) can reach under the thigh link's first layer, and PrusaSlicer
        # 2.9.6 crashes on the "gcode path conflicts" between the two objects (egg_legs_H100, 2026-12-11)
        plates = [path]
        if style == "grid" and legs_:
            plates = []
            for tag, part in (("body", [o for o in objs if not o[0].startswith(("Bein", "Pfote"))]), ("legs", legs_)):
                plates.append(os.path.join(OUT, case, f"_grid_{tag}.3mf"))
                write_3mf(plates[-1], part, title=f"Easter bunny {case} {tag}")
        txt = ""
        for p in plates:
            r = subprocess.run([PRUSA, *PRUSA_ARGS, "--support-material", "--support-material-auto",
                                "--no-binary-gcode", *extra, "--dont-arrange", "--export-gcode", "-o", gc, p],
                               capture_output=True, text=True)
            if p != path:
                os.remove(p)
            if r.returncode:
                msg = " | ".join(((r.stdout or "") + (r.stderr or "")).strip().splitlines()[-3:])
                check(False, f"PrusaSlicer ({style}, exit {r.returncode & 0xFFFFFFFF:#x}): {msg[-800:]}")
                return
            txt += open(gc, encoding="utf-8", errors="replace").read()
            os.remove(gc)
        if style == "default":
            sup = txt.count(";TYPE:Support material")
            tm = re.search(r"; estimated printing time \(normal mode\) = (.*)", txt)
            gr = re.search(r"; total filament used \[g\] = ([\d.]+)", txt)
            check(sup == 0, f"organic supports: {sup} support sections; {tm.group(1) if tm else '?'}, "
                            f"{gr.group(1) if gr else '?'} g PLA")
            continue
        bad, det, low = [], [], []
        dets = [math.radians(al) + g["phid"] for al in g["pins"]]
        for z, px, py in support_moves(txt):
            d = math.hypot(px - axis[0], py - axis[1])
            ang = math.atan2(py - axis[1], px - axis[0])
            off = min(abs(math.remainder(ang - a, 2 * math.pi)) for a in dets)
            # under a detent bump: its height band, from the bump out to the outer wall, within 12 deg of it (the
            # grid's footprint round the bump's support reaches the pin's angle on small bunnies: phid 9.9 deg at H 100)
            near = g["rdc"] - g["rd"] - 1 <= d <= g["b"] + 1 and off <= math.radians(12)
            if near and g["zs"] - 0.01 <= z <= g["zlb"] + 0.01:
                det.append((px, py))
            elif z < g["zs"]:
                low.append((z, px, py))
            else:
                bad.append((round(z, 2), round(px, 1), round(py, 1)))
        # where the grid falls on the plate, its footprint round a bump's support can reach a few hundredths past the
        # rim's edge (b); that strip runs down along the lower ellipse to a foot or the bed (egg_H100: 380 moves, none
        # when the part is turned by 2 or 5 deg). Such moves lie in plan under the bump's support: within 1.5 mm of
        # one of its moves (the grid's lines repeat from layer to layer), and 3 mm more in the first layer, where the
        # column meets the bed (the profile's raft_first_layer_expansion; egg_legs_H100: beside the left hip, none
        # when the plate is turned by 10 deg)
        spill = 0
        if low:
            D = np.array(det) if det else np.zeros((0, 2))
            for z, px, py in low:
                if len(D) and np.min(np.hypot(D[:, 0] - px, D[:, 1] - py)) <= 1.5 + (3.0 if z <= LAYER1 + 0.01 else 0):
                    spill += 1
                else:
                    bad.append((round(z, 2), round(px, 1), round(py, 1)))
        check(not bad, f"grid supports: {len(det) + spill} moves under the detent bumps (allowed"
                       f"{f'; {spill} of them run down past the rim to the foot' if spill else ''}), "
                       f"{len(bad)} elsewhere{' ' + str(bad[:6]) if bad else ''}")


def rotz(m, deg):
    return m.rotate([0, 0, deg])


def assembly(case, g):
    print(" 4. assembly")
    lid = to_mf(load(case, "Deckel", True))
    low = to_mf(load(case, "Unterteil", True))
    for s in (1, -1):
        name = f"Ohr_{gen.SN[s]}"
        ear = to_mf(load(case, name, True))
        seated = vol(ear ^ lid)
        _, (da, dv), _ = g["pocket"][s]
        o, ea, ev, ew = geom.ear_frame(g, s)
        D = np.asarray(ea) * da + np.asarray(ev) * dv
        worst, at, u = 0.0, 0.0, 0.0
        while u <= g["uend"] + 1.0:
            v = vol(ear.translate(list(-u * D)) ^ lid)
            if v > worst:
                worst, at = v, u
            u += 0.1
        want = 2 * barb_overlap(g["ear_fit"]) * g["tk"]
        check(seated < 0.5 and abs(worst - want) < 0.15 * want + 0.3,
              f"{name:10s} seated overlap {seated:.3f} mm3; pulled out: largest overlap {worst:.2f} mm3 at {at:.1f} mm "
              f"(two barbs: {want:.2f})")
    both = vol(to_mf(load(case, "Ohr_rechts", True)) ^ to_mf(load(case, "Ohr_links", True)))
    check(both < 0.01, f"ears apart: overlap {both:.3f} mm3")
    locked = vol(lid ^ low)
    check(locked < 0.5, f"bayonet locked: lid / lower part overlap {locked:.3f} mm3")
    if leg_bodies(g):
        parts = {"Unterteil": low, "Deckel": lid, **{b: to_mf(load(case, b, True)) for b in leg_bodies(g)}}
        names, worst, pair = list(parts), 1e-6, ""
        for i, p in enumerate(names):
            for q in names[i + 1:]:
                if {p.split("_")[0], q.split("_")[0]} == {"Pfote", "Ballen"} and p.split("_")[1] == q.split("_")[1]:
                    continue             # the pads stand on their paw's sole
                v = vol(parts[p] ^ parts[q])
                if v > worst:
                    worst, pair = v, f" ({p} / {q})"
        check(worst < 0.01, f"legs as printed: largest overlap {worst if pair else 0:.4f} mm3{pair}")

    def drop(turn):
        m = rotz(lid, turn)
        worst, at, dz = 0.0, 0.0, 0.0
        while dz <= g["hc"] + 1.0:
            v = vol(m.translate([0, 0, dz]) ^ low)
            if v > worst:
                worst, at = v, dz
            dz += 0.25
        return worst, at
    lock = g["lock"]
    for extra in (0, 110, 125, 235, 250):
        v, at = drop(lock + extra)
        if extra == 0:
            check(v < 0.5, f"bayonet entry position: largest overlap on the way down {v:.3f} mm3")
        else:
            check(v > 5.0, f"bayonet +{extra}: overlap {v:.1f} mm3, {at:.2f} mm above the seat (cannot drop)")


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    cases = args or list(CASES)
    for case in cases:
        row, p = CASES[case]
        print(f"{case}: {row} {json.dumps(p)}")
        if "--no-export" in sys.argv:
            g = geom.derive({**gen.ROWS[row], **p})
        else:
            g, warn = export(case, row, p)
            check(not warn, f"export warnings: {warn}" if warn else "export: every body laid on its print face")
        meshes(case, g)
        overhangs(case, g)
        plate(case, g, "--no-slice" not in sys.argv)
        if case in ASSEMBLY:
            assembly(case, g)
    print("all ok" if not fails else f"{len(fails)} FAIL")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
