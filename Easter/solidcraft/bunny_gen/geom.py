"""Numbers of the parametric Easter bunny: parameters, derived sizes, r-z profiles, ear placement, checks, volumes.

Two body styles, both solids of revolution about Z with the foot on z = 0, split at the widest point z = zs (the
belly), opened by the Easter egg's bayonet (Easter/spec/egg_spec.md):

- "egg":   the egg's profile, slender: foot, lower half-ellipse (cut by the bed at the base radius), upper half-ellipse
           to the pole.
- "round": foot, lower half-ellipse up to the belly (split), a cosine shoulder in to the neck, a cosine flare out
           to the head's equator (its lean capped by aon), a quarter-ellipse to the pole.

Every piece meets the next at a vertical tangent, so the outline is C1 and every point is a closed-form expression of
the parameters (SolidCraft equation curves, no constraint solving). Frame: front = -Y, ears at +-X, lid modelled
closed and locked. Spec: Easter/spec/bunny_spec.md. Run: .venv/Scripts/python.exe geom.py [style=round] [H=150] [...]
"""
import math
import sys

from shapely.geometry import LineString, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

# shared with the egg (Easter/solidcraft/egg_gen/geom.py): bayonet constants, tested in the egg's fit test
BAYONET = {
    "hc": 8.0, "tc": 2.6, "cr": 0.25, "cz": 0.3, "cg": 0.3, "cs": 0.3, "hp": 1.0, "hpz": 1.6, "wp": 6.0, "zp": 3.5,
    "lock": 40.0, "di": 0.2, "rd": 0.8, "dg": 0.1, "hw": 1.0, "ce": 0.5, "cc": 0.6, "pr": 0.3,
}
DEFAULTS = {
    "style": "egg",
    "H": 150.0,      # body height without the ears
    "t": 1.8,        # wall
    "aov": 45.0,     # foot cone: overhang from vertical, deg
    "base": 0.60,    # base radius / belly radius: the lower half-ellipse passes it at the bed (Jan 2026-12-09: 60 %)
    "foot_h": 0.5,   # the foot is the ellipse's tangent at least this high (where it leans aov, if higher)
    "min_wall": 1.2,
    "min_open": 30.0,  # least opening (2 ri); below it the egg body widens (k) and the round head's neck widens (kn)
    "max_shoulder": 60.0,  # round head: steepest shoulder (lean from vertical, deg); steeper, the neck widens (kn)
    # keyed bayonet: pins at uneven angles, so the lid locks in one position only (ears to the front)
    "pins": (0.0, 110.0, 235.0),
    # egg style
    "k": 0.50,       # width / height
    "s": 0.40,       # split (widest point) / H
    # round style
    "kb": 0.55,      # belly diameter / H
    "sr": 0.33,      # split (belly) / H
    "kn": 0.45,      # neck diameter / belly diameter
    "kh": 0.72,      # head diameter / belly diameter
    "eh": 1.00,      # head top height / head radius (1: round)
    "aon": 40.0,     # max lean of the head's underside (the lid prints standing on its rim), deg
    # ears (both styles)
    "ear_len": 0.45,   # / H
    "ear_w": 0.38,     # widest / length (at least ear_wmin)
    "ear_wmin": 12.0,  # least ear width, mm: the tongue is 6.2 mm wide, its pocket's mouth must stay under the root
    "ear_c": 0.50,     # widest point along the length, fraction
    "ear_base": 0.46,  # width at the root / widest (at least the pocket's mouth + 3 mm)
    "ear_neck": 1.25,  # lower part: half-width ~ sin^neck (a slender neck above the root)
    "ear_curve": 0.07,  # the ear's axis bends outward: cx(v) = ear_curve * v^2 / L
    "ear_asym": 0.06,  # the outer side is 6 % wider than the middle, the inner 6 % narrower
    "ear_t": 4.0,      # thickness
    "ear_er": 2.0,     # front edge round (at most ear_t / 2 and 0.6 of the tip's radius)
    "ear_ec": 1.5,     # back edge chamfer, 45 deg (the ear prints on its back; at most 0.6 of the tip's radius)
    "ear_root_plain": 0.5,  # the back chamfer starts this far above the root (v = 0): below, the ear stays plain
    # inner ear: a drafted dish in the front face (bunny_spec.md "Ears"); its sizes shrink by kappa on narrow ears
    "ear_dish": 1.4,   # depth (0: flat front)
    "dish_rim": 3.5,   # rim between the outline and the dish's top edge
    "dish_rc": 7.0,    # least half-width of the dish (its top and bottom ends)
    "dish_al": 25.0,   # wall, deg from the front face
    "dish_rf": 4.0,    # floor round (SolidCraft refuses 5 at the straight top: about the floor edge radius / sin(dish_al))
    "dish_rr": 5.0,    # rim round
    "dish_v0": 0.12,   # the dish starts at this fraction of the length at the earliest
    "dish_rimf": 2.0,  # folded ear: the dish ends this far short of the fold line
    "dish_rcf": 5.0,   # folded ear: corner radius of the dish's end
    "ear_at": None,    # root: angle from the head's top pole along the head ellipse, deg (None: style default)
    "ear_splay": 12.0,  # outward tilt in the front plane, deg
    "ear_lean": 5.0,    # backward tilt, deg
    "ear_turn": 10.0,   # turn of the front face outward about the ear's axis, deg
    "fold": None,       # folded ear seen from the front: none / left / right / both (None: style default)
    "fold_at": 0.55,    # fold line along the length, fraction
    "fold_ang": 120.0,  # 60..120: printed flat, the tip rises at this angle (corner ridges, bunny_spec.md "Fold")
    "fold_tilt": 15.0,  # fold line tilted in the ear plane, rising outward, deg (the tip hangs forward; 35 until 2026-12-09)
    "fold_r": 10.0,     # inner bend radius (6 until 2026-12-09)
    # ear tongue: the plug star's barbed tongue (Christmas/spec/plugstar_spec.md); it points straight down in the lid's
    # print pose (body -Z projected into the ear plane), so the pocket stands vertical and both 45 deg catch shoulders
    # print without support. The pocket in the head has the fixed play pocket_play; ear_fit, the play per side the user
    # picks, changes the tongue only (it grows by pocket_play - ear_fit), so another fit means new ears, not a new lid
    "tk": 3.0, "wt": 6.2, "sw": 2.2, "bd": 0.8, "bl": 0.8, "lp": 10.0, "ear_fit": 0.15, "pocket_play": 0.15,
    "pocket_wall": 1.2,
    "boss_gap": 1.0,    # least gap between a boss block and the lower part's collar top (zs + hc), at radii <= ro
    # feet (fractions of the belly radius b), tail
    "feet": None,       # "none" / "feet" (half ellipsoids) / "legs" (chain legs); None: the style's (True / False: as
                        # "feet" / "none")
    "foot_ax": 0.30, "foot_ay": 0.38, "foot_az": 0.32, "foot_x": 0.42, "foot_y": 0.55,
    "tail": True,
    "tail_r": 0.22,     # / b
    "tail_z": 0.27,     # / H, wanted height; it moves off the seam band, onto the lid where the lower part is too flat
    "tail_support": False,     # the ball stands on the bed behind the lower part (Jan 2026-12-09: an option)
    "tail_support_sink": 0.45,  # ... sunk this fraction of its radius into the body at its centre's height
    # chain legs (bunny_spec.md "Legs"; Jan's fit tests 2026-12-09 / 2026-12-10): sizes at H 150, they grow with
    # s = H / 150; the joint's inside keeps at least leg_sjmin of its size (sj), the pins never shrink, the play stays
    "leg_c": 0.30,      # play of the pins in their sockets, normal to the cones (0.25 fused in a full print, 2026-12-11;
                        # fit test v3, 2026-12-12: 0.30 best, 0.25 tight and stiff, 0.35 / 0.40 looser)
    "leg_cx": 0.15,     # the joint's other faces (cheeks, slot, knuckle) have that much more play: cf = leg_c + leg_cx
    "leg_a": 4.0,       # joint axis height (* sj)
    "leg_wt": 4.4,      # tongue width (* sj)
    "leg_e0": 0.6,      # 45 deg chamfer of the tongue's bottom side edges (the rod's flanks continue it)
    "leg_cam": 1.225,   # the tongue's front circle / a (its cam line on the back gives the upward stop)
    "leg_rp": 1.6, "leg_hp": 1.4,   # double-cone pins: radius at the tongue, height (* max(sj, 1))
    "leg_sjmin": 0.8,
    "leg_pitch": 15.0,  # joint to joint (* s; at least 2 (Rk + cf) + 1.4 mm)
    "leg_gap": 1.5,     # half the gap between the paws (* s): the legs' centre planes at x = +-(paw_w / 2 + leg_gap)
    "leg_hip_top": 0.5,  # the hip's slot reaches this far over the knuckle
    "paw_w": 17.0, "paw_h": 29.0, "paw_t": 6.0, "paw_tmin": 4.5,   # paw width, height, thickness (* s; >= paw_tmin)
    "paw_neck": 2.0,    # rod between the ankle's knuckle and the paw (* s)
    "paw_rf": 1.5,      # round of the paw's rim (* s)
    "pad_h": 1.0, "toe_h": 1.0,     # pads on the sole, toes on the back: dome heights (at most; <= 45 deg at the rim)
}
# the paw's outline and domes (fractions of the paw width pw; bunny_spec.md "Legs"): heel circle, palm circle (pw / 2)
# with three toe lobes at 140 / 90 / 40 deg, concave corners closed with notch; pads: three toe beans and a heel pad on
# the sole; toes: three domes on the back. A dome is an ellipsoid cap with footprint semi-axes fa (across) x fb (along
# its direction) that meets the face at 45 deg
PAW = {"heel": 0.30, "toe_r": 0.21, "toe_out": 0.07, "notch": 0.06, "lobes": (140.0, 90.0, 40.0),
       "bean_in": 0.06, "bean": (0.115, 0.14), "heel_at": 0.58, "heel_pad": (0.23, 0.36),
       "toe_in": 0.12, "toe": (0.13, 0.21)}
