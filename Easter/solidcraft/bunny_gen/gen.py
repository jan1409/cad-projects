"""SolidCraft master of the parametric Easter bunny (H2): stage files s1_params.json ... s5_finish.json and all.json.

Bodies: Unterteil (lower part with collar, keyed grooves, detents, feet or the legs' hips, tail), Deckel (head with
keyed pins, ear pockets in their boss blocks), Ohr_rechts, Ohr_links (flat ears with front round, back chamfer and a
drafted dish without its rounds, optional fold, barbed tongue); with legs Bein_rechts_1, Bein_rechts_2, Pfote_rechts,
Ballen_rechts and the same _links (print-in-place chain links, the paw, its pads: bunny_spec.md "Legs").
Configuration rows "Ei-Hase" (egg body, left ear folded, feet), "Kugelkopf" (round head, straight ears, no feet) and
"Ei-Hase Beine", "Kugelkopf Beine" (the same with the chain legs).

Every point is an expression over the parameters, and the profile arcs are equation curves, so the design follows a
parameter change. Some numbers are not closed-form: geom.py finds them by search (ear root clamp, root sink, tongue
shift and depths, boss blocks, tail place). They are parameters too ("fitted", see FITTED), set per row; after other
changes, take them from geom.py: `python gen.py --params H=120 style=round` prints a params file for
`solidcraft-cli run --in easter_bunny.sc --params-file p.json` (it sets the values one by one, each a rebuild:
for many changes, put them in one parameters.change command as check_sc.py does for every parameter set).

The ears are built flat in their own frame (a across, v along, w out of the front face = -Y, root point at the
origin; the left ear in the frame mirrored in X), folded there, moved by ear_shift along -a (the root centres on the
pocket's mouth), then turned into place: about Z by the turn, about X by the lean, about Y by the splay
(geom.ear_frame), and moved to the root point. A rotation axis must be a fixed vector in SolidCraft, so the fold line
is first turned onto the X axis (about Y by the fold tilt) and back after.

The dish has two shapes per ear: a straight one (a cubic top) and, on a folded ear, one whose end runs rimf short of
the fold line with two round corners. Both are built during the script (the straight one suppressed again while the
other builds, so each cuts a clean ear); the rows switch them (FEAT dishS / dishF, as the fold).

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
ROWS = {"Ei-Hase": {"style": "egg"}, "Kugelkopf": {"style": "round"},
        "Ei-Hase Beine": {"style": "egg", "feet": "legs"}, "Kugelkopf Beine": {"style": "round", "feet": "legs"}}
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
FEAT = {"egg": [], "round": [], "feet": [], "legs": [], "fold1": [], "fold-1": [], "dishS1": [], "dishS-1": [],
        "dishF1": [], "dishF-1": []}                                      # features switched per row
stage("s1_params")
par("H", mm(D["H"]), "body height without the ears; 100 to 220")
par("k", "0.5", "belly diameter / H (egg body 0.40-0.65, round head 0.45-0.65)", "")
par("s", "0.4", "split (belly, widest point) / H (egg body 0.35-0.45, round head 0.28-0.40)", "")
par("t", mm(D["t"]), "wall; 1.8 to 2.4")
par("aov", deg(D["aov"]), "foot cone: overhang from vertical")
par("base", f"{D['base']:g}", "base diameter / belly diameter: the lower half-ellipse passes it at the bed; 0.4 to 0.8 "
    "(where the ellipse leans more than aov there, the foot cone widens it)", "")
par("foot_h", mm(D["foot_h"]), "foot: the ellipse's tangent from at least this high")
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
par("ear_base", f"{D['ear_base']:g}", "ear: root width / widest (geom.py widens it for the pocket's mouth: ewb)", "")
par("ear_neck", f"{D['ear_neck']:g}", "ear: lower part's half-width ~ sin^neck (a slender neck)", "")
par("ear_curve", f"{D['ear_curve']:g}", "ear: the axis bends outward by ear_curve*v^2/L", "")
par("ear_asym", f"{D['ear_asym']:g}", "ear: outer side this much wider, inner side this much narrower", "")
par("et", mm(D["ear_t"]), "ear thickness")
par("ear_er", mm(D["ear_er"]), "ear: front edge round (at most et/2 and 0.6 of the tip's radius)")
par("ear_ec", mm(D["ear_ec"]), "ear: back edge chamfer, 45 deg (at most 0.6 of the tip's radius)")
par("ear_dish", mm(D["ear_dish"]), "inner ear: dish depth (0: flat; the row suppresses the dish then)")
par("dish_rim", mm(D["dish_rim"]), "inner ear: rim between the outline and the dish")
par("dish_rc", mm(D["dish_rc"]), "inner ear: least half-width of the dish (its ends)")
par("dish_al", deg(D["dish_al"]), "inner ear: dish wall from the front face")
par("dish_rf", mm(D["dish_rf"]), "inner ear: floor round (the browser generator's; the master leaves it out)")
par("dish_rr", mm(D["dish_rr"]), "inner ear: rim round (the browser generator's; the master leaves it out)")
par("dish_rimf", mm(D["dish_rimf"]), "inner ear, folded: the dish ends this far short of the fold line")
par("dish_rcf", mm(D["dish_rcf"]), "inner ear, folded: corner radius of the dish's end")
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
# chain legs (bunny_spec.md "Legs"): sizes at H 150 that grow with H, the joint's play fixed
par("ls", "H/(150 mm)", "legs: scale (H / 150 mm)", "")
par("lsj", f"max(ls, {D['leg_sjmin']:g})", "legs: scale of the joints' inside (at least leg_sjmin)", "")
par("lc", mm(D["leg_c"]), "legs: play of the pins in their sockets (0.25 fused in a full print)")
par("lcf", f"lc + {D['leg_cx']:g} mm", "legs: play between the joint's other faces")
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
    "ewb": ("mm", "ear root width (fitted: ear_base*eW, at least the mouth + 3 mm + both chamfers, wider where the "
                  "mouth needs it)"),
    "eshift": ("mm", "ear moved along -a, so its root centres on the pocket's mouth (fitted)"),
    "fl0": ("mm", "folded ear: the fold line's chord, inner end (fitted, fold frame)"),
    "fl1": ("mm", "folded ear: the fold line's chord, outer end (fitted, fold frame)"),
    "dvb": ("mm", "dish: lower end on the sides (fitted: where it is 2*drc wide)"),
    "dvt": ("mm", "dish: upper end on the sides, straight top (fitted)"),
    "dvr": ("mm", "dish, folded: outer corner's centre on the side's offset (fitted)"),
    "dvl": ("mm", "dish, folded: inner corner's centre on the side's offset (fitted)"),
    "lA": ("mm", "legs: hip axis in front of the bunny's axis (fitted: the body keeps leg clear off the hip's slot)"),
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
    d, L = g["dish"], g["ear_L"]
    vb, vt = d.get("vb", 0.12 * L), d.get("vt", 0.9 * L)          # placeholders where there is no dish
    cor = d.get("corner") or {"vr": vt, "vl": vt}
    v = {"ear_at": deg(g["ear_at"]), "ear_sink": mm(g["ear_sink"]), "tshift": mm(g["tongue_shift"]),
         "u0": mm(g["u0"]), "u_top": mm(g["u_top"]), "u_tin": mm(g["u_tin"]), "u_tout": mm(g["u_tout"]),
         "tail_y": mm(g["tail_c"][1]), "tail_zc": mm(g["tail_c"][2]), "ewb": mm(g["ear_wb"]),
         "eshift": mm(g["ear_shift"]), "fl0": mm(g["fold_l0"]), "fl1": mm(g["fold_l1"]), "dvb": mm(vb),
         "dvt": mm(vt), "dvr": mm(cor["vr"]), "dvl": mm(cor["vl"]), "lA": mm(g["leg"]["A"])}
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
par("a1", "zs/sqrt(1 - base^2)", "lower half-ellipse: axial semi-axis (it passes base*b at the bed)")
par("tht", "max(atan(b/(a1*tan(aov))), acos((zs - foot_h)/a1))", "foot: ellipse parameter of its tangent point (where "
    "the outline leans aov, at least foot_h high: one line and one arc in every case)")
par("rt", "b*sin(tht)", "foot: tangent point radius")
par("zt", "zs - a1*cos(tht)", "foot: tangent point height")
par("fsl", "b*cos(tht)/(a1*sin(tht))", "foot: dr/dz of the tangent")
par("rf", "rt - zt*fsl", "base radius (flat bottom)")
par("A1", "a1 - t", "lower cavity: axial semi-axis")
par("B1", "b - t", "lower cavity: radial semi-axis")
par("thf", "acos((zs - t)/A1)", "lower cavity: ellipse parameter at its flat floor (t high)")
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
par("evc", "ear_c*eL", "ear: widest point along the length")
par("eA", "eL - evc", "ear: upper half-ellipse, semi-axis along")
par("ekr", "1 + ear_asym", "ear: outer side's width factor", "")
par("ekl", "1 - ear_asym", "ear: inner side's width factor", "")
par("erho", "((1 - ear_asym)*eW/2)^2/eA", "ear: the tip's least curvature radius")
par("eer", "min(min(ear_er, et/2), 0.6*erho)", "ear: front edge round")
par("eec", "min(ear_ec, 0.6*erho)", "ear: back edge chamfer")
par("dkap", "min(1, (eW - 2*dish_rim - 2 mm)/(2*dish_rc))", "dish: scale on narrow ears (no dish below 0.4)", "")
par("drc", "dish_rc*dkap", "dish: least half-width")
par("ddd", "ear_dish*dkap", "dish: depth")
par("drf", "dish_rf*dkap", "dish: floor round")
par("drr", "dish_rr*dkap", "dish: rim round")
par("drcf", "dish_rcf*dkap", "dish, folded: corner radius")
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
par("tze", "min(trr/sqrt(2), tail_zc)", "tail: the ball's arc ends this far below its centre (the 45 deg cone's tangent "
    "circle; the bed for a supporting tail)")
par("tzb", "min(trr*sqrt(2), tail_zc)", "tail: the cone's apex this far below the centre (the bed for a supporting tail)")
# legs: the joint (geom.legs)
par("la", f"{D['leg_a']:g} mm*lsj", "legs: joint axis height")
par("lwt", f"{D['leg_wt']:g} mm*lsj", "legs: tongue width")
par("le0", mm(D["leg_e0"]), "legs: 45 deg chamfer of the tongue's bottom side edges")
par("lrp", f"{D['leg_rp']:g} mm*max(lsj, 1)", "legs: pin radius at the tongue")
par("lhp", f"{D['leg_hp']:g} mm*max(lsj, 1)", "legs: pin height")
par("lRk", "sqrt((la - 0.2 mm)^2 + (la + lcf)^2 + (lwt/2 + lcf)^2) + 0.02 mm", "legs: knuckle radius (the cheeks meet the middle in the first layer; the innermost cheek face cuts it at 45 deg "
    "at the bed)")
par("lRc", f"{D['leg_cam']:g}*la", "legs: the tongue's front circle")
par("lwb", "lwt/2 - le0", "legs: the rod's flat bottom, half width")
par("lRl", "(la + lwb)/sqrt(2)", "legs: rod radius (its 45 deg flanks continue the tongue's chamfers)")
par("lpitch", f"max({D['leg_pitch']:g} mm*ls, 2*(lRk + lcf) + 1.4 mm)", "legs: joint to joint")
par("ltop", "135 deg - acos(la/lRc)", "legs: the tongue's cam line meets its front circle at this angle")
par("ltm", "(ltop - 45 deg)/2", "legs: the front arc's middle")
par("llim", "sqrt((lRk + lcf)^2 - la^2) + 0.5 mm", "legs: the tongue's side chamfers reach this far in front of the axis")
par("lr0", "lrp - lcf + lc*sqrt(2)", "legs: socket radius at the cheek face (the pin's cone offset by lc)")
par("lhtop", f"lRk + {D['leg_hip_top']:g} mm", "legs: the slots' top over the axis")
par("pw", f"{D['paw_w']:g} mm*ls", "legs: paw width")
par("pt", f"max({D['paw_t']:g} mm*ls, {D['paw_tmin']:g} mm)", "legs: paw thickness")
par("prf", f"{D['paw_rf']:g} mm*ls", "legs: round of the paw's rim")
par("lxs", f"pw/2 + {D['leg_gap']:g} mm*ls", "legs: centre planes at x = +-lxs")
par("lub", f"lA + 2*lpitch + lRk + lcf + {D['paw_neck']:g} mm*ls", "legs: the paw's back face (the sole at lub + pt)")
for s in SIDES:
    k = SK[s]
    par(f"bzi_{k}", f"bza_{k} + bra_{k} - brin_{k}", f"boss block {SN[s]}: top of its 45 deg face")
par("brout", "b + 5 mm", "boss blocks: outer face (outside the head; the cavity limits them)")
par("btop", "H + 2 mm", "boss blocks: top (above the head)")

# ------------------------------------------------------------------------------------------------- legs (emitters)
# Frame of a leg (geom.legs, legs.py): u = -y forward, w = x - side*lxs across, z up; the joints' axes along X at
# u = lA + k*lpitch, z = la. Every feature goes into FEAT["legs"] (suppressed in the rows without legs).
GL = geom.derive({"style": "egg", "feet": "legs"})["leg"]          # H 150: the paw's outline and domes at ls = 1


def legc(c, p):
    add(c, p)
    FEAT["legs"].append(p["name"])


def leg_sketch(name, plane):
    sketch(name, plane)
    FEAT["legs"].append(name)


def plane_wz(side, u):
    """the leg's cross-section plane at u: sketch x = w (+X), sketch y = z; normal +u (-Y)"""
    return {"origin": [f"{side}*lxs", f"-({u})", 0], "x_dir": [1, 0, 0], "y_dir": [0, 0, 1]}


