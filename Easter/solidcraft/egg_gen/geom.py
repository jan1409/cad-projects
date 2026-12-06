"""Numbers of the Easter egg (smooth + bayonet): parameters, derived sizes, r-z sections and expected volumes.

The egg is two half-ellipses meeting at the widest point z = zs (the split plane). Every part is a solid of revolution
or a revolved/extruded piece of one, so volumes follow from r-z sections (Pappus). Run: .venv python geom.py
"""
import math
import sys

from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

DEFAULTS = {
    "H": 100.0,     # total height
    "k": 0.75,      # width / height
    "s": 0.42,      # split (widest point) height / H
    "d": 0.0,       # pattern depth (0: smooth)
    "t": 1.6,       # wall
    "aov": 45.0,    # max overhang from vertical, deg
    "acl": 48.0,    # max lean of the fins' leading edges on the lower half (twist on the 45 deg foot cone), deg
    "hc": 8.0,      # collar height above the split
    "tc": 2.6,      # collar radial thickness
    "cr": 0.25,     # radial clearance collar - lid bore
    "cz": 0.3,      # axial clearance pin - groove flanks
    "cg": 0.3,      # clearance pin tip - groove floor
    "cs": 0.3,      # side clearance pin - slot / end stop
    "hp": 1.0,      # pin depth (radial)
    "hpz": 1.6,     # pin tip height (axial)
    "wp": 6.0,      # pin width (tangential, at the bore)
    "zp": 3.5,      # pin centre above the split
    "lock": 40.0,   # turn to lock, deg
    "np": 3,        # pins
    "di": 0.2,      # detent: bump reaches this far past the pin tip
    "rd": 0.8,      # detent bump radius
    "dg": 0.1,      # detent: gap between bump and the locked pin
    "hw": 1.0,      # lower cavity chamfer ends this far below the split
    "ce": 0.5,      # lid bore entry chamfer (also the elephant foot)
    "cc": 0.6,      # collar top lead-in chamfer
    "pr": 0.3,      # pin root inside the lid wall (overlap)
    "nf": 36,       # fins: count (a multiple of np)
    "tw": 110.0,    # fins: turn over the height H, deg (positive: counter-clockwise going up); |tw| <= twmax
    "wf": 2.0,      # fin width
    "gf": 1.0,      # gap between the fins where they meet the cap
}
FINS = {"d": 2.5}  # the "Rippen" row: the other parameters as DEFAULTS
N_ELL = 4000  # points per ellipse arc in the r-z sections


def derive(p=None):
    q = dict(DEFAULTS)
    q.update(p or {})
    g = dict(q)
    ta = math.tan(math.radians(q["aov"]))
    g["b"] = b = q["k"] * q["H"] / 2
    g["zs"] = zs = q["s"] * q["H"]
    g["a1"] = a1 = zs
    g["a2"] = a2 = q["H"] - zs
    g["R0"] = R0 = b - q["d"]
    g["tht"] = tht = math.atan(b / (a1 * ta))
    g["rt"] = b * math.sin(tht)
    g["zt"] = zs - a1 * math.cos(tht)
    g["rf"] = g["rt"] - g["zt"] * ta
    g["thtc"] = thtc = math.atan(R0 / (a1 * ta))                 # core foot (the pattern base): its own tangent cone
    g["rtc"] = R0 * math.sin(thtc)
    g["ztc"] = zs - a1 * math.cos(thtc)
    g["rfc"] = g["rtc"] - g["ztc"] * ta
    g["rcap"] = q["nf"] * (q["wf"] + q["gf"]) / (2 * math.pi)      # fins merge into a smooth cap inside this radius
    # twist rate tau = tw / H: fin side faces lean atan(r tau) <= aov at the widest point; a fin's leading edge on the
    # lower half (its descending side meets the envelope, slope dr/dz) leans atan(sqrt(slope^2 + (r tau)^2)) <= acl,
    # steepest near the top of the foot cone (sampled from theta = tht to the widest point, as Easter/web/src/egg.js)
    tc, tau = math.tan(math.radians(q["acl"])), ta / b
    for i in range(91):
        th = tht + (math.pi / 2 - tht) * i / 90
        slope = b * math.cos(th) / (a1 * math.sin(th))
        tau = min(tau, math.sqrt(max(0.0, tc * tc - slope * slope)) / (b * math.sin(th)))
    g["twmax"] = math.degrees(q["H"] * tau)
    g["hb"] = hb = q["hc"] + q["cz"]
    g["A2"] = A2 = a2 - q["t"]
    g["B2"] = B2 = R0 - q["t"]
    g["rb"] = rb = B2 * math.sqrt(1 - (hb / A2) ** 2)          # lid bore = cavity ellipse at the bore top
    g["thb"] = math.acos(-hb / A2)
    g["ro"] = ro = rb - q["cr"]
    g["ri"] = ri = ro - q["tc"]
    g["rg"] = rb - q["hp"] - q["cg"]
    g["A1"] = A1 = a1 - q["t"]
    g["B1"] = B1 = R0 - q["t"]
    g["thc"] = thc = math.atan(A1 / B1) + math.asin((ri - q["hw"]) / math.hypot(A1, B1))
    g["rc"] = B1 * math.sin(thc)
    g["zc"] = zs - A1 * math.cos(thc)
    g["thi"] = 2 * math.atan(A2 / B2)
    g["dp"] = q["wp"] / 2 / rb
    g["de"] = (q["wp"] / 2 + q["cs"]) / ro
    g["dst"] = q["cs"] / ro
    g["zlb"] = zs + q["zp"] - q["hpz"] / 2 + q["cg"] - q["cz"]
    g["hlb"] = q["hpz"] - 2 * q["cg"] + 2 * q["cz"]
    g["rdc"] = rb - q["hp"] + q["di"] - q["rd"]
    g["phid"] = g["dp"] + (q["rd"] + q["dg"]) / g["rdc"]
    return g