STYLE = {
    "egg": {"ear_at": 38.0, "fold": "left", "feet": True},
    "round": {"ear_at": 28.0, "fold": "none", "feet": False},
}
N_ARC = 2000


def cosine(r0, z0, r1, z1, u):
    """Cosine blend from (r0, z0) to (r1, z1), vertical tangent at both ends: point and derivative at u in [0, 1]."""
    d, h = r0 - r1, z1 - z0
    return (r1 + d * (1 + math.cos(math.pi * u)) / 2, z0 + h * u, -d * math.pi / 2 * math.sin(math.pi * u), h)


def body(q, k_or_kn):
    """Body profile and the lid bore radius rb for one value of the clamped parameter (egg: k, round: kn)."""
    H, t = q["H"], q["t"]
    ta = math.tan(math.radians(q["aov"]))
    g = {}
    if q["style"] == "egg":
        b, zs = k_or_kn * H / 2, q["s"] * H
        g.update(k=k_or_kn, rH=b, a3=H - zs, zE=zs)
    else:
        b, zs = q["kb"] * H / 2, q["sr"] * H
        rN = k_or_kn * b
        rH = max(q["kh"] * b, rN + 0.1 * b)                                 # the head is >= 10 % wider than the neck
        a3 = q["eh"] * rH
        zE = H - a3
        hf = (rH - rN) * math.pi / (2 * math.tan(math.radians(q["aon"])))  # flare height: max lean exactly aon
        zN = zE - hf
        hs = zN - zs
        g.update(kn=k_or_kn, rN=rN, rH=rH, a3=a3, zE=zE, hf=hf, zN=zN, hs=hs)
        g["shoulder_lean"] = math.degrees(math.atan((b - rN) * math.pi / (2 * hs))) if hs > 0 else 90.0
    # base: the lower half-ellipse is stretched to pass base*b at the bed (sin th0 = base), the rest cut off by the bed;
    # the foot is its tangent from th_f down to the bed, th_f where it leans aov or foot_h high, whichever is higher (a
    # line and an arc in every case: the master keeps one topology). Where the ellipse leans at most aov at the bed, the
    # tangent over foot_h is the ellipse within microns and the base radius base*b; else the foot cone of the egg
    a1 = zs / math.sqrt(1 - q["base"] ** 2)
    g["b"], g["zs"], g["a1"] = b, zs, a1
    g["tht"] = tht = max(math.atan(b / (a1 * ta)), math.acos((zs - q["foot_h"]) / a1))
    g["rt"] = b * math.sin(tht)
    g["zt"] = zs - a1 * math.cos(tht)
    g["foot_slope"] = b * math.cos(tht) / (a1 * math.sin(tht))      # dr/dz of the foot
    g["rf"] = g["rt"] - g["zt"] * g["foot_slope"]
    g["base_lean"] = math.degrees(math.atan(b / zs * (1 - q["base"] ** 2) / q["base"]))  # the ellipse at the bed
    # lower cavity: ellipse (A1, B1) above a flat floor t high (its lowest point lies below the floor), 45 deg chamfer
    # to the collar opening (egg: thc)
    g["A1"], g["B1"] = a1 - t, b - t
    g["thf"] = math.acos((zs - t) / g["A1"])
    # bayonet radius: lid bore
    g["hb"] = hb = q["hc"] + q["cz"]
    g["zb"] = zs + hb
    if q["style"] == "egg":
        g["A2"], g["B2"] = A2, B2 = H - zs - t, b - t
        g["rb"] = B2 * math.sqrt(1 - (hb / A2) ** 2)                  # bore top on the cavity ellipse (egg)
        return g
    if hs <= hb + 1:
        g["rb"], g["u2"] = 0.0, None                                 # no shoulder left: the clamp widens the neck
        g["tr"] = t
        return g
    # shoulder and flare offset radially by tr (a function of z, so no loops where the shoulder is steep); the normal
    # wall stays >= t up to 45 deg lean, steeper stretches get the 45 deg shadow (thicker, hidden)
    g["tr"] = tr = t / math.cos(math.radians(min(45.0, max(g["shoulder_lean"], q["aon"]))))
    rb = cosine(b, zs, rN, zN, hb / hs)[0] - tr
    # a shoulder steeper than 45 deg: going down from the neck the cavity follows the 45 deg line through the point u2
    # where the slope first reaches 45 deg (closed form); the bore must stay inside that line too
    d = b - rN
    g["u2"] = None
    if math.pi * d / (2 * hs) > 1:
        g["u2"] = u2 = 1 - math.asin(2 * hs / (math.pi * d)) / math.pi
        r2, z2, _, _ = cosine(b, zs, rN, zN, u2)
        g["p2"] = (r2 - tr, z2)
        rb = min(rb, r2 - tr + z2 - g["zb"])
    g["rb"] = rb
    return g


def derive(p=None):
    q = dict(DEFAULTS)
    q.update(BAYONET)
    q.update(p or {})
    st = STYLE[q["style"]]
    for key in ("ear_at", "fold", "feet"):
        if q.get(key) is None:
            q[key] = st[key]
    kind = {True: "feet", False: "none"}.get(q["feet"], q["feet"])
    assert kind in ("none", "feet", "legs"), q["feet"]
    q["feet"], q["legs"], q["feet_kind"] = kind == "feet", kind == "legs", kind
    g = dict(q)
    H, t = q["H"], q["t"]
    # the opening (2 ri = 2 (rb - cr - tc)) must reach min_open: the egg body widens, the round head's neck widens
    # (a big head on a thin neck leaves a short, nearly flat shoulder and a tiny bore), in 0.005 steps. The round head's
    # shoulder may lean at most max_shoulder: a big head on a thin neck above a high, wide belly is a flat ledge
    # otherwise (Jan, H0: "too extreme"). Widening the neck both shortens the step and lengthens the shoulder.
    key, top = ("k", 0.80) if q["style"] == "egg" else ("kn", q["kh"] - 0.1)
    val = q[key]
    why = []
    while True:
        bg = body(q, val)
        small = 2 * (bg["rb"] - q["cr"] - q["tc"]) < q["min_open"] - 1e-9
        steep = q["style"] == "round" and bg["shoulder_lean"] > q["max_shoulder"] + 1e-9
        if not (small or steep) or val >= top:
            break
        why += [w for w, c in (("opening", small), ("shoulder", steep)) if c and w not in why]
        val = min(top, val + 0.005)
    g.update(bg)
    g[key + "_wanted"], g["clamped"] = q[key], (key if val > q[key] + 1e-9 else None)
    g["clamp_why"] = why
    A1, B1, rb, zs, b = g["A1"], g["B1"], g["rb"], g["zs"], g["b"]
    g["ro"] = ro = rb - q["cr"]
    g["ri"] = ri = ro - q["tc"]
    g["rg"] = rb - q["hp"] - q["cg"]
    g["thc"] = math.atan(A1 / B1) + math.asin((ri - q["hw"]) / math.hypot(A1, B1))
    g["dp"] = q["wp"] / 2 / rb
    g["de"] = (q["wp"] / 2 + q["cs"]) / ro
    g["dst"] = q["cs"] / ro
    g["zlb"] = zs + q["zp"] - q["hpz"] / 2 + q["cg"] - q["cz"]
    g["hlb"] = q["hpz"] - 2 * q["cg"] + 2 * q["cz"]
    g["rdc"] = rb - q["hp"] + q["di"] - q["rd"]
    g["phid"] = g["dp"] + (q["rd"] + q["dg"]) / g["rdc"]
    g["rim"] = b - rb - q["ce"]
    g["z_ap"] = H - t                                               # lid ceiling: 45 deg cone to (0, H - t), as the egg
    # keyed pins: each leg spans -(dp + dst) .. lock + de from its pin; the gap between neighbouring legs (arc at ro)
    ang = sorted(q["pins"])
    span = math.degrees(g["dp"] + g["dst"]) + q["lock"] + math.degrees(g["de"])
    gaps = [(ang[(i + 1) % len(ang)] - ang[i]) % 360 for i in range(len(ang))]
    g["leg_span"] = span
    g["leg_wall"] = min(math.radians(x - span) * ro for x in gaps)  # material between two legs at the collar outside
    # the ear root moves toward the pole (1 deg steps) until the pocket walls pass and the ear's root covers the pocket's
    # mouth (on steep flanks the vertical tongue meets the head at a grazing angle), as the egg clamps its twist
    # ... and the boss blocks clear the collar (short, wide lids: the cavity is a 45 deg cone almost down to the bore,
    # and a block's 45 deg underside, parallel to it, meets the wall only near the bayonet)
    g["ear_at_wanted"] = q["ear_at"]
    while True:
        ears(g)
        ok = (g["pocket_side_wall"] >= g["pocket_wall"] - 1e-9 and g["pocket_gap"] >= g["pocket_wall"]
              and g["mouth_room"] >= 0.5)
        if ok:
            bosses(g)
            ok = g["boss_clear"] >= g["boss_gap"] - 1e-9
        if ok or g["ear_at"] <= 12:
            break
        g["ear_at"] -= 1.0
    if not ok and g.get("boss_at") != g["ear_at"]:
        bosses(g)
    feet_tail(g)
    legs(g)
    return g