def plane_uz(side):
    """the leg's centre plane: sketch x = u (-Y), sketch y = z"""
    return {"origin": [f"{side}*lxs", 0, 0], "x_dir": [0, -1, 0], "y_dir": [0, 0, 1]}


def f12(v):
    return f"{v:.12g}"


def leg_rod(tag, side, u0, length, op, body=None, targets=None):
    """the rod from u0 forward: a circle lRl about the axis line, 45 deg flanks to the flat bottom |w| <= lwb"""
    leg_sketch(f"{tag}RodSk", plane_wz(side, u0))
    line([["-lwb", "0 mm"], ["lwb", "0 mm"], ["(la + lwb)/2", "(la - lwb)/2"]])
    add("sketch.arc.three_point", {"start": ["(la + lwb)/2", "(la - lwb)/2"], "through": ["0 mm", "la + lRl"],
                                   "end": ["-(la + lwb)/2", "(la - lwb)/2"]})
    line([["-(la + lwb)/2", "(la - lwb)/2"], ["-lwb", "0 mm"]])
    finish()
    p = {"sketch": f"{tag}RodSk", "distance": length, "direction": "positive", "name": f"{tag}Rod", "operation": op}
    if body:
        p["body_name"] = body
    if targets:
        p["targets"] = targets
    legc("solid.extrude", p)


