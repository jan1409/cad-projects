"""SolidCraft scripts for the Easter egg (smooth + bayonet): stage files s1_params.json ... s5_finish.json and all.json.

Every point is a closed-form expression over the parameters; the ellipse arcs are equation curves (fit splines within
TOL mm), so the design follows any parameter change. Build headless:
  solidcraft-cli run all.json --save Easter_egg_v1.sc
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geom import DEFAULTS, FINS, derive

HERE = os.path.dirname(os.path.abspath(__file__))
TOL = 0.001  # equation curve tolerance, mm
RZ = {"origin": [0, 0, 0], "x_dir": [1, 0, 0], "y_dir": [0, 0, 1]}  # sketch x = radius (+X), sketch y = height (+Z)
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


def mm(v):
    return f"{v:g} mm"


def line(points, closed=False):
    add("sketch.line", {"points": points, "closed": closed})


def arc_eq(B, A, start, end):
    """Ellipse arc (r, z) = (B sin t, zs - A cos t), centred on the split plane."""
    add("sketch.equation_curve", {"x": f"{B}*sin(t rad)", "y": f"zs - {A}*cos(t rad)", "start": start, "end": end,
                                  "tolerance": TOL})


def sketch(name, plane=RZ, offset=None):
    p = {"plane": plane, "name": name}
    if offset is not None:
        p["offset"] = offset
    add("sketch.create", p)


def finish():
    add("sketch.finish", {})


# ---------------------------------------------------------------- parameters
D = DEFAULTS
stage("s1_params")
par("H", mm(D["H"]), "total height of the egg")
par("k", f"{D['k']:g}", "width / height", "")
par("s", f"{D['s']:g}", "split plane (widest point) height / H", "")
par("d", mm(D["d"]), "pattern depth (0: smooth)")
par("t", mm(D["t"]), "wall")
par("aov", f"{D['aov']:g} deg", "foot cone: max overhang from vertical (inner cones and chamfers stay 45 deg)")
par("hc", mm(D["hc"]), "collar height above the split")
par("tc", mm(D["tc"]), "collar radial thickness")
par("cr", mm(D["cr"]), "radial clearance collar - lid bore")
par("cz", mm(D["cz"]), "axial clearance pin - groove flanks")
par("cg", mm(D["cg"]), "clearance pin tip - groove floor")
par("cs", mm(D["cs"]), "side clearance pin - slot and end stop")
par("hp", mm(D["hp"]), "pin depth (radial)")
par("hpz", mm(D["hpz"]), "pin tip height (axial); flanks 45 deg")
par("wp", mm(D["wp"]), "pin width (tangential, at the bore)")
par("zp", mm(D["zp"]), "pin centre above the split")
par("lock", f"{D['lock']:g} deg", "turn to lock (clockwise from above)")
par("np", f"{D['np']:g}", "pins", "")
par("di", mm(D["di"]), "detent: bump reaches this far past the pin tip")
par("rd", mm(D["rd"]), "detent bump radius")
par("dg", mm(D["dg"]), "detent: gap between the bump and the locked pin")
par("hw", mm(D["hw"]), "lower cavity chamfer ends this far below the split")
par("ce", mm(D["ce"]), "lid bore entry chamfer (also the elephant foot)")
par("cc", mm(D["cc"]), "collar top lead-in chamfer")
par("pr", mm(D["pr"]), "pin root inside the lid wall (overlap)")
par("nf", f"{D['nf']:g}", "fins: count (a multiple of np, so the lid fits in every locked position)", "")
par("tw", f"{D['tw']:g} deg", "fins: turn over the height H (positive: counter-clockwise going up); |tw| <= twmax of geom.py (fin faces <= aov, leading edges <= 48 deg)")
par("wf", mm(D["wf"]), "fin width")
par("gf", mm(D["gf"]), "gap between the fins where they meet the smooth cap")
# derived
par("b", "k*H/2", "radius at the split (widest point)")
par("zs", "s*H", "split plane height")
par("a1", "zs", "lower half-ellipse: axial semi-axis")
par("a2", "H - zs", "upper half-ellipse: axial semi-axis")
par("R0", "b - d", "core radius at the split (pattern base)")
par("tht", "atan(b/(a1*tan(aov)))", "foot: ellipse parameter where the outline leans aov")
par("rt", "b*sin(tht)", "foot cone: tangent point radius")
par("zt", "zs - a1*cos(tht)", "foot cone: tangent point height")
par("rf", "rt - zt*tan(aov)", "foot radius (flat bottom)")
par("thtc", "atan(R0/(a1*tan(aov)))", "core foot: ellipse parameter where the core leans aov")
par("rtc", "R0*sin(thtc)", "core foot cone: tangent point radius")
par("ztc", "zs - a1*cos(thtc)", "core foot cone: tangent point height")
par("rfc", "rtc - ztc*tan(aov)", "core foot radius")
par("rcap", "nf*(wf + gf)/(2*pi)", "fins: they merge into a smooth cap inside this radius")
par("xi", "sqrt(rcap^2 - wf^2/4)", "fins: where a fin's sides meet the cap circle")
par("af", "360 deg/nf", "fins: angle from fin to fin")
par("zf", "-1 mm", "fins: the sweep starts this far below the foot (and ends as far above the top)")
par("hb", "hc + cz", "lid bore height above the split")
par("A2", "a2 - t", "lid cavity: axial semi-axis")
par("B2", "R0 - t", "lid cavity: radial semi-axis")
par("rb", "B2*sqrt(1 - (hb/A2)^2)", "lid bore radius = the cavity ellipse at the bore top")
par("thb", "acos(-hb/A2)", "lid cavity: ellipse parameter at the bore top")
par("ro", "rb - cr", "collar outer radius")
par("ri", "ro - tc", "collar inner radius = opening")
par("rg", "rb - hp - cg", "groove floor radius")
par("A1", "a1 - t", "lower cavity: axial semi-axis")
par("B1", "R0 - t", "lower cavity: radial semi-axis")
par("thc", "atan(A1/B1) + asin((ri - hw)/sqrt(A1^2 + B1^2))", "lower cavity: where the 45 deg chamfer to the collar starts")
par("thi", "2*atan(A2/B2)", "lid cavity: where the 45 deg ceiling cone (apex at H - t) meets the ellipse")
par("dp", "wp/2/rb * 1 rad", "pin half angle")
par("de", "(wp/2 + cs)/ro * 1 rad", "entry slot half angle")
par("dst", "cs/ro * 1 rad", "end stop clearance angle")
par("zlb", "zs + zp - hpz/2 + cg - cz", "groove floor bottom height")
par("hlb", "hpz - 2*cg + 2*cz", "groove floor height")
par("rdc", "rb - hp + di - rd", "detent bump centre radius")
par("phid", "dp + (rd + dg)/rdc * 1 rad", "detent bump angle (from the locked pin)")

# ---------------------------------------------------------------- lower half
stage("s2_core")
sketch("LowerOut")
line([["0 mm", "zs"], ["0 mm", "0 mm"], ["rfc", "0 mm"], ["rtc", "ztc"]])
arc_eq("R0", "a1", "thtc", "90 deg")
line([["R0", "zs"], ["0 mm", "zs"]])
finish()
add("solid.revolve", {"sketch": "LowerOut", "axis": "y", "name": "LowerRevolve", "body_name": "Unterteil",
                      "operation": "new"})
sketch("Collar")
line([["ri", "zs - 0.5 mm"], ["ro", "zs - 0.5 mm"], ["ro", "zs + hc - cc"], ["ro - cc", "zs + hc"], ["ri", "zs + hc"]],
     closed=True)
finish()
add("solid.revolve", {"sketch": "Collar", "axis": "y", "name": "CollarRevolve", "operation": "join",
                      "targets": ["Unterteil"]})
sketch("LidOut")
line([["0 mm", "H"], ["0 mm", "zs"], ["R0", "zs"]])
arc_eq("R0", "a2", "90 deg", "180 deg")
finish()
add("solid.revolve", {"sketch": "LidOut", "axis": "y", "name": "LidRevolve", "body_name": "Deckel", "operation": "new"})

# ---------------------------------------------------------------- fins (row "Rippen"; suppressed in "Glatt")
stage("s3_fins")
sketch("LowerEnvSk")
line([["0 mm", "zs"], ["0 mm", "0 mm"], ["rf", "0 mm"], ["rt", "zt"]])
arc_eq("b", "a1", "tht", "90 deg")
line([["b", "zs"], ["0 mm", "zs"]])
finish()
add("solid.revolve", {"sketch": "LowerEnvSk", "axis": "y", "name": "LowerEnv", "body_name": "HuelleU", "operation": "new"})
sketch("UpperEnvSk")
line([["0 mm", "H"], ["0 mm", "zs"], ["b", "zs"]])
arc_eq("b", "a2", "90 deg", "180 deg")
finish()
add("solid.revolve", {"sketch": "UpperEnvSk", "axis": "y", "name": "UpperEnv", "body_name": "HuelleO", "operation": "new"})
sketch("FinPath")
line([["0 mm", "zf"], ["0 mm", "H - zf"]])
finish()
# one closed outline: the cap circle with nf fins of width wf out to b + 1 (one fin and its arc, patterned nf times),
# swept up the axis with a twist: one feature, no booleans between the fins
sketch("FinSk", plane="XY", offset="zf")
line([["xi", "-wf/2"], ["b + 1 mm", "-wf/2"], ["b + 1 mm", "wf/2"], ["xi", "wf/2"]])
add("sketch.arc.center_point", {"center": [0, 0], "start": ["xi", "wf/2"],
                                "end": ["xi*cos(af) + wf/2*sin(af)", "xi*sin(af) - wf/2*cos(af)"]})
add("sketch.pattern.circular", {"entities": ["l1", "l2", "l3", "a1"], "center": "origin", "count": "nf"})
finish()
# the path is H - 2*zf long: the twist over it keeps the rate tw/H; fin 1 points along +X at z = zf
add("solid.sweep", {"sketch": "FinSk", "path_sketch": "FinPath", "path": "l1", "twist": "tw*(H - 2*zf)/H",
                    "operation": "new", "body_name": "Rippen", "name": "Fins"})
add("solid.combine", {"target": "HuelleU", "tools": ["Rippen"], "operation": "intersect", "keep_tools": True,
                      "name": "FinsLow"})
add("solid.combine", {"target": "HuelleO", "tools": ["Rippen"], "operation": "intersect", "name": "FinsUp"})
add("solid.combine", {"target": "Unterteil", "tools": ["HuelleU"], "operation": "join", "name": "JoinLow"})
add("solid.combine", {"target": "Deckel", "tools": ["HuelleO"], "operation": "join", "name": "JoinUp"})
FIN_FEATURES = ["LowerEnv", "UpperEnv", "Fins", "FinsLow", "FinsUp", "JoinLow", "JoinUp"]

# ---------------------------------------------------------------- cavities and bayonet grooves
stage("s4_hollow")
sketch("LowerCavity")
line([["B1*sin(thc)", "zs - A1*cos(thc)"], ["ri", "zs - hw"], ["ri", "zs + hc + 1 mm"], ["0 mm", "zs + hc + 1 mm"],
      ["0 mm", "zs - A1"]])
arc_eq("B1", "A1", 0, "thc")
finish()
add("solid.revolve", {"sketch": "LowerCavity", "axis": "y", "name": "LowerHollow", "operation": "cut",
                      "targets": ["Unterteil"]})

K = "(ro + 1 mm - rb + hp)"
sketch("LegSk")
line([["rg", "zs + zp - hpz/2 + cg - cz"], ["rg", "zs + zp + hpz/2 - cg + cz"],
      ["ro + 1 mm", f"zs + zp + hpz/2 + {K} + cz"], ["ro + 1 mm", f"zs + zp - hpz/2 - {K} - cz"]], closed=True)
finish()
# angle turns towards -phi (the end stop beyond the locked pin), angle2 towards +phi (the entry slot)
add("solid.revolve", {"sketch": "LegSk", "axis": "y", "angle": "dp + dst", "angle2": "lock + de", "name": "Leg",
                      "operation": "cut", "targets": ["Unterteil"]})


def polar(r, a):
    return [f"({r})*cos({a})", f"({r})*sin({a})"]


sketch("SlotSk", plane="XY", offset="zlb")
add("sketch.arc.three_point", {"start": polar("rg", "lock - de"), "through": polar("rg", "lock"),
                               "end": polar("rg", "lock + de")})
add("sketch.arc.three_point", {"start": polar("ro + 1 mm", "lock - de"), "through": polar("ro + 1 mm", "lock"),
                               "end": polar("ro + 1 mm", "lock + de")})
line([polar("rg", "lock - de"), polar("ro + 1 mm", "lock - de")])
line([polar("rg", "lock + de"), polar("ro + 1 mm", "lock + de")])
finish()
add("solid.extrude", {"sketch": "SlotSk", "distance": "zs + hc + 1 mm - zlb", "name": "Slot", "operation": "cut",
                      "targets": ["Unterteil"]})
add("solid.cylinder", {"radius": "rd", "height": "hlb", "base": ["rdc*cos(phid)", "rdc*sin(phid)", "zlb"],
                       "operation": "join", "targets": ["Unterteil"], "name": "Detent"})
add("solid.pattern.circular", {"features": ["Leg", "Slot", "Detent"], "axis": "Z", "count": "np", "name": "Bayonet"})

sketch("LidInner")
line([["B2*sin(thi)", "zs - A2*cos(thi)"], ["0 mm", "zs + A2"], ["0 mm", "zs - 1 mm"], ["rb + ce + 1 mm", "zs - 1 mm"],
      ["rb", "zs + ce"], ["rb", "zs + hb"]])
arc_eq("B2", "A2", "thb", "thi")
finish()
add("solid.revolve", {"sketch": "LidInner", "axis": "y", "name": "LidHollow", "operation": "cut", "targets": ["Deckel"]})
sketch("PinSk")
line([["rb + pr", "zs + zp - hpz/2 - hp - pr"], ["rb - hp", "zs + zp - hpz/2"], ["rb - hp", "zs + zp + hpz/2"],
      ["rb + pr", "zs + zp + hpz/2 + hp + pr"]], closed=True)
finish()
add("solid.revolve", {"sketch": "PinSk", "axis": "y", "angle": "2*dp", "direction": "symmetric", "name": "Pin",
                      "operation": "join", "targets": ["Deckel"]})
add("solid.pattern.circular", {"features": ["Pin"], "axis": "Z", "count": "np", "name": "Pins"})

# ---------------------------------------------------------------- print faces, colours
stage("s5_finish")
g = derive()
add("body.print_face", {"body": "Unterteil", "point": [round(g["rf"] / 2, 3), 0, 0]})
add("body.print_face", {"body": "Deckel", "point": [round((g["rb"] + g["ce"] + g["b"]) / 2, 3), 0, round(g["zs"], 3)]})
add("appearance.assign", {"bodies": ["Unterteil"], "color": "#e8a33d"})
add("appearance.assign", {"bodies": ["Deckel"], "color": "#4a8fd8"})
# rows: "Glatt" (smooth, d = 0, fins suppressed) and "Rippen" (twisted fins, d as FINS)
add("config.configure", {"params": ["d"], "features": FIN_FEATURES})
add("config.row", {"name": "Default", "rename": "Glatt", "values": {"d": "0 mm", **{f: True for f in FIN_FEATURES}}})
add("config.row", {"name": "Rippen", "values": {"d": mm(FINS["d"]), **{f: False for f in FIN_FEATURES}}})
add("config.activate", {"row": "Glatt"})

allc = []
for name, cmds in stages.items():
    json.dump({"commands": cmds}, open(os.path.join(HERE, name + ".json"), "w"), indent=1)
    allc += cmds
    print(name, len(cmds))
json.dump({"commands": allc}, open(os.path.join(HERE, "all.json"), "w"), indent=1)
print("all", len(allc))
