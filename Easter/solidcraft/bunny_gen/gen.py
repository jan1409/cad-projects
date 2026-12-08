"""SolidCraft master of the parametric Easter bunny (H2): stage files s1_params.json ... s5_finish.json and all.json.

Bodies: Unterteil (lower part with collar, keyed grooves, detents, feet, tail), Deckel (head with keyed pins, ear
pockets in their boss blocks), Ohr_rechts, Ohr_links (flat ears with inner-ear recess, optional fold, barbed tongue).
Configuration rows "Ei-Hase" (egg body, left ear folded, feet) and "Kugelkopf" (round head, straight ears, no feet).

Every point is an expression over the parameters, and the profile arcs are equation curves, so the design follows a
parameter change. Some numbers are not closed-form: geom.py finds them by search (ear root clamp, root sink, tongue
shift and depths, boss blocks, tail place). They are parameters too ("fitted", see FITTED), set per row; after other
changes, take them from geom.py: `python gen.py --params H=120 style=round` prints a params file for
`solidcraft-cli run --in easter_bunny.sc --params-file p.json`. check_sc.py does that for every parameter set.

The ears are built flat in their own frame (a across, v along, w out of the front face = -Y, root point at the
origin; the left ear in the frame mirrored in X), folded there, then turned into place: about Z by the turn, about X
by the lean, about Y by the splay (geom.ear_frame), and moved to the root point. A rotation axis must be a fixed
vector in SolidCraft, so the fold line is first turned onto the X axis (about Y by the fold tilt) and back after.

Print faces (body.print_face, for exports laid on them) hold in both rows: the lid's rim is the blank cylinder's face,
not a style revolve's, and a folded ear's tip comes from a copy, so the base's back face keeps the plain name of the
ear's start face, as on a straight ear.

  .venv/Scripts/python.exe gen.py            write the stage files (check_sc.py builds and checks)
  .venv/Scripts/python.exe gen.py --params style=round H=120 > p.json
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geom  # noqa: E402

TOL = 0.001                     # equation curve tolerance, mm
SIDES = (1, -1)                 # +1: the ear on +X (right, seen from the front at -Y), -1: on -X
SN = {1: "rechts", -1: "links"}
SK = {1: "r", -1: "l"}
ROWS = {"Ei-Hase": {"style": "egg"}, "Kugelkopf": {"style": "round"}}
stages = {}
cur = None


def stage(name):
    global cur
    cur = stages.setdefault(name, [])


def add(c, p):
    cur.append({"command": c, "params": p})


def par(name, expr, comment, unit=None):
    p = {"name": name, "expression": expr, "comment": comment}
    if unit is not None:
        p["unit"] = unit
    add("parameters.add", p)


def r6(x):
    return round(float(x), 6)


def mm(v):
    return f"{r6(v):g} mm"


def deg(v):
    return f"{r6(v):g} deg"


def line(points, closed=False):
    add("sketch.line", {"points": [[x if isinstance(x, str) else r6(x) for x in p] for p in points], "closed": closed})


def eq(x, y, start, end, unit=None, construction=False):
    p = {"x": x, "y": y, "start": start, "end": end, "tolerance": TOL}
    if unit:
        p["variable_unit"] = unit
    if construction:
        p["construction"] = True
    add("sketch.equation_curve", p)


def sketch(name, plane, offset=None):
    p = {"plane": plane, "name": name}
    if offset is not None:
        p["offset"] = offset
    add("sketch.create", p)


def finish():
    add("sketch.finish", {})


def rz(alpha):
    """The r-z plane turned by alpha (deg, a fixed number) about Z: sketch x = radius, sketch y = height."""
    a = math.radians(alpha)
    return {"origin": [0, 0, 0], "x_dir": [round(math.cos(a), 12), round(math.sin(a), 12), 0], "y_dir": [0, 0, 1]}


RZ = rz(0)


def ear_plane(side, w):
    """The ear plane at w (expression; w out of the front face = -Y) in the ear's own frame: sketch (a, v)."""
    return {"origin": [0, f"-({w})", 0], "x_dir": [side, 0, 0], "y_dir": [0, 0, 1]}


def toward_w(side):
    """Extrude direction along +w (-Y) from an ear_plane: its normal is (0, -side, 0)."""
    return "positive" if side > 0 else "negative"


# ------------------------------------------------------------------------------------------------- parameters
D = geom.DEFAULTS
B = geom.BAYONET
FEAT = {"egg": [], "round": [], "feet": [], "fold1": [], "fold-1": []}   # features switched per row
stage("s1_params")
par("H", mm(D["H"]), "body height without the ears; 100 to 220")
par("k", "0.5", "belly diameter / H (egg body 0.40-0.65, round head 0.45-0.65)", "")
par("s", "0.4", "split (belly, widest point) / H (egg body 0.35-0.45, round head 0.28-0.40)", "")
par("t", mm(D["t"]), "wall; 1.8 to 2.4")
par("aov", deg(D["aov"]), "foot cone: overhang from vertical")
par("kn", f"{D['kn']:g}", "round head: neck diameter / belly diameter (geom.py widens it for the opening and the "
    "shoulder)", "")
par("kh", f"{D['kh']:g}", "round head: head diameter / belly diameter", "")
par("eh", f"{D['eh']:g}", "round head: head top height / head radius (1: round)", "")
par("aon", deg(D["aon"]), "round head: max lean of the head's underside (the lid prints on its rim); 30 to 45 deg")
for name, comment in (("hc", "collar height above the split"), ("tc", "collar radial thickness"),
                      ("cr", "radial clearance collar - lid bore"), ("cz", "axial clearance pin - groove flanks"),
                      ("cg", "clearance pin tip - groove floor"), ("cs", "side clearance pin - slot and end stop"),
                      ("hp", "pin depth (radial)"), ("hpz", "pin tip height (axial); flanks 45 deg"),
                      ("wp", "pin width (tangential, at the bore)"), ("zp", "pin centre above the split"),
                      ("di", "detent: bump reaches this far past the pin tip"), ("rd", "detent bump radius"),
                      ("dg", "detent: gap between the bump and the locked pin"),
                      ("hw", "lower cavity chamfer ends this far below the split"),
                      ("ce", "lid bore entry chamfer"), ("cc", "collar top lead-in chamfer"),
                      ("pr", "pin root inside the lid wall")):
    par(name, mm(B[name]), comment + " (the egg's bayonet, tested)")