def leg_ball(tag, side, u, radius, target):
    """a knuckle sphere about the joint centre, cut at the bed, joined to target"""
    legc("solid.sphere", {"radius": radius, "center": [f"{side}*lxs", f"-({u})", "la"], "operation": "new",
                          "body_name": f"{tag}Ball", "name": f"{tag}Ball"})
    legc("solid.box", {"length": "4*lRk", "width": "4*lRk", "height": "4*lRk",
                       "center": [f"{side}*lxs", f"-({u})", "-2*lRk"], "operation": "cut",
                       "targets": [f"{tag}Ball"], "name": f"{tag}BallCut"})
    legc("solid.combine", {"target": target, "tools": [f"{tag}Ball"], "operation": "join", "name": f"{tag}BallJoin"})


def leg_slot(tag, side, u, target):
    """P's slot S: the line lRs + lcf behind the cam line, the arc to 180 deg, the wall down below the bed, everything in
    front of it, up to lhtop over the axis; |w| <= lwt/2 + lcf"""
    R = "(la + lcf)"
    leg_sketch(f"{tag}SlotSk", plane_uz(side))
    a0 = [f"{u} - {R}/sqrt(2)", f"la + {R}/sqrt(2)"]
    a1 = [f"{u} - {R}", "la"]
    line([[f"{u} + lhtop - {R}*sqrt(2)", "la + lhtop"], a0])
    add("sketch.arc.three_point", {"start": a0, "through": [f"{u} + {R}*cos(157.5 deg)", f"la + {R}*sin(157.5 deg)"],
                                   "end": a1})
    line([a1, [f"{u} - {R}", "-5 mm"], [f"{u} + 60 mm", "-5 mm"], [f"{u} + 60 mm", "la + lhtop"],
          [f"{u} + lhtop - {R}*sqrt(2)", "la + lhtop"]])
    finish()
    legc("solid.extrude", {"sketch": f"{tag}SlotSk", "distance": "lwt + 2*lcf", "direction": "symmetric",
                           "operation": "cut", "targets": [target], "name": f"{tag}Slot"})


def leg_cones(tag, side, u, target, socket):
    """the pins (join, radius lrp at |w| = lwt/2, tip lrp - lhp) or their sockets (cut: the pin's cone offset by lc,
    lr0 at the cheek faces |w| = lwt/2 + lcf, to the flat tip lrp - lhp); each starts 0.02 inside its neighbour"""
    for key, sg in (("A", 1), ("B", -1)):
        if socket:
            w0, r, h, op = "lwt/2 + lcf - 0.02 mm", "lr0 + 0.02 mm", "lhp + lc*sqrt(2) - lcf + 0.02 mm", "cut"
        else:
            w0, r, h, op = "lwt/2 - 0.02 mm", "lrp + 0.02 mm", "lhp + 0.02 mm", "join"
        legc("solid.cone", {"radius": r, "top_radius": "lrp - lhp", "height": h,
                            "base": [f"{side}*lxs + {sg}*({w0})", f"-({u})", "la"], "axis": [sg, 0, 0],
                            "operation": op, "targets": [target], "name": f"{tag}{'Sock' if socket else 'Pin'}{key}"})


