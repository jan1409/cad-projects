"""H1 fit test of the parametric Easter bunny (bunny_spec.md "Fit test"), built in SolidCraft from a command script.

All parts come from the egg body at H 100, the smallest size. There the keyed pins sit only 5.9 mm off their wrong
slots, and the pocket walls are at their least, 1.2 mm:

- Deckel: the whole lid (head) with both ear pockets in their bosses and the three keyed pins (0 / 110 / 235 deg).
  The right pocket (+X, seen from the front) has the plug star's 12 mm prongs, the left one 10 mm prongs.
- Unterteilring: the lower part's band from 5 mm below the split, with the collar, the keyed grooves and the detents.
- Six ear stubs: per side, the ear up to its widest point with the tongue for ear_fit 0.10 / 0.15 / 0.20, marked by
  1 / 2 / 3 notches in its top edge.

  .venv/Scripts/python.exe gen_fit.py   -> Easter/export/fit_test_bunny/: STLs laid on their print faces, plate 3MF,
                                           assembled STEP and STLs, fit_test_bunny.sc, then the checks (check_fit.py)
"""
import json
import math
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
import geom  # noqa: E402

CLI = r"C:\Program Files\SolidCraft\solidcraft-cli.exe"
OUT = os.path.join(ROOT, "Easter", "export", "fit_test_bunny")
BASE = {"style": "egg", "H": 100.0}
LP = {1: 12.0, -1: 10.0}            # prong length per side: right (+X) as the plug star, left the short variant
FITS = (0.10, 0.15, 0.20)           # ear_fit of the stubs: 1 / 2 / 3 notches
BAND = 5.0                          # lower ring: band below the split
SIDE_NAME = {1: "rechts", -1: "links"}
TOL = 0.001                         # equation curve tolerance, mm

cmds = []


def add(c, p):
    cmds.append({"command": c, "params": p})


def par(name, expr, comment, unit=None):
    p = {"name": name, "expression": expr, "comment": comment}
    if unit is not None:
        p["unit"] = unit
    add("parameters.add", p)


def r6(x):
    return round(float(x), 6)


def vec(v):
    return [round(float(x), 12) for x in v]


def sketch(name, plane, offset=None):
    p = {"plane": plane, "name": name}
    if offset is not None:
        p["offset"] = offset
    add("sketch.create", p)


def finish():
    add("sketch.finish", {})


def line(points, closed=False):
    add("sketch.line", {"points": [[x if isinstance(x, str) else r6(x) for x in p] for p in points], "closed": closed})


def arc_eq(B, A, start, end):
    """Ellipse arc (r, z) = (B sin t, zs - A cos t), centred on the split plane (as the egg's gen.py)."""
    add("sketch.equation_curve", {"x": f"{B}*sin(t rad)", "y": f"zs - {A}*cos(t rad)", "start": start, "end": end,
                                  "tolerance": TOL})


def rz(alpha):
    """The r-z sketch plane turned by alpha (deg) about Z: sketch x = radius at that angle, sketch y = height."""
    a = math.radians(alpha)
    return {"origin": [0, 0, 0], "x_dir": vec([math.cos(a), math.sin(a), 0]), "y_dir": [0, 0, 1]}


def add3(*vs):
    return [sum(v[i] for v in vs) for i in range(3)]


def mul(k, v):
    return [k * x for x in v]


def cross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def plane_at(origin, xd, yd, ew):
    """A sketch plane and the extrude direction that goes along +ew from it."""
    n = cross(xd, yd)
    return ({"origin": vec(origin), "x_dir": vec(xd), "y_dir": vec(yd)}, "positive" if dot(n, ew) > 0 else "negative")


def ear_axes(g, side):
    """World frame of one ear and of its tongue plane: o, ea, ev, ew, C (tongue across, outward), D (tongue axis)."""
    o, ea, ev, ew = geom.ear_frame(g, side)
    _, (da, dv), (ca, cv) = g["pocket"][side]
    C = add3(mul(ca, ea), mul(cv, ev))
    D = add3(mul(da, ea), mul(dv, ev))
    return list(o), list(ea), list(ev), list(ew), C, D


# ------------------------------------------------------------------------------------------------- numbers
G = {s: geom.derive({**BASE, "lp": LP[s]}) for s in (1, -1)}
g = G[1]
for k in ("ear_at", "tongue_shift", "ear_sink", "ear_wb", "u_top", "u_tin", "u_tout", "zs", "rb"):
    assert abs(G[1][k] - G[-1][k]) < 1e-9, k        # the two prong lengths change nothing but the pocket's depth