# ---------------------------------------------------------------------------------------------------------- profile

def r_out(g, z):
    """Outer radius at height z (0 above the top)."""
    if z <= 0:
        return g["rf"]
    if z >= g["H"]:
        return 0.0
    if z < g["zt"]:
        return g["rf"] + z * g["foot_slope"]
    if z <= g["zs"]:
        u = (z - g["zs"]) / g["a1"]
        return g["b"] * math.sqrt(max(0.0, 1 - u * u))
    if g["style"] == "egg" or z >= g["zE"]:
        u = (z - g["zE"]) / g["a3"]
        return g["rH"] * math.sqrt(max(0.0, 1 - u * u))
    if z <= g["zN"]:
        return cosine(g["b"], g["zs"], g["rN"], g["zN"], (z - g["zs"]) / g["hs"])[0]
    return cosine(g["rN"], g["zN"], g["rH"], g["zE"], (z - g["zN"]) / g["hf"])[0]


def inside(g, p):
    x, y, z = p
    return 0 < z < g["H"] and math.hypot(x, y) < r_out(g, z)


def ellipse(B, A, zc, th0, th1, n=N_ARC):
    """(r, z) = (B sin th, zc - A cos th), th from th0 to th1 (radians; th = 0 at the bottom pole)."""
    return [(B * math.sin(th0 + (th1 - th0) * i / n), zc - A * math.cos(th0 + (th1 - th0) * i / n)) for i in range(n + 1)]


def cos_pts(r0, z0, r1, z1, u0=0.0, u1=1.0, off=0.0, n=N_ARC):
    """Cosine blend sampled from u0 to u1, offset inward by off along the normal."""
    pts = []
    for i in range(n + 1):
        r, z, dr, dz = cosine(r0, z0, r1, z1, u0 + (u1 - u0) * i / n)
        m = math.hypot(dr, dz)
        pts.append((r - off * dz / m, z + off * dr / m))
    return pts


def outline(g):
    """The outer profile from the foot (r_f, 0) to the top pole: list of (r, z), and the split's index."""
    zs, b = g["zs"], g["b"]
    pts = [(g["rf"], 0.0)] + ellipse(b, g["a1"], zs, g["tht"], math.pi / 2)
    seam = len(pts) - 1
    if g["style"] == "egg":
        pts += ellipse(b, g["a3"], zs, math.pi / 2, math.pi)[1:]
    else:
        pts += cos_pts(b, zs, g["rN"], g["zN"])[1:]
        pts += cos_pts(g["rN"], g["zN"], g["rH"], g["zE"])[1:]
        pts += ellipse(g["rH"], g["a3"], g["zE"], math.pi / 2, math.pi)[1:]
    return pts, seam


def lid_cavity_full(g):
    """Lid cavity before the ceiling cone: bore entry chamfer, bore, then the inner wall up to the top."""
    zs, t, rb = g["zs"], g["t"], g["rb"]
    pts = [(0, zs - 1), (rb + g["ce"] + 1, zs - 1), (rb, zs + g["ce"]), (rb, g["zb"])]
    if g["style"] == "egg":
        thb = math.acos(-g["hb"] / g["A2"])
        pts += ellipse(g["B2"], g["A2"], zs, thb, math.pi)[1:]
    else:
        tr = g["tr"]
        pts += [(r - tr, z) for r, z in cos_pts(g["b"], zs, g["rN"], g["zN"], g["hb"] / g["hs"], 1.0)[1:]]
        pts += [(r - tr, z) for r, z in cos_pts(g["rN"], g["zN"], g["rH"], g["zE"])[1:]]
        pts += ellipse(g["rH"] - tr, g["a3"] - t, g["zE"], math.pi / 2, math.pi)[1:]
    return pts


def shadow45(pts):
    """A cavity wall printed growing up may narrow at most 45 deg: r(z) <= r(z') + (z' - z) for every z' above z.
    Walks the polyline from the top down carrying m = min(r' + z') over the points above (bunny_spec.md: SolidCraft and
    replicad cut the same with a cone through the point where the steep stretch ends)."""
    out, m = [], math.inf
    for r, z in reversed(pts):
        r = min(r, m - z)
        m = min(m, r + z)
        out.append((r, z))
    return list(reversed(out))


def sections(g):
    zs, H = g["zs"], g["H"]
    out, seam = outline(g)
    S = {}
    S["outer_lower"] = Polygon([(0, zs), (0, 0)] + out[:seam + 1])
    S["collar"] = Polygon([(g["ri"], zs - 0.5), (g["ro"], zs - 0.5), (g["ro"], zs + g["hc"] - g["cc"]),
                           (g["ro"] - g["cc"], zs + g["hc"]), (g["ri"], zs + g["hc"])])
    S["cavity_lower"] = Polygon([(0, g["t"])] + ellipse(g["B1"], g["A1"], zs, g["thf"], g["thc"]) +
                                [(g["ri"], zs - g["hw"]), (g["ri"], zs + g["hc"] + 1), (0, zs + g["hc"] + 1)])
    S["lower"] = unary_union([S["outer_lower"], S["collar"]]).difference(S["cavity_lower"])
    S["outer_upper"] = Polygon([(0, H), (0, zs)] + out[seam:])
    cav = lid_cavity_full(g)
    full = Polygon(cav[:3] + shadow45(cav[3:]) + [(0, H)])
    cone = Polygon([(0, g["z_ap"]), (0, zs - 2), (g["z_ap"] - zs + 2, zs - 2)])   # below z = z_ap - r
    S["lid_inner"] = full.intersection(cone)
    S["lid"] = S["outer_upper"].difference(S["lid_inner"])
    return S


# ---------------------------------------------------------------------------------------------------------- ears

def ear_h(g, v):
    """The ear's half-width before the curve and the asymmetry: the lower part (sin^neck from wb/2 at the root to W/2
    at vc) and the upper half-ellipse (W/2 at vc to 0 at L) spliced at vc, where both are flat. Below 0: wb/2."""
    L, W, wb = g["ear_L"], g["ear_W"], g["ear_wb"]
    vc = g["ear_c"] * L
    if v <= 0:
        return wb / 2
    u, w = min(v, vc), max(v, vc)
    q = (w - vc) / (L - vc)
    return wb / 2 + (W - wb) / 2 * math.sin(math.pi / 2 * u / vc) ** g["ear_neck"] + W / 2 * math.sqrt(max(0.0, 1 - q * q)) - W / 2


def ear_dh(g, v):
    """d ear_h / dv."""
    L, W, wb = g["ear_L"], g["ear_W"], g["ear_wb"]
    vc, A = g["ear_c"] * L, (1 - g["ear_c"]) * L
    if v <= 0:
        return 0.0
    u, w = min(v, vc), max(v, vc)
    x = math.pi / 2 * u / vc
    sx = math.sin(x)
    dlow = (W - wb) / 2 * g["ear_neck"] * (sx ** (g["ear_neck"] - 1) if sx > 0 else 0.0) * math.cos(x) * math.pi / (2 * vc)
    q = (w - vc) / A
    dup = 0.0 if q == 0 else -W / 2 * q / (A * math.sqrt(1 - q * q))
    return dlow + dup


def ear_k(g, s):
    """Width factor of side s (+1 outer, -1 inner)."""
    return 1 + s * g["ear_asym"]


def ear_side(g, s, v):
    """a of the outline's side s (+1 outer, -1 inner) at v: the curved axis plus or minus the side's half-width."""
    return g["ear_curve"] * max(0.0, v) ** 2 / g["ear_L"] + s * ear_k(g, s) * ear_h(g, v)


def ear_side_d(g, s, v):
    """da/dv of side s."""
    return 2 * g["ear_curve"] * max(0.0, v) / g["ear_L"] + s * ear_k(g, s) * ear_dh(g, v)


def ear_off(g, s, v, d):
    """The point of side s at v moved d inward (toward the ear's middle), along the side's normal."""
    tx = ear_side_d(g, s, v)
    n = math.hypot(tx, 1.0)
    return (ear_side(g, s, v) - s * d / n, v + s * d * tx / n)


def ear_up(g, s, tau):
    """The upper part of side s by tau (pi/2 at vc, 0 at the tip): (a, v)."""
    L, W = g["ear_L"], g["ear_W"]
    vc, A = g["ear_c"] * L, (1 - g["ear_c"]) * L
    v = vc + A * math.cos(tau)
    return (g["ear_curve"] * v * v / L + s * ear_k(g, s) * W / 2 * math.sin(tau), v)


def ear_half_width(g, v):
    """Half-width of the plain, symmetric ear (no curve, no asymmetry): the fit test's stubs."""
    return ear_h(g, v)


def ear_outline(g, sink=None, n=300):
    """Closed ear outline in (a, v), from the root line v = -sink over the tip and back."""
    L = g["ear_L"]
    vc = g["ear_c"] * L
    sink = g["ear_sink"] if sink is None else sink
    out = [(ear_side(g, 1, 0.0), -sink)]
    out += [(ear_side(g, 1, vc * (i / n) ** 1.6), vc * (i / n) ** 1.6) for i in range(n + 1)]
    out += [ear_up(g, 1, math.pi / 2 * (1 - i / n)) for i in range(1, n)]
    out += [(g["ear_curve"] * L, L)]
    out += [ear_up(g, -1, math.pi / 2 * i / n) for i in range(1, n + 1)]
    out += [(ear_side(g, -1, vc * (1 - i / n) ** 1.6), vc * (1 - i / n) ** 1.6) for i in range(1, n + 1)]
    out += [(ear_side(g, -1, 0.0), -sink)]
    return out