def leg_d_end(tag, side, u, target):
    """D's end at the joint u: the rod cut back by the sphere lRk + lcf outside the tongue band, the tongue, its pins,
    the tongue's bottom side edges chamfered (on the rod's flank planes) from 0.2 behind its back chamfer's foot"""
    legc("solid.sphere", {"radius": "lRk + lcf", "center": [f"{side}*lxs", f"-({u})", "la"], "operation": "new",
                          "body_name": f"{tag}Clear", "name": f"{tag}Clear"})
    legc("solid.box", {"length": "lwt", "width": "4*lRk", "height": "4*lRk", "center": [f"{side}*lxs", f"-({u})", "la"],
                       "operation": "cut", "targets": [f"{tag}Clear"], "name": f"{tag}ClearBand"})
    # the band splits the sphere into two caps: "Clear" and "Clear (1)"
    legc("solid.combine", {"target": target, "tools": [f"{tag}Clear", f"{tag}Clear (1)"], "operation": "cut",
                           "name": f"{tag}ClearCut"})
    leg_sketch(f"{tag}TongueSk", plane_uz(side))
    c0 = [f"{u} + lRc/sqrt(2)", "la - lRc/sqrt(2)"]
    c1 = [f"{u} + lRc*cos(ltop)", "la + lRc*sin(ltop)"]
    s0 = [f"{u} - la/sqrt(2)", "la + la/sqrt(2)"]
    s1 = [f"{u} - la", "la"]
    add("sketch.arc.three_point", {"start": c0, "through": [f"{u} + lRc*cos(ltm)", "la + lRc*sin(ltm)"], "end": c1})
    line([c1, s0])
    add("sketch.arc.three_point", {"start": s0, "through": [f"{u} + la*cos(157.5 deg)", "la + la*sin(157.5 deg)"],
                                   "end": s1})
    line([s1, [u, "0 mm"], [f"{u} + sqrt(2)*lRc - la", "0 mm"], c0])
    finish()
    legc("solid.extrude", {"sketch": f"{tag}TongueSk", "distance": "lwt", "direction": "symmetric",
                           "operation": "join", "targets": [target], "name": f"{tag}Tongue"})
    leg_cones(tag, side, u, target, socket=False)
    leg_sketch(f"{tag}ChamSk", plane_wz(side, f"{u} - 0.2 mm"))
    for sg in ("", "-"):
        line([[f"{sg}(lwb - 0.5 mm)", "-0.5 mm"], [f"{sg}(lwt/2 + 0.5 mm)", "-0.5 mm"],
              [f"{sg}(lwt/2 + 0.5 mm)", "lwt/2 + 0.5 mm - lwb"]], closed=True)
    finish()
    legc("solid.extrude", {"sketch": f"{tag}ChamSk", "distance": "llim + 0.2 mm", "direction": "positive",
                           "operation": "cut", "targets": [target], "name": f"{tag}Cham"})


def leg_p_end(tag, side, u, target):
    """P's end at the joint u: the knuckle, its slot, the sockets"""
    leg_ball(tag, side, u, "lRk", target)
    leg_slot(tag, side, u, target)
    leg_cones(tag, side, u, target, socket=True)


def hip_add(side):
    tag = f"Hip{SK[side]}"
    leg_rod(tag, side, "0 mm", "lA", "join", targets=["Unterteil"])
    leg_ball(tag, side, "lA", "lRk", "Unterteil")


def hip_cut(side):
    tag = f"Hip{SK[side]}"
    leg_slot(tag, side, "lA", "Unterteil")
    leg_cones(tag, side, "lA", "Unterteil", socket=True)


def leg_link(side, k):
    tag, body = f"G{k}{SK[side]}", f"Bein_{SN[side]}_{k}"
    u0, u1 = ("lA", "lA + lpitch") if k == 1 else ("lA + lpitch", "lA + 2*lpitch")
    leg_rod(tag, side, u0, "lpitch", "new", body=body)
    leg_d_end(tag, side, u0, body)
    leg_p_end(tag, side, u1, body)


def paw_xy(q):
    """a point of the paw's outline (H 150) at the bunny's size"""
    return [f"{f12(q[0])} mm*ls", f"{f12(q[1])} mm*ls"]


def paw_mid(seg):
    """a point in the middle of an outline segment (H 150, the paw's plane)"""
    if seg[0] == "line":
        (x0, z0), (x1, z1) = seg[1], seg[2]
        return ((x0 + x1) / 2, (z0 + z1) / 2)
    _, c, r, p0, p1, ccw = seg
    a0, a1 = math.atan2(p0[1] - c[1], p0[0] - c[0]), math.atan2(p1[1] - c[1], p1[0] - c[0])
    if ccw:
        while a1 <= a0:
            a1 += 2 * math.pi
    else:
        while a1 >= a0:
            a1 -= 2 * math.pi
    m = (a0 + a1) / 2
    return (c[0] + r * math.cos(m), c[1] + r * math.sin(m))


def paw_dome(tag, i, d, u_face, facing, keep_from, body=None):
    """an ellipsoid cap (geom.paw_domes / dome_axes) in the paw's plate frame (built at the origin: x = w, y = -u from
    the back face, z), cut where it reaches more than 0.02 into the plate (toes) or at the sole (pads)"""
    cw, cz, fa, fb, rot, h = d
    A0, B0, _ = geom.dome_axes(fa / GL["s"], fb / GL["s"], h)
    A, B = f"{f12(A0)} mm*ls", f"{f12(B0)} mm*ls"
    C = f"min({h:g} mm/(1 - 1/sqrt(2)), {A}, {B})"
    name = f"{tag}{i}"
    legc("solid.sphere", {"radius": A, "operation": "new", "body_name": body or name, "name": name})
    name = body or name
    legc("solid.scale", {"bodies": [name], "factors": [1, f"({C})/({A})", f"({B})/({A})"], "origin": [0, 0, 0],
                         "name": f"{name}Scale"})
    if abs(rot) > 1e-9:
        legc("solid.move", {"bodies": [name], "axis": [0, 1, 0], "angle": f"{-rot:g} deg", "name": f"{name}Turn"})
    sign = "+" if facing < 0 else "-"                       # the centre lies C/sqrt2 inside the plate
    legc("solid.move", {"bodies": [name], "translate": [f"{f12(cw / GL['s'])} mm*ls", f"-({u_face} {sign} ({C})/sqrt(2))",
                                                        f"{f12(cz / GL['s'])} mm*ls"], "name": f"{name}Place"})
    # keep_from: the part beyond the plane u = keep_from (pads: u >= keep_from; toes: u <= keep_from)
    y0 = f"-({keep_from})"
    centre = f"{y0} - pw" if facing < 0 else f"{y0} + pw"     # toes keep u <= keep_from: cut y < y0, pads cut y > y0
    legc("solid.box", {"length": "4*pw", "width": "2*pw", "height": "4*pw", "center": [0, centre, "pw"],
                       "operation": "cut", "targets": [name], "name": f"{name}Cut"})
    return name