for s in (1, -1):
    _, probs = geom.checks(G[s])
    assert not probs, (s, probs)
ANG = list(g["pins"])

# ------------------------------------------------------------------------------------------------- parameters
D0 = geom.DEFAULTS
par("H", f"{g['H']:g} mm", "body height without the ears")
par("k", f"{g['k']:g}", "egg body: width / height", "")
par("s", f"{g['s']:g}", "egg body: split (widest point) / H", "")
par("t", f"{g['t']:g} mm", "wall")
par("aov", f"{g['aov']:g} deg", "foot cone lean")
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
    par(name, f"{g[name]:g} mm", comment)
par("lock", f"{g['lock']:g} deg", "turn to lock (clockwise from above)")
par("b", "k*H/2", "radius at the split (widest point)")
par("zs", "s*H", "split plane height")
par("a1", "zs", "lower half-ellipse: axial semi-axis")
par("a2", "H - zs", "upper half-ellipse: axial semi-axis")
par("tht", "atan(b/(a1*tan(aov)))", "foot: ellipse parameter where the outline leans aov")
par("rt", "b*sin(tht)", "foot cone: tangent point radius")
par("zt", "zs - a1*cos(tht)", "foot cone: tangent point height")
par("rf", "rt - zt*tan(aov)", "foot radius")
par("hb", "hc + cz", "lid bore height above the split")
par("A2", "a2 - t", "lid cavity: axial semi-axis")
par("B2", "b - t", "lid cavity: radial semi-axis")
par("rb", "B2*sqrt(1 - (hb/A2)^2)", "lid bore radius = the cavity ellipse at the bore top")
par("thb", "acos(-hb/A2)", "lid cavity: ellipse parameter at the bore top")
par("ro", "rb - cr", "collar outer radius")
par("ri", "ro - tc", "collar inner radius = opening")
par("rg", "rb - hp - cg", "groove floor radius")
par("A1", "a1 - t", "lower cavity: axial semi-axis")
par("B1", "b - t", "lower cavity: radial semi-axis")
par("thc", "atan(A1/B1) + asin((ri - hw)/sqrt(A1^2 + B1^2))", "lower cavity: where the 45 deg chamfer starts")
par("thi", "2*atan(A2/B2)", "lid cavity: where the 45 deg ceiling cone (apex at H - t) meets the ellipse")
par("dp", "wp/2/rb * 1 rad", "pin half angle")
par("de", "(wp/2 + cs)/ro * 1 rad", "entry slot half angle")
par("dst", "cs/ro * 1 rad", "end stop clearance angle")
par("zlb", "zs + zp - hpz/2 + cg - cz", "groove floor bottom height")
par("hlb", "hpz - 2*cg + 2*cz", "groove floor height")
par("rdc", "rb - hp + di - rd", "detent bump centre radius")
par("phid", "dp + (rd + dg)/rdc * 1 rad", "detent bump angle (from the locked pin)")

# ------------------------------------------------------------------------------------------------- lower ring
RZ = rz(0)
sketch("LowerOut", RZ)
line([["0 mm", "zs"], ["0 mm", "0 mm"], ["rf", "0 mm"], ["rt", "zt"]])
arc_eq("b", "a1", "tht", "90 deg")
line([["b", "zs"], ["0 mm", "zs"]])
finish()
add("solid.revolve", {"sketch": "LowerOut", "axis": "y", "name": "LowerRevolve", "body_name": "Unterteilring",
                      "operation": "new"})
sketch("Collar", RZ)
line([["ri", "zs - 0.5 mm"], ["ro", "zs - 0.5 mm"], ["ro", "zs + hc - cc"], ["ro - cc", "zs + hc"], ["ri", "zs + hc"]],
     closed=True)
finish()
add("solid.revolve", {"sketch": "Collar", "axis": "y", "name": "CollarRevolve", "operation": "join",
                      "targets": ["Unterteilring"]})
sketch("LowerCavity", RZ)
line([["B1*sin(thc)", "zs - A1*cos(thc)"], ["ri", "zs - hw"], ["ri", "zs + hc + 1 mm"], ["0 mm", "zs + hc + 1 mm"],
      ["0 mm", "zs - A1"]])
arc_eq("B1", "A1", 0, "thc")
finish()
add("solid.revolve", {"sketch": "LowerCavity", "axis": "y", "name": "LowerHollow", "operation": "cut",
                      "targets": ["Unterteilring"]})