def ear_inset(g, w):
    """How far the outline moves in at w (ear mid-plane w = 0): the back chamfer up to ec from the back face, the
    front round within er of the front face (w beyond the faces counts as on them)."""
    te, ec, er = g["ear_t"], g["ear_ec"], g["ear_er"]
    w = max(-te / 2, min(te / 2, w))
    z = w + te / 2                                   # from the back face
    if z < ec:
        return ec - z
    y = w - (te / 2 - er)                            # into the front round
    return er - math.sqrt(max(0.0, er * er - y * y)) if y > 0 else 0.0


def _root(f, lo, hi, n=80):
    """f crosses zero once in [lo, hi]: bisection."""
    flo = f(lo)
    for _ in range(n):
        m = (lo + hi) / 2
        fm = f(m)
        if (fm > 0) == (flo > 0):
            lo, flo = m, fm
        else:
            hi = m
    return (lo + hi) / 2


def to_fold(g, a, v):
    """Ear-plane point to the fold frame: x' along the fold line (rising outward at fold_tilt through (0, fold_v)),
    y' beyond it toward the tip."""
    bt = math.radians(g["fold_tilt"])
    return (a * math.cos(bt) + (v - g["fold_v"]) * math.sin(bt), -a * math.sin(bt) + (v - g["fold_v"]) * math.cos(bt))


def from_fold(g, x, y):
    bt = math.radians(g["fold_tilt"])
    return (x * math.cos(bt) - y * math.sin(bt), g["fold_v"] + x * math.sin(bt) + y * math.cos(bt))


CAP_PHI = 145.0     # the top cap shortens its handles below this turn (deg)


def bezier_cap(q0, t0, q1, t1, short=False):
    """Cubic from q0 leaving along the unit t0 to q1, arriving against the unit t1: control points [q0, b1, b2, q1].
    Control length 2/3 of the chord (a half circle's). short (the top cap): 2/3 of the chord / (1 + max(0, cos(phi/2)
    - cos(CAP_PHI/2))), phi the cap's turn, cos(phi/2) = sqrt((1 - t0.t1)/2): at a wide ear's tip the cap turns by 70
    deg only, and 2/3 bulged it into a bump that the dish floor's offset turned into a cusp. Above CAP_PHI (the
    defaults: 149 deg) it stays 2/3: SolidCraft's rim round refused the full arc length there (an arc's handles,
    2/3 / (1 + cos(phi/2))), as its floor round did at the bottom cap (142-152 deg over the range)."""
    c2 = math.sqrt(max(0.0, (1 - (t0[0] * t1[0] + t0[1] * t1[1])) / 2)) if short else 0.0
    k = 2 / 3 * math.dist(q0, q1) / (1 + max(0.0, c2 - math.cos(math.radians(CAP_PHI / 2))))
    return [q0, (q0[0] + k * t0[0], q0[1] + k * t0[1]), (q1[0] + k * t1[0], q1[1] + k * t1[1]), q1]


def bezier(c, x):
    y = 1 - x
    return tuple(y ** 3 * c[0][i] + 3 * y * y * x * c[1][i] + 3 * y * x * x * c[2][i] + x ** 3 * c[3][i] for i in (0, 1))


def ear_shape(g):
    """Ear B's derived sizes (bunny_spec.md "Ears"): edge round and chamfer, the dish (kappa, ends vb / vt, the folded
    ear's corners), the fold's chord and collar. Same in both ears (each in its own frame, a outward)."""
    L, W, te = g["ear_L"], g["ear_W"], g["ear_t"]
    vc, A = g["ear_c"] * L, (1 - g["ear_c"]) * L
    # the tip's least curvature radius (the inner side's half-ellipse): round and chamfer stay under 0.6 of it
    g["ear_rho"] = rho = ((1 - g["ear_asym"]) * W / 2) ** 2 / A
    g["ear_er"] = min(g["ear_er"], te / 2, 0.6 * rho)
    g["ear_ec"] = min(g["ear_ec"], 0.6 * rho)
    # the fold line's chord across the outline (fold frame x'), on the sides above the root
    fy = lambda s: (lambda v: to_fold(g, ear_side(g, s, v), v)[1])
    g["fold_l1"] = to_fold(g, ear_side(g, 1, (v1 := _root(fy(1), 0.0, 0.98 * L))), v1)[0]
    g["fold_l0"] = to_fold(g, ear_side(g, -1, (v0 := _root(fy(-1), 0.0, 0.98 * L))), v0)[0]
    # dish: narrow ears shrink it in the plane and in depth (the rim stays: it keeps the dish off the front round)
    rim = g["dish_rim"]
    kap = min(1.0, (W - 2 * rim - 2) / (2 * g["dish_rc"]))
    d = {"kappa": kap, "rim": rim, "rc": g["dish_rc"] * kap, "dd": g["ear_dish"] * kap, "rf": g["dish_rf"] * kap,
         "rr": g["dish_rr"] * kap, "rcf": g["dish_rcf"] * kap, "rimf": g["dish_rimf"]}
    d["ins"] = d["dd"] / math.tan(math.radians(g["dish_al"]))
    g["dish"] = d
    g["dish_kind"] = {1: None, -1: None}
    if g["ear_dish"] <= 0 or kap < 0.4:
        g["dish_why"] = "flat" if g["ear_dish"] <= 0 else "narrow"
        return
    g["dish_why"] = None
    width = lambda v: math.dist(ear_off(g, 1, v, rim), ear_off(g, -1, v, rim)) - 2 * d["rc"]
    v_lo = g["dish_v0"] * L
    d["vb"] = v_lo if width(v_lo) >= 0 else _root(width, v_lo, vc)
    d["vt"] = 0.98 * L if width(0.98 * L) >= 0 else _root(width, vc, 0.98 * L)
    unit = lambda t: (t[0] / math.hypot(*t), t[1] / math.hypot(*t))
    tan = lambda s, v: unit((ear_side_d(g, s, v), 1.0))
    neg = lambda t: (-t[0], -t[1])
    d["bottom"] = bezier_cap(ear_off(g, -1, d["vb"], rim), neg(tan(-1, d["vb"])), ear_off(g, 1, d["vb"], rim),
                             neg(tan(1, d["vb"])))
    d["top"] = bezier_cap(ear_off(g, 1, d["vt"], rim), tan(1, d["vt"]), ear_off(g, -1, d["vt"], rim), tan(-1, d["vt"]),
                          short=True)
    # a folded ear's dish ends rimf short of the fold line: two arcs (radius rcf) into a straight run parallel to the
    # line (one cubic would bulge far past a tilted line); each arc's centre on its side's offset by rim + rcf, rim +
    # rcf short of the line. Unless the straight top keeps rimf from the line anyway
    clear = max(to_fold(g, *bezier(d["top"], i / 200))[1] for i in range(201))
    corner = None
    if clear > -d["rimf"]:
        rcf, rimf = d["rcf"], d["rimf"]
        cen = {}
        for s in (1, -1):
            f = lambda v, s=s: to_fold(g, *ear_off(g, s, v, rim + rcf))[1] + rimf + rcf
            cen[s] = None if f(d["vb"] + 0.5) >= 0 else _root(f, d["vb"], 0.97 * L)
        if cen[1] is not None and cen[-1] is not None:
            CR, CL = ear_off(g, 1, cen[1], rim + rcf), ear_off(g, -1, cen[-1], rim + rcf)
            run = to_fold(g, *CR)[0] - to_fold(g, *CL)[0]
            corner = {"vr": cen[1], "vl": cen[-1], "cr": CR, "cl": CL, "run": run,
                      "er": from_fold(g, to_fold(g, *CR)[0], -rimf), "el": from_fold(g, to_fold(g, *CL)[0], -rimf),
                      "sr": ear_off(g, 1, cen[1], rim), "sl": ear_off(g, -1, cen[-1], rim)}
            if run < 0.5:
                corner = None
        d["corner"] = corner
        d["corner_needed"] = True
    else:
        d["corner"], d["corner_needed"] = None, False
    for s in (1, -1):
        folded = g["fold"] in ("both", "left" if s < 0 else "right")
        if not folded or not d["corner_needed"]:
            g["dish_kind"][s] = "straight"
        elif corner is not None:
            g["dish_kind"][s] = "corner"


def ear_frame(g, side):
    """Origin (root point on the head) and unit axes (ea across/outward, ev along, ew out of the front face) of one
    ear in the body frame. side +1: the ear on +X (seen from the front at -Y: right), -1: on -X."""
    gam = math.radians(g["ear_at"])
    r0, z0 = g["rH"] * math.sin(gam), g["zE"] + g["a3"] * math.cos(gam)
    o = (side * r0, 0.0, z0)
    ps, ln, tu = (math.radians(g[k]) for k in ("ear_splay", "ear_lean", "ear_turn"))

    def rot(v):
        x, y, z = v
        x, y = x * math.cos(tu) - y * math.sin(tu), x * math.sin(tu) + y * math.cos(tu)   # turn about z (own axis)
        y, z = y * math.cos(ln) + z * math.sin(ln), -y * math.sin(ln) + z * math.cos(ln)  # lean: top to +y (back)
        x, z = x * math.cos(ps) + z * math.sin(ps), -x * math.sin(ps) + z * math.cos(ps)  # splay: top outward
        return (x, y, z)
    ea, ev, ew = rot((1, 0, 0)), rot((0, 0, 1)), rot((0, -1, 0))
    if side < 0:  # mirror in X
        ea, ev, ew = ((-ea[0], ea[1], ea[2]), (-ev[0], ev[1], ev[2]), (-ew[0], ew[1], ew[2]))
    return o, ea, ev, ew