def leg_paw(side):
    tag, body, sn = f"P{SK[side]}", f"Pfote_{SN[side]}", SN[side]
    u2 = "lA + 2*lpitch"
    leg_rod(tag, side, u2, f"lub + prf + 0.5 mm - ({u2})", "new", body=body)
    leg_d_end(tag, side, u2, body)
    # the plate at the origin (back face on y = 0, the sole on y = -pt), its rim rounded, cut at the bed, the toes on
    # its back; the pads beside it; then all moved to the paw's place and the plate joined
    plate = f"{tag}Plate"
    leg_sketch(f"{tag}PlateSk", {"origin": [0, 0, 0], "x_dir": [1, 0, 0], "y_dir": [0, 0, 1]})
    for seg in GL["paw"]["segs"]:
        if seg[0] == "line":
            line([paw_xy(q) for q in (seg[1], seg[2])])
        else:
            add("sketch.arc.three_point", {"start": paw_xy(seg[3]), "through": paw_xy(paw_mid(seg)),
                                           "end": paw_xy(seg[4])})
    finish()
    legc("solid.extrude", {"sketch": f"{tag}PlateSk", "distance": "pt", "direction": "positive", "operation": "new",
                           "body_name": plate, "name": plate})
    picks = [[r6(x), r6(y), r6(z)] for x, z in map(paw_mid, GL["paw"]["segs"]) for y in (0.0, -GL["paw_t"])]
    legc("solid.fillet", {"edges": picks, "radius": "prf", "body": plate, "name": f"{tag}Rim"})
    legc("solid.box", {"length": "4*pw", "width": "4*pw", "height": "pw", "center": [0, 0, "-pw/2"], "operation": "cut",
                       "targets": [plate], "name": f"{tag}PlateBed"})
    toes = [paw_dome(f"{tag}Toe", i, d, "0 mm", -1, "0.02 mm") for i, d in enumerate(GL["toes"], 1)]
    legc("solid.combine", {"target": plate, "tools": toes, "operation": "join", "name": f"{tag}Toes"})
    pads = [paw_dome(f"{tag}Pad", i, d, "pt", 1, "pt", f"Ballen_{sn}" if i == 1 else None)
            for i, d in enumerate(GL["pads"], 1)]
    legc("solid.combine", {"target": pads[0], "tools": pads[1:], "operation": "join", "touching": "one_body",
                           "name": f"{tag}Pads"})
    legc("solid.move", {"bodies": [plate, f"Ballen_{sn}"], "translate": [f"{side}*lxs", "-lub", "0 mm"],
                        "name": f"{tag}Place"})
    legc("solid.combine", {"target": body, "tools": [plate], "operation": "join", "name": f"{tag}PlateJoin"})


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
# tail: a ball on a tangent 45 deg cone (apex down), revolved about the vertical through its centre; a supporting
# tail (tail_zc 0.6*trr) stops at the bed: the arc ends there and the cone's line runs along it (same topology)
sketch("TailSk", {"origin": [0, "tail_y", "tail_zc"], "x_dir": [0, 1, 0], "y_dir": [0, 0, 1]})
add("sketch.arc.three_point", {"start": ["0 mm", "trr"], "through": ["trr", "0 mm"],
                               "end": ["sqrt(trr^2 - tze^2)", "-tze"]})
line([["sqrt(trr^2 - tze^2)", "-tze"], ["0 mm", "-tzb"], ["0 mm", "trr"]])
finish()
add("solid.revolve", {"sketch": "TailSk", "axis": "y", "name": "Tail", "operation": "join", "targets": ["Unterteil"]})
# the legs' hips: the rod from the bunny's axis and the knuckle, joined before the cavity (it takes the rod's inner part)
for s in SIDES:
    hip_add(s)
sketch("LowerCavity", RZ)
line([["B1*sin(thc)", "zs - A1*cos(thc)"], ["ri", "zs - hw"], ["ri", "zs + hc + 1 mm"], ["0 mm", "zs + hc + 1 mm"],
      ["0 mm", "t"], ["B1*sin(thf)", "t"]])
eq("B1*sin(t rad)", "zs - A1*cos(t rad)", "thf", "thc")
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

# the hips' slots and sockets (the hip axis keeps the body clear of the slot)
for s in SIDES:
    hip_cut(s)

# ------------------------------------------------------------------------------------------------- legs
stage("s2_legs")
for s in SIDES:
    for k in (1, 2):
        leg_link(s, k)
    leg_paw(s)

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


# ear outline (bunny_spec.md "Ears"): side s (+1 outer, -1 inner), a = cx(v) + s k_s h(v), cx = ear_curve v^2 / L,
# h = lower part (sin^neck) below evc spliced with the upper half-ellipse above it (both flat at evc: min / max)
def x_h(v):
    return (f"(ewb/2 + (eW - ewb)/2*sin(pi/2*min({v}, evc)/evc rad)^ear_neck"
            f" + eW/2*sqrt(max(0, 1 - ((max({v}, evc) - evc)/eA)^2)) - eW/2)")


def x_dh(v):
    X = f"(pi/2*min({v}, evc)/evc rad)"
    Q = f"((max({v}, evc) - evc)/eA)"
    return (f"((eW - ewb)/2*ear_neck*sin({X})^(ear_neck - 1)*cos({X})*pi/(2*evc)"
            f" - eW/2*{Q}/(eA*sqrt(max(1e-12, 1 - {Q}^2))))")


def x_side(s, v):
    return f"(ear_curve*({v})^2/eL {'+' if s > 0 else '-'} {'ekr' if s > 0 else 'ekl'}*{x_h(v)})"


def x_sided(s, v):
    return f"(2*ear_curve*({v})/eL {'+' if s > 0 else '-'} {'ekr' if s > 0 else 'ekl'}*{x_dh(v)})"


def x_off(s, v, d):
    """The side's point at v moved d inward along its normal: [a, v] expressions."""
    t = x_sided(s, v)
    return [f"({x_side(s, v)} - ({s})*({d})/sqrt(1 + {t}^2))", f"({v} + ({s})*({d})*{t}/sqrt(1 + {t}^2))"]


def x_unit_tan(s, v, sign=1):
    t = x_sided(s, v)
    return [f"({sign})*{t}/sqrt(1 + {t}^2)", f"({sign})/sqrt(1 + {t}^2)"]


def ear_outline_curves():
    """The ear outline's curves from (ekr*ewb/2, 0) over the tip to (-ekl*ewb/2, 0): lower outer, upper outer, upper
    inner, lower inner (sketch x = a, y = v)."""
    low = "(ewb/2 + (eW - ewb)/2*sin(pi/2*t/evc rad)^ear_neck)"
    V = "(evc + eA*cos(t rad))"
    eq(f"ear_curve*t^2/eL + ekr*{low}", "t", "0 mm", "evc", "range")
    eq(f"ear_curve*{V}^2/eL + ekr*eW/2*sin(t rad)", V, "90 deg", 0)
    eq(f"ear_curve*{V}^2/eL - ekl*eW/2*sin(t rad)", V, 0, "90 deg")
    eq(f"ear_curve*t^2/eL - ekl*{low}", "t", "evc", "0 mm", "range")