par("lock", deg(B["lock"]), "turn to lock (clockwise from above); keyed pins at 0 / 110 / 235 deg")
# ears
par("ear_len", f"{D['ear_len']:g}", "ear length / H", "")
par("ear_w", f"{D['ear_w']:g}", "ear: widest / length", "")
par("ear_wmin", mm(D["ear_wmin"]), "ear: least width")
par("ear_c", f"{D['ear_c']:g}", "ear: widest point along the length, fraction", "")
par("ear_base", f"{D['ear_base']:g}", "ear: root width / widest (at least the pocket's mouth + 3 mm)", "")
par("ear_tip", f"{D['ear_tip']:g}", "ear tip: half-width ~ sin^p (1 round, 1.5 medium, 2 pointed)", "")
par("et", mm(D["ear_t"]), "ear thickness")
par("ear_rim", mm(D["ear_rim"]), "inner-ear rim")
par("ear_rec", mm(D["ear_rec"]), "inner-ear recess depth")
par("ear_splay", deg(D["ear_splay"]), "ear: outward tilt in the front plane")
par("ear_lean", deg(D["ear_lean"]), "ear: backward tilt")
par("ear_turn", deg(D["ear_turn"]), "ear: front face turned outward about the ear's axis")
par("fold_at", f"{D['fold_at']:g}", "folded ear: fold line along the length, fraction", "")
par("fold_ang", deg(D["fold_ang"]), "folded ear: 60 to 120 deg (printed flat the tip rises at this angle; beyond, the tip's corners overhang)")
par("fold_tilt", deg(D["fold_tilt"]), "folded ear: fold line tilted in the ear plane, rising outward")
par("fold_r", mm(D["fold_r"]), "folded ear: inner bend radius")
for name, comment in (("tk", "tongue thickness"), ("wt", "tongue width"), ("sw", "tongue slit width"),
                      ("bd", "barb depth"), ("bl", "barb length"), ("lp", "prong length (fit test: 10 and 12 work)")):
    par(name, mm(D[name]), comment + " (the plug star's tongue)")
par("ear_fit", mm(D["ear_fit"]), "play per side of the tongue in its pocket; fit test 2026-12: 0.15 best (0.10 / "
    "0.20 work)")
par("pocket_play", mm(D["pocket_play"]), "the pocket's fixed play per side (ear_fit changes the tongue only)")
for name in ("foot_ax", "foot_ay", "foot_az", "foot_x", "foot_y"):
    par(name, f"{D[name]:g}", "foot: " + {"foot_ax": "semi-axis across", "foot_ay": "semi-axis front-back",
                                          "foot_az": "height", "foot_x": "centre off the middle",
                                          "foot_y": "centre to the front"}[name] + " / belly radius b", "")
par("tail_r", f"{D['tail_r']:g}", "tail ball radius / b", "")
# fitted: found by search in geom.py, set per row (gen.py --params gives them for other values)
FITTED = {
    "ear_at": ("deg", "ear root: angle from the head's top pole (fitted: geom.py moves it toward the pole for the "
                      "pocket walls, the mouth and the boss blocks)"),
    "ear_sink": ("mm", "ear root edge below the root point, so it lies inside the head (fitted)"),
    "tshift": ("mm", "tongue shifted toward the head's axis for the pocket wall (fitted)"),
    "u0": ("mm", "tongue: prongs start this deep along the tongue axis (fitted)"),
    "u_top": ("mm", "pocket: flat top along the tongue axis, above the head (fitted)"),
    "u_tin": ("mm", "tongue top, inner corner, 1 mm above the head (fitted)"),
    "u_tout": ("mm", "tongue top, outer corner, 1 mm above the head (fitted)"),
    "tail_y": ("mm", "tail ball centre behind the axis (fitted: sunk as far as its 45 deg cone needs)"),
    "tail_zc": ("mm", "tail ball centre height (fitted)"),
}
for s in SIDES:
    k = SK[s]
    FITTED.update({
        f"bpsi_{k}": ("deg", f"boss block {SN[s]}: direction about Z (fitted)"),
        f"blat_{k}": ("mm", f"boss block {SN[s]}: centre across its direction (fitted)"),
        f"bhalf_{k}": ("mm", f"boss block {SN[s]}: half width (fitted)"),
        f"brin_{k}": ("mm", f"boss block {SN[s]}: inner face radius (fitted)"),
        f"bra_{k}": ("mm", f"boss block {SN[s]}: lowest edge radius, 0.5 mm inside the wall (fitted)"),
        f"bza_{k}": ("mm", f"boss block {SN[s]}: lowest edge height (fitted)"),
    })


def fitted_values(g):
    """The FITTED parameters of one derived bunny, as expressions."""
    v = {"ear_at": deg(g["ear_at"]), "ear_sink": mm(g["ear_sink"]), "tshift": mm(g["tongue_shift"]),
         "u0": mm(g["u0"]), "u_top": mm(g["u_top"]), "u_tin": mm(g["u_tin"]), "u_tout": mm(g["u_tout"]),
         "tail_y": mm(g["tail_c"][1]), "tail_zc": mm(g["tail_c"][2])}
    for s in SIDES:
        bo, k = g["boss"][s], SK[s]
        v.update({f"bpsi_{k}": deg(math.degrees(math.atan2(bo["dir"][1], bo["dir"][0]))), f"blat_{k}": mm(bo["lat"]),
                  f"bhalf_{k}": mm(bo["half"]), f"brin_{k}": mm(bo["rho_in"]), f"bra_{k}": mm(bo["rho_a"]),
                  f"bza_{k}": mm(bo["z_a"])})
    return v


G0 = geom.derive({"style": "egg"})
for name, (unit, comment) in FITTED.items():
    par(name, fitted_values(G0)[name], comment)