def ellipse(B, A, zc, th0, th1, n=N_ELL):
    """Points (r, z) = (B sin th, zc - A cos th), th from th0 to th1 (radians)."""
    return [(B * math.sin(th0 + (th1 - th0) * i / n), zc - A * math.cos(th0 + (th1 - th0) * i / n)) for i in range(n + 1)]


def sections(g):
    zs, H, t = g["zs"], g["H"], g["t"]
    S = {}
    S["outer_lower"] = Polygon([(0, zs), (0, 0), (g["rfc"], 0)] + ellipse(g["R0"], g["a1"], zs, g["thtc"], math.pi / 2))
    S["collar"] = Polygon([(g["ri"], zs - 0.5), (g["ro"], zs - 0.5), (g["ro"], zs + g["hc"] - g["cc"]),
                           (g["ro"] - g["cc"], zs + g["hc"]), (g["ri"], zs + g["hc"])])
    S["cavity_lower"] = Polygon(ellipse(g["B1"], g["A1"], zs, 0, g["thc"]) +
                                [(g["ri"], zs - g["hw"]), (g["ri"], zs + g["hc"] + 1), (0, zs + g["hc"] + 1)])
    S["lower"] = unary_union([S["outer_lower"], S["collar"]]).difference(S["cavity_lower"])
    k = g["ro"] + 1 - g["rb"] + g["hp"]
    zp = zs + g["zp"]
    S["leg"] = Polygon([(g["rg"], zp - g["hpz"] / 2 + g["cg"] - g["cz"]), (g["rg"], zp + g["hpz"] / 2 - g["cg"] + g["cz"]),
                        (g["ro"] + 1, zp + g["hpz"] / 2 + k + g["cz"]), (g["ro"] + 1, zp - g["hpz"] / 2 - k - g["cz"])])
    S["slot"] = box(g["rg"], g["zlb"], g["ro"] + 1, zs + g["hc"] + 1)
    S["outer_upper"] = Polygon([(0, H), (0, zs)] + ellipse(g["R0"], g["a2"], zs, math.pi / 2, math.pi))
    S["lid_inner"] = Polygon([(0, zs + g["A2"]), (0, zs - 1), (g["rb"] + g["ce"] + 1, zs - 1), (g["rb"], zs + g["ce"])] +
                             ellipse(g["B2"], g["A2"], zs, g["thb"], g["thi"]))
    S["lid"] = S["outer_upper"].difference(S["lid_inner"])
    S["pin"] = Polygon([(g["rb"] + g["pr"], zp - g["hpz"] / 2 - g["hp"] - g["pr"]), (g["rb"] - g["hp"], zp - g["hpz"] / 2),
                        (g["rb"] - g["hp"], zp + g["hpz"] / 2), (g["rb"] + g["pr"], zp + g["hpz"] / 2 + g["hp"] + g["pr"])])
    return S


def r_env(g, z, core=False):
    """Radius of the envelope (b, with its foot cone) or of the core (R0, with its own foot cone) at height z."""
    R, rf, zt = (g["R0"], g["rfc"], g["ztc"]) if core else (g["b"], g["rf"], g["zt"])
    if z < zt:
        return rf + z * math.tan(math.radians(g["aov"]))
    a = g["a1"] if z < g["zs"] else g["a2"]
    u = (z - g["zs"]) / a
    return R * math.sqrt(max(0.0, 1 - u * u))


