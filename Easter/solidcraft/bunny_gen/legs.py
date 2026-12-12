"""Independent mesh model (manifold3d) of the bunny's print-in-place chain legs, from geom.py's sizes (g["leg"]):
the reference the SolidCraft master and the browser port are held against, and the model of the joint checks
(sweep, stops, first layer, overhangs). Spec: Easter/spec/bunny_spec.md "Legs".

Frame of a leg: u along the leg away from the body (u = -y), w across (the joint axes; w = x - side * xs), z up, bed
z = 0. Joint k at u_k has its axis along w at z = a; at a joint x = u - u_k, y = z - a.

- Knuckle: a sphere of radius Rk about the joint centre, cut by the bed. P (the proximal part) owns its outer slices
  |w| >= wt/2 + cf (the cheeks, with conical sockets) and its middle behind the slot S; D (the distal part) owns the
  tongue |w| <= wt/2 with double-cone pins.
- Rods: a circle Rl about the axis line, 45 deg flanks down to a flat bottom |w| <= wb (they continue the tongue's
  bottom chamfers). D's rod outside the tongue band is cut back by the sphere Rk + cf.
- Tongue (x, y): circle Rcam in front and on top, a 45 deg cam line on the back tangent to the circle Rs (= a) at 135
  deg, the arc Rs to 180 deg, a 45 deg chamfer to the bed, a 45 deg tangent from the bed to the circle's 315 deg point.
- Slot S (cut from P for |w| <= wt/2 + cf): the line at distance Rs + cf behind the cam line, the arc Rs + cf from 135
  to 180 deg, a wall x = -(Rs + cf) down to the bed, everything in front; up to `top` over the axis.
- Play: c between the pins and their sockets (normal to the cones), cf = c + leg_cx between all other faces.
- Hip: the rod from the bunny's axis (u = 0) to the hip axis A and the knuckle are joined to the lower part before its
  cavity is cut; slot and sockets after.
- Paw: the outline (heel and palm circles, three toe lobes, closed by rn) as a plate ub..ub + paw_t with its rim
  rounded rf, cut by the bed; three toe domes on the back; the pads (a body of their own) on the sole.

Meshes are fine enough for volumes within about 0.1 mm3 on the joints: circles and cones area-true (radii scaled by
sqrt(a / sin a)), spheres scaled to the exact volume; the paw's round rim is a hull of balls per outline segment
(area-true meridians: within 0.1 mm3 of the exact fillet at H 150).
"""
import math

import manifold3d as mf
import numpy as np

import geom

S2 = math.sqrt(2)
SEG = 256              # segments per full turn (circles, cones, spheres)
ARC_STEP = 0.5         # deg per polygon edge on profile arcs


def _true(n):
    a = 2 * math.pi / n
    return math.sqrt(a / math.sin(a))


def _sphere_k(n):
    """Scale of manifold's polyhedral unit sphere with n segments to the exact sphere's volume."""
    v = mf.Manifold.sphere(1.0, n).volume()
    return (4 / 3 * math.pi / v) ** (1 / 3)


SK = _sphere_k(SEG)


def resolution(n):
    """segments per turn (256 for volumes; the joint checks run coarser)"""
    global SEG, SK
    SEG, SK = n, _sphere_k(n)


# ---------------------------------------------------------------------------------------------------- 2D, 3D helpers
def poly(pts):
    return mf.CrossSection([np.asarray(pts, float)], mf.FillRule.Positive)


def arc(cx, cy, R, a0, a1):
    n = max(2, int(math.ceil(abs(a1 - a0) / ARC_STEP)))
    t = np.linspace(math.radians(a0), math.radians(a1), n + 1)
    return [(cx + R * math.cos(x), cy + R * math.sin(x)) for x in t]


def circle(R, cx=0.0, cy=0.0):
    return mf.CrossSection.circle(R * _true(SEG), SEG).translate([cx, cy])


def sphere(R, c):
    return mf.Manifold.sphere(R * SK, SEG).translate(list(c))