# derived: body
par("b", "k*H/2", "belly radius (split)")
par("zs", "s*H", "split plane height")
par("a1", "zs", "lower half-ellipse: axial semi-axis")
par("tht", "atan(b/(a1*tan(aov)))", "foot: ellipse parameter where the outline leans aov")
par("rt", "b*sin(tht)", "foot cone: tangent point radius")
par("zt", "zs - a1*cos(tht)", "foot cone: tangent point height")
par("rf", "rt - zt*tan(aov)", "foot radius (flat bottom)")
par("A1", "zs - t", "lower cavity: axial semi-axis")
par("B1", "b - t", "lower cavity: radial semi-axis")
par("hb", "hc + cz", "lid bore height above the split")
par("zb", "zs + hb", "lid bore top")
par("z_ap", "H - t", "lid ceiling: 45 deg cone to the axis at this height")
# egg body: upper half-ellipse
par("a2", "H - zs", "egg body: upper half-ellipse, axial semi-axis")
par("A2", "a2 - t", "egg body: lid cavity, axial semi-axis")
par("B2", "b - t", "egg body: lid cavity, radial semi-axis")
par("rbE", "B2*sqrt(max(0, 1 - (hb/A2)^2))", "egg body: bore radius = the cavity ellipse at the bore top")
par("thb", "acos(max(-1, -hb/A2))", "egg body: lid cavity, ellipse parameter at the bore top")
# round head: shoulder, neck, flare, head
par("rN", "kn*b", "round head: neck radius")
par("rH", "max(kh*b, rN + 0.1*b)", "round head: head radius (at least 10 % over the neck)")
par("a3", "eh*rH", "round head: head ellipse, axial semi-axis")
par("zE", "H - a3", "round head: head equator height")
par("hf", "(rH - rN)*pi/(2*tan(aon))", "round head: flare height (max lean exactly aon)")
par("zN", "zE - hf", "round head: neck height")
par("hs", "max(zN - zs, 1 mm)", "round head: shoulder height")
par("dS", "b - rN", "round head: shoulder step")
par("slean", "atan(dS*pi/(2*hs))", "round head: steepest shoulder lean (geom.py keeps it <= 60 deg)")
par("tr", "t/cos(min(45 deg, max(slean, aon)))", "round head: radial wall of shoulder and flare (normal wall >= t)")
par("u2", "1 - asin(min(1, 2*hs/(pi*dS)))/(180 deg)", "round head: where the shoulder's slope falls back to 45 deg "
    "(0.5 when it never passes 45 deg)", "")
par("rc2", "rN + dS*(1 + cos(u2*180 deg))/2 - tr + zs + hs*u2", "round head: the 45 deg cavity line r + z through "
    "that point")
par("ub1", "(hb + 0.5 mm)/hs", "round head: lid cavity, shoulder curve starts 0.5 mm over the bore top", "")
par("rS1", "rN + dS*(1 + cos(ub1*180 deg))/2 - tr", "round head: lid cavity radius there")
par("rbK", "min(rN + dS*(1 + cos(hb/hs*180 deg))/2 - tr, rc2 - zb)", "round head: bore radius (inside the 45 deg line)")
par("rHc", "rH - tr", "round head: lid cavity, head ellipse radial semi-axis")
par("A3c", "a3 - t", "round head: lid cavity, head ellipse axial semi-axis")
# bayonet (per row: rb = rbE or rbK)
par("rb", "rbE", "lid bore radius (row: rbE egg body, rbK round head)")
par("ro", "rb - cr", "collar outer radius")
par("ri", "ro - tc", "collar inner radius = opening")
par("rg", "rb - hp - cg", "groove floor radius")
par("thc", "atan(A1/B1) + asin((ri - hw)/sqrt(A1^2 + B1^2))", "lower cavity: where the 45 deg chamfer starts")
par("dp", "wp/2/rb * 1 rad", "pin half angle")
par("de", "(wp/2 + cs)/ro * 1 rad", "entry slot half angle")
par("dst", "cs/ro * 1 rad", "end stop clearance angle")
par("zlb", "zs + zp - hpz/2 + cg - cz", "groove floor bottom height")
par("hlb", "hpz - 2*cg + 2*cz", "groove floor height")
par("rdc", "rb - hp + di - rd", "detent bump centre radius")
par("phid", "dp + (rd + dg)/rdc * 1 rad", "detent bump angle (from the locked pin)")
# ears
par("eL", "ear_len*H", "ear length")
par("eW", "max(ear_w*eL, ear_wmin)", "ear width")
par("wf", "wt/2 + pocket_play", "pocket half width")
par("ewb", "max(ear_base*eW, 2*wf + 3 mm)", "ear root width")
par("evc", "ear_c*eL", "ear: widest point along the length")
par("fold_v", "fold_at*eL", "folded ear: fold line along the length")
par("wa", "et/2 + fold_r", "folded ear: fold axis above the ear's mid plane")
par("Ro", "fold_r + et", "folded ear: outer bend radius")
par("er0", "b*sin(ear_at)", "ear root point: radius (row: head ellipse of the egg body / round head)")
par("ez0", "zs + a2*cos(ear_at)", "ear root point: height (row)")
# the tongue points straight down in the lid's print pose: body -Z in the ear plane, (da, dv); (ca, cv) across
par("eaz", "-cos(ear_turn)*sin(ear_splay) - sin(ear_turn)*sin(ear_lean)*cos(ear_splay)", "ear across axis: Z part", "")
par("evz", "cos(ear_lean)*cos(ear_splay)", "ear along axis: Z part", "")
par("da", "-eaz/sqrt(eaz^2 + evz^2)", "tongue axis in the ear plane: across part", "")
par("dv", "-evz/sqrt(eaz^2 + evz^2)", "tongue axis in the ear plane: along part", "")
par("ca", "-dv", "tongue across in the ear plane: across part", "")
par("cv", "da", "tongue across in the ear plane: along part", "")
par("ucat", "u0 + lp", "tongue: catch depth")
par("uend", "ucat + bd + bl + bd*sqrt(3)", "tongue: end depth")
par("tg", "pocket_play - ear_fit", "tongue grown per side (the fit sits on the ear)")
par("thw", "wt/2 + tg", "tongue half width")
par("pw0", "-et/2 - pocket_play", "pocket: back side (w)")
par("pw1", "-et/2 + tk + pocket_play", "pocket: front side (w)")
# feet, tail
par("fax", "foot_ax*b", "foot: semi-axis across")
par("fay", "foot_ay*b", "foot: semi-axis front-back")
par("faz", "foot_az*b", "foot: height")
par("fx", "foot_x*b", "foot centre off the middle")
par("fy", "foot_y*b", "foot centre to the front")
par("trr", "tail_r*b", "tail ball radius")
for s in SIDES:
    k = SK[s]
    par(f"bzi_{k}", f"bza_{k} + bra_{k} - brin_{k}", f"boss block {SN[s]}: top of its 45 deg face")