def star_area(g, r1, r2):
    """Area of the fin profile (cap disk rcap + nf strips of width wf) inside the annulus r1..r2."""
    if r2 <= r1:
        return 0.0
    w, rc = g["wf"], g["rcap"]

    def strip(r):  # one half-strip |y| <= w/2, x >= 0, inside the disk r
        return 0.0 if r <= w / 2 else (w / 2) * math.sqrt(r * r - w * w / 4) + r * r * math.asin(w / (2 * r))
    a = math.pi * max(0.0, min(r2, rc) ** 2 - r1 ** 2)
    lo = max(r1, rc)
    if r2 > lo:
        a += g["nf"] * (strip(r2) - strip(lo))
    return a


def fins_volume(g, z0, z1):
    """Volume of (twisted fin profile) ∩ envelope outside the core between z0 and z1: every horizontal slice of the
    twisted profile is the profile turned, so the twist does not change the volume."""
    from scipy.integrate import quad
    pts = sorted({min(max(z, z0), z1) for z in (g["zt"], g["ztc"], g["zs"])})
    f = lambda z: star_area(g, r_env(g, z, core=True), r_env(g, z))
    return quad(f, z0, z1, points=pts, limit=1000, epsabs=1e-6, epsrel=1e-11)[0]


def rev(poly, angle=2 * math.pi):
    """Volume of a revolved r-z section (Pappus)."""
    return 0.0 if poly.is_empty else poly.area * poly.centroid.x * angle


def volumes(g):
    S = sections(g)
    n = g["np"]
    V = {}
    V["outer_lower"] = rev(S["outer_lower"])
    V["lower_body"] = rev(S["lower"])                              # outer + collar - cavity, before the bayonet
    leg_only = S["lower"].intersection(S["leg"])
    leg_slot = S["lower"].intersection(unary_union([S["leg"], S["slot"]]))
    span_leg = g["dp"] + g["dst"] + math.radians(g["lock"]) - g["de"]  # leg alone up to the slot
    V["grooves"] = n * (rev(leg_only, span_leg) + rev(leg_slot, 2 * g["de"]))
    disk = Point(g["rdc"], 0).buffer(g["rd"], 2048)
    seg = disk.difference(Point(0, 0).buffer(g["rg"], 8192))
    V["detents"] = n * seg.area * g["hlb"]
    V["lower"] = V["lower_body"] - V["grooves"] + V["detents"]
    V["outer_upper"] = rev(S["outer_upper"])
    V["lid_body"] = rev(S["lid"])
    V["pins"] = n * rev(S["pin"].intersection(box(0, 0, g["rb"], g["H"])), 2 * g["dp"])
    V["lid"] = V["lid_body"] + V["pins"]
    if g["d"] > 0:  # the "Rippen" row: fins between the core and the envelope
        V["fins_lower"] = fins_volume(g, 0, g["zs"])
        V["fins_upper"] = fins_volume(g, g["zs"], g["H"])
        V["lower"] += V["fins_lower"]
        V["lid"] += V["fins_upper"]
    return V, S


def report(g):
    V, S = volumes(g)
    print(f"H {g['H']:g}  b {g['b']:.3f}  zs {g['zs']:.3f}  foot D {2 * g['rf']:.2f}  opening D {2 * g['ri']:.2f}")
    print(f"rb {g['rb']:.4f}  ro {g['ro']:.4f}  ri {g['ri']:.4f}  rg {g['rg']:.4f}  rdc {g['rdc']:.4f}")
    print(f"core foot D {2 * g['rfc']:.2f}  cap r {g['rcap']:.2f}  twist max {g['twmax']:.1f} deg")
    print(f"lower chamfer from ({g['rc']:.3f}, {g['zc']:.3f})  lid ceiling cone from th {math.degrees(g['thi']):.2f} deg")
    print(f"walls: groove floor {g['rg'] - g['ri']:.2f}  lid rim {g['b'] - g['d'] - g['rb'] - g['ce']:.2f}  "
          f"collar above leg {g['hc'] - (g['zp'] + g['hpz'] / 2 + g['ro'] - g['rb'] + g['hp'] + g['cz']):.2f}")
    for k, v in V.items():
        print(f"  {k:12s} {v:14.3f}")
    return V


if __name__ == "__main__":
    args = dict((a.split("=") + [""])[:2] for a in sys.argv[1:])
    fins = args.pop("fins", None) is not None
    report(derive({**(FINS if fins else {}), **{k: float(v) for k, v in args.items()}}))
