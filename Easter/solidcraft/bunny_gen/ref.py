"""Independent mesh model of the parametric Easter bunny, built with manifold3d straight from geom.py: the reference
that check_sc.py holds the SolidCraft master against (and later the browser port).

Revolves are polygons with SEG segments per turn whose radii are scaled by sqrt(a / sin a) (a = one segment's angle),
so every horizontal slice keeps the exact circle's area and the volumes match the exact solids to about 1e-7.

  lower(g)        Unterteil: outer + collar + feet + tail - cavity - keyed grooves + detents
  lid(g)          Deckel: outer - (cavity - boss blocks) + pins - pockets; also returns the head's hull
  ear(g, side)    Ohr: flat ear - inner ear, folded (geom.fold_map's fold with the bend and its 45 deg foot), trimmed
                  by the head's hull, + tongue
"""
import math

import manifold3d as mf
import numpy as np
from shapely.geometry import LineString, Polygon, box

import geom

SEG = 720          # revolve segments per turn
N_EAR = 600        # points per ear outline curve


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


def place(m, fr):
    """Ear-local manifold (x = a, y = v, z = w) into the body frame (o, ea, ev, ew); the left frame is mirrored."""
    o, ea, ev, ew = (np.asarray(v, float) for v in fr)
    if np.dot(np.cross(ea, ev), ew) < 0:
        m, ea = m.mirror([1, 0, 0]), -ea
    return m.transform(frame(ea, ev, ew, o))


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
    rt = g["tail_rr"]
    ang = [math.pi / 2 - math.radians(135) * i / 400 for i in range(401)]   # top (90 deg) down to -45 deg
    prof = [(0.0, rt)] + [(rt * math.cos(a), rt * math.sin(a)) for a in ang[1:]] + [(0.0, -rt * math.sqrt(2))]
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


# ------------------------------------------------------------------------------------------------- ears
def inner_ear(g):
    """The inner-ear recess outline: the ear outline inset by ear_rim, from v = 0.12 L up (shapely polygon)."""
    out = Polygon(geom.ear_outline(g, n=N_EAR))
    return out.buffer(-g["ear_rim"], join_style=2, mitre_limit=10).intersection(box(-1e3, 0.12 * g["ear_L"], 1e3, 1e3))


def fold(g, m, rec):
    """Fold the flat ear-local manifold m as geom.fold_map does, with the bend (the cut face revolved about the fold
    axis) and the 45 deg foot under the bend's outer arc (bunny_spec.md "Fold")."""
    te, fr, ph = g["ear_t"], g["fold_r"], g["fold_ang"]
    bt, fv = g["fold_tilt"], g["fold_v"]
    wa, Ro = te / 2 + fr, fr + te
    m2 = m.translate([0, -fv, 0]).rotate([0, 0, -bt])           # fold line on the x axis, the tip at +y
    base = m2.trim_by_plane([0, -1, 0], 0.0)
    tip = m2.trim_by_plane([0, 1, 0], 0.0)
    # the cut face in (along, w): the outline's chord minus the inner ear's chord in its depth
    c, s_ = math.cos(math.radians(bt)), math.sin(math.radians(bt))
    ln = LineString([(-200 * c, fv - 200 * s_), (200 * c, fv + 200 * s_)])

    def chord(poly):
        x = poly.intersection(ln)
        if x.is_empty:
            return None
        xs = [((p[0]) * c + (p[1] - fv) * s_) for p in x.coords] if x.geom_type == "LineString" else \
             [((p[0]) * c + (p[1] - fv) * s_) for gg in x.geoms for p in gg.coords]
        return min(xs), max(xs)
    l0, l1 = chord(Polygon(geom.ear_outline(g, n=N_EAR)))
    sec = box(l0, -te / 2, l1, te / 2)
    rc = chord(rec) if not rec.is_empty else None
    if rc:
        sec = sec.difference(box(rc[0], te / 2 - g["ear_rec"], rc[1], te / 2 + 1))
    bend2d = [[(wa - w, a) for a, w in r] for r in rings(sec)]
    n = max(3, round(SEG * ph / 360))
    k = math.sqrt(math.radians(ph) / n / math.sin(math.radians(ph) / n))
    bend = mf.Manifold.revolve(cs(*[[((x - 0) * k, y) for x, y in r] for r in bend2d]), n, ph)
    bend = bend.transform(np.array([[0, 0, 1, 0], [0, 1, 0, 0], [-1, 0, 0, wa]], float))
    tip = tip.translate([0, 0, -wa]).rotate([ph, 0, 0]).translate([0, 0, wa])
    e = 0.3
    rs = Ro - e
    foot = [(-e, -te / 2), ((math.sqrt(2) - 1) * Ro, -te / 2), (Ro / math.sqrt(2), wa - Ro / math.sqrt(2))]
    foot += [(rs * math.sin(math.radians(45 - 45 * i / 200)), wa - rs * math.cos(math.radians(45 - 45 * i / 200)))
             for i in range(201)]
    foot += [(-e, wa - rs)]
    footm = mf.Manifold.extrude(cs(foot), l1 - l0).transform(np.array([[0, 0, 1, l0], [1, 0, 0, 0], [0, 1, 0, 0]], float))
    out = base + bend + tip + footm
    return out.rotate([0, 0, bt]).translate([0, fv, 0])


def below_fold(g):
    """The ear plane up to ear_rim short of the fold line (a folded ear's inner ear ends there, as silhouettes.py
    draws it: in the risen tip its end wall would overhang)."""
    bt = math.radians(g["fold_tilt"])
    c, s_ = math.cos(bt), math.sin(bt)
    m = g["ear_rim"]
    pts = [(-1e3, -1e3), (1e3, -1e3), (1e3, -m), (-1e3, -m)]
    return Polygon([(x * c - y * s_, x * s_ + y * c + g["fold_v"]) for x, y in pts])


def ear(g, side, hull):
    te = g["ear_t"]
    flat = mf.Manifold.extrude(cs(geom.ear_outline(g, n=N_EAR)), te).translate([0, 0, -te / 2])
    folded = g["fold"] in ("both", "left" if side < 0 else "right")
    rec = inner_ear(g)
    if folded:
        rec = rec.intersection(below_fold(g))
    if not rec.is_empty:
        flat = flat - mf.Manifold.extrude(cs(*rings(rec)), g["ear_rec"] + 1).translate([0, 0, te / 2 - g["ear_rec"]])
    if folded:
        flat = fold(g, flat, rec)
    fr = geom.ear_frame(g, side)
    m = place(flat, fr) - hull
    _, (da, dv), (ca, cv) = g["pocket"][side]
    o, ea, ev, ew = (np.asarray(v, float) for v in fr)
    C, Dv = ca * ea + cv * ev, da * ea + dv * ev
    right, left = geom.tongue_outline(g)
    c0, s2, u0 = -g["tongue_shift"], g["sw"] / 2, g["u0"]
    arc = [(s2 * math.cos(math.pi * k / 64), u0 - s2 * math.sin(math.pi * k / 64)) for k in range(1, 64)]
    tongue = [(c0 + c, u) for c, u in right + arc + left[:-1]]
    return m + frame_extrude(tongue, C, Dv, ew, o - te / 2 * ew, g["tk"])


def bodies(g):
    lid_m, hull = lid(g)
    return {"Unterteil": lower(g), "Deckel": lid_m, "Ohr_rechts": ear(g, 1, hull), "Ohr_links": ear(g, -1, hull)}