# dish: derived points (expressions over the fitted ends): the caps' control points, the folded corners
def bez_params(tag, q0, t0, q1, t1, what, short=False):
    """Cubic cap from q0 leaving along the unit t0 to q1 arriving against the unit t1, control length 2/3 chord;
    short: 2/3 chord / (1 + max(0, cos(phi/2) - cos(CAP_PHI/2))), cos(phi/2) = sqrt((1 - t0.t1)/2)
    (geom.bezier_cap)."""
    par(f"{tag}x0", q0[0], f"{what}: start a")
    par(f"{tag}y0", q0[1], f"{what}: start v")
    par(f"{tag}x3", q1[0], f"{what}: end a")
    par(f"{tag}y3", q1[1], f"{what}: end v")
    dot = f"({t0[0]})*({t1[0]}) + ({t0[1]})*({t1[1]})"
    div = f"/(1 + max(0, sqrt((1 - ({dot}))/2) - cos({geom.CAP_PHI / 2:g} deg)))" if short else ""
    par(f"{tag}k", f"2/3*sqrt(({tag}x3 - {tag}x0)^2 + ({tag}y3 - {tag}y0)^2){div}", f"{what}: control length")
    par(f"{tag}x1", f"{tag}x0 + {tag}k*{t0[0]}", f"{what}: control 1 a")
    par(f"{tag}y1", f"{tag}y0 + {tag}k*{t0[1]}", f"{what}: control 1 v")
    par(f"{tag}x2", f"{tag}x3 + {tag}k*{t1[0]}", f"{what}: control 2 a")
    par(f"{tag}y2", f"{tag}y3 + {tag}k*{t1[1]}", f"{what}: control 2 v")


def bez_curve(tag):
    c = lambda k: (f"(1 - t)^3*{tag}{k}0 + 3*(1 - t)^2*t*{tag}{k}1 + 3*(1 - t)*t^2*{tag}{k}2 + t^3*{tag}{k}3")
    eq(c("x"), c("y"), 0, 1)


stage("s1_params")
bez_params("dbq", x_off(-1, "dvb", "dish_rim"), x_unit_tan(-1, "dvb", -1), x_off(1, "dvb", "dish_rim"),
           x_unit_tan(1, "dvb", -1), "dish bottom cap")
bez_params("dtq", x_off(1, "dvt", "dish_rim"), x_unit_tan(1, "dvt"), x_off(-1, "dvt", "dish_rim"),
           x_unit_tan(-1, "dvt"), "dish top cap (straight)", short=True)
for k, s, vv in (("r", 1, "dvr"), ("l", -1, "dvl")):
    c = x_off(s, vv, "dish_rim + drcf")
    q = x_off(s, vv, "dish_rim")
    par(f"fc{k}x", c[0], f"dish, folded: corner centre {k}, a")
    par(f"fc{k}y", c[1], f"dish, folded: corner centre {k}, v")
    par(f"fs{k}x", q[0], f"dish, folded: corner start {k} (on the side), a")
    par(f"fs{k}y", q[1], f"dish, folded: corner start {k}, v")
# the run is the two arcs' common tangent: parallel to the line through their centres, drcf toward the fold line, so
# the arcs end on it tangent whatever the fitted dvr / dvl round to (geom.py puts both centres rimf + rcf short of the
# line; 6 digits miss that by up to 3e-5 mm, and a three-point arc ending on a run placed from the fold line then met it
# in a kink of 1e-3 deg, where the taper cut left a face of no width: a non-manifold STL)
par("frun", "sqrt((fclx - fcrx)^2 + (fcly - fcry)^2)", "dish, folded: the run's length (between the corner centres)")
for k in ("r", "l"):
    par(f"fe{k}x", f"fc{k}x + drcf*(fcly - fcry)/frun", f"dish, folded: corner end {k} (on the run), a")
    par(f"fe{k}y", f"fc{k}y + drcf*(fcrx - fclx)/frun", f"dish, folded: corner end {k}, v")
    m = f"sqrt((fs{k}x + fe{k}x - 2*fc{k}x)^2 + (fs{k}y + fe{k}y - 2*fc{k}y)^2)"
    par(f"fm{k}x", f"fc{k}x + drcf*(fs{k}x + fe{k}x - 2*fc{k}x)/{m}", f"dish, folded: corner {k}'s middle, a")
    par(f"fm{k}y", f"fc{k}y + drcf*(fs{k}y + fe{k}y - 2*fc{k}y)/{m}", f"dish, folded: corner {k}'s middle, v")
stage("s4_ears")


def cu(c, u):
    """Tongue frame (c across, u along the tongue axis) to the ear plane (a, v): expressions."""
    return [f"({c})*ca + ({u})*da", f"({c})*cv + ({u})*dv"]


def world(side, a, v, w):
    """Ear-local (a, v, w) in the build frame before the fold and placement: X = side*a, Y = -w, Z = v (numbers)."""
    return [r6(side * a), r6(-w), r6(v)]