par("brout", "b + 5 mm", "boss blocks: outer face (outside the head; the cavity limits them)")
par("btop", "H + 2 mm", "boss blocks: top (above the head)")

# ------------------------------------------------------------------------------------------------- lower part
stage("s2_lower")
sketch("LowerOut", RZ)
line([["0 mm", "zs"], ["0 mm", "0 mm"], ["rf", "0 mm"], ["rt", "zt"]])
eq("b*sin(t rad)", "zs - a1*cos(t rad)", "tht", "90 deg")
line([["b", "zs"], ["0 mm", "zs"]])
finish()
add("solid.revolve", {"sketch": "LowerOut", "axis": "y", "name": "LowerRevolve", "body_name": "Unterteil",
                      "operation": "new"})
sketch("Collar", RZ)
line([["ri", "zs - 0.5 mm"], ["ro", "zs - 0.5 mm"], ["ro", "zs + hc - cc"], ["ro - cc", "zs + hc"], ["ri", "zs + hc"]],
     closed=True)
finish()
add("solid.revolve", {"sketch": "Collar", "axis": "y", "name": "CollarRevolve", "operation": "join",
                      "targets": ["Unterteil"]})
# feet: half-ellipsoids at the front (a sphere scaled about the origin, then moved), joined before the cavity
for s in SIDES:
    k = SN[s]
    add("solid.sphere", {"radius": "fax", "operation": "new", "body_name": f"Fuss_{k}", "name": f"FootBall_{k}"})
    add("solid.scale", {"bodies": [f"Fuss_{k}"], "factors": [1, "fay/fax", "faz/fax"], "origin": [0, 0, 0],
                        "name": f"FootScale_{k}"})
    add("solid.move", {"bodies": [f"Fuss_{k}"], "translate": [f"{s}*fx", "-fy", "0 mm"], "name": f"FootPlace_{k}"})
    FEAT["feet"] += [f"FootBall_{k}", f"FootScale_{k}", f"FootPlace_{k}"]
add("solid.box", {"length": "4*b", "width": "4*b", "height": "b", "center": [0, 0, "-b/2"], "operation": "cut",
                  "targets": ["Fuss_rechts", "Fuss_links"], "name": "FeetCut"})
add("solid.combine", {"target": "Unterteil", "tools": ["Fuss_rechts", "Fuss_links"], "operation": "join",
                      "name": "FeetJoin"})
FEAT["feet"] += ["FeetCut", "FeetJoin"]
# tail: a ball on a tangent 45 deg cone (apex down), revolved about the vertical through its centre
sketch("TailSk", {"origin": [0, "tail_y", "tail_zc"], "x_dir": [0, 1, 0], "y_dir": [0, 0, 1]})
add("sketch.arc.three_point", {"start": ["0 mm", "trr"], "through": ["trr", "0 mm"], "end": ["trr/sqrt(2)", "-trr/sqrt(2)"]})
line([["trr/sqrt(2)", "-trr/sqrt(2)"], ["0 mm", "-trr*sqrt(2)"], ["0 mm", "trr"]])
finish()
add("solid.revolve", {"sketch": "TailSk", "axis": "y", "name": "Tail", "operation": "join", "targets": ["Unterteil"]})
sketch("LowerCavity", RZ)
line([["B1*sin(thc)", "zs - A1*cos(thc)"], ["ri", "zs - hw"], ["ri", "zs + hc + 1 mm"], ["0 mm", "zs + hc + 1 mm"],
      ["0 mm", "zs - A1"]])
eq("B1*sin(t rad)", "zs - A1*cos(t rad)", 0, "thc")
finish()
add("solid.revolve", {"sketch": "LowerCavity", "axis": "y", "name": "LowerHollow", "operation": "cut",
                      "targets": ["Unterteil"]})
K = "(ro + 1 mm - rb + hp)"


def polar(rr, a):
    return [f"({rr})*cos({a})", f"({rr})*sin({a})"]


for i, al in enumerate(G0["pins"], start=1):
    # keyed bayonet: each pin's L-groove (towards -phi to the end stop, towards +phi to the entry slot), its entry
    # slot at +lock and its detent bump, as the egg's but at the uneven pin angles
    sketch(f"LegSk{i}", rz(al))
    line([["rg", "zs + zp - hpz/2 + cg - cz"], ["rg", "zs + zp + hpz/2 - cg + cz"],
          ["ro + 1 mm", f"zs + zp + hpz/2 + {K} + cz"], ["ro + 1 mm", f"zs + zp - hpz/2 - {K} - cz"]], closed=True)
    finish()
    add("solid.revolve", {"sketch": f"LegSk{i}", "axis": "y", "angle": "dp + dst", "angle2": "lock + de",
                          "name": f"Leg{i}", "operation": "cut", "targets": ["Unterteil"]})
    a0 = f"{al:g} deg + lock"
    sketch(f"SlotSk{i}", "XY", offset="zlb")
    add("sketch.arc.three_point", {"start": polar("rg", f"{a0} - de"), "through": polar("rg", a0),
                                   "end": polar("rg", f"{a0} + de")})
    add("sketch.arc.three_point", {"start": polar("ro + 1 mm", f"{a0} - de"), "through": polar("ro + 1 mm", a0),
                                   "end": polar("ro + 1 mm", f"{a0} + de")})
    line([polar("rg", f"{a0} - de"), polar("ro + 1 mm", f"{a0} - de")])
    line([polar("rg", f"{a0} + de"), polar("ro + 1 mm", f"{a0} + de")])
    finish()
    add("solid.extrude", {"sketch": f"SlotSk{i}", "distance": "zs + hc + 1 mm - zlb",
                          "name": f"Slot{i}", "operation": "cut", "targets": ["Unterteil"]})
    add("solid.cylinder", {"radius": "rd", "height": "hlb",
                           "base": [f"rdc*cos({al:g} deg + phid)", f"rdc*sin({al:g} deg + phid)", "zlb"],
                           "operation": "join", "targets": ["Unterteil"], "name": f"Detent{i}"})