def to_body(frame, a, v, w):
    o, ea, ev, ew = frame
    return tuple(o[i] + a * ea[i] + v * ev[i] + w * ew[i] for i in range(3))


def fold_map(g, a, v, w):
    """Ear-local point after the fold. The fold line passes (0, fold_v) in the ear plane, rising outward at
    fold_tilt; the tip turns toward the front face (+w) about an axis fold_r above the front face."""
    bt = math.radians(g["fold_tilt"])
    d = (math.cos(bt), math.sin(bt))                 # line direction in (a, v)
    nperp = (-math.sin(bt), math.cos(bt))            # toward the tip
    v0 = g["fold_v"]
    s = a * nperp[0] + (v - v0) * nperp[1]           # distance beyond the line
    if s <= 0:
        return a, v, w
    along = a * d[0] + (v - v0) * d[1]
    wa = g["ear_t"] / 2 + g["fold_r"]                # axis height (ear mid-plane at w = 0)
    ph = math.radians(g["fold_ang"])
    rw = w - wa
    s2 = s * math.cos(ph) - rw * math.sin(ph)
    w2 = s * math.sin(ph) + rw * math.cos(ph) + wa
    return along * d[0] + s2 * nperp[0], v0 + along * d[1] + s2 * nperp[1], w2


def entry_depth(g, frame, a0, v0, w, da, dv, reach=60.0):
    """Distance along the in-plane direction (da, dv) from (a0, v0, w) until the point is inside the head."""
    if inside(g, to_body(frame, a0, v0, w)):
        return 0.0
    lo, hi = 0.0, None
    for i in range(1, 601):
        lam = reach * i / 600
        if inside(g, to_body(frame, a0 + da * lam, v0 + dv * lam, w)):
            hi = lam
            break
        lo = lam
    if hi is None:
        return reach
    for _ in range(40):
        mid = (lo + hi) / 2
        lo, hi = (lo, mid) if inside(g, to_body(frame, a0 + da * mid, v0 + dv * mid, w)) else (mid, hi)
    return hi


def surface_dist(g, p):
    """Distance from p to the outer surface in its r-z half-plane (positive inside)."""
    if "_prof" not in g:
        g["_prof"] = outline(g)[0][::4] + [(0.0, g["H"])]
    x, y, z = p
    r = math.hypot(x, y)
    best = None
    pts = g["_prof"]
    for (r0, z0), (r1, z1) in zip(pts, pts[1:]):
        dr, dz = r1 - r0, z1 - z0
        L2 = dr * dr + dz * dz
        s = 0.0 if L2 == 0 else max(0.0, min(1.0, ((r - r0) * dr + (z - z0) * dz) / L2))
        d = math.hypot(r - r0 - s * dr, z - z0 - s * dz)
        best = d if best is None else min(best, d)
    return best if inside(g, p) else -best


def pocket_samples(g, fr, d, c, shift, u_from, n=10):
    """Points on the pocket's side edges from depth u_from to its end: the channel (half-width wf) down to the catch,
    then the chamber (wf + bd) behind the 45 deg shoulder."""
    (da, dv), (ca, cv) = d, c
    wf, bd, fit = g["wf"], g["bd"], g["pocket_play"]
    w0, w1 = g["pocket_w"]
    u_end = g["uend"] + fit
    out = []
    for i in range(n + 1):
        u = u_from + (u_end - u_from) * i / n
        hw = wf + max(0.0, min(bd, u - g["ucat"] - fit))
        for sgn in (-1, 1):
            cc = -shift + sgn * hw
            for w in (w0, w1):
                out.append(to_body(fr, cc * ca + u * da, cc * cv + u * dv, w))
    return out


def ears(g):
    H, fit = g["H"], g["pocket_play"]                      # the pocket's play; the tongue carries ear_fit
    g["ear_L"] = L = g["ear_len"] * H
    g["ear_W"] = W = max(g["ear_w"] * L, g["ear_wmin"])
    g["wf"] = wf = g["wt"] / 2 + fit
    # the root: ear_base of the width, at least the pocket's mouth + 3 mm + the back chamfer at both sides (it widens
    # further below where the mouth needs it), at most the width: a root wider than W bends the lower part inward at
    # v = 0 (sin^neck: curvature without bound), and no round fits there
    ec = min(g["ear_ec"], 0.6 * ((1 - g["ear_asym"]) * W / 2) ** 2 / ((1 - g["ear_c"]) * L))
    g["ear_wb0"] = wb = min(W, max(g["ear_base"] * W, 2 * wf + 3.0 + 2 * ec))
    g["ear_wb"] = wb
    g["fold_v"] = g["fold_at"] * L
    ear_shape(g)
    te = g["ear_t"]
    w0, w1 = -te / 2 - fit, -te / 2 + g["tk"] + fit        # pocket thickness; the tongue lies flush with the back face
    g["pocket_w"] = (w0, w1)
    g["pocket"] = {}
    frames = {}
    for side in (1, -1):
        fr = ear_frame(g, side)
        o, ea, ev, ew = fr
        da, dv = -ea[2], -ev[2]                             # body -Z projected into the ear plane
        m = math.hypot(da, dv)
        da, dv = da / m, dv / m
        frames[side] = (fr, (da, dv), (-dv, da))            # across: +c outward
    # the tongue shifts inward (toward the head axis) until the wall beside its prongs is >= pocket_wall; it must stay
    # inside the ear's root width
    max_shift = max(0.0, wb / 2 - wf - 0.5)
    best = None
    for k in range(0, int(max_shift * 10) + 1):
        shift = k / 10
        u0 = 0.0
        for side in (1, -1):
            fr, d, c = frames[side]
            u0 = max(u0, max(entry_depth(g, fr, (-shift + sg * wf) * c[0], (-shift + sg * wf) * c[1], w, *d)
                             for sg in (-1, 1) for w in (w0, w1)) + 1.5)
        g["u0"], g["ucat"] = u0, u0 + g["lp"]
        g["uend"] = g["ucat"] + g["bd"] + g["bl"] + g["bd"] * math.sqrt(3)
        # the mouth (covered by the ear's root) has no wall, as every pocket: measure from 3 mm below the surface
        wall = min(surface_dist(g, p) for side in (1, -1) for p in pocket_samples(g, *frames[side], shift, u0 + 1.5))
        if best is None or wall > best[1]:
            best = (shift, wall, u0)
        if wall >= g["pocket_wall"]:
            best = (shift, wall, u0)
            break
    shift, wall, u0 = best
    g["tongue_shift"], g["pocket_side_wall"], g["u0"] = shift, wall, u0
    g["ucat"] = u0 + g["lp"]
    g["uend"] = g["ucat"] + g["bd"] + g["bl"] + g["bd"] * math.sqrt(3)
    for side in (1, -1):
        g["pocket"][side] = frames[side]
    # the two pockets must stay pocket_wall apart (round heads with ears close to the pole)
    pl = pocket_samples(g, *frames[1], shift, 0.0, n=6)
    pr = pocket_samples(g, *frames[-1], shift, 0.0, n=6)
    g["pocket_gap"] = min(math.dist(a, b) for a in pl for b in pr)
    # where the pocket's corners and the tongue's corners leave the head surface (u < 0: above the root point). The
    # tongue meets a steep head flank at a grazing angle, so its inner corner (toward the axis) leaves the head much
    # higher up than its outer one: 13 mm apart on a slender egg with 24 deg splay
    wtop = g["wt"] / 2 + g["pocket_play"] - 0.10            # the widest tongue: ear_fit 0.10
    fr, d, c = frames[1]                                    # both sides are mirror images
    mouth = [(sg, exit_u(g, fr, d, c, -shift + sg * wf, w)) for sg in (-1, 1) for w in (w0, w1)]
    tops = {sg: min(exit_u(g, fr, d, c, -shift + sg * wtop, w) for w in (-te / 2, -te / 2 + g["tk"])) - 1.0
            for sg in (-1, 1)}
    g["u_top"] = min(u for _, u in mouth) - 1.0             # the pocket's flat top, above the head everywhere
    g["u_tin"], g["u_tout"] = tops[-1], tops[1]             # the tongue's top edge, 1 mm above the surface at each side
    # the ear's root must cover the pocket's mouth, and the tongue's top must lie inside the ear (0.5 mm in), both
    # within the outline as the back chamfer and the front round move it in at their w. The mouth lies off the root's
    # middle (the tongue shifts inward for the wall, and its inner corner leaves a steep head higher up): the ear moves
    # by ear_shift along -a (toward the head's axis), so its root has the same room at both sides
    # Where the root is too narrow for that (splayed ears: the tongue stands at an angle to the ear, so the mouth and
    # the tongue's top spread across), the root widens in 0.05 mm steps up to 0.65 W; beyond, ear_at clamps
    da, dv = d
    ca, cv = c
    pts = [(-shift + sg * wf, u, w) for (sg, u), w in zip(mouth, [w0, w1, w0, w1])]
    pts += [(-shift + sg * wtop, tops[sg], w) for sg in (-1, 1) for w in (-te / 2, -te / 2 + g["tk"])]
    pts = [(cc * ca + u * da, cc * cv + u * dv, ear_inset(g, w)) for cc, u, w in pts]
    wb0, cap = g["ear_wb0"], max(g["ear_wb0"], 0.65 * W)
    for k in range(10000):
        g["ear_wb"] = min(cap, wb0 + 0.05 * k)
        outer = [ear_side(g, 1, v) - a - e for a, v, e in pts]
        inner = [a - ear_side(g, -1, v) - e for a, v, e in pts]
        if (min(outer) + min(inner)) / 2 >= 0.5 or g["ear_wb"] >= cap:
            break
    if g["ear_wb"] != wb0:
        ear_shape(g)
    vs = [v for _, v, _ in pts]
    g["ear_shift"] = es = (min(outer) - min(inner)) / 2
    # sink: the root edge reaches down to v = -sink, so every point of it lies inside the head
    sinks = []
    for side in (1, -1):
        fr = frames[side][0]
        sinks.append(max(entry_depth(g, fr, ear_side(g, sg, 0.0) - es, 0.0, w, 0.0, -1.0)
                         for sg in (-1, 1) for w in (-te / 2, te / 2)) + 1.0)
    g["ear_sink"] = max(sinks)
    g["mouth_room"] = min(outer) - es if min(vs) >= -g["ear_sink"] else -1.0