for s in SIDES:
    n = SN[s]
    ear, tongue, pocket = f"Ohr_{n}", f"Zunge_{n}", f"Tasche_{n}"
    g0 = G0
    te0 = g0["ear_t"]
    # flat ear: outline from the root edge (v = -ear_sink) over the tip, et thick from the back face
    sketch(f"EarSk_{n}", ear_plane(s, "-et/2"))
    line([["-ekl*ewb/2", "-ear_sink"], ["ekr*ewb/2", "-ear_sink"], ["ekr*ewb/2", "0 mm"]])
    ear_outline_curves()
    line([["-ekl*ewb/2", "0 mm"], ["-ekl*ewb/2", "-ear_sink"]])
    finish()
    add("solid.extrude", {"sketch": f"EarSk_{n}", "distance": "et", "direction": toward_w(s), "name": f"Ear_{n}",
                          "body_name": ear, "operation": "new"})
    # front edge round from root side to root side (the root edge stays sharp: it lies in the head), back chamfer (45
    # deg: the ear prints on its back) along the outline from ear_root_plain above v = 0 up, so the root sides stay
    # upright where they stand out of the head (a chamfer there met the trim face in a corner leaning 62 deg,
    # bunny_spec.md "Ears"). Every edge picked: the outline's pieces meet tangent or nearly so (the tip; at v = 0
    # sin^neck leaves the root side tangent, the spline a few degrees off), and SolidCraft's chain through them comes
    # and goes with the parameters (narrow ears: the chamfer stopped at the tip, ran down the root sides). So the
    # chamfer works on the ear above ear_root_plain split off, the rest rejoined after it: a fill under the chamfer, or
    # a split at v = 0, failed where the outline runs on straight from the root side (W = wb: SolidCraft's booleans
    # refuse a plane through that seam)
    vh = g0["ear_c"] * g0["ear_L"] / 2
    picks = [geom.ear_up(g0, sg, math.pi / 4) for sg in (1, -1)] + [(geom.ear_side(g0, sg, vh), vh) for sg in (1, -1)]
    roots = [(geom.ear_side(g0, sg, 0.0), -1.0) for sg in (1, -1)]
    add("solid.fillet", {"edges": [world(s, a, v, te0 / 2) for a, v in picks + roots], "radius": "eer", "body": ear,
                         "name": f"EarRound_{n}"})
    root = f"Wurzel_{n}"
    add("solid.split_body", {"body": ear, "plane": {"origin": [0, 0, g0["ear_root_plain"]], "normal": [0, 0, 1]},
                             "body_name": root, "name": f"RootSplit_{n}"})
    add("solid.chamfer", {"edges": [world(s, a, v, -te0 / 2) for a, v in picks], "distance": "eec", "body": ear,
                          "name": f"EarChamfer_{n}"})
    add("solid.combine", {"target": ear, "tools": [root], "operation": "join", "name": f"RootJoin_{n}"})
    # inner ear: a dish in the front face, its wall dish_al from the face (a taper cut). The straight dish: the sides'
    # offsets by dish_rim between dvb and dvt, closed by cubic caps. The master leaves out the rounds at its floor and
    # rim (drf, drr; the browser generator has them): SolidCraft 0.58 refuses them after a parameter change to a smaller
    # dish (the cut keeps its first build's faces, H 100) and at H 220 even in a fresh build, whatever we tried
    # (bunny_spec.md "Dish in the master")

    def dish_cut(tag, group):
        add("solid.extrude", {"sketch": f"DishSk{tag}_{n}", "distance": "ddd", "direction": toward_w(-s),
                              "taper": "-(90 deg - dish_al)", "operation": "cut", "targets": [ear],
                              "name": f"Dish{tag}_{n}"})
        group += [f"DishSk{tag}_{n}", f"Dish{tag}_{n}"]

    sketch(f"DishSkS_{n}", ear_plane(s, "et/2"))
    eq(*x_off(1, "t", "dish_rim"), "dvb", "dvt", "range")
    bez_curve("dtq")
    eq(*x_off(-1, "t", "dish_rim"), "dvt", "dvb", "range")
    bez_curve("dbq")
    finish()
    FEAT[f"dishS{s}"] = []
    dish_cut("S", FEAT[f"dishS{s}"])
    add("timeline.suppress", {"features": FEAT[f"dishS{s}"], "suppressed": True})
    # the folded ear's dish: up to the corners (radius drcf, centres on the sides' offsets by dish_rim + drcf), the
    # run dish_rimf short of the fold line between them
    sketch(f"DishSkF_{n}", ear_plane(s, "et/2"))
    eq(*x_off(1, "t", "dish_rim"), "dvb", "dvr", "range")
    add("sketch.arc.three_point", {"start": ["fsrx", "fsry"], "through": ["fmrx", "fmry"], "end": ["ferx", "fery"]})
    line([["ferx", "fery"], ["felx", "fely"]])
    add("sketch.arc.three_point", {"start": ["felx", "fely"], "through": ["fmlx", "fmly"], "end": ["fslx", "fsly"]})
    eq(*x_off(-1, "t", "dish_rim"), "dvl", "dvb", "range")
    bez_curve("dbq")
    finish()
    FEAT[f"dishF{s}"] = []
    dish_cut("F", FEAT[f"dishF{s}"])
    # fold: turn the fold line onto the X axis (about Y by the tilt), cut the ear there (the tip from a copy, so the
    # base's back face stays the only face of the ear's start face and keeps its name: the print face holds in both
    # states), the bend: the base's cut face revolved about the fold axis (fold_r above the front face), so the ear's
    # round and chamfer go on round it, and on each end a triangle revolved with it that makes the back chamfer 45 deg
    # in the cut plane, from the side's foot (fl0 / fl1, eec above the back face) down: the fold line crosses the
    # outline at an angle, which flattens the chamfer in the cut, and revolved it would hang near the bed. The triangle
    # reaches 2*eec inward, into the cut face (its own chamfer starts eec/sin(crossing) inward). Its 45 deg edge passes
    # 0.02 mm under the side's foot, and its corner lies 0.08 mm outside the side (a sliver ridge round the bend, 0.04 mm
    # high at the side): through the foot itself, the revolved edge lay within µm of the face's vertex (fl0 / fl1 are
    # fitted numbers), and SolidCraft 0.59's join failed ("merged vertex needs tolerance": long ears, fold 60 / 90 deg).
    # Turn the tip by fold_ang, a 45 deg foot under the bend's outer arc as wide as the section's back (bunny_spec.md
    # "Fold"), join, turn back. SolidCraft 0.58 kept the cut face's first-build outline through a parameter change to a
    # larger ear (H 220: 940 mm3 of the bend missing); 0.59 follows it (check_sc.py, 2026-12-09)
    fz = "fold_v*cos(fold_tilt)"
    xo = "fold_v*sin(fold_tilt)"
    fv, bt = g0["fold_v"], math.radians(g0["fold_tilt"])
    pick = [r6(s * ((g0["fold_l0"] + g0["fold_l1"]) / 2 + fv * math.sin(bt))), 0, r6(fv * math.cos(bt))]
    tip = f"Spitze_{n}"
    f = [f"FoldIn_{n}", f"FoldCopy_{n}", f"FoldBase_{n}", f"FoldTipCut_{n}", f"Bend_{n}", f"BendFaceSk_{n}",
         f"BendFillSk_{n}", f"BendFill_{n}", f"FoldTip_{n}", f"BendFootSk_{n}", f"BendFoot_{n}", f"FoldJoin_{n}",
         f"FoldOut_{n}"]
    f_in, f_copy, f_base, f_tipcut, f_bend, f_bface, f_fsk, f_fill, f_tip, f_footsk, f_foot, f_join, f_out = f
    big = "4*(eL + eW)"
    axis = {"origin": [0, "-wa", fz], "dir": [1, 0, 0]}
    add("solid.move", {"bodies": [ear], "axis": [0, 1, 0], "angle": f"{s}*fold_tilt", "name": f_in})
    add("solid.move", {"bodies": [ear], "copy": True, "translate": ["0 mm", "0 mm", "0 mm"], "body_name": tip,
                       "name": f_copy})
    add("solid.box", {"length": big, "width": big, "height": "2*(eL + eW)", "center": [0, 0, f"{fz} + eL + eW"],
                      "operation": "cut", "targets": [ear], "name": f_base})
    add("solid.box", {"length": big, "width": big, "height": "2*(eL + eW)", "center": [0, 0, f"{fz} - eL - eW"],
                      "operation": "cut", "targets": [tip], "name": f_tipcut})
    add("solid.revolve", {"face": pick, "face_body": ear, "axis": axis, "angle": "fold_ang", "operation": "new",
                          "body_name": f"Knick_{n}", "name": f_bend})
    # the revolve's own sketch of the face: named, and switched with the fold group (face_sketch)
    add("timeline.rename", {"feature": "Sketch1", "name": f_bface})
    sketch(f_fsk, {"origin": [0, 0, fz], "x_dir": [1, 0, 0], "y_dir": [0, 1, 0]})
    for fl, d, o in (("fl1", "-", "+"), ("fl0", "+", "-")):
        line([[f"{s}*({fl} + {xo} {d} (eec - 0.02 mm))", "et/2"],
              [f"{s}*({fl} + {xo} {o} 0.08 mm)", "et/2 - eec - 0.06 mm"],
              [f"{s}*({fl} + {xo} {d} 2*eec)", "et/2"]], closed=True)
    finish()
    add("solid.revolve", {"sketch": f_fsk, "axis": axis, "angle": "fold_ang", "operation": "join",
                          "targets": [f"Knick_{n}"], "name": f_fill})
    add("solid.move", {"bodies": [tip], "axis": [1, 0, 0], "origin": [0, "-wa", fz], "angle": "fold_ang",
                       "name": f_tip})
    # the foot over the section's back (fl0 + eec - 0.02 mm to fl1 - eec + 0.02 mm); at radii over Ro - 0.3 mm, up to
    # wa + et/2 - Ro/sqrt(2) high, from 0.3 mm behind the fold line
    sketch(f_footsk, {"origin": [f"{s}*(fl0 + eec - 0.02 mm + {xo})", 0, fz], "x_dir": [0, 0, 1], "y_dir": [0, -1, 0]})
    E = "0.3 mm"
    line([[f"-{E}", "-et/2"], ["(sqrt(2) - 1)*Ro", "-et/2"], ["Ro/sqrt(2)", "wa - Ro/sqrt(2)"],
          [f"(Ro - {E})/sqrt(2)", f"wa - (Ro - {E})/sqrt(2)"]])
    add("sketch.arc.three_point", {"start": [f"(Ro - {E})/sqrt(2)", f"wa - (Ro - {E})/sqrt(2)"],
                                   "through": [f"(Ro - {E})*sin(22.5 deg)", f"wa - (Ro - {E})*cos(22.5 deg)"],
                                   "end": ["0 mm", f"wa - (Ro - {E})"]})
    line([["0 mm", f"wa - (Ro - {E})"], [f"-{E}", f"wa - (Ro - {E})"], [f"-{E}", "-et/2"]])
    finish()
    add("solid.extrude", {"sketch": f_footsk, "distance": "fl1 - fl0 - 2*(eec - 0.02 mm)",
                          "direction": "positive" if s > 0 else "negative", "operation": "new",
                          "body_name": f"Fussknick_{n}", "name": f_foot})
    add("solid.combine", {"target": ear, "tools": [f"Knick_{n}", tip, f"Fussknick_{n}"], "operation": "join",
                          "name": f_join})
    add("solid.move", {"bodies": [ear], "axis": [0, 1, 0], "angle": f"{-s}*fold_tilt", "name": f_out})
    FEAT[f"fold{s}"] = f
    # the root centres on the pocket's mouth: the ear (not the tongue, not the pocket) moves along -a
    add("solid.move", {"bodies": [ear], "translate": [f"{-s}*eshift", "0 mm", "0 mm"], "name": f"EarShift_{n}"})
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
    supp.update({f: not g["legs"] for f in FEAT["legs"]})
    for s in SIDES:
        folded = g["fold"] in ("both", "left" if s < 0 else "right")
        supp.update({f: not folded for f in FEAT[f"fold{s}"]})
        supp.update({f: g["dish_kind"][s] != "straight" for f in FEAT[f"dishS{s}"]})
        supp.update({f: g["dish_kind"][s] != "corner" for f in FEAT[f"dishF{s}"]})
    return v, supp