# ------------------------------------------------------------------------------------------------- head (lid)
stage("s3_lid")
# the outer shape and the cavity per style: a cylinder cut down by the style's revolve (intersect), so both styles
# make the same body names and one of them is suppressed per row. The cylinder starts at the split and the revolves
# 1 mm below it, so the rim is the cylinder's face in both rows (the lid's print face holds in both)
add("solid.cylinder", {"radius": "b + 2 mm", "height": "H - zs + 3 mm", "base": [0, 0, "zs"],
                       "operation": "new", "body_name": "Deckel", "name": "LidBlank"})
sketch("LidOutEi", RZ)
line([["0 mm", "H"], ["0 mm", "zs - 1 mm"], ["b", "zs - 1 mm"], ["b", "zs"]])
eq("b*sin(t rad)", "zs - a2*cos(t rad)", "90 deg", "180 deg")
finish()
add("solid.revolve", {"sketch": "LidOutEi", "axis": "y", "name": "LidShapeEi", "operation": "intersect",
                      "targets": ["Deckel"]})
FEAT["egg"] += ["LidOutEi", "LidShapeEi"]
sketch("LidOutKugel", RZ)
line([["0 mm", "H"], ["0 mm", "zs - 1 mm"], ["b", "zs - 1 mm"], ["b", "zs"]])
eq("rN + dS*(1 + cos(t*180 deg))/2", "zs + hs*t", 0, 1)                 # shoulder
eq("rH + (rN - rH)*(1 + cos(t*180 deg))/2", "zN + hf*t", 0, 1)         # flare
eq("rH*sin(t rad)", "zE - a3*cos(t rad)", "90 deg", "180 deg")          # head
finish()
add("solid.revolve", {"sketch": "LidOutKugel", "axis": "y", "name": "LidShapeKugel", "operation": "intersect",
                      "targets": ["Deckel"]})
FEAT["round"] += ["LidOutKugel", "LidShapeKugel"]
add("solid.move", {"bodies": ["Deckel"], "copy": True, "translate": ["0 mm", "0 mm", "0 mm"], "name": "HeadCopy",
                   "body_name": "Kopfhuelle"})
add("solid.cylinder", {"radius": "b + 2 mm", "height": "H - zs + 5 mm", "base": [0, 0, "zs - 2 mm"],
                       "operation": "new", "body_name": "Hohlraum", "name": "CavityBlank"})
sketch("LidInnerEi", RZ)
line([["0 mm", "zs - 1 mm"], ["rb + ce + 1 mm", "zs - 1 mm"], ["rb", "zs + ce"], ["rb", "zb"]])
eq("B2*sin(t rad)", "zs - A2*cos(t rad)", "thb", "180 deg")
line([["0 mm", "zs + A2"], ["0 mm", "zs - 1 mm"]])
finish()
add("solid.revolve", {"sketch": "LidInnerEi", "axis": "y", "name": "LidCavityEi", "operation": "intersect",
                      "targets": ["Hohlraum"]})
FEAT["egg"] += ["LidInnerEi", "LidCavityEi"]
sketch("LidInnerKugel", RZ)
line([["0 mm", "zs - 1 mm"], ["rb + ce + 1 mm", "zs - 1 mm"], ["rb", "zs + ce"], ["rb", "zb"], ["rS1", "zb + 0.5 mm"]])
eq("rN + dS*(1 + cos(t*180 deg))/2 - tr", "zs + hs*t", "ub1", 1)       # shoulder, offset radially by tr
eq("rH + (rN - rH)*(1 + cos(t*180 deg))/2 - tr", "zN + hf*t", 0, 1)    # flare
eq("rHc*sin(t rad)", "zE - A3c*cos(t rad)", "90 deg", "180 deg")        # head
line([["0 mm", "zE + A3c"], ["0 mm", "zs - 1 mm"]])
finish()
add("solid.revolve", {"sketch": "LidInnerKugel", "axis": "y", "name": "LidCavityKugel", "operation": "intersect",
                      "targets": ["Hohlraum"]})
# a shoulder steeper than 45 deg: below the point u2 the cavity keeps to the 45 deg line r + z = rc2 (bunny_spec.md)
sketch("ShoulderSk", RZ)
line([["rc2 - zs - hs*u2", "zs + hs*u2"], ["max(b + 5 mm, rc2 - zs + 3 mm)", "zs + hs*u2"],
      ["max(b + 5 mm, rc2 - zs + 3 mm)", "zs - 2 mm"], ["rc2 - zs + 2 mm", "zs - 2 mm"]], closed=True)
finish()
add("solid.revolve", {"sketch": "ShoulderSk", "axis": "y", "name": "Shoulder45", "operation": "cut",
                      "targets": ["Hohlraum"]})
FEAT["round"] += ["LidInnerKugel", "LidCavityKugel", "ShoulderSk", "Shoulder45"]
sketch("CeilingSk", RZ)
line([["0 mm", "z_ap"], ["0 mm", "H + 5 mm"], ["b + 5 mm", "H + 5 mm"], ["b + 5 mm", "z_ap - b - 5 mm"]], closed=True)
finish()
add("solid.revolve", {"sketch": "CeilingSk", "axis": "y", "name": "Ceiling45", "operation": "cut",
                      "targets": ["Hohlraum"]})