def slab(cs, w0, w1):
    """a (u, z) cross-section extruded over w in [w0, w1] -> solid in (u, w, z)"""
    m = mf.Manifold.extrude(cs, w1 - w0).translate([0, 0, w0])  # (u, z, w)
    return m.rotate([90, 0, 0]).mirror([0, 1, 0])                # (u, w, z)


def along_u(cs, u0, u1):
    """a (w, z) cross-section extruded along u from u0 to u1"""
    m = mf.Manifold.extrude(cs, u1 - u0)                          # (w, z, s)
    return m.transform([[0, 0, 1, u0], [1, 0, 0, 0], [0, 1, 0, 0]])  # (u, w, z): cyclic, orientation kept


def box(u0, u1, w0, w1, z0, z1):
    return mf.Manifold.cube([u1 - u0, w1 - w0, z1 - z0]).translate([u0, w0, z0])


def above_bed(m):
    return m ^ box(-500, 500, -500, 500, 0, 500)


def cone_w(w0, r0, w1, r1, uk, a):
    """a cone about the joint axis (along w) at (uk, a) from radius r0 at w0 to r1 at w1"""
    k = _true(SEG)
    lo, hi = (w0, w1) if w1 > w0 else (w1, w0)
    ra, rb = (r0, r1) if w1 > w0 else (r1, r0)
    c = mf.Manifold.cylinder(hi - lo, ra * k, rb * k, SEG)       # along z from 0
    return c.rotate([-90, 0, 0]).translate([uk, lo, a])          # z -> w (rotating about x by -90: z -> +y)


def to_body(m, side, xs):
    """leg frame (u, w, z) -> body frame (x = side * xs + w, y = -u, z): a proper rotation and a move"""
    return m.transform([[0, 1, 0, side * xs], [-1, 0, 0, 0], [0, 0, 1, 0]])


# ---------------------------------------------------------------------------------------------------- the joint
def rod_section(L):
    a, Rl, wb = L["a"], L["Rl"], L["wb"]
    feet = poly([(-wb, 0), (wb, 0), (wb, 0.01), (-wb, 0.01)])
    return mf.CrossSection.batch_hull([circle(Rl, 0, a), feet]) ^ poly([(-50, 0), (50, 0), (50, 50), (-50, 50)])


def rod(L, u0, u1):
    return along_u(rod_section(L), u0, u1)


def knuckle(L, uk, R):
    return above_bed(sphere(R, (uk, 0, L["a"])))


def tongue_profile(L, uk):
    """D's tongue in (u, z), closed"""
    a, Rs, Rc = L["a"], L["Rs"], L["Rcam"]
    pts = arc(0, 0, Rc, -45, L["top_ang"])                         # front and top
    pts += [(-Rs / S2, Rs / S2)]                                   # cam line down to the 135 deg point of circle Rs
    pts += arc(0, 0, Rs, 135, 180)[1:]
    pts += [(a - Rs, -a)]                                          # chamfer to the bed
    pts += [(S2 * Rc - a, -a)]                                     # bed to the 45 deg tangent's foot
    return poly([(uk + x, a + y) for x, y in pts])


def slot_profile(L, uk, top=60.0):
    """P's slot S in (u, z), up to y = top above the axis"""
    a, R = L["a"], L["Rs"] + L["cf"]
    big = 60
    pts = [(top - R * S2, top)]                                    # the line y = x + R*sqrt2, from the top
    pts += arc(0, 0, R, 135, 180)
    pts += [(-R, -a - 5), (big, -a - 5), (big, top)]
    return poly([(uk + x, a + y) for x, y in pts])


def pins(L, uk):
    """double-cone pins on both sides of the tongue: radius rp at |w| = wt/2, the tip rp - hp at wt/2 + hp (they start
    0.02 inside the tongue)"""
    wt, rp, hp = L["wt"], L["rp"], L["hp"]
    return (cone_w(wt / 2 - 0.02, rp + 0.02, wt / 2 + hp, rp - hp, uk, L["a"])
            + cone_w(-wt / 2 + 0.02, rp + 0.02, -wt / 2 - hp, rp - hp, uk, L["a"]))