K = "(ro + 1 mm - rb + hp)"


def polar(rr, a):
    return [f"({rr})*cos({a})", f"({rr})*sin({a})"]


for i, al in enumerate(ANG, start=1):
    # the keyed bayonet: each pin's L-groove (leg: towards -phi to the end stop, towards +phi to the entry slot), its
    # entry slot at +lock and its detent bump, as the egg's but at the uneven pin angles
    sketch(f"LegSk{i}", rz(al))
    line([["rg", "zs + zp - hpz/2 + cg - cz"], ["rg", "zs + zp + hpz/2 - cg + cz"],
          ["ro + 1 mm", f"zs + zp + hpz/2 + {K} + cz"], ["ro + 1 mm", f"zs + zp - hpz/2 - {K} - cz"]], closed=True)
    finish()
    add("solid.revolve", {"sketch": f"LegSk{i}", "axis": "y", "angle": "dp + dst", "angle2": "lock + de",
                          "name": f"Leg{i}", "operation": "cut", "targets": ["Unterteilring"]})
    a0 = f"{al:g} deg + lock"
    sketch(f"SlotSk{i}", "XY", offset="zlb")
    add("sketch.arc.three_point", {"start": polar("rg", f"{a0} - de"), "through": polar("rg", a0),
                                   "end": polar("rg", f"{a0} + de")})
    add("sketch.arc.three_point", {"start": polar("ro + 1 mm", f"{a0} - de"), "through": polar("ro + 1 mm", a0),
                                   "end": polar("ro + 1 mm", f"{a0} + de")})
    line([polar("rg", f"{a0} - de"), polar("ro + 1 mm", f"{a0} - de")])
    line([polar("rg", f"{a0} + de"), polar("ro + 1 mm", f"{a0} + de")])
    finish()
    add("solid.extrude", {"sketch": f"SlotSk{i}", "distance": "zs + hc + 1 mm - zlb", "name": f"Slot{i}",
                          "operation": "cut", "targets": ["Unterteilring"]})
    add("solid.cylinder", {"radius": "rd", "height": "hlb",
                           "base": [f"rdc*cos({al:g} deg + phid)", f"rdc*sin({al:g} deg + phid)", "zlb"],
                           "operation": "join", "targets": ["Unterteilring"], "name": f"Detent{i}"})
add("solid.box", {"length": "2*b + 10 mm", "width": "2*b + 10 mm", "height": f"zs - {BAND - 2:g} mm",
                  "center": [0, 0, f"(zs - {BAND + 2:g} mm)/2"], "operation": "cut", "targets": ["Unterteilring"],
                  "name": "RingCut"})

# ------------------------------------------------------------------------------------------------- lid
sketch("LidOut", RZ)
line([["0 mm", "H"], ["0 mm", "zs"], ["b", "zs"]])
arc_eq("b", "a2", "90 deg", "180 deg")
finish()
add("solid.revolve", {"sketch": "LidOut", "axis": "y", "name": "LidRevolve", "body_name": "Deckel", "operation": "new"})
add("solid.move", {"bodies": ["Deckel"], "copy": True, "translate": ["0 mm", "0 mm", "0 mm"], "name": "HeadCopy",
                   "body_name": "Kopfhuelle"})
sketch("LidInner", RZ)
line([["B2*sin(thi)", "zs - A2*cos(thi)"], ["0 mm", "zs + A2"], ["0 mm", "zs - 1 mm"], ["rb + ce + 1 mm", "zs - 1 mm"],
      ["rb", "zs + ce"], ["rb", "zs + hb"]])
arc_eq("B2", "A2", "thb", "thi")
finish()
add("solid.revolve", {"sketch": "LidInner", "axis": "y", "name": "LidCavity", "body_name": "Hohlraum",
                      "operation": "new"})
# bosses: a block round each pocket from the pocket out into the lid wall, its underside a 45 deg plane rising from
# the wall (geom.bosses), taken out of the cavity
for s in (1, -1):
    bo = G[s]["boss"][s]
    ux, uy = bo["dir"]
    sketch(f"BossSk{SIDE_NAME[s]}", {"origin": vec([-uy * bo["lat"], ux * bo["lat"], 0]), "x_dir": vec([ux, uy, 0]),
                                     "y_dir": [0, 0, 1]})
    line(geom.boss_outline(bo), closed=True)
    finish()
    add("solid.extrude", {"sketch": f"BossSk{SIDE_NAME[s]}", "distance": r6(2 * bo["half"]), "direction": "symmetric",
                          "name": f"Boss{SIDE_NAME[s]}", "body_name": f"Boss_{SIDE_NAME[s]}", "operation": "new"})
