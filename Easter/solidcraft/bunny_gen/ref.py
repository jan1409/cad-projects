"""Independent mesh model of the parametric Easter bunny, built with manifold3d straight from geom.py: the reference
that check_sc.py holds the SolidCraft master's lower part and lid against. The ears are held against the browser port
(Easter/web/node/bunny_ears_ref.mjs): ear B's rounds and drafted dish are B-rep steps a mesh model cannot follow to
0.2 mm3, and the port builds them as gen.py does.

Revolves are polygons with SEG segments per turn whose radii are scaled by sqrt(a / sin a) (a = one segment's angle),
so every horizontal slice keeps the exact circle's area and the volumes match the exact solids to about 1e-7.

  lower(g)        Unterteil: outer + collar + feet / hips + tail - cavity - keyed grooves + detents - hip slots
  lid(g)          Deckel: outer - (cavity - boss blocks) + pins - pockets; also returns the head's hull
  legs.py         the legs' links, paws and pads (legs.leg_parts)
"""
import math

import manifold3d as mf
import numpy as np

import geom
import legs

SEG = 720          # revolve segments per turn


def cs(*rings):
    return mf.CrossSection([np.asarray(r, dtype=float) for r in rings], mf.FillRule.EvenOdd)


def rings(poly):
    out = []
    for pg in getattr(poly, "geoms", [poly]):
        out += [list(pg.exterior.coords)[:-1]] + [list(r.coords)[:-1] for r in pg.interiors]
    return out


def rev(poly_or_pts, deg=360.0):
    """Revolve an r-z section (shapely polygon or point list) about Z from angle 0 to deg, area-true."""
    rr = rings(poly_or_pts) if hasattr(poly_or_pts, "exterior") or hasattr(poly_or_pts, "geoms") else [poly_or_pts]
    n = max(3, round(SEG * deg / 360))
    a = math.radians(deg) / n
    k = math.sqrt(a / math.sin(a))
    return mf.Manifold.revolve(cs(*[[(x * k, z) for x, z in r] for r in rr]), n, deg)


def frame(X, Y, Z, origin):
    return np.column_stack([np.asarray(v, float) for v in (X, Y, Z, origin)])


def frame_extrude(pts, X, Y, Z, origin, thick):
    """Extrude the outline pts (frame x, y) along Z by thick from the plane at origin; mirrors left-handed frames."""
    X, Y, Z = (np.asarray(v, float) for v in (X, Y, Z))
    if np.dot(np.cross(X, Y), Z) < 0:
        X, pts = -X, [(-x, y) for x, y in pts]
    return mf.Manifold.extrude(cs(pts), thick).transform(frame(X, Y, Z, origin))