def sockets(L, uk):
    """the pins' sockets: 45 deg cones of radius r0 = rp - cf + c*sqrt2 at the cheek faces |w| = wt/2 + cf (the
    pin's cone offset by c), to the flat tip rp - hp (they start 0.02 inside the slot)"""
    wt, c, cf, rp, hp, r0 = L["wt"], L["c"], L["cf"], L["rp"], L["hp"], L["r0"]
    w0, h = wt / 2 + cf - 0.02, hp + c * S2 - cf + 0.02
    return (cone_w(w0, r0 + 0.02, w0 + h, rp - hp, uk, L["a"]) + cone_w(-w0, r0 + 0.02, -w0 - h, rp - hp, uk, L["a"]))


def side_chamfers(L, u0, u1):
    """45 deg prisms cutting the tongue's bottom side edges over u0..u1: their faces lie on the rod's flank planes
    |w| = wb + z"""
    wt, wb = L["wt"], L["wb"]
    hi = wt / 2 + 0.5
    tri = [(wb - 0.5, -0.5), (hi, -0.5), (hi, hi - wb)]
    m = along_u(poly(tri), u0, u1)
    return m + m.mirror([0, 1, 0])


def d_end(L, uk, body):
    """the distal end at joint k: body (a rod starting at u_k) cut by the sphere Rk + cf outside the tongue band, plus
    the tongue and its pins, the tongue's bottom side edges chamfered from 0.2 behind its back chamfer's foot"""
    wt, a = L["wt"], L["a"]
    clear = sphere(L["Rk"] + L["cf"], (uk, 0, a)) - box(uk - 50, uk + 50, -wt / 2, wt / 2, -50, 50)
    m = body - clear
    m = m + slab(tongue_profile(L, uk), -wt / 2, wt / 2)
    m = m + pins(L, uk)
    return m - side_chamfers(L, uk + a - L["Rs"] - 0.2, uk + L["lim"])


def p_end(L, uk, body, top=60.0):
    """the proximal end at joint k: body (ending at u_k) plus the knuckle sphere, minus the slot and the sockets"""
    wt, cf = L["wt"], L["cf"]
    m = body + knuckle(L, uk, L["Rk"])
    m = m - slab(slot_profile(L, uk, top), -wt / 2 - cf, wt / 2 + cf)
    return m - sockets(L, uk)


def link(L, k):
    u0, u1 = L["uj"][k], L["uj"][k + 1]
    return p_end(L, u1, d_end(L, u0, rod(L, u0, u1)))


# ---------------------------------------------------------------------------------------------------- the paw
def paw_outline(L):
    """the outline (w, z) as the closing (by rn) of the hull of heel and palm circles with the three toe lobes"""
    P = L["paw"]
    heel = circle(P["Rh"], 0, P["zh"])
    palm = circle(P["Rt"], 0, P["zt"])
    cs = mf.CrossSection.batch_hull([heel, palm])
    for (lw, lz, _) in P["lobes"]:
        cs = cs + circle(P["rt"], lw, lz)
    n = int(SEG * 1.5)
    return cs.offset(P["rn"], mf.JoinType.Round, 2.0, n).offset(-P["rn"], mf.JoinType.Round, 2.0, n)


def sphere_pts(r, n=24):
    pts = []
    for i in range(n + 1):
        th = math.pi * i / n
        k = max(1, int(round(2 * n * math.sin(th))))
        for j in range(k):
            ph = 2 * math.pi * j / k
            pts.append((r * math.sin(th) * math.cos(ph), r * math.sin(th) * math.sin(ph), r * math.cos(th)))
    return np.array(pts)