# boss blocks round the pockets: from the pocket out into the wall, underside 45 deg rising from the wall
for s in SIDES:
    k, n = SK[s], SN[s]
    sketch(f"BossSk_{n}", RZ)
    line([[f"brin_{k}", "btop"], [f"brin_{k}", f"bzi_{k}"], [f"bra_{k}", f"bza_{k}"], ["brout", f"bza_{k}"],
          ["brout", "btop"]], closed=True)
    finish()
    add("solid.extrude", {"sketch": f"BossSk_{n}", "distance": f"2*bhalf_{k}", "direction": "symmetric",
                          "name": f"Boss_{n}", "body_name": f"Konsole_{n}", "operation": "new"})
    add("solid.move", {"bodies": [f"Konsole_{n}"], "translate": ["0 mm", f"blat_{k}", "0 mm"], "name": f"BossLat_{n}"})
    add("solid.move", {"bodies": [f"Konsole_{n}"], "axis": [0, 0, 1], "angle": f"bpsi_{k}", "name": f"BossTurn_{n}"})
add("solid.combine", {"target": "Hohlraum", "tools": ["Konsole_rechts", "Konsole_links"], "operation": "cut",
                      "name": "CavityMinusBosses"})
add("solid.combine", {"target": "Deckel", "tools": ["Hohlraum"], "operation": "cut", "name": "LidHollow"})
for i, al in enumerate(G0["pins"], start=1):
    sketch(f"PinSk{i}", rz(al))
    line([["rb + pr", "zs + zp - hpz/2 - hp - pr"], ["rb - hp", "zs + zp - hpz/2"], ["rb - hp", "zs + zp + hpz/2"],
          ["rb + pr", "zs + zp + hpz/2 + hp + pr"]], closed=True)
    finish()
    add("solid.revolve", {"sketch": f"PinSk{i}", "axis": "y", "angle": "2*dp", "direction": "symmetric",
                          "name": f"Pin{i}", "operation": "join", "targets": ["Deckel"]})

# ------------------------------------------------------------------------------------------------- ears
stage("s4_ears")


def ear_outline_curves(construction=False):
    """The ear outline's curves from (ewb/2, 0) over the tip to (-ewb/2, 0): lower right, upper right, upper left,
    lower left (sketch x = a, y = v)."""
    eq("ewb/2 + (eW - ewb)/2*sin(pi/2*t/evc rad)", "t", "0 mm", "evc", "range", construction)
    eq("eW/2*sin(t rad)^ear_tip", "evc + (eL - evc)*cos(t rad)", "90 deg", 0, None, construction)
    eq("-eW/2*sin(t rad)^ear_tip", "evc + (eL - evc)*cos(t rad)", 0, "90 deg", None, construction)
    eq("-(ewb/2 + (eW - ewb)/2*sin(pi/2*t/evc rad))", "t", "evc", "0 mm", "range", construction)


def face_sketch(name, group):
    """A revolve or extrude of a body face makes a sketch of its own, named with the first free default name (Sketch1
    once the last one is renamed): name it, and switch it with its feature (a row that suppresses the feature would
    otherwise rebuild the sketch on a missing body)."""
    add("timeline.rename", {"feature": "Sketch1", "name": name})
    group.append(name)


def cu(c, u):
    """Tongue frame (c across, u along the tongue axis) to the ear plane (a, v): expressions."""
    return [f"({c})*ca + ({u})*da", f"({c})*cv + ({u})*dv"]


