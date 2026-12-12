"""Fit test of the leg joints (bunny_spec.md "Legs"): four right legs of the egg at H 150 side by side, each on a block
that stands for the body, the paws cut off at 10.6 mm. Marked by grooves across the block's top:

  1  c 0.25, every face (the joint of 2026-12-10 that fused in a full print: the control)
  2  c 0.30 / cf 0.45    3  c 0.35 / cf 0.50    4  c 0.40 / cf 0.55   (pins' play / the other faces')

Writes Easter/export/fit_test_legs/Easter_bunny_legs_fit_test_v3.3mf (four objects, positions kept) and .stl.

  .venv/Scripts/python.exe Easter/solidcraft/bunny_gen/legs_fit.py
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path[:0] = [HERE, os.path.join(ROOT, "tools")]
import geom  # noqa: E402
import legs  # noqa: E402
import threemf  # noqa: E402

import numpy as np  # noqa: E402
import trimesh  # noqa: E402

OUT = os.path.join(ROOT, "Easter", "export", "fit_test_legs")
VARIANTS = [  # grooves, leg constants
    (1, {"leg_c": 0.25, "leg_cx": 0.0, "leg_rp": 1.4, "leg_hp": 1.2}),
    (2, {"leg_c": 0.30}),
    (3, {"leg_c": 0.35}),
    (4, {"leg_c": 0.40}),
]
STEP, TOP, PAW_TOP = 22.0, 10.6, 10.6   # leg to leg, the block's height, the paws' cut


def leg(n, p):
    g = geom.derive({"style": "egg", "feet": "legs", **p})
    L = g["leg"]
    A, u0 = L["A"], L["A"] - 19.0
    block = legs.box(u0, A - 6.5, -8.0, 8.0, 0.0, TOP) + legs.rod(L, A - 8.0, A)
    for i in range(n):
        block = block - legs.box(u0 + 1.5 + 2.6 * i, u0 + 2.7 + 2.6 * i, -9.0, 9.0, TOP - 1.0, TOP + 1.0)
    hip = block + legs.knuckle(L, A, L["Rk"])
    hip = hip - legs.hip_cut(L)
    paw = legs.paw(L) ^ legs.box(-500, 500, -500, 500, -1, PAW_TOP)
    chain = [hip, legs.link(L, 0), legs.link(L, 1), paw]
    for j in range(3):
        P, D = chain[j], chain[j + 1]
        clear = P.min_gap(D, 2.0)
        assert abs(clear - min(L["c"], L["cf"])) < 0.01, f"{n}: joint {j} clears by {clear:.3f}"
        free = 0
        for d in range(0, 100):
            if (P ^ legs.rot_about(D, L["uj"][j], L["a"], d)).volume() > 1e-4:
                break
            free = d
        assert free >= 90, f"{n}: joint {j} swings {free} deg"
    print(f"leg {n}: c {L['c']:.2f}, cf {L['cf']:.2f}, pitch {L['pitch']:.2f}, Rk {L['Rk']:.2f}: joints free by "
          f"{min(L['c'], L['cf']):.2f} mm, down >= 90 deg")
    out = None
    for m in chain:
        out = m if out is None else out + m
    return out.translate([-A, 0, 0])                             # the hips in one row


def main():
    legs.resolution(128)
    os.makedirs(OUT, exist_ok=True)
    objs, meshes = [], []
    for i, (n, p) in enumerate(VARIANTS):
        m = legs.to_body(leg(n, p), 1, STEP * (i - 1.5)).translate([125, 122, 0]).to_mesh()   # mid-bed (250 x 220)
        v, f = np.asarray(m.vert_properties)[:, :3], np.asarray(m.tri_verts)
        t = trimesh.Trimesh(v, f, process=False)
        assert t.is_watertight and len(t.split()) == 4, (n, t.is_watertight, len(t.split()))
        objs.append((f"legs_v3_{n}_c{round(100 * p['leg_c'])}", v, f))
        meshes.append(t)
    base = os.path.join(OUT, "Easter_bunny_legs_fit_test_v3")
    threemf.write_3mf(base + ".3mf", objs, "Easter bunny legs fit test v3")
    both = trimesh.util.concatenate(meshes)
    both.export(base + ".stl")
    print(f"{base}.3mf: {np.round(both.extents, 1)} mm, {both.volume / 1000 * 1.24:.0f} g solid")


if __name__ == "__main__":
    main()
