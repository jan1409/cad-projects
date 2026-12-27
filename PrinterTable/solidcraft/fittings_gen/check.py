"""Checks of the printed fittings (hinge, handle, door magnet, fit test) and their print files.

For ta 4, 5 and 6 mm solidcraft-cli rebuilds the master and writes the parts as STL, laid for printing, into ../../web/print/
(only the hinge's post part depends on ta). Then:
1. meshes: closed, on the bed, hinge parts measured against their spec;
2. overhangs: no down-facing triangle off the bed leans more than 47 deg (45 + the mesh's 2; wider than one line), no convex edge neither;
3. the hinge's motion (plane): door, door part and tape turn 0..180 deg about the pin without touching the post part, the
   post or the neighbouring pane;
4. PrusaSlicer (Prusa XL, 0.2 mm STRUCTURAL, PETG): no supports, print time and grams per part.

  ../../../.venv/Scripts/python.exe check.py [--in FILE.sc] [--no-slice]
"""
import json
import math
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
import trimesh
from shapely import affinity
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

sys.stdout.reconfigure(encoding="utf-8")
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
CLI = r"C:\Program Files\SolidCraft\solidcraft-cli.exe"
PRUSA = r"C:\Program Files\Prusa3D\PrusaSlicer\prusa-slicer-console.exe"
PRUSA_ARGS = ["--datadir", os.path.join(os.environ.get("APPDATA", ""), "PrusaSlicer"), "--printer-profile",
              "Original Prusa XL - 5T Input Shaper 0.4 nozzle", "--print-profile", "0.20mm STRUCTURAL @XLIS 0.4",
              "--material-profile", "Generic PETG @XL"]
SC = sys.argv[sys.argv.index("--in") + 1] if "--in" in sys.argv else os.path.join(HERE, "..", "..", "export", "table_fittings.sc")
OUT = os.path.join(HERE, "..", "..", "web", "print")
PARTS = {"Scharnier_Tuer": "hinge_door", "Tuermagnet": "door_magnet", "Griff": "handle", "Passprobe": "fit_test", "Nutensteinleiste": "slot_nut_strip",
         "Plattenwinkel": "plate_bracket"}
DIRS = [OUT] + ([os.path.join(HERE, "..", "..", "export", "jigs")] if "--jigs" in sys.argv else [])
fails = 0


def check(ok, msg):
    global fails
    fails += not ok
    print("ok  " if ok else "FAIL", msg)


def build():
    os.makedirs(OUT, exist_ok=True)
    steps = []
    for ta in (4, 6, 5):
        steps.append({"command": "parameters.change", "params": {"changes": {"ta": f"{ta} mm"}}})
        bodies = {"Scharnier_Pfosten": f"hinge_post_{ta}mm", **(PARTS if ta == 5 else {})}
        for b, f in bodies.items():
            steps.append({"command": "file.export_stl", "params": {"path": os.path.join(OUT, f + ".stl").replace("\\", "/"), "bodies": [b],
                                                                  "chord": 0.02, "lay_on_print_faces": True}})
    with tempfile.TemporaryDirectory() as d:
        s = os.path.join(d, "s.json")
        json.dump({"commands": steps}, open(s, "w", encoding="utf8"))
        r = subprocess.run([CLI, "run", s, "--in", SC, "--quiet"], capture_output=True, text=True, encoding="utf8")
        if r.returncode:
            sys.exit("SolidCraft: " + r.stderr[-800:])