# ------------------------------------------------------------------------------------------------- lower part
def lower(g):
    S = geom.sections(g)
    m = rev(S["outer_lower"]) + rev(S["collar"])
    b, zs = g["b"], g["zs"]
    if g["feet"]:
        f = g["foot"]
        prof = [(0.0, f["az"])] + [(f["ax"] * math.sin(math.pi / 2 * i / 400), f["az"] * math.cos(math.pi / 2 * i / 400))
                                   for i in range(1, 401)] + [(0.0, 0.0)]
        half = rev(prof).scale([1, f["ay"] / f["ax"], 1])
        for s in (1, -1):
            m = m + half.translate([s * f["x"], -f["y"], 0])
    if g["legs"]:
        L = g["leg"]
        hip = legs.hip_add(L)
        for s in (1, -1):
            m = m + legs.to_body(hip, s, L["xs"])
    rt, zc = g["tail_rr"], g["tail_c"][2]
    # top (90 deg) down to -45 deg, then the cone's apex; a supporting tail stops at the bed (gen.py: tze, tzb)
    a_end = -math.asin(min(rt / math.sqrt(2), zc) / rt)
    ang = [math.pi / 2 - (math.pi / 2 - a_end) * i / 400 for i in range(401)]
    prof = [(0.0, rt)] + [(rt * math.cos(a), rt * math.sin(a)) for a in ang[1:]] + [(0.0, -min(rt * math.sqrt(2), zc))]
    tail = rev(prof).translate([0, g["tail_c"][1], g["tail_c"][2]])
    m = (m + tail) if g["tail_part"] == "lower" else m
    m = m - rev(S["cavity_lower"])
    zp, hpz, cg, cz, hp, rb, ro, rg = (g[k] for k in ("zp", "hpz", "cg", "cz", "hp", "rb", "ro", "rg"))
    K = ro + 1 - rb + hp
    leg = [(rg, zs + zp - hpz / 2 + cg - cz), (rg, zs + zp + hpz / 2 - cg + cz), (ro + 1, zs + zp + hpz / 2 + K + cz),
           (ro + 1, zs + zp - hpz / 2 - K - cz)]
    lock = math.radians(g["lock"])
    for al in g["pins"]:
        a = math.radians(al)
        a0, a1 = a - g["dp"] - g["dst"], a + lock + g["de"]
        m = m - rev(leg, math.degrees(a1 - a0)).rotate([0, 0, math.degrees(a0)])
        c, d = a + lock, g["de"]
        arc = lambda r, n=200: [(r * math.cos(c - d + 2 * d * i / n), r * math.sin(c - d + 2 * d * i / n))
                                for i in range(n + 1)]
        sector = arc(rg) + arc(ro + 1)[::-1]
        m = m - mf.Manifold.extrude(cs(sector), zs + g["hc"] + 1 - g["zlb"]).translate([0, 0, g["zlb"]])
        pd = a + g["phid"]
        det = mf.Manifold.extrude(cs([(g["rd"] * math.cos(2 * math.pi * i / 720), g["rd"] * math.sin(2 * math.pi * i / 720))
                                      for i in range(720)]), g["hlb"])
        m = m + det.translate([g["rdc"] * math.cos(pd), g["rdc"] * math.sin(pd), g["zlb"]])
    if g["legs"]:
        L = g["leg"]
        cut = legs.hip_cut(L)
        for s in (1, -1):
            m = m - legs.to_body(cut, s, L["xs"])
    return m


# ------------------------------------------------------------------------------------------------- head
def lid(g):
    S = geom.sections(g)
    outer = rev(S["outer_upper"])
    cav = rev(S["lid_inner"])
    for s in (1, -1):
        bo = g["boss"][s]
        ux, uy = bo["dir"]
        across = np.array([-uy, ux, 0.0])
        cav = cav - frame_extrude(geom.boss_outline(bo), [ux, uy, 0], [0, 0, 1], across,
                                  (bo["lat"] - bo["half"]) * across, 2 * bo["half"])
    m = outer - cav
    zs, zp, hpz, hp, pr, rb = g["zs"], g["zp"], g["hpz"], g["hp"], g["pr"], g["rb"]
    pin = [(rb + pr, zs + zp - hpz / 2 - hp - pr), (rb - hp, zs + zp - hpz / 2), (rb - hp, zs + zp + hpz / 2),
           (rb + pr, zs + zp + hpz / 2 + hp + pr)]
    for al in g["pins"]:
        m = m + rev(pin, 2 * math.degrees(g["dp"])).rotate([0, 0, al - math.degrees(g["dp"])])
    for s in (1, -1):
        fr, (da, dv), (ca, cv) = g["pocket"][s]
        o, ea, ev, ew = (np.asarray(v, float) for v in fr)
        C, Dv = ca * ea + cv * ev, da * ea + dv * ev
        w0, w1 = g["pocket_w"]
        c0 = -g["tongue_shift"]
        half = geom.pocket_outline(g)
        outline = [(c0 + c, u) for c, u in half] + [(c0 - c, u) for c, u in reversed(half)]
        m = m - frame_extrude(outline, C, Dv, ew, o + w0 * ew, w1 - w0)
    return m, outer


def bodies(g, with_legs=False):
    out = {"Unterteil": lower(g), "Deckel": lid(g)[0]}
    if with_legs and g["legs"]:
        out.update(legs.leg_parts(g))
    return out