def main():
    rows = {name: geom.derive(p) for name, p in ROWS.items()}
    for name, g in rows.items():
        _, probs = geom.checks(g)
        assert not probs, (name, probs)
        assert g["feet_kind"] == {"Ei-Hase": "feet", "Kugelkopf": "none"}.get(name, "legs"), name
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
                      ("ear_w", "ear_w"), ("ear_c", "ear_c"), ("ear_base", "ear_base"), ("ear_t", "et"),
                      ("ear_dish", "ear_dish"), ("ear_splay", "ear_splay"), ("ear_lean", "ear_lean"),
                      ("ear_turn", "ear_turn"), ("fold_at", "fold_at"), ("fold_ang", "fold_ang"),
                      ("fold_tilt", "fold_tilt"), ("lp", "lp"), ("ear_fit", "ear_fit"), ("tail_r", "tail_r"),
                      ("base", "base"), ("leg_c", "lc"),
                      ("di", "di"), ("cr", "cr")):
        x = g[key]
        unit = {"aon": " deg", "ear_splay": " deg", "ear_lean": " deg", "ear_turn": " deg", "fold_ang": " deg",
                "fold_tilt": " deg"}.get(key, " mm" if key in ("H", "t", "ear_t", "ear_dish", "lp", "ear_fit", "leg_c", "di",
                                                               "cr") else "")
        v[name] = f"{r6(x):g}{unit}"
    return g, v


if __name__ == "__main__":
    if "--params" in sys.argv:
        args = dict((a.split("=") + [""])[:2] for a in sys.argv[1:] if a != "--params")
        _, v = params_for({k: (x if k in ("style", "fold", "feet") else float(x)) for k, x in args.items()})
        print(json.dumps(v, indent=1))
    else:
        main()