def lid_r_cav(g, z, inner=None):
    """Radius of the lid's cavity (print-ready: 45 deg shadow and ceiling cone) at height z; 0 where there is none."""
    inner = sections(g)["lid_inner"] if inner is None else inner
    cut = inner.intersection(LineString([(0, z), (g["b"] + 10, z)]))
    return 0.0 if cut.is_empty else cut.bounds[2]


def bosses(g):
    """The material round each ear pocket inside the hollow head: a block that reaches from the pocket out into the
    lid wall, with vertical sides and an underside that is a 45 deg plane rising from the wall towards the axis. Printed
    on the rim it grows out of the wall layer by layer; a boss hanging from the ceiling would start as an island in
    mid-air (its cone tip got PrusaSlicer support in the H1 fit test).

    In the vertical plane through the axis along `dir` (rho along dir, z up), shifted by `lat` across it, the block is
    (rho_in, top) - (rho_in, z_in) - (rho_a, z_a) - (rho_out, z_a) - (rho_out, top), extruded 2 half across. Its
    lowest edge (rho_a, z_a) lies 0.5 mm inside the wall; every pocket point keeps pocket_wall above the 45 deg face.
    boss_clear: the least gap between the underside and the collar top (zs + hc) at radii <= ro."""
    inner = sections(g)["lid_inner"]
    wall, top = g["pocket_wall"], g["H"] + 2.0
    g["boss"] = {}
    low = None
    for side in (1, -1):
        fr, d, c = g["pocket"][side]
        deep = pocket_samples(g, fr, d, c, g["tongue_shift"], g["u0"], n=4)
        pts = pocket_samples(g, fr, d, c, g["tongue_shift"], 0.0, n=16)
        cx = sum(p[0] for p in deep) / len(deep)
        cy = sum(p[1] for p in deep) / len(deep)
        m = math.hypot(cx, cy)
        ux, uy = cx / m, cy / m                             # radial direction of the pocket
        rho = [p[0] * ux + p[1] * uy for p in pts]
        lat = [-p[0] * uy + p[1] * ux for p in pts]         # across: dir turned +90 deg about Z
        lo, hi = min(lat) - wall, max(lat) + wall
        rho_in = min(rho) - wall
        lim = min(p[2] - math.sqrt(2) * wall + r for p, r in zip(pts, rho))   # z_a + rho_a <= lim

        def short(z):
            return z + lid_r_cav(g, z, inner) + 0.5 <= lim
        z = min(p[2] for p in pts)                          # the highest z_a that fits: walk down, then bisect
        while not short(z) and z > g["zs"]:
            z -= 0.25
        a, b = z, z + 0.25
        for _ in range(30):
            mid = (a + b) / 2
            a, b = (mid, b) if short(mid) else (a, mid)
        z_a = a
        rho_a = lid_r_cav(g, z_a, inner) + 0.5
        g["boss"][side] = {"dir": (ux, uy), "lat": (lo + hi) / 2, "half": (hi - lo) / 2, "rho_in": rho_in,
                           "z_in": z_a + rho_a - rho_in, "rho_a": rho_a, "z_a": z_a, "rho_out": g["b"] + 5.0,
                           "top": top}
        low = z_a if low is None else min(low, z_a)
        # the underside is lowest at the wall and rises inward: over the collar (r <= ro) it is lowest at ro
        clear = z_a + max(0.0, rho_a - g["ro"]) - (g["zs"] + g["hc"])
        g["boss_clear"] = clear if side == 1 else min(g["boss_clear"], clear)
    g["boss_low"] = low
    g["boss_at"] = g["ear_at"]


def boss_outline(bo):
    """The boss block's outline in its plane: (rho, z)."""
    return [(bo["rho_in"], bo["top"]), (bo["rho_in"], bo["z_in"]), (bo["rho_a"], bo["z_a"]), (bo["rho_out"], bo["z_a"]),
            (bo["rho_out"], bo["top"])]


def exit_u(g, fr, d, c, cc, w):
    """u at which the line (cc, w) along the tongue axis leaves the head going up (from the tongue's end, inside)."""
    (da, dv), (ca, cv) = d, c

    def ins(u):
        return inside(g, to_body(fr, cc * ca + u * da, cc * cv + u * dv, w))
    lo = g["uend"]
    hi = lo - 0.25
    while ins(hi) and hi > -80:
        lo, hi = hi, hi - 0.25
    for _ in range(30):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if ins(mid) else (lo, mid)
    return hi


def tongue_outline(g, fit=None):
    """Tongue outline in (c, u), c across from the tongue's centre line (+ outward), u along the tongue into the head:
    a closed polyline from the top inner corner around the outer prong to the slit, and back from the slit around the
    inner prong; the slit's round end is the arc from (sw/2, u0) through (0, u0 - sw/2) to (-sw/2, u0), between the
    returned `right` (ends at (sw/2, u0)) and `left` (starts at (-sw/2, u0)). The top edge is slanted, 1 mm above the
    head surface at each side. The plug star's tongue grown by pocket_play - fit per side: the catch face stays on the
    pocket shoulder's line, the end stops `fit` short of the pocket's end."""
    fit = g["ear_fit"] if fit is None else fit
    gr = g["pocket_play"] - fit
    hw, bd, bl, s2 = g["wt"] / 2 + gr, g["bd"], g["bl"], g["sw"] / 2
    uc, ue = g["ucat"] + gr, g["uend"] + gr
    prong = [(hw, uc), (hw + bd, uc + bd), (hw + bd, uc + bd + bl), (hw, ue), (s2, ue), (s2, g["u0"])]
    right = [(-hw, g["u_tin"]), (hw, g["u_tout"])] + prong
    left = [(-c, u) for c, u in reversed(prong)] + [(-hw, g["u_tin"])]
    return right, left


def pocket_outline(g):
    """Right half of the pocket outline in (c, u), from the mouth down to the floor (left half: c -> -c)."""
    pp, wf, bd = g["pocket_play"], g["wf"], g["bd"]
    uc, ue = g["ucat"] + pp, g["uend"] + pp
    return [(wf, g["u_top"]), (wf, uc), (wf + bd, uc + bd), (wf + bd, ue)]


# ---------------------------------------------------------------------------------------------------------- feet, tail

def tail_entry(g, rt, yc, zc):
    """Height where the 45 deg cone under the tail ball (apex down, tangent to the ball) enters the body, or None if
    it reaches its apex outside."""
    y0, z0 = yc + rt / math.sqrt(2), zc - rt / math.sqrt(2)
    for i in range(401):
        dz = rt / math.sqrt(2) * i / 400
        if y0 - dz <= r_out(g, z0 - dz):
            return z0 - dz
    return None


def tail_fit(g, rt, zc, floor):
    """Smallest sink (fraction of rt, >= 0.2) for which the cone enters the body above z = floor; None if > 1."""
    def ok(k):
        e = tail_entry(g, rt, r_out(g, zc) - k * rt, zc)
        return e is not None and e >= floor
    if ok(0.2):
        return 0.2
    if not ok(1.0):
        return None
    lo, hi = 0.2, 1.0
    for _ in range(30):
        mid = (lo + hi) / 2
        lo, hi = (lo, mid) if ok(mid) else (mid, hi)
    return hi


def feet_tail(g):
    b, zs = g["b"], g["zs"]
    g["foot"] = {k: g["foot_" + k] * b for k in ("ax", "ay", "az", "x", "y")}
    rt = g["tail_r"] * b
    if g["tail_support"]:
        # on the bed behind the lower part: the centre 0.6 rt high, so the bed cuts the ball where it leans 37 deg (a
        # contact circle of 0.8 rt; its cone ends 0.1 rt below the bed: the tail's profile stops at the bed), sunk
        # tail_support_sink * rt into the body at that height
        zc, sink = 0.6 * rt, g["tail_support_sink"]
        g["tail_part"], g["tail_c"], g["tail_rr"], g["tail_sink"] = "lower", (0.0, r_out(g, zc) - sink * rt, zc), rt, sink
        g["tail_ok"] = True
        return
    # wanted height tail_z * H; the ball keeps 2 mm off the seam: on the lower part its top stays below zs - 2, on the
    # lid its cone enters the body above zs + 1. The ball sinks into the body just as far as its 45 deg cone needs.
    want = g["tail_z"] * g["H"]
    low = (min(want, zs - 2 - rt), -1e9)
    lid = (max(want, zs + 1 + 1.2 * rt), zs + 1)
    cands = []
    for part, (zc, floor) in (("lower", low), ("lid", lid)):
        if zc - rt < 1 or zc + rt > g["zE"]:
            continue
        k = tail_fit(g, rt, zc, floor)
        if k is not None:
            cands.append((abs(zc - want) + (40 if k > 0.6 else 0), part, zc, k))
    if not cands:
        g["tail_ok"], g["tail_part"], g["tail_c"], g["tail_rr"], g["tail_sink"] = False, None, (0, 0, 0), rt, 0
        return
    _, part, zc, k = min(cands)
    sink = k + 0.05
    g["tail_part"], g["tail_c"], g["tail_rr"], g["tail_sink"] = part, (0.0, r_out(g, zc) - sink * rt, zc), rt, sink
    g["tail_ok"] = sink <= 0.7                          # beyond that the ball hardly shows: the page says so