add("solid.combine", {"target": "Hohlraum", "tools": ["Boss_rechts", "Boss_links"], "operation": "cut",
                      "name": "CavityMinusBosses"})
add("solid.combine", {"target": "Deckel", "tools": ["Hohlraum"], "operation": "cut", "name": "LidHollow"})
for i, al in enumerate(ANG, start=1):
    sketch(f"PinSk{i}", rz(al))
    line([["rb + pr", "zs + zp - hpz/2 - hp - pr"], ["rb - hp", "zs + zp - hpz/2"], ["rb - hp", "zs + zp + hpz/2"],
          ["rb + pr", "zs + zp + hpz/2 + hp + pr"]], closed=True)
    finish()
    add("solid.revolve", {"sketch": f"PinSk{i}", "axis": "y", "angle": "2*dp", "direction": "symmetric",
                          "name": f"Pin{i}", "operation": "join", "targets": ["Deckel"]})
# pockets: the channel, the 45 deg catch shoulder and the chamber, cut through the pocket's thickness (w0 .. w1)
for s in (1, -1):
    gs = G[s]
    o, ea, ev, ew, C, Dv = ear_axes(gs, s)
    w0, w1 = gs["pocket_w"]
    c0 = -gs["tongue_shift"]
    half = geom.pocket_outline(gs)
    outline = [(c0 + c, u) for c, u in half] + [(c0 - c, u) for c, u in reversed(half)]
    pl, direc = plane_at(add3(o, mul(w0, ew)), C, Dv, ew)
    sketch(f"PocketSk{SIDE_NAME[s]}", pl)
    line(outline, closed=True)
    finish()
    add("solid.extrude", {"sketch": f"PocketSk{SIDE_NAME[s]}", "distance": r6(w1 - w0), "direction": direc,
                          "name": f"Pocket{SIDE_NAME[s]}", "operation": "cut", "targets": ["Deckel"]})

# ------------------------------------------------------------------------------------------------- ear stubs
STUBS = []
for s in (1, -1):
    gs = G[s]
    o, ea, ev, ew, C, Dv = ear_axes(gs, s)
    te, sink, wb, vc = gs["ear_t"], gs["ear_sink"], gs["ear_wb"], gs["ear_c"] * gs["ear_L"]
    c0 = -gs["tongue_shift"]
    n = 24
    side_pts = [(wb / 2, -sink)] + [(geom.ear_half_width(gs, vc * i / n), vc * i / n) for i in range(n + 1)]
    stub = side_pts + [(-a, v) for a, v in reversed(side_pts)]
    for j, fit in enumerate(FITS, start=1):
        name = f"Ohr_{SIDE_NAME[s]}_{fit:.2f}"
        tag = f"{SIDE_NAME[s]}{j}"
        pl, direc = plane_at(add3(o, mul(-te / 2, ew)), ea, ev, ew)
        sketch(f"EarSk{tag}", pl)
        line(stub, closed=True)
        finish()
        add("solid.extrude", {"sketch": f"EarSk{tag}", "distance": r6(te), "direction": direc, "name": f"Ear{tag}",
                              "body_name": name, "operation": "new"})
        add("solid.combine", {"target": name, "tools": ["Kopfhuelle"], "operation": "cut", "keep_tools": True,
                              "name": f"EarTrim{tag}"})
        right, left = geom.tongue_outline(gs, fit)
        s2, u0 = gs["sw"] / 2, gs["u0"]
        pl, direc = plane_at(add3(o, mul(-te / 2, ew)), C, Dv, ew)
        sketch(f"TongueSk{tag}", pl)
        line([(c0 + c, u) for c, u in right])
        add("sketch.arc.three_point", {"start": [r6(c0 + s2), r6(u0)], "through": [r6(c0), r6(u0 - s2)],
                                       "end": [r6(c0 - s2), r6(u0)]})
        line([(c0 + c, u) for c, u in left])
        finish()
        add("solid.extrude", {"sketch": f"TongueSk{tag}", "distance": r6(gs["tk"]), "direction": direc,
                              "name": f"Tongue{tag}", "operation": "join", "targets": [name]})
        # notches in the top edge: 1 / 2 / 3 for ear_fit 0.10 / 0.15 / 0.20
        pl, _ = plane_at(o, ea, ev, ew)
        sketch(f"NotchSk{tag}", pl)
        for q in range(j):
            ac = (q - (j - 1) / 2) * 2.6
            line([(ac - 0.6, vc - 1.5), (ac + 0.6, vc - 1.5), (ac + 0.6, vc + 1.0), (ac - 0.6, vc + 1.0)], closed=True)
        finish()
        add("solid.extrude", {"sketch": f"NotchSk{tag}", "distance": r6(te + 2), "direction": "symmetric",
                              "name": f"Notches{tag}", "operation": "cut", "targets": [name]})
        back = add3(o, mul(vc - 4, ev), mul(-te / 2, ew))           # on the back face, above the tongue
        add("body.print_face", {"body": name, "point": vec(back)})
        STUBS.append((s, fit, j, name))