for s in SIDES:
    n = SN[s]
    ear, tongue, pocket = f"Ohr_{n}", f"Zunge_{n}", f"Tasche_{n}"
    # flat ear: outline from the root edge (v = -ear_sink) over the tip, et thick from the back face
    sketch(f"EarSk_{n}", ear_plane(s, "-et/2"))
    line([["-ewb/2", "-ear_sink"], ["ewb/2", "-ear_sink"], ["ewb/2", "0 mm"]])
    ear_outline_curves()
    line([["-ewb/2", "0 mm"], ["-ewb/2", "-ear_sink"]])
    finish()
    add("solid.extrude", {"sketch": f"EarSk_{n}", "distance": "et", "direction": toward_w(s), "name": f"Ear_{n}",
                          "body_name": ear, "operation": "new"})
    # inner ear: the outline offset inward by ear_rim, ear_rec deep in the front face, from v = 0.12 L up
    sketch(f"InnerEarSk_{n}", ear_plane(s, "et/2"))
    ear_outline_curves(construction=True)
    add("sketch.offset", {"curves": ["s1", "s2", "s3", "s4"], "distance": "ear_rim", "side": [0, 30]})
    add("sketch.line", {"points": ["s8.end", "s5.start"]})
    finish()
    add("solid.extrude", {"sketch": f"InnerEarSk_{n}", "distance": "ear_rec + 1 mm", "direction": toward_w(s),
                          "start_offset": f"{-s}*ear_rec", "name": f"InnerEarTool_{n}", "body_name": f"Innenohr_{n}",
                          "operation": "new"})
    add("solid.box", {"length": "2*eW", "width": "4*et", "height": "0.12*eL + ear_sink + 5 mm",
                      "center": [0, 0, "(0.12*eL - ear_sink - 5 mm)/2"], "operation": "cut",
                      "targets": [f"Innenohr_{n}"], "name": f"InnerEarFloor_{n}"})
    # fold: turn the fold line onto the X axis (about Y by the tilt; the inner ear's tool along, which then ends
    # ear_rim short of the fold line: in the risen tip its end wall would overhang), cut the ear there (the tip from
    # a copy, so the base's back face stays the only face of the ear's start face and keeps its name: the print face
    # holds in both states), revolve the base's cut face about the fold axis (fold_r above the front face), turn the
    # tip by fold_ang, fill a 45 deg foot under the bend's outer arc (bunny_spec.md "Fold"), join, turn back
    g0 = G0
    fv, bt = g0["fold_at"] * g0["H"] * g0["ear_len"], math.radians(g0["fold_tilt"])
    pick = [r6(s * fv * math.sin(bt)), 0, r6(fv * math.cos(bt))]
    fz = "fold_v*cos(fold_tilt)"
    tip = f"Spitze_{n}"
    f = [f"FoldIn_{n}", f"RecessStop_{n}", f"FoldCopy_{n}", f"FoldBase_{n}", f"FoldTipCut_{n}", f"Bend_{n}",
         f"FoldTip_{n}", f"BendFootSk_{n}", f"BendFootPrism_{n}", f"BendSlab_{n}", f"BendFoot_{n}", f"FoldJoin_{n}",
         f"FoldOut_{n}"]
    (f_in, f_stop, f_copy, f_base, f_tipcut, f_bend, f_tip, f_footsk, f_prism, f_slab, f_foot, f_join, f_out) = f
    big = "4*(eL + eW)"
    add("solid.move", {"bodies": [ear, f"Innenohr_{n}"], "axis": [0, 1, 0], "angle": f"{s}*fold_tilt", "name": f_in})
    add("solid.box", {"length": big, "width": big, "height": "2*(eL + eW)",
                      "center": [0, 0, f"{fz} - ear_rim + eL + eW"], "operation": "cut", "targets": [f"Innenohr_{n}"],
                      "name": f_stop})
    add("solid.combine", {"target": ear, "tools": [f"Innenohr_{n}"], "operation": "cut", "name": f"InnerEar_{n}"})
    add("solid.move", {"bodies": [ear], "copy": True, "translate": ["0 mm", "0 mm", "0 mm"], "body_name": tip,
                       "name": f_copy})
    add("solid.box", {"length": big, "width": big, "height": "2*(eL + eW)", "center": [0, 0, f"{fz} + eL + eW"],
                      "operation": "cut", "targets": [ear], "name": f_base})
    add("solid.box", {"length": big, "width": big, "height": "2*(eL + eW)", "center": [0, 0, f"{fz} - eL - eW"],
                      "operation": "cut", "targets": [tip], "name": f_tipcut})
    add("solid.revolve", {"face": pick, "face_body": ear, "axis": {"origin": [0, "-wa", fz], "dir": [1, 0, 0]},
                          "angle": "fold_ang", "operation": "new", "body_name": f"Knick_{n}", "name": f_bend})
    face_sketch(f"BendFaceSk_{n}", f)
    add("solid.move", {"bodies": [tip], "axis": [1, 0, 0], "origin": [0, "-wa", fz], "angle": "fold_ang",
                       "name": f_tip})
    sketch(f_footsk, {"origin": [0, 0, fz], "x_dir": [0, 0, 1], "y_dir": [0, -1, 0]})
    E = "0.3 mm"
    line([[f"-{E}", "-et/2"], ["(sqrt(2) - 1)*Ro", "-et/2"], ["Ro/sqrt(2)", "wa - Ro/sqrt(2)"],
          [f"(Ro - {E})/sqrt(2)", f"wa - (Ro - {E})/sqrt(2)"]])
    add("sketch.arc.three_point", {"start": [f"(Ro - {E})/sqrt(2)", f"wa - (Ro - {E})/sqrt(2)"],
                                   "through": [f"(Ro - {E})*sin(22.5 deg)", f"wa - (Ro - {E})*cos(22.5 deg)"],
                                   "end": ["0 mm", f"wa - (Ro - {E})"]})
    line([["0 mm", f"wa - (Ro - {E})"], [f"-{E}", f"wa - (Ro - {E})"], [f"-{E}", "-et/2"]])
    finish()
    # long enough for any chord: a tilted fold line crosses the ear obliquely, off the axis (the slab trims it)
    add("solid.extrude", {"sketch": f_footsk, "distance": big, "direction": "symmetric", "operation": "new",
                          "body_name": f"Fussknick_{n}", "name": f_prism})
    add("solid.extrude", {"face": pick, "face_body": ear, "distance": "2*Ro", "direction": "symmetric",
                          "operation": "new", "body_name": f"Platte_{n}", "name": f_slab})
    face_sketch(f"SlabFaceSk_{n}", f)
    add("solid.combine", {"target": f"Fussknick_{n}", "tools": [f"Platte_{n}"], "operation": "intersect",
                          "name": f_foot})
    add("solid.combine", {"target": ear, "tools": [f"Knick_{n}", tip, f"Fussknick_{n}"], "operation": "join",
                          "name": f_join})
    add("solid.move", {"bodies": [ear], "axis": [0, 1, 0], "angle": f"{-s}*fold_tilt", "name": f_out})
    FEAT[f"fold{s}"] = f
    # tongue (flush with the back face, tk thick) and the pocket tool (pocket_play round the plug star's tongue)
    c0 = "-tshift"
    hw, bdl = "thw", "bd"
    uc, ue = "ucat + tg", "uend + tg"
    prong = [(hw, uc), (f"{hw} + bd", f"{uc} + bd"), (f"{hw} + bd", f"{uc} + bd + bl"), (hw, ue), ("sw/2", ue),
             ("sw/2", "u0")]
    right = [(f"-{hw}", "u_tin"), (hw, "u_tout")] + prong
    left = [(f"-({c})", u) for c, u in reversed(prong)] + [(f"-{hw}", "u_tin")]
    sketch(f"TongueSk_{n}", ear_plane(s, "-et/2"))
    line([cu(f"{c0} + {c}", u) for c, u in right])
    add("sketch.arc.three_point", {"start": cu(f"{c0} + sw/2", "u0"), "through": cu(c0, "u0 - sw/2"),
                                   "end": cu(f"{c0} - sw/2", "u0")})
    line([cu(f"{c0} + {c}", u) for c, u in left])
    finish()
    add("solid.extrude", {"sketch": f"TongueSk_{n}", "distance": "tk", "direction": toward_w(s), "name": f"Tongue_{n}",
                          "body_name": tongue, "operation": "new"})
    puc, pue = "ucat + pocket_play", "uend + pocket_play"
    half = [("wf", "u_top"), ("wf", puc), ("wf + bd", f"{puc} + bd"), ("wf + bd", pue)]
    outline = [(f"{c0} + {c}", u) for c, u in half] + [(f"{c0} - ({c})", u) for c, u in reversed(half)]
    sketch(f"PocketSk_{n}", ear_plane(s, "pw0"))
    line([cu(c, u) for c, u in outline], closed=True)
    finish()
    add("solid.extrude", {"sketch": f"PocketSk_{n}", "distance": "pw1 - pw0", "direction": toward_w(s),
                          "name": f"PocketTool_{n}", "body_name": pocket, "operation": "new"})
    # into place: turn, lean, splay (geom.ear_frame; mirrored for the left ear), to the root point
    bodies = [ear, tongue, pocket]
    add("solid.move", {"bodies": bodies, "axis": [0, 0, 1], "angle": f"{s}*ear_turn", "name": f"EarTurn_{n}"})
    add("solid.move", {"bodies": bodies, "axis": [1, 0, 0], "angle": "-ear_lean", "name": f"EarLean_{n}"})
    add("solid.move", {"bodies": bodies, "axis": [0, 1, 0], "angle": f"{s}*ear_splay", "name": f"EarSplay_{n}"})
    add("solid.move", {"bodies": bodies, "translate": [f"{s}*er0", "0 mm", "ez0"], "name": f"EarPlace_{n}"})
    # the root sits flush on the head: trim by the head's hull, then the tongue joins
    add("solid.combine", {"target": ear, "tools": ["Kopfhuelle"], "operation": "cut", "keep_tools": s > 0,
                          "name": f"EarTrim_{n}"})
    add("solid.combine", {"target": ear, "tools": [tongue], "operation": "join", "name": f"TongueJoin_{n}"})