# ---------------------------------------------------------------------------------------------------------- legs
S2 = math.sqrt(2)


def circle_fillet(c1, r1, c2, r2, rn, out):
    """The circle of radius rn outside two convex circles (c1, r1), (c2, r2) and tangent to both (the closing of their
    concave corner), on the side of out (a direction): its centre and the two tangent points."""
    dx, dy = c2[0] - c1[0], c2[1] - c1[1]
    d = math.hypot(dx, dy)
    d1, d2 = r1 + rn, r2 + rn
    x = (d * d + d1 * d1 - d2 * d2) / (2 * d)
    h = math.sqrt(d1 * d1 - x * x)
    ex, ey = dx / d, dy / d
    nx, ny = -ey, ex
    if nx * out[0] + ny * out[1] < 0:
        nx, ny = -nx, -ny
    f = (c1[0] + x * ex + h * nx, c1[1] + x * ey + h * ny)
    t1 = (c1[0] + r1 * (f[0] - c1[0]) / d1, c1[1] + r1 * (f[1] - c1[1]) / d1)
    t2 = (c2[0] + r2 * (f[0] - c2[0]) / d2, c2[1] + r2 * (f[1] - c2[1]) / d2)
    return f, t1, t2


def paw_layout(L):
    """The paw's outline in its plane (w across, z up; the bed z = 0 cuts the heel circle at 45 deg) as arcs and lines,
    CCW from the heel's left tangent point: [("arc", centre, r, p0, p1, ccw) | ("line", p0, p1)]. Heel circle and palm
    circle joined by their outer tangents, three toe lobes on the palm, every concave corner closed by a notch arc (the
    closing of the union by rn, as the reference model makes it with offsets)."""
    pw, ph = L["paw_w"], L["paw_h"]
    Rh, Rt, rt, dl, rn = PAW["heel"] * pw, pw / 2, PAW["toe_r"] * pw, PAW["toe_out"] * pw, PAW["notch"] * pw
    zh, Dl = Rh / S2, Rt - rt + dl
    zt = ph - Rt - dl
    lean = math.asin((Rt - Rh) / (zt - zh))
    lobes = [(Dl * math.cos(math.radians(al)), zt + Dl * math.sin(math.radians(al)), al) for al in PAW["lobes"]]
    P = dict(Rh=Rh, zh=zh, Rt=Rt, zt=zt, rt=rt, Dl=Dl, rn=rn, lean=math.degrees(lean), lobes=lobes)
    ch, cp = (0.0, zh), (0.0, zt)

    def on(c, r, ang):
        return (c[0] + r * math.cos(ang), c[1] + r * math.sin(ang))
    hr, hl = on(ch, Rh, -lean), on(ch, Rh, math.pi + lean)
    pr, pl = on(cp, Rt, -lean), on(cp, Rt, math.pi + lean)
    # the boundary along the top, right to left: the palm, each lobe, and between two lobes the palm again where it
    # shows (their outer crossing lies inside the palm circle: the lobes stand out by dl only) or else nothing; every
    # concave corner closed by a notch circle. out: the notch's side (a palm-lobe notch lies on the lobe's side toward
    # the corner, along the turn's tangent there)
    def crossing_r(c1, c2):
        d = math.hypot(c2[0] - c1[0], c2[1] - c1[1])
        h = math.sqrt(max(0.0, rt * rt - d * d / 4))
        mx, my = (c1[0] + c2[0]) / 2 - cp[0], (c1[1] + c2[1]) / 2 - cp[1]
        return math.hypot(mx, my) + h
    order = list(reversed(lobes))                              # 40, 90, 140
    seq = [("palm", None)]
    for i, (x, z, al) in enumerate(order):
        seq.append(("lobe", (x, z, al)))
        if i + 1 < len(order) and crossing_r((x, z), order[i + 1][:2]) < Rt:
            seq.append(("palm", None))
    seq.append(("palm", None))
    circ = lambda e: (cp, Rt) if e[0] == "palm" else ((e[1][0], e[1][1]), rt)
    notches = []
    for e1, e2 in zip(seq, seq[1:]):
        if e1[0] == "lobe" and e2[0] == "lobe":
            out = ((e1[1][0] + e2[1][0]) / 2 - cp[0], (e1[1][1] + e2[1][1]) / 2 - cp[1])
        elif e2[0] == "lobe":                                  # palm, then the lobe: the corner before it
            a = math.radians(e2[1][2])
            out = (math.sin(a), -math.cos(a))
        else:                                                  # the lobe, then the palm: the corner after it
            a = math.radians(e1[1][2])
            out = (-math.sin(a), math.cos(a))
        (c1, r1), (c2, r2) = circ(e1), circ(e2)
        notches.append(((c1, r1), circle_fillet(c1, r1, c2, r2, rn, out)))
    segs = [("arc", ch, Rh, hl, hr, True), ("line", hr, pr)]
    start = pr
    for (c, r), (f, t1, t2) in notches:
        segs.append(("arc", c, r, start, t1, True))
        segs.append(("arc", f, rn, t1, t2, False))
        start = t2
    segs.append(("arc", cp, Rt, start, pl, True))
    segs.append(("line", pl, hl))
    P["segs"] = segs
    return P


def paw_domes(L, P, which):
    """Domes of the paw: "pads" (sole) or "toes" (back): [(cw, cz, fa, fb, rot, h)], rot the turn (deg) of the fb
    axis from +z toward -w (the lobe's direction is rot + 90), h the wanted height."""
    pw = L["paw_w"]
    out = []
    if which == "pads":
        fa, fb = PAW["bean"]
        for _, _, al in P["lobes"]:
            d = P["Dl"] - PAW["bean_in"] * pw
            out.append((d * math.cos(math.radians(al)), P["zt"] + d * math.sin(math.radians(al)), fa * pw, fb * pw,
                        al - 90, L["pad_h"]))
        span = P["zt"] - P["zh"]
        ha, hb = PAW["heel_pad"]
        out.append((0.0, P["zh"] + PAW["heel_at"] * span, ha * pw, hb * span, 0.0, L["pad_h"]))
    else:
        fa, fb = PAW["toe"]
        for _, _, al in P["lobes"]:
            d = P["Dl"] - PAW["toe_in"] * pw
            out.append((d * math.cos(math.radians(al)), P["zt"] + d * math.sin(math.radians(al)), fa * pw, fb * pw,
                        al - 90, L["toe_h"]))
    return out


def dome_axes(fa, fb, h):
    """An ellipsoid cap of footprint semi-axes fa x fb that meets its face at 45 deg (or less) and is at most h high:
    the ellipsoid's semi-axes A = fa*sqrt2, B = fb*sqrt2, C (normal to the face, C <= min(A, B)); its centre lies
    C/sqrt2 under the face."""
    A, B = fa * S2, fb * S2
    return A, B, min(h / (1 - 1 / S2), A, B)


def leg_rod_half(L, z):
    """Half-width of the rod's section at height z (teardrop: a circle Rl about the axis line, 45 deg flanks down to a
    flat bottom |w| <= wb), 0 outside."""
    a, wb, Rl = L["a"], L["wb"], L["Rl"]
    zt = (a - wb) / 2                                   # the flanks' tangent points
    if z < 0 or z > a + Rl:
        return 0.0
    if z <= zt:
        return wb + z
    return math.sqrt(max(0.0, Rl * Rl - (z - a) ** 2))


def slot_back(L, y):
    """The back boundary (x relative to the joint axis) of the slot S at height y above the axis: the wall x = -(Rs + cf)
    below the axis, the arc Rs + cf up to 135 deg, then the 45 deg line."""
    R = L["Rs"] + L["cf"]
    if y <= 0:
        return -R
    if y <= R / S2:
        return -math.sqrt(R * R - y * y)
    return y - R * S2


