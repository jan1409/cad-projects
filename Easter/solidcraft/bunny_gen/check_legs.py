"""Joint checks of the bunny's chain legs on the lower part (the mesh model legs.py on ref.py's lower part), over the
size range of both styles. For each joint (hip, knee, ankle): no overlap as printed, the first layer's gap (z 0.02 /
0.1 / 0.19), the downward swing until the parts touch (>= 90 deg: the legs hang from a shelf edge) and the upward stop
(<= 20 deg); every part's steepest down-facing triangle above z 0.05 (<= 47 deg; the slicer supports from 49), its
genus; the hip region of the lower part as well. The paw's rim is a hull of balls, whose hulls leave strips 0.005 mm
wide between neighbouring balls that lean up to 70 deg (they come and go with the resolution): the paw fails only on
a patch of such facets wider than a line (check_fit.py's rule, 0.6 mm). Exit code 1 on a failure.

  .venv/Scripts/python.exe check_legs.py [case names]
"""
import json
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geom  # noqa: E402
import legs  # noqa: E402
import ref  # noqa: E402

import manifold3d as mf  # noqa: E402
import numpy as np  # noqa: E402
import trimesh  # noqa: E402
from check_fit import LEDGE, overhang_patches  # noqa: E402

CASES = {
    "egg": {"style": "egg"},
    "egg H100": {"style": "egg", "H": 100},
    "egg H220": {"style": "egg", "H": 220},
    "egg base 40": {"style": "egg", "base": 0.40},
    "egg base 80 k65": {"style": "egg", "base": 0.80, "k": 0.65},
    "egg H100 k65 s45": {"style": "egg", "H": 100, "k": 0.65, "s": 0.45},
    "round": {"style": "round"},
    "round H100": {"style": "round", "H": 100},
    "round H220": {"style": "round", "H": 220},
    "round base 40": {"style": "round", "base": 0.40},
    "round base 80": {"style": "round", "base": 0.80, "kb": 0.65},
    "egg tail support": {"style": "egg", "tail_support": True},
    "egg play 0.35": {"style": "egg", "leg_c": 0.35},
    "egg H100 play 0.40": {"style": "egg", "H": 100, "leg_c": 0.40},
    "egg H220 play 0.40": {"style": "egg", "H": 220, "leg_c": 0.40},
}


def leans(m, zmin=0.05):
    me = m.to_mesh()
    V = np.asarray(me.vert_properties)[:, :3]
    F = np.asarray(me.tri_verts)
    T = V[F]
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    ln = np.linalg.norm(n, axis=1)
    ok = ln > 2e-3                                                # skip slivers (< 1e-3 mm2) left by the booleans
    n = n[ok] / ln[ok][:, None]
    cz = T[ok][:, :, 2].mean(axis=1)
    lean = np.degrees(np.arcsin(np.clip(-n[:, 2], -1, 1)))
    sel = cz > zmin
    i = int(np.argmax(np.where(sel, lean, -99)))
    return float(lean[sel].max()), T[ok][i].mean(axis=0)


def wide_patches(m, lim=47.0):
    """the patches of facets leaning beyond lim that are wider than a line (check_fit.overhang_patches)"""
    me = m.to_mesh()
    t = trimesh.Trimesh(np.asarray(me.vert_properties)[:, :3], np.asarray(me.tri_verts), process=False)
    return overhang_patches(t, lim)[0]


def first_layer_gap(a, b, z):
    from shapely.geometry import Polygon
    from shapely.ops import unary_union

    def shp(m):
        return unary_union([Polygon(q).buffer(0) for q in m.slice(z).to_polygons() if len(q) > 2])
    return shp(a).distance(shp(b))


def to_leg(m, xs):
    """body frame -> the right leg's frame (u = -y, w = x - xs, z)"""
    return m.transform([[0, -1, 0, 0], [1, 0, 0, -xs], [0, 0, 1, 0]])


def check(name, p):
    g = geom.derive({**p, "feet": "legs"})
    _, probs = geom.checks(g)
    L = g["leg"]
    t0 = time.time()
    legs.resolution(256)
    lower = ref.lower(g)
    legs.resolution(96)
    A, a = L["A"], L["a"]
    crop = to_leg(lower, L["xs"]) ^ legs.box(A - 25, A + 25, -25, 25, -1, a + L["hip_top"] + 2)
    chain = [crop, legs.link(L, 0), legs.link(L, 1), legs.paw(L)]
    pad = legs.pads(L)
    # the paw's round rim is a hull of balls: strips between neighbouring hulls lean up to 70 deg at the lobes' tops (an
    # artifact that comes and goes with the resolution), so the paw is taken on a finer mesh and fails on wide patches
    legs.resolution(192)
    fine = legs.paw(L)
    legs.resolution(96)
    ok = not probs
    rows = [f"{name}: H {g['H']:g}, hip {A:.2f}, pitch {L['pitch']:.2f}, a {a:.2f}, Rk {L['Rk']:.2f}"
            + (f"  geom problems: {probs}" if probs else "")]
    for i, m in enumerate(chain[:3] + [fine, pad]):
        worst, where = leans(m)
        part = ["hip region", "link 1", "link 2", "paw", "pads"][i]
        wide = wide_patches(m) if i == 3 and worst > 47.0 else []
        bad = (worst > 47.0 and (i != 3 or wide)) or (i < 4 and m.genus() != 0)
        ok &= not bad
        rows.append(f"  {part:10s} steepest {worst:5.1f} deg at {np.round(where, 2)}, genus {m.genus()}"
                    + (f" ({len(wide)} patch(es) wider than {LEDGE} mm)" if i == 3 and worst > 47.0 else "")
                    + (" FAIL" if bad else ""))
    for j in range(3):
        P, D, uj = chain[j], chain[j + 1], L["uj"][j]
        v = (P ^ D).volume()
        gap = min(first_layer_gap(P, D, z) for z in (0.02, 0.1, 0.19))
        free = 0
        for d in range(0, 101):
            if (P ^ legs.rot_about(D, uj, a, d)).volume() > 1e-4:
                break
            free = d
        up = 0.0
        for d in np.arange(0.5, 25.01, 0.5):
            if (P ^ legs.rot_about(D, uj, a, -d)).volume() > 1e-4:
                break
            up = d
        bad = v > 1e-6 or gap < 0.6 or free < 90 or up > 20
        ok &= not bad
        rows.append(f"  joint {j}: overlap {v:.5f} mm3, first layer gap {gap:.2f}, down {free} deg, up {up:.1f} deg"
                    + (" FAIL" if bad else ""))
    rows.append(f"  {time.time() - t0:.0f} s")
    print("\n".join(rows), flush=True)
    return ok


def main():
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    bad = [name for name, p in CASES.items() if (not only or name in only) and not check(name, p)]
    print("all cases ok" if not bad else f"FAIL: {', '.join(bad)}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