def rounded_plate(cs, rf, u0, t):
    """the outline cs (w, z) as a plate u0..u0+t with every rim edge rounded by rf: the outline shrunk by rf, extruded,
    in a Minkowski sum with a ball rf (hulls of balls per outline segment)"""
    inner = cs.offset(-rf, mf.JoinType.Round, 2.0, int(SEG * 1.5))
    core = along_u(inner, u0, u0 + t)
    sp = sphere_pts(rf * _true(64), 32)                       # area-true meridians: the rim's volume to 0.1 mm3
    parts = [core]
    for loop in inner.to_polygons():
        loop = np.asarray(loop)
        keep = np.r_[True, np.linalg.norm(np.diff(loop, axis=0), axis=1) > 1e-3]   # near-duplicate points: degenerate
        loop = loop[keep]                                                           # hulls crash manifold3d
        if np.linalg.norm(loop[0] - loop[-1]) <= 1e-3:
            loop = loop[:-1]
        for i in range(len(loop)):
            q0, q1 = loop[i], loop[(i + 1) % len(loop)]
            pts = [sp + [uu, w, z] for (w, z) in (q0, q1) for uu in (u0 + rf, u0 + t - rf)]
            parts.append(mf.Manifold.hull_points(np.vstack(pts)))
    # the union leaves pieces of no volume where neighbouring hulls touch along the rim (at 128 segments and more: up to
    # eight specks at the middle lobe's top, H 150): keep the solid
    m = mf.Manifold.batch_boolean(parts, mf.OpType.Add)
    solid = [p for p in m.decompose() if abs(p.volume()) > 1e-6]
    return solid[0] if len(solid) == 1 else mf.Manifold.compose(solid)


def domes(spec, u_face, facing, overlap):
    """ellipsoid caps on the face u = u_face facing +u (facing 1) or -u (-1), reaching overlap into the paw"""
    out = []
    for (cw, cz, fa, fb, rot, h) in spec:
        A, B, C = geom.dome_axes(fa, fb, h)
        e = mf.Manifold.sphere(SK, SEG).scale([C, A, B]).rotate([rot, 0, 0])
        e = e.translate([u_face - facing * C / S2, cw, cz])
        keep = (box(u_face - overlap, u_face + 20, -60, 60, -60, 120) if facing > 0
                else box(u_face - 20, u_face + overlap, -60, 60, -60, 120))
        out.append(e ^ keep)
    return mf.Manifold.batch_boolean(out, mf.OpType.Add)


def paw(L):
    """the paw: D's end at the ankle, a rod into the paw, the rounded plate, the toe domes on the back"""
    ua, ub = L["uj"][2], L["ub"]
    plate = above_bed(rounded_plate(paw_outline(L), L["rf"], 0.0, L["paw_t"]).translate([ub, 0, 0]))
    m = d_end(L, ua, rod(L, ua, ub + L["rf"] + 0.5)) + plate
    return m + domes(L["toes"], ub, -1, 0.02)


def pads(L, overlap=0.0):
    """the pads on the sole (a body of their own: they end on the sole; overlap > 0 reaches into the paw)"""
    return domes(L["pads"], L["ub"] + L["paw_t"], 1, overlap)


# ---------------------------------------------------------------------------------------------------- the legs on the body
def hip_add(L):
    """what the hip adds to the lower part before its cavity is cut (leg frame): the rod from u = 0 and the knuckle"""
    return rod(L, 0.0, L["A"]) + knuckle(L, L["A"], L["Rk"])


def hip_cut(L):
    """what the hip cuts from the lower part afterwards (leg frame): the slot up to hip_top and the sockets"""
    wt, cf = L["wt"], L["cf"]
    return slab(slot_profile(L, L["A"], L["hip_top"]), -wt / 2 - cf, wt / 2 + cf) + sockets(L, L["A"])


def leg_parts(g):
    """{name: manifold in the body frame}: both legs' links, paws and pads (geom's g["leg"])"""
    L = g["leg"]
    local = {"1": link(L, 0), "2": link(L, 1), "paw": paw(L), "pads": pads(L)}
    names = {"1": "Bein_{}_1", "2": "Bein_{}_2", "paw": "Pfote_{}", "pads": "Ballen_{}"}
    out = {}
    for side, sn in ((1, "rechts"), (-1, "links")):
        for k, m in local.items():
            out[names[k].format(sn)] = to_body(m, side, L["xs"])
    return out


def rot_about(m, uj, a, deg):
    """turn a distal part (leg frame) about the joint axis (along w at (uj, a)) by deg, far end down for deg > 0"""
    return m.translate([-uj, 0, -a]).rotate([0, deg, 0]).translate([uj, 0, a])