def overhangs(m, lim=47.0):
    """(worst lean, patches of steep down-facing triangles wider than 0.6 mm, steep convex edges longer than 0.6 mm)"""
    n, z = m.face_normals, m.triangles[:, :, 2]
    off = z.max(axis=1) > 0.2                                                # above the first layer
    lean = np.degrees(np.arcsin(np.clip(-n[:, 2], -1, 1)))
    bad = off & (lean > lim)
    wide = 0
    if bad.any():
        sub = m.submesh([np.where(bad)[0]], append=True)
        for p in sub.split(only_watertight=False):
            wide += min(np.ptp(p.vertices[:, 0]) + np.ptp(p.vertices[:, 1]), 99) > 0.6
    edges = 0                                                                # a convex edge between two faces that look down, above the bed chamfer (0.4)
    for (a, b), (p, q), convex, angle in zip(m.face_adjacency, m.face_adjacency_edges, m.face_adjacency_convex, m.face_adjacency_angles):
        if not convex or angle < math.radians(8) or n[a][2] > -0.05 or n[b][2] > -0.05:
            continue
        d = m.vertices[q] - m.vertices[p]
        if max(m.vertices[q][2], m.vertices[p][2]) < 0.45 or np.linalg.norm(d) < 0.6:
            continue
        slope = math.degrees(math.atan2(math.hypot(d[0], d[1]), abs(d[2]) + 1e-12))   # from vertical
        edges += slope > lim and min(lean[a], lean[b]) > 5 and max(lean[a], lean[b]) > lim - 2
    return float(lean[off].max()), wide, edges


def stls():
    """the print files, and with --jigs the generator's drill templates (written by ../../web/node/jig_check.mjs)"""
    return [os.path.join(d, f) for d in DIRS for f in sorted(os.listdir(d)) if f.endswith(".stl")]


def meshes():
    for path in stls():
        f = os.path.basename(path)
        m = trimesh.load_mesh(path)
        m.apply_translation([0, 0, -m.bounds[0][2]])
        worst, wide, edges = overhangs(m)
        size = m.extents
        check(m.is_watertight and m.body_count == 1 and wide == 0 and edges == 0,
              f"{f:30} {size[0]:6.1f} x {size[1]:5.1f} x {size[2]:4.1f}  {m.volume / 1000:5.1f} cm³  lean {worst:4.1f}°, "
              f"{wide} steep faces, {edges} steep edges, {len(m.faces)} triangles")


def bracket():
    """the plate bracket as it lies: 32 + 2.5 (tongue) x 29.8 x 24; the M6 hole along x at d 20, the wood screw's along y at u 24,
    both in the middle of its width; the tongue nb wide round d 20"""
    m = trimesh.load_mesh(os.path.join(OUT, "plate_bracket.stl"))
    m.apply_translation(-m.bounds[0])                                        # u from -2.5 (the tongue), d from 0.2 down
    u0, top = 2.5, m.bounds[1][1]                                            # x of the beam face; y of the bracket's top (d = pg)
    ok = np.allclose(m.extents, [34.5, 29.8, 24], atol=0.02)
    hit = lambda o, d: len(m.ray.intersects_location([o], [d])[0])          # noqa: E731
    m6 = hit([-5, top - (20 - 0.2), 12], [1, 0, 0]) == 0                     # a ray along the M6 hole's axis meets nothing
    wood = hit([u0 + 24, top + 5, 12], [0, -1, 0]) == 0
    tongue = [hit([1, top - (20 - 0.2) + dy, 4], [0, 0, 1]) > 0 for dy in (-3.8, 3.8)] + [hit([1, top - (20 - 0.2) + dy, 4], [0, 0, 1]) == 0 for dy in (-4.0, 4.0)]
    check(ok and m6 and wood and all(tongue), f"plate bracket: {' x '.join(f'{v:.2f}' for v in m.extents)}, M6 hole {'clear' if m6 else 'blocked'}, "
          f"wood screw hole {'clear' if wood else 'blocked'}, tongue 7.8 at d 20 {'ok' if all(tongue) else tongue}")