def legs(g):
    """The chain legs' sizes and places (bunny_spec.md "Legs"), g["leg"] (also without legs: the master's rows need the
    fitted hip axis). Frame of a leg: u = -y forward, w = x - side * xs across, z up. The hip axis lies u = A in front of the bunny's axis: the least
    distance that keeps the body clear of the hip's slot by leg_clear (the slot is cut in the band |w| <= wt/2 + cf up to
    hip_top over the axis; the body's front there: sqrt(r_out(z)^2 - xin^2) at the band's inner edge xin)."""
    s = g["H"] / 150.0
    sj = max(s, g["leg_sjmin"])
    a, wt, c = g["leg_a"] * sj, g["leg_wt"] * sj, g["leg_c"]
    cf = c + g["leg_cx"]
    L = dict(s=s, sj=sj, a=a, wt=wt, c=c, cf=cf, e0=g["leg_e0"], rp=g["leg_rp"] * max(sj, 1.0),
             hp=g["leg_hp"] * max(sj, 1.0), Rs=a)
    # the cheeks and the knuckle's middle behind the slot meet within the first layer (z 0.2): where the cheeks were islands
    # for two layers, PrusaSlicer's grid put supports beside their tips. The innermost cheek face cuts the sphere at
    # the bed at less than 45 deg as soon as Rk^2 >= 2 a^2 + (wt/2 + cf)^2
    L["Rk"] = math.sqrt((a - 0.2) ** 2 + (a + cf) ** 2 + (wt / 2 + cf) ** 2) + 0.02
    L["Rcam"] = g["leg_cam"] * a
    L["wb"] = wt / 2 - L["e0"]
    L["Rl"] = (a + L["wb"]) / S2                                 # the flanks continue the tongue's chamfers
    L["pitch"] = max(g["leg_pitch"] * s, 2 * (L["Rk"] + cf) + 1.4)
    L["top_ang"] = 135.0 - math.degrees(math.acos(a / L["Rcam"]))  # the cam line meets the circle Rcam
    L["lim"] = math.sqrt((L["Rk"] + cf) ** 2 - a * a) + 0.5      # the tongue's side chamfers end there
    L["r0"] = L["rp"] - cf + c * S2                              # the socket at the cheek face
    L["hip_top"] = L["Rk"] + g["leg_hip_top"]
    L["paw_w"], L["paw_h"] = g["paw_w"] * s, g["paw_h"] * s
    L["paw_t"] = max(g["paw_t"] * s, g["paw_tmin"])
    L["neck"], L["rf"] = g["paw_neck"] * s, g["paw_rf"] * s
    L["pad_h"], L["toe_h"] = g["pad_h"], g["toe_h"]
    L["xs"] = L["paw_w"] / 2 + g["leg_gap"] * s
    L["clear"] = 0.3
    # hip axis: the body clear of the slot's back boundary in the band
    xin = L["xs"] - wt / 2 - cf
    best = -1e9
    n = 1200
    for i in range(n + 1):
        z = (a + L["hip_top"]) * i / n
        r = r_out(g, z)
        if r > xin:
            best = max(best, math.sqrt(r * r - xin * xin) - slot_back(L, z - a))
    L["A"] = best + L["clear"]
    L["uj"] = [L["A"] + k * L["pitch"] for k in range(3)]     # hip, knee, ankle
    L["ub"] = L["uj"][2] + L["Rk"] + cf + L["neck"]             # the paw's back face (the sole at ub + paw_t)
    L["paw"] = P = paw_layout(L)
    L["pads"], L["toes"] = paw_domes(L, P, "pads"), paw_domes(L, P, "toes")
    # the hip's rod runs from the bunny's axis (u = 0, inside the lower part: the cavity cut takes what lies in it)
    L["rod_inside"] = min(r_out(g, z) - (L["xs"] + leg_rod_half(L, z))
                          for z in [(a + L["Rl"]) * i / 200 for i in range(201)])
    L["length"] = L["ub"] + L["paw_t"]                         # the sole's distance from the bunny's axis
    g["leg"] = L


# ---------------------------------------------------------------------------------------------------------- checks

def face_leans(poly, beds=()):
    """[(lean, (p, q))] for every boundary segment of a half-section polygon that prints standing as it is: the lean
    from vertical of a downward-facing face (90 = flat ceiling; 0 for vertical and upward faces). Horizontal faces at a
    bed height are skipped, so is the axis."""
    res = []
    for pg in getattr(poly, "geoms", [poly]):
        if pg.is_empty:
            continue
        pg = orient(pg, 1.0)                              # exterior CCW: the outward normal of (dx, dz) is (dz, -dx)
        for ring in [pg.exterior] + list(pg.interiors):
            c = list(ring.coords)
            for p, q in zip(c, c[1:]):
                dx, dz = q[0] - p[0], q[1] - p[1]
                L = math.hypot(dx, dz)
                if L < 1e-9 or max(p[0], q[0]) < 1e-6:
                    continue
                if abs(dz) < 1e-9 and dx > 0 and any(abs(p[1] - b) < 1e-6 for b in beds):
                    continue
                res.append((math.degrees(math.asin(min(1.0, dx / L))) if dx > 0 else 0.0, (p, q)))
    return res


def leans(pts, outward):
    """Max lean from vertical (deg) of a polyline that prints growing up: outward=True for an outer surface (it
    overhangs where it widens going up), False for a cavity wall (it overhangs where it narrows going up)."""
    worst = 0.0
    for (r0, z0), (r1, z1) in zip(pts, pts[1:]):
        dz, dr = z1 - z0, r1 - r0
        if dz <= 1e-12:
            continue
        grow = dr if outward else -dr
        if grow > 0:
            worst = max(worst, math.degrees(math.atan2(grow, dz)))
    return worst


def checks(g):
    out, seam = outline(g)
    cav = lid_cavity_full(g)
    lid_in = [(r, z) for r, z in shadow45(cav[3:]) if z <= g["z_ap"] - r + 1e-9]
    res = {
        "lower outside (print up)": leans(out[1:seam + 1], True),
        "lid outside (print on rim)": leans(out[seam:], True),
        "lid cavity (print on rim)": leans(lid_in, False),
        "lid rim wall": g["rim"],
        "pocket side wall": g["pocket_side_wall"],
        "leg wall (keyed pins)": g["leg_wall"],
        "boss over the collar": g["boss_clear"],
        "tongue shift": g["tongue_shift"],
        "gap between pockets": g["pocket_gap"],
        "mouth covered by the ear": g["mouth_room"],
        "ear root used / wanted": g["ear_at"] - g["ear_at_wanted"],
    }
    if g["style"] == "round":
        res["shoulder lean"] = g["shoulder_lean"]
    S = sections(g)
    res["lower section (all faces)"] = max(a for a, _ in face_leans(S["lower"], (0.0,)))
    res["lid section (all faces)"] = max(a for a, _ in face_leans(S["lid"], (g["zs"],)))
    probs = []
    if max(res["lower section (all faces)"], res["lid section (all faces)"]) > 45.05:
        probs.append("section overhang")
    if res["lid outside (print on rim)"] > 45.05:
        probs.append("head underside")
    if g["rim"] < g["min_wall"]:
        probs.append("rim")
    if 2 * g["ri"] < g["min_open"] - 1e-6:
        probs.append("opening")
    if g["style"] == "round" and g["shoulder_lean"] > g["max_shoulder"] + 0.05:
        probs.append("shoulder")
    if g["pocket_side_wall"] < g["pocket_wall"] - 1e-9 or g["pocket_gap"] < g["pocket_wall"]:
        probs.append("pocket")
    if g["mouth_room"] < 0.5 - 1e-9:
        probs.append("mouth")
    if g["boss_clear"] < g["boss_gap"] - 1e-9:
        probs.append("boss")
    if not g["tail_ok"]:
        probs.append("tail sunk")
    if g["legs"]:
        res["leg rod inside the body"] = g["leg"]["rod_inside"]
        if g["leg"]["rod_inside"] < 0.5:
            probs.append("legs")
    return res, probs


def rev(poly, angle=2 * math.pi):
    return 0.0 if poly.is_empty else poly.area * poly.centroid.x * angle


def volumes(g):
    """Bodies of revolution only (without bayonet grooves, pins, ears, pockets, bosses, feet, tail)."""
    S = sections(g)
    return {"lower_body": rev(S["lower"]), "lid_body": rev(S["lid"])}, S


def report(g):
    V, _ = volumes(g)
    res, probs = checks(g)
    st = g["style"]
    print(f"{st}  H {g['H']:g}  belly D {2 * g['b']:.1f}  split {g['zs']:.1f}  base D {2 * g['rf']:.1f} "
          f"({100 * g['rf'] / g['b']:.0f} %, wanted {100 * g['base']:.0f} %, ellipse {g['base_lean']:.1f} deg)  "
          f"opening D {2 * g['ri']:.1f}  rb {g['rb']:.3f}")
    if g["clamped"]:
        print(f"  clamp ({' + '.join(g['clamp_why'])}): {g['clamped']} {g[g['clamped'] + '_wanted']:.3f} -> "
              f"{g[g['clamped']]:.3f}")
    if st == "round":
        print(f"  neck D {2 * g['rN']:.1f} at {g['zN']:.1f}  head D {2 * g['rH']:.1f} at {g['zE']:.1f}  "
              f"flare h {g['hf']:.1f}  shoulder h {g['hs']:.1f}")
    print(f"  ears L {g['ear_L']:.1f} W {g['ear_W']:.1f} root {g['ear_wb']:.1f}  at {g['ear_at']:g} deg  sink "
          f"{g['ear_sink']:.1f}  tongue {g['uend']:.1f} (prongs from {g['u0']:.1f})")
    bo = g["boss"][1]
    print(f"  boss {bo['rho_in']:.1f}..{bo['rho_a']:.1f} x {2 * bo['half']:.1f}, 45 deg from z {bo['z_a']:.1f} to "
          f"{bo['z_in']:.1f}  tail r {g['tail_rr']:.1f} at z "
          f"{g['tail_c'][2]:.1f} ({g['tail_part']}) sunk {g['tail_sink']:.2f} r")
    if g["legs"]:
        L = g["leg"]
        print(f"  legs at x +-{L['xs']:.2f}: hip {L['A']:.2f} in front, pitch {L['pitch']:.2f}, a {L['a']:.2f}, knuckle R "
              f"{L['Rk']:.2f}, rod R {L['Rl']:.2f}; paw {L['paw_w']:.1f} x {L['paw_h']:.1f} x {L['paw_t']:.1f}, sole at "
              f"{L['length']:.1f}")
    for k, v in res.items():
        print(f"  {k:28s} {v:8.2f}")
    for k, v in V.items():
        print(f"  {k:12s} {v:14.1f} mm3")
    print("  problems:", ", ".join(probs) or "none")
    return V, probs


if __name__ == "__main__":
    args = dict((a.split("=") + [""])[:2] for a in sys.argv[1:])
    p = {k: (v if k in ("style", "fold", "feet") else float(v)) for k, v in args.items()}
    report(derive(p))