# ------------------------------------------------------------------------------------------------- print faces, exports
add("body.print_face", {"body": "Deckel", "point": [r6((g["rb"] + g["ce"] + g["b"]) / 2), 0, r6(g["zs"])]})
zr = g["zs"] - BAND
rin = g["B1"] * math.sqrt(1 - (BAND / g["A1"]) ** 2)
rout = g["b"] * math.sqrt(1 - (BAND / g["a1"]) ** 2)
add("body.print_face", {"body": "Unterteilring", "point": [r6((rin + rout) / 2), 0, r6(zr)]})
add("appearance.assign", {"bodies": ["Unterteilring"], "color": "#e8a33d"})
add("appearance.assign", {"bodies": ["Deckel"], "color": "#4a8fd8"})
add("appearance.assign", {"bodies": [n for *_, n in STUBS], "color": "#f2b8c6"})

FILES = {"Deckel": "Passtest_Hase_Deckel.stl", "Unterteilring": "Passtest_Hase_Unterteilring.stl"}
for s, fit, j, name in STUBS:
    FILES[name] = (f"Passtest_Hase_Ohr_{SIDE_NAME[s]}_Feder{LP[s]:g}_Spiel{fit:.2f}_"
                   f"{j}Kerbe{'n' if j > 1 else ''}.stl")
PARTS = ["Deckel", "Unterteilring"] + [n for *_, n in STUBS]


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(os.path.join(OUT, "assembled"), exist_ok=True)
    ex = []
    for body in PARTS:
        ex.append({"command": "file.export", "params": {"path": os.path.join(OUT, FILES[body]), "bodies": [body],
                                                         "lay_on_print_faces": True, "quality": "fine"}})
        ex.append({"command": "file.export", "params": {"path": os.path.join(OUT, "assembled", FILES[body]),
                                                         "bodies": [body], "quality": "fine"}})
    ex.append({"command": "file.export", "params": {"path": os.path.join(OUT, "assembled", "fit_test_bunny.step"),
                                                     "bodies": PARTS}})
    script = os.path.join(OUT, "_fit.json")
    json.dump({"commands": cmds + ex}, open(script, "w"), indent=1)
    sc = os.path.join(OUT, "fit_test_bunny.sc")
    r = subprocess.run([CLI, "run", script, "--quiet", "--results", "--json-out", script + ".out", "--save", sc],
                       capture_output=True, text=True)
    if r.returncode:
        res = json.load(open(script + ".out")) if os.path.exists(script + ".out") else {}
        raise SystemExit(f"SolidCraft: {r.stderr[-3000:]}\n{json.dumps(res.get('error'), indent=1)[:3000]}")
    print(f"built {len(cmds)} steps, saved {sc}")
    m = subprocess.run([CLI, "eval", sc, "--quiet", "--json-out", script + ".eval"], capture_output=True, text=True)
    if m.returncode:
        raise SystemExit(f"eval: {m.stderr[-2000:]}")
    meas = json.load(open(script + ".eval"))
    json.dump(meas, open(os.path.join(OUT, "measure.json"), "w"), indent=1)
    for b in meas.get("bodies", []):
        if b.get("name") in PARTS:
            print(f"  {b['name']:22s} V {b.get('volume_mm3', 0) / 1000:7.3f} cm3  closed {b.get('closed')}  "
                  f"faces {b.get('faces')}")
    for f in (script, script + ".out", script + ".eval"):
        if os.path.exists(f):
            os.remove(f)


if __name__ == "__main__":
    main()