add("solid.combine", {"target": "Deckel", "tools": ["Tasche_rechts", "Tasche_links"], "operation": "cut",
                      "name": "Pockets"})

# ------------------------------------------------------------------------------------------------- print faces, rows
stage("s5_finish")
add("appearance.assign", {"bodies": ["Unterteil"], "color": "#e8a33d"})
add("appearance.assign", {"bodies": ["Deckel"], "color": "#4a8fd8"})
add("appearance.assign", {"bodies": ["Ohr_rechts", "Ohr_links"], "color": "#f2b8c6"})
# print faces (picked once at the egg body's defaults, then followed): the lower part on its foot, the head on its rim,
# each ear on its back face (below the fold line, so a folded ear lies on its base)
add("body.print_face", {"body": "Unterteil", "point": [r6(G0["rf"] / 2), 0, 0]})
add("body.print_face", {"body": "Deckel", "point": [r6((G0["rb"] + G0["ce"] + G0["b"]) / 2), 0, r6(G0["zs"])]})
for s in SIDES:
    back = geom.to_body(geom.ear_frame(G0, s), 0.0, G0["ear_c"] * G0["ear_L"] - 4, -G0["ear_t"] / 2)
    add("body.print_face", {"body": f"Ohr_{SN[s]}", "point": [round(x, 6) for x in back]})


def row_values(g):
    """Configuration row: the style's parameter values and expressions, the fitted numbers, the suppressions."""
    st = g["style"]
    v = {"k": f"{r6(g['k'] if st == 'egg' else g['kb']):g}", "s": f"{r6(g['s'] if st == 'egg' else g['sr']):g}",
         "kn": f"{r6(g.get('kn', D['kn'])):g}", "rb": "rbE" if st == "egg" else "rbK",
         "er0": "b*sin(ear_at)" if st == "egg" else "rH*sin(ear_at)",
         "ez0": "zs + a2*cos(ear_at)" if st == "egg" else "zE + a3*cos(ear_at)"}
    v.update(fitted_values(g))
    supp = {f: st != "egg" for f in FEAT["egg"]}
    supp.update({f: st != "round" for f in FEAT["round"]})
    supp.update({f: not g["feet"] for f in FEAT["feet"]})
    for s in SIDES:
        folded = g["fold"] in ("both", "left" if s < 0 else "right")
        supp.update({f: not folded for f in FEAT[f"fold{s}"]})
    return v, supp


def main():
    rows = {name: geom.derive(p) for name, p in ROWS.items()}
    for name, g in rows.items():
        _, probs = geom.checks(g)
        assert not probs, (name, probs)
        assert g["tail_part"] == "lower", name          # the master joins the tail to the lower part
    v0, s0 = row_values(rows["Ei-Hase"])
    add("config.configure", {"params": list(v0), "features": list(s0)})
    first = True
    for name, g in rows.items():
        v, supp = row_values(g)
        p = {"name": "Default", "rename": name} if first else {"name": name}
        add("config.row", {**p, "values": {**v, **supp}})
        first = False
    add("config.activate", {"row": "Ei-Hase"})
    allc = []
    for name, cmds in stages.items():
        json.dump({"commands": cmds}, open(os.path.join(HERE, name + ".json"), "w"), indent=1)
        allc += cmds
        print(name, len(cmds))
    json.dump({"commands": allc}, open(os.path.join(HERE, "all.json"), "w"), indent=1)
    print("all", len(allc))


def params_for(p):
    """Parameter values for solidcraft-cli --params-file: the row's columns plus the primary values of p."""
    g = geom.derive(p)
    v, _ = row_values(g)
    for key, name in (("H", "H"), ("t", "t"), ("aon", "aon"), ("kh", "kh"), ("eh", "eh"), ("ear_len", "ear_len"),
                      ("ear_w", "ear_w"), ("ear_c", "ear_c"), ("ear_base", "ear_base"), ("ear_tip", "ear_tip"),
                      ("ear_t", "et"), ("ear_splay", "ear_splay"), ("ear_lean", "ear_lean"), ("ear_turn", "ear_turn"),
                      ("fold_at", "fold_at"), ("fold_ang", "fold_ang"), ("fold_tilt", "fold_tilt"), ("lp", "lp"),
                      ("ear_fit", "ear_fit"), ("tail_r", "tail_r"), ("di", "di"), ("cr", "cr")):
        x = g[key]
        unit = {"aon": " deg", "ear_splay": " deg", "ear_lean": " deg", "ear_turn": " deg", "fold_ang": " deg",
                "fold_tilt": " deg"}.get(key, " mm" if key in ("H", "t", "ear_t", "lp", "ear_fit", "di", "cr") else "")
        v[name] = f"{r6(x):g}{unit}"
    return g, v


if __name__ == "__main__":
    if "--params" in sys.argv:
        args = dict((a.split("=") + [""])[:2] for a in sys.argv[1:] if a != "--params")
        _, v = params_for({k: (x if k in ("style", "fold") else float(x)) for k, x in args.items()})
        print(json.dumps(v, indent=1))
    else:
        main()
