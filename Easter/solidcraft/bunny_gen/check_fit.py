"""Checks of the H1 fit test that gen_fit.py built (Easter/export/fit_test_bunny/).

1. Port: an independent mesh model of every part, built with manifold3d straight from geom.py's sections, pockets,
   tongues and stubs, against SolidCraft's volumes and its assembled STLs (both boolean differences).
2. Assembly: each seated stub against the lid (no overlap but the touching catch face and root face); a stub pulled
   out step by step meets the lid with its barbs only. The keyed bayonet: lowered from above, the lid drops onto the
   ring in its entry position only; turned by 110 / 125 / 235 / 250 deg a pin meets the collar top on the way down.
   (At the seated height alone a turned pin can lie in a neighbour's horizontal leg: the way down counts.)
3. Print: the egg's rule (Easter/web/node/egg_build.mjs `overhangs`): down-facing triangles of the laid STLs that lean
   more than 45 + 2 deg (the tessellation tilts exact 45 deg cones a little) are grouped into patches sharing a vertex,
   and a patch counts when it is wider than LEDGE 0.6 mm (one line) across its long axis. So the specks at the cone
   apexes and the detent bumps' 0.5 mm wide flat undersides pass, as on the egg. Then the plate 3MF and PrusaSlicer
   (XL) with automatic supports: no support anywhere.
4. Sheet: sections in each tongue's mid plane (lid, seated 0.15 stub, geom.py's pocket), fit_test_sections.png.

  .venv/Scripts/python.exe check_fit.py [--no-slice]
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
import gen_fit as F  # noqa: E402
from threemf import write_3mf  # noqa: E402

SEG = 720
PRUSA = os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), "Prusa3D", "PrusaSlicer",
                     "prusa-slicer-console.exe")
PRUSA_ARGS = ["--datadir", os.path.join(os.environ.get("APPDATA", ""), "PrusaSlicer"),
              "--printer-profile", "Original Prusa XL - 5T Input Shaper 0.4 nozzle",
              "--print-profile", "0.20mm STRUCTURAL @XLIS 0.4", "--material-profile", "Generic PLA @XLIS"]
g = F.g
G = F.G
fails = []


def check(ok, msg):
    print(("  ok   " if ok else "  FAIL ") + msg)
    if not ok:
        fails.append(msg)


# ------------------------------------------------------------------------------------------------- mesh helpers
def cs(*polys):
    return mf.CrossSection([np.asarray(p, dtype=float) for p in polys], mf.FillRule.EvenOdd)


def shp(poly):
    """shapely polygon -> its rings (no repeated last point)."""
    return [list(poly.exterior.coords)[:-1]] + [list(r.coords)[:-1] for r in poly.interiors]


def rev(poly, deg=360.0):
    return mf.Manifold.revolve(cs(*shp(poly)), SEG, deg)


def frame_extrude(pts, X, Y, Z, origin, thick):
    """Extrude the 2D outline pts (in the frame's x, y) along Z by thick, from the plane at origin."""
    X, Y, Z = (np.asarray(v, float) for v in (X, Y, Z))
    if np.dot(np.cross(X, Y), Z) < 0:                      # left-handed frame: mirror x
        X, pts = -X, [(-x, y) for x, y in pts]
    m = mf.Manifold.extrude(cs(pts), thick)
    M = np.column_stack([X, Y, Z, np.asarray(origin, float)])
    return m.transform(M)


def vol(m):
    return m.volume()


def to_tri(m):
    me = m.to_mesh()
    return trimesh.Trimesh(np.asarray(me.vert_properties)[:, :3], np.asarray(me.tri_verts), process=False)


def from_tri(t):
    return mf.Manifold(mf.Mesh(np.asarray(t.vertices, dtype=np.float32), np.asarray(t.faces, dtype=np.uint32)))


def load(name, assembled=True):
    p = os.path.join(F.OUT, "assembled" if assembled else "", F.FILES[name])
    return trimesh.load_mesh(p)


def rotz(m, deg):
    return m.rotate([0, 0, deg])


# ------------------------------------------------------------------------------------------------- reference model
def ref_lid():
    S = geom.sections(g)
    outer = rev(S["outer_upper"])
    cav = rev(S["lid_inner"])
    for s in (1, -1):
        bo = G[s]["boss"][s]
        ux, uy = bo["dir"]
        across = np.array([-uy, ux, 0.0])
        cav = cav - frame_extrude(geom.boss_outline(bo), [ux, uy, 0], [0, 0, 1], across,
                                  (bo["lat"] - bo["half"]) * across, 2 * bo["half"])
    lid = outer - cav
    zs, zp, hpz, hp, pr, rb = g["zs"], g["zp"], g["hpz"], g["hp"], g["pr"], g["rb"]
    from shapely.geometry import Polygon
    pin2d = Polygon([(rb + pr, zs + zp - hpz / 2 - hp - pr), (rb - hp, zs + zp - hpz / 2), (rb - hp, zs + zp + hpz / 2),
                     (rb + pr, zs + zp + hpz / 2 + hp + pr)])
    dpd = math.degrees(g["dp"])
    pin0 = rev(pin2d, 2 * dpd)
    bb = to_tri(pin0).centroid
    start = math.degrees(math.atan2(bb[1], bb[0])) - dpd       # where the revolve starts (sense found from the centroid)
    for al in g["pins"]:
        lid = lid + rotz(pin0, al - dpd - start)
    for s in (1, -1):
        gs = G[s]
        o, ea, ev, ew, C, D = F.ear_axes(gs, s)
        w0, w1 = gs["pocket_w"]
        c0 = -gs["tongue_shift"]
        half = geom.pocket_outline(gs)
        outline = [(c0 + c, u) for c, u in half] + [(c0 - c, u) for c, u in reversed(half)]
        lid = lid - frame_extrude(outline, C, D, ew, F.add3(o, F.mul(w0, ew)), w1 - w0)
    return lid, outer


def ref_stub(s, fit, j, head):
    gs = G[s]
    o, ea, ev, ew, C, D = F.ear_axes(gs, s)
    te, sink, wb, vc = gs["ear_t"], gs["ear_sink"], gs["ear_wb"], gs["ear_c"] * gs["ear_L"]
    n = 24
    side = [(wb / 2, -sink)] + [(geom.ear_half_width(gs, vc * i / n), vc * i / n) for i in range(n + 1)]
    slab = frame_extrude(side + [(-a, v) for a, v in reversed(side)], ea, ev, ew, F.add3(o, F.mul(-te / 2, ew)), te)
    stub = slab - head
    right, left = geom.tongue_outline(gs, fit)
    c0, s2, u0 = -gs["tongue_shift"], gs["sw"] / 2, gs["u0"]
    arc = [(s2 * math.cos(math.pi * k / 32), u0 - s2 * math.sin(math.pi * k / 32)) for k in range(1, 32)]
    tongue = [(c0 + c, u) for c, u in right + arc + left[:-1]]
    stub = stub + frame_extrude(tongue, C, D, ew, F.add3(o, F.mul(-te / 2, ew)), gs["tk"])
    for q in range(j):
        ac = (q - (j - 1) / 2) * 2.6
        notch = [(ac - 0.6, vc - 1.5), (ac + 0.6, vc - 1.5), (ac + 0.6, vc + 1.0), (ac - 0.6, vc + 1.0)]
        stub = stub - frame_extrude(notch, ea, ev, ew, F.add3(o, F.mul(-te / 2 - 1, ew)), te + 2)
    return stub


def port():
    print("1. port: geom.py mesh model against SolidCraft")
    meas = {b["name"]: b for b in json.load(open(os.path.join(F.OUT, "measure.json")))["bodies"]}
    lid, head = ref_lid()
    refs = {"Deckel": lid}
    for s, fit, j, name in F.STUBS:
        refs[name] = ref_stub(s, fit, j, head)
    for name, m in refs.items():
        v_sc = meas[name]["volume_mm3"]
        v_ref = vol(m)
        sc = from_tri(load(name))
        d1, d2 = vol(sc - m), vol(m - sc)
        area = m.surface_area()
        # tessellation noise: about chord x area; the STLs are 'fine' (5e-5 of the size) and SEG 720 segments
        lim = max(2.0, 2e-3 * area)
        check(abs(v_sc - v_ref) < max(1.0, 2e-4 * v_ref) and d1 < lim and d2 < lim,
              f"{name:18s} SolidCraft {v_sc:9.2f}  geom {v_ref:9.2f} mm3  (diff {v_sc - v_ref:+.2f}; "
              f"SC - geom {d1:.2f}, geom - SC {d2:.2f}, limit {lim:.1f})")
    return refs


# ------------------------------------------------------------------------------------------------- assembly
def barb_overlap(fit):
    """Area of one barb beyond the channel wall, while it passes the channel (mm2): trapezoid of height bd - fit."""
    e = g["bd"] - fit
    return e * g["bl"] + e * e / 2 + e * e * math.sqrt(3) / 2


def assembly():
    print("2. assembly")
    lid = from_tri(load("Deckel"))
    for s, fit, j, name in F.STUBS:
        st = from_tri(load(name))
        seated = vol(st ^ lid)
        o, ea, ev, ew, C, D = F.ear_axes(G[s], s)
        worst, at = 0.0, 0.0
        u = 0.0
        while u <= G[s]["uend"] + 1.0:
            v = vol(st.translate(list(-u * np.asarray(D))) ^ lid)
            if v > worst:
                worst, at = v, u
            u += 0.1
        want = 2 * barb_overlap(fit) * G[s]["tk"]
        check(seated < 0.5 and abs(worst - want) < 0.15 * want + 0.3,
              f"{name:18s} seated overlap {seated:.3f} mm3; pulled out: largest overlap {worst:.2f} mm3 at "
              f"{at:.1f} mm (two barbs: {want:.2f})")
    ring = from_tri(load("Unterteilring"))
    locked = vol(lid ^ ring)
    check(locked < 0.5, f"bayonet locked: lid / ring overlap {locked:.3f} mm3")
    lock = g["lock"]

    def drop(turn):
        """Largest overlap while the lid, turned by `turn`, comes down onto the ring from above (and where)."""
        m = rotz(lid, turn)
        worst, at = 0.0, 0.0
        dz = 0.0
        while dz <= g["hc"] + 1.0:
            v = vol(m.translate([0, 0, dz]) ^ ring)
            if v > worst:
                worst, at = v, dz
            dz += 0.25
        return worst, at
    for extra, label in ((0, "entry position"), (110, "+110"), (125, "+125"), (235, "+235"), (250, "+250")):
        v, at = drop(lock + extra)
        if extra == 0:
            check(v < 0.5, f"bayonet {label}: largest overlap on the way down {v:.3f} mm3 (drops onto the collar)")
        else:
            check(v > 5.0, f"bayonet {label}: overlap {v:.1f} mm3, {at:.2f} mm above the seat (a pin meets the "
                           f"collar top: cannot drop)")
    for d in (-0.8, 0.8):
        v, at = drop(lock + d)
        check(v < 0.5, f"bayonet entry {d:+.1f} deg: overlap {v:.3f} mm3 (slack of the entry slots)")


# ------------------------------------------------------------------------------------------------- print
LEDGE = 0.6   # mm: a down-facing ledge at most this wide prints without support (about one line), as egg_build.mjs


def overhang_patches(m, lim_deg):
    """Down-facing triangles off the bed leaning more than lim_deg, grouped into patches that share a vertex: the
    patches wider than LEDGE across their long axis (x-y), their count and the steepest lean."""
    z0 = m.bounds[0][2]
    n = m.face_normals
    off_bed = m.triangles[:, :, 2].max(axis=1) > z0 + 1e-6
    bad = np.where((n[:, 2] < -math.sin(math.radians(lim_deg))) & off_bed)[0]
    worst = math.degrees(math.asin(min(1.0, -n[off_bed, 2].min())))
    parent = {int(f): int(f) for f in bad}

    def find(f):
        while parent[f] != f:
            parent[f] = parent[parent[f]]
            f = parent[f]
        return f
    by_vertex = {}
    for f in bad:
        for v in m.faces[f]:
            h = by_vertex.setdefault(int(v), int(f))
            parent[find(int(f))] = find(h)
    patches = {}
    for f in bad:
        patches.setdefault(find(int(f)), set()).update(int(v) for v in m.faces[f])
    wide = []
    for vs in patches.values():
        p = m.vertices[list(vs)][:, :2]
        p = p - p.mean(axis=0)
        cov = p.T @ p
        a = 0.5 * math.atan2(2 * cov[0, 1], cov[0, 0] - cov[1, 1]) + math.pi / 2          # the minor axis
        w = p @ np.array([math.cos(a), math.sin(a)])
        if w.max() - w.min() > LEDGE:
            wide.append((w.max() - w.min(), m.vertices[list(vs)][:, 2].min() - z0))
    return wide, len(patches), worst


def overhangs():
    print("3. print: faces of the laid STLs")
    for name in F.PARTS:
        m = load(name, assembled=False)
        wide, npatch, worst = overhang_patches(m, g["aov"] + 2.0)
        check(not wide and m.is_watertight,
              f"{name:18s} steepest triangle {worst:5.1f} deg; beyond {g['aov'] + 2:g} deg: {npatch} patch(es), "
              f"{len(wide)} wider than {LEDGE} mm{' ' + str([(round(w, 2), round(z, 1)) for w, z in wide]) if wide else ''}; "
              f"size {np.round(m.extents, 1)}; watertight {m.is_watertight}")


def plate(slice_it=True):
    objs = []
    place = {"Deckel": (125, 205), "Unterteilring": (200, 205)}
    for k, (s, fit, j, name) in enumerate(F.STUBS):
        place[name] = (95 + 30 * k, 125)
    for name in F.PARTS:
        m = load(name, assembled=False)
        m.apply_translation(-np.r_[m.bounds.mean(axis=0)[:2], m.bounds[0][2]])
        m.apply_translation([*place[name], 0])
        objs.append((name, m.vertices, m.faces))
    path = os.path.join(F.OUT, "Easter_bunny_fit_test_plate.3mf")
    write_3mf(path, objs, title="Easter bunny fit test")
    print("  plate", path)
    if not slice_it:
        return
    gc = os.path.join(F.OUT, "_plate.gcode")
    for style in ("default", "grid"):
        extra = [] if style == "default" else ["--support-material-style", "grid"]
        r = subprocess.run([PRUSA, *PRUSA_ARGS, "--support-material", "--support-material-auto", "--no-binary-gcode",
                            *extra, "--dont-arrange", "--export-gcode", "-o", gc, path], capture_output=True, text=True)
        if r.returncode:
            check(False, f"PrusaSlicer: {r.stderr[-800:]}")
            return
        txt = open(gc, encoding="utf-8", errors="replace").read()
        os.remove(gc)
        if style == "default":
            sup = txt.count(";TYPE:Support material")
            tm = re.search(r"; estimated printing time \(normal mode\) = (.*)", txt)
            gr = re.search(r"; total filament used \[g\] = ([\d.]+)", txt)
            check(sup == 0, f"PrusaSlicer XL, automatic supports: {sup} support sections; "
                            f"{tm.group(1) if tm else '?'}, {gr.group(1) if gr else '?'} g PLA")
            continue
        # grid supports also mark small islands that organic supports reduce to a stub (the old bosses' cone tips got
        # one layer of organic support but a tower of grid support). Allowed: the ring's detent bumps, whose flat
        # undersides are 0.5 mm wide, as the egg's (egg_spec.md "Print"; the egg's printed fit rings get the same)
        ring = np.r_[place["Unterteilring"]]
        z_ledge, z_det = F.BAND, g["zlb"] - (g["zs"] - F.BAND)
        bad, det = [], 0
        for z, x, y in support_moves(txt):
            d = math.hypot(x - ring[0], y - ring[1])
            if z_ledge - 0.01 <= z <= z_det + 0.01 and abs(d - g["rdc"]) <= g["rd"] + 2.5:
                det += 1
            else:
                bad.append((round(z, 2), round(x, 1), round(y, 1)))
        check(not bad, f"PrusaSlicer XL, grid supports: {det} moves under the ring's detent bumps (allowed), "
                       f"{len(bad)} elsewhere{' ' + str(bad[:6]) if bad else ''}")


def support_moves(txt):
    """(z, x, y) of every extruding support move in a G-code."""
    z, typ, x, y = 0.0, "", 0.0, 0.0
    for ln in txt.splitlines():
        if ln.startswith(";Z:"):
            z = float(ln[3:])
        elif ln.startswith(";TYPE:"):
            typ = ln[6:]
        elif ln.startswith("G1") and typ.startswith("Support"):
            mx, my = re.search(r"X([-\d.]+)", ln), re.search(r"Y([-\d.]+)", ln)
            x = float(mx.group(1)) if mx else x
            y = float(my.group(1)) if my else y
            if " E" in ln and (mx or my):
                yield z, x, y


# ------------------------------------------------------------------------------------------------- sheet
def sheet(refs):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, axes = plt.subplots(1, 2, figsize=(13, 8), dpi=110)
    lid = load("Deckel")
    for ax, s in zip(axes, (1, -1)):
        gs = G[s]
        o, ea, ev, ew, C, D = F.ear_axes(gs, s)
        o, C, D, ew = (np.asarray(v, float) for v in (o, C, D, ew))
        wm = -gs["ear_t"] / 2 + gs["tk"] / 2                     # the tongue's mid plane
        p0 = o + wm * ew
        stub = load(f"Ohr_{F.SIDE_NAME[s]}_0.15")
        for mesh, col, lw in ((lid, "#2f6fb4", 1.0), (stub, "#c2185b", 1.0)):
            segs = trimesh.intersections.mesh_plane(mesh, ew, p0)
            for a, b in segs:
                ax.plot([np.dot(a - o, C), np.dot(b - o, C)], [np.dot(a - o, D), np.dot(b - o, D)], color=col, lw=lw)
        half = geom.pocket_outline(gs)
        c0 = -gs["tongue_shift"]
        pk = [(c0 + c, u) for c, u in half] + [(c0 - c, u) for c, u in reversed(half)]
        pk.append(pk[0])
        ax.plot([c for c, u in pk], [u for c, u in pk], "--", color="#888", lw=0.8)
        ax.invert_yaxis()
        ax.set_aspect("equal")
        ax.set_xlim(-22, 18)
        ax.set_ylim(gs["uend"] + 14, gs["u_top"] - 20)
        ax.set_title(f"Ohr {F.SIDE_NAME[s]} (Feder {F.LP[s]:g} mm): Schnitt in der Zungenmitte\n"
                     f"blau Deckel, rot Ohrstummel 0,15 gesteckt, grau gestrichelt Tasche aus geom.py", fontsize=9)
        ax.set_xlabel("quer zur Zunge c (mm, + außen)")
        ax.set_ylabel("entlang der Zunge u (mm, nach unten = in den Kopf)")
        ax.grid(alpha=0.3)
    fig.suptitle("Osterhase H1 – Passprobe (Ei-Hase H 100)", fontsize=12)
    path = os.path.join(F.OUT, "fit_test_sections.png")
    fig.savefig(path, bbox_inches="tight")
    plt.close(fig)
    print("  sheet", path)


def main():
    refs = port()
    assembly()
    overhangs()
    plate(slice_it="--no-slice" not in sys.argv)
    sheet(refs)
    print("problems:", len(fails))
    for f in fails:
        print("  -", f)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