def motion():
    for ta in (4, 5, 6):
        ep, ua = 4 + ta, 31.5
        ea = ep + 7.5
        eye = Point(ua, ea).buffer(6.5, 64)
        post_part = unary_union([Polygon([(3, 0), (25, 0), (25, 5), (28, 8), (28, ea), (25.5, ea), (25.5, 12.5), (3, 12.5)]), eye])
        door_part = unary_union([Polygon([(31, ep), (76, ep), (76, ep + 6), (ua, ep + 6)]), eye])
        pane, post = box(31, 4, 800, ep), box(0, -40, 40, 0)
        screws = unary_union([box(u - 5, ep - ta - 6.5, u + 5, ep) for u in (46, 66)])         # their nuts inside the pane
        nuts_hit = []
        gap, gap_post = 99.0, 99.0
        for deg in np.arange(0, 180.1, 0.5):
            turn = lambda g: affinity.rotate(g, deg, origin=(ua, ea))        # noqa: E731
            p = turn(pane)
            gap = min(gap, p.distance(post_part))                            # the pane passes the post part's height
            gap_post = min(gap_post, p.distance(post), turn(door_part).distance(post))
            if turn(screws).intersects(post):
                nuts_hit.append(deg)
        lo = [turn_ for turn_ in np.arange(0, 180.1, 0.5) if affinity.rotate(pane, turn_, origin=(ua, ea)).bounds[0] < 0]
        check(gap > 0.8 and gap_post > 3.5 and not nuts_hit, f"ta {ta}: 0..180°, pane to post part {gap:.2f}, to the post {gap_post:.2f} mm, "
              f"nuts {'free' if not nuts_hit else nuts_hit[:3]}")
        at90 = affinity.rotate(pane, 90, origin=(ua, ea)).bounds
        print(f"       open 90°: the pane stands {at90[0]:.1f}..{at90[2]:.1f} mm from the table's side (the post ends at 40); past the side from {lo[0] if lo else '-'}°")


def fit_sheet():
    """the first test print: the fit test, one hinge for 5 mm panes and one plate bracket, beside each other, as a 3MF"""
    sys.path.insert(0, os.path.join(ROOT, "tools"))
    from threemf import write_3mf
    objects, x = [], 0.0
    for f in ("fit_test", "hinge_post_5mm", "hinge_door", "plate_bracket"):
        m = trimesh.load_mesh(os.path.join(OUT, f + ".stl"))
        m.apply_translation([x - m.bounds[0][0], -m.bounds[0][1], -m.bounds[0][2]])
        x = m.bounds[1][0] + 10
        objects.append((f, m.vertices, m.faces))
    path = os.path.join(HERE, "..", "..", "export", "table_fit_test.3mf")
    write_3mf(path, objects, "Printer table: fit test, one hinge, one plate bracket")
    print("       fit test:", os.path.normpath(path))


def slice_all():
    for path in stls():
        f = os.path.basename(path)
        with tempfile.TemporaryDirectory() as d:
            row = []
            for style in ([], ["--support-material-style", "grid"]):
                gc = os.path.join(d, "o.gcode")
                r = subprocess.run([PRUSA, *PRUSA_ARGS, "--support-material", "--support-material-auto", "--no-binary-gcode", *style, "--center", "180,180",
                                    "--export-gcode", "-o", gc, path], capture_output=True, text=True, encoding="utf8", errors="replace")
                if r.returncode:
                    return check(False, f"PrusaSlicer, {f}: {r.stderr[-400:]}")
                txt = open(gc, encoding="utf8", errors="replace").read()
                row.append(txt.count(";TYPE:Support material"))
            t = re.search(r"estimated printing time \(normal mode\) = (.*)", txt)
            g = re.search(r"total filament used \[g\] = ([\d.]+)", txt) or re.search(r"filament used \[g\] = ([\d.]+)", txt)
            check(sum(row) == 0, f"{f:30} supports {row[0]} organic / {row[1]} grid, {t.group(1) if t else '?'}, {g.group(1) if g else '?'} g")


build()
meshes()
bracket()
motion()
fit_sheet()
if "--no-slice" not in sys.argv:
    slice_all()
print("failed:" if fails else "all ok", fails or "")
sys.exit(1 if fails else 0)
