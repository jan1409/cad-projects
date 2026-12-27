"""SolidCraft master of the printer table, as commands for solidcraft-cli (see README.md): writes all.json."""
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
cmds, folders = [], {}          # folder -> timeline features, in order
_folder = None

ALU, DARK, PLATE, WOOD, FRONT, PRINT = "#c8ccd1", "#858c93", "#3a3e44", "#b98d58", "#3b4046", "#e0672a"
POPLAR = "#d9bd90"
ACRYL, RUBBER, STEEL, SPOOL = "#8fd3ef", "#2a2c2f", "#9aa0a6", "#f0a23c"
colors = {}


def add(command, **params):
    cmds.append({"command": command, "params": params})


def par(name, expr, comment, unit=None):
    add("parameters.add", name=name, expression=expr, comment=comment, **({"unit": unit} if unit is not None else {}))


def folder(name):
    global _folder
    _folder = name
    folders[name] = []


def feat(name):
    folders[_folder].append(name)
    return name


def paint(color, *bodies):
    colors.setdefault(color, []).extend(bodies)


def sketch(name, plane, offset="0 mm"):
    add("sketch.create", plane=plane, offset=offset, name=feat(name))


def poly(points):
    add("sketch.line", points=points, closed=True)


def extrude(name, sk, distance, bodies, **kw):
    b = {"body_name": bodies[0]} if len(bodies) == 1 else ({"body_names": bodies} if bodies else {})
    add("solid.extrude", sketch=sk, distance=distance, name=feat(name), **b, **kw)


def box(name, corner, size, color, **kw):
    add("solid.box", corner=corner, length=size[0], width=size[1], height=size[2], body_name=name, operation="new",
        name=feat("K " + name), **kw)
    paint(color, name)


def members(name, plane, offset, lines):
    sketch("L " + name, plane, offset)
    for l in lines:
        add("sketch.line", points=l)
    add("sketch.finish")
    add("frame.member", sketch="L " + name, profile_sketch="Profil 8 40x40 leicht", body_name=name, corner="none",
        name=feat("P " + name))
    paint(ALU, name, *[f"{name} ({i})" for i in range(2, len(lines) + 1)])


def level(name, z, which="XY"):
    """Four beams between the posts; z is their underside. Names: 'Längsträger <name>', 'Querträger <name>'."""
    zc = f"{z} + p/2"
    if "X" in which:
        members(f"Längsträger {name}", "XY", zc, [[[f"-({X1})", f"{s}({PY})"], [X1, f"{s}({PY})"]] for s in ("-", "")])
    if "Y" in which:
        members(f"Querträger {name}", "XY", zc, [[[f"{s}({PX})", f"-({Y1})"], [f"{s}({PX})", Y1]] for s in ("-", "")])


def wedges(name, z, which="XY"):
    """Brackets 40x40 under the beams of a level (underside z), one per beam end; drawn with their cap."""
    def wedge(c, zz, up):
        """c: the post's face, as (sign, expression); up: the sketch's y per +z."""
        s, e = c
        q = [(0, 0), (40, 0), (40, 6), (6, 40), (0, 40)]
        return [[f"{s}({e} - {a} mm)", f"{'-' if up < 0 else ''}({zz} - {d} mm)"] for a, d in q]
    if "X" in which:
        for where, off in (("vorn", "-B/2 + 1 mm"), ("hinten", "B/2 - 39 mm")):
            n = f"Winkel {name} {where}"
            sketch("S " + n, "XZ", off)
            for s in ("-", ""):
                poly(wedge((s, X1), z, -1))
            add("sketch.finish")
            extrude(n, "S " + n, "38 mm", [n + " L", n + " R"])
            paint(DARK, n + " L", n + " R")
    if "Y" in which:
        for where, off in (("links", "-L/2 + 1 mm"), ("rechts", "L/2 - 39 mm")):
            n = f"Winkel {name} {where}"
            sketch("S " + n, "YZ", off)
            for s in ("-", ""):
                poly(wedge((s, Y1), z, 1))
            add("sketch.finish")
            extrude(n, "S " + n, "38 mm", [n + " V", n + " H"])
            paint(DARK, n + " V", n + " H")


def plate(name, z, notched, ov=None, tx=None):
    """ov: how far the plate stands out at the front (the table top: flush with the drawer fronts); tx: at the sides and the
    back (the table top over the lower walls)."""
    n = "(p + 1 mm)"
    a, b = "L/2", "B/2"
    f = f"-{b} - {ov}" if ov else f"-{b}"
    pts = [[f"-{a} + {n}", f], [f"{a} - {n}", f], [f"{a} - {n}", f"-{b} + {n}"], [a, f"-{b} + {n}"],
           [a, f"{b} - {n}"], [f"{a} - {n}", f"{b} - {n}"], [f"{a} - {n}", b], [f"-{a} + {n}", b],
           [f"-{a} + {n}", f"{b} - {n}"], [f"-{a}", f"{b} - {n}"], [f"-{a}", f"-{b} + {n}"], [f"-{a} + {n}", f"-{b} + {n}"]]
    if not notched:
        a, b = (f"(L/2 + {tx})", f"(B/2 + {tx})") if tx else (a, b)
        pts = [[f"-{a}", f], [a, f], [a, b], [f"-{a}", b]]
    sketch("S " + name, "XY", z)
    poly(pts)
    add("sketch.finish")
    extrude(name, "S " + name, "tp", [name])
    paint(PLATE, name)


def plate_holes(name, z, targets, bolts=None):
    """Countersunk M6 through the plate into the beams' slots: a clearance hole per beam third."""
    sketch("S " + name, "XY", z)
    for x, y in bolts or BOLTS:
        add("sketch.circle.center", center=[x, y], radius="3.3 mm")
    add("sketch.finish")
    add("solid.extrude", sketch="S " + name, through_all=True, operation="cut", targets=targets, name=feat(name))


# the plate bracket (plates screwed from below; ../../spec/fittings_spec.md), drawn as ../../web/src/table.js plateBracketProfile:
# [u, d], u from the beam's inner face inwards, d down from the beam's top (the plate's underside), 24 wide along the beam
PB = [(0, 0.2), (32, 0.2), (32, 5.2), (14, 5.2), (9, 10.2), (9, 30), (0, 30)]


def plate_brackets(name, zt):
    """eight brackets under the plate whose underside is zt, one under each bolt (BOLTS: four on beams along x, four along y)"""
    for k, (x, y) in enumerate(BOLTS):
        n = f"Plattenwinkel {name} {k + 1}"
        if k < 4:                                                            # a beam along x: the profile in y, z; 24 along +x
            sg = "-" if y.startswith("-") else ""
            sketch("S " + n, "YZ", f"{x} - 12 mm")
            poly([[f"{sg}({Y1} - {u} mm)", f"{zt} - {d} mm"] for u, d in PB])
        else:                                                                # along y: the XZ sketch's y is -z, it extrudes along +y
            sg = "-" if x.startswith("-") else ""
            sketch("S " + n, "XZ", f"{y} - 12 mm")
            poly([[f"{sg}({X1} - {u} mm)", f"-({zt} - {d} mm)"] for u, d in PB])
        add("sketch.finish")
        extrude(n, "S " + n, "24 mm", [n])
        paint(PRINT, n)


def holes(name, plane, offset, centers, targets, r="3.5 mm"):
    sketch("S " + name, plane, offset)
    for c in centers:
        add("sketch.circle.center", center=c, radius=r)
    add("sketch.finish")
    add("solid.extrude", sketch="S " + name, through_all=True, through_all2=True, operation="cut", targets=targets,
        name=feat(name))


def arc(cu, cv, r, a0, a1, n):
    return [(cu + r * math.cos(math.radians(a0 + (a1 - a0) * k / n)), cv + r * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)]


# the printed parts' outlines, as in ../../web/src/table.js (the true shapes: ../fittings_gen); the hinge's e from the door's face
HINGE_POST = [(3, None, 0), (25, None, 0), (25, None, 5), (28, None, 8)] + [(u, e, None) for u, e in arc(31.5, 7.5, 6.5, -122.578970, 202.619865, 26)] + \
    [(25.5, None, 12.5), (3, None, 12.5)]
HINGE_DOOR = [(u, e, None) for u, e in [(31, 0), (76, 0), (76, 6)] + arc(31.5, 7.5, 6.5, -13.342363, 266.330000, 24)]
BOW = [(-71, 0), *arc(-51, 16, 20, 180, 90, 6), *arc(51, 16, 20, 90, 0, 6), (71, 0), (57, 0), *arc(47, 15, 10, 0, 90, 6), *arc(-47, 15, 10, 90, 180, 6), (-57, 0)]


X1, Y1 = "L/2 - p", "B/2 - p"                # the posts' inner faces
PX, PY = "L/2 - p/2", "B/2 - p/2"            # the posts' axes
# the plates' and the roof's screws over the beams' slots, ph from the posts' inner faces (one drill template for every size)
BOLTS = [(f"{s}({X1} - ph)", f"{t}({PY})") for s in ("-", "") for t in ("-", "")] + [(f"{s}({PX})", f"{t}({Y1} - ph)") for s in ("-", "") for t in ("-", "")]

# ---------------------------------------------------------------- parameters
par("LA", "800 mm", "Breite von vorn, mit der Umhausung")
par("B", "800 mm", "Tiefe")
par("H", "900 mm", "Höhe bis Oberkante Tischplatte")
par("hu", "850 mm", "Umhausung oben: lichte Höhe über der Tischplatte")
par("sd", "150 mm", "Höhe je Schublade (mindestens 100, die oberste 120)")
par("tp", "18 mm", "Dicke der Platten")
par("ta", "5 mm", "Dicke der Plexiglas-Scheiben")
par("tw", "6 mm", "Dicke der Holzwände unten")
par("a1", "0 mm", "Schublade 1 (oben) herausgezogen um")
par("a2", "0 mm", "Schublade 2 herausgezogen um")
par("a3", "0 mm", "Spulenauszug herausgezogen um")
par("a4", "0 mm", "Drybox-Schublade herausgezogen um")
par("ob", "0", "1 = Pfosten laufen für die Umhausung oben durch (setzt die Konfiguration)", unit="")
par("nd", "1", "1 = zwei Schubladen über der Mittelplatte (setzt die Konfiguration)", unit="")
par("nx", "0", "1 = Drybox-Schublade über der Mittelplatte (setzt die Konfiguration)", unit="")
par("uw", "0", "1 = Holzwände unten (setzt die Konfiguration)", unit="")
par("ua", "0", "1 = Plexiglaswände unten (setzt die Konfiguration)", unit="")
par("to", "1", "1 = Tischplatte über den Wänden unten (ohne Umhausung oben)", unit="")
par("ts", "max(ob*ta, max(uw*tw, ua*ta))", "Dicke der Umhausung seitlich")
par("L", "LA - 2*ts", "Breite des Gestells")
par("tx", "to*(1 - ob)*max(uw*tw, ua*ta)", "Überstand der Tischplatte seitlich und hinten (über den Wänden)")
par("ph", "100 mm", "Schrauben der Platten: Abstand von der Innenseite der Pfosten (eine Bohrschablone für alle Größen)")
par("fs", "1 mm", "Rand der Schubladenfronten seitlich (4: Luft zum Nachbarschrank)")
par("p", "40 mm", "Profilmaß (Nut 8, 40x40): nicht ändern")
par("hc", "100 mm", "Bauhöhe der Rollen")
par("gw", "45 mm", "Abstand Pfostenende bis Unterkante Bodenrahmen (Platz für die Winkel)")
par("sp", "13 mm", "Platz je Seite für den Vollauszug (12,7 + Luft)")
par("tb", "12 mm", "Wandstärke der Schubladenkästen")
par("tf", "16 mm", "Dicke der Schubladenfronten")
par("gd", "4 mm", "Abstand der Türen vor den Pfosten (Dichtband)")
par("ov", "1 mm + tf", "Überstand der Tischplatte vorn (bündig mit den Schubladenfronten)")
par("a5", "0 mm", "Schrank-Schublade 3 herausgezogen um")
par("c2", "0", "1 = Schrank-Schublade 2 mit eigener Höhe hf (setzt die Konfiguration)", unit="")
par("hf", "160 mm", "Eigene Höhe der Schrank-Schublade 2")
par("zU", "hc + gw", "Unterkante Bodenrahmen")
par("zO", "H - tp - p", "Unterkante Tischrahmen")
par("hx", "265 mm", "Höhe der Drybox-Schublade (Prusa USS Drybox)")
par("hm", "zO - nd*2*sd - nx*hx", "Oberkante der Mittelplatte")
par("zM", "hm - tp - p", "Unterkante Mittelrahmen")
par("zT", "H - tp + ob*(tp + hu + p)", "Oberkante der Pfosten")
par("wb", "L - 2*p - 2*sp", "Außenbreite der Schubladenkästen")
par("SL", "max(min(floor((B - 50 mm)/50 mm)*50 mm, 700 mm), 250 mm)", "Länge der Schubladenschienen")
par("zS", "zO - 480 mm", "Unterkante Spulenauszug")
par("nX", "floor((wb - 2*tb)/93 mm)", "Dryboxen nebeneinander", unit="")
par("nY", "floor((SL - 2*tb)/224 mm)", "Dryboxen hintereinander", unit="")
par("nS", "floor((wb - 2*tb)/72 mm)", "Spulen je Reihe", unit="")
par("zF", "zU + p + tp", "Oberkante der Bodenplatte")
par("k2", "c2*hf + (1 - c2)*(zO - zF)/3", "Schubladenschrank: Höhe der Schublade 2")
par("k1", "(zO - zF - k2)/2", "Schubladenschrank: Höhe der Schubladen 1 und 3 (teilen sich den Rest)")
# printer cabinet: a printer shelf, below it a filament drawer (spools upright), a drybox drawer or nothing (then at hs)
par("fi", "0", "1 = Filament-Schublade unter dem Druckerboden (setzt die Konfiguration)", unit="")
par("dx", "0", "1 = Drybox-Schublade unter dem Druckerboden (setzt die Konfiguration)", unit="")
par("fo", "0", "1 = Druckerboden ohne Schublade, auf der Höhe hs (setzt die Konfiguration)", unit="")
par("hs", "450 mm", "Druckerboden ohne Schublade: Oberkante")
par("hS", "fo*hs + (1 - fo)*(zF + fi*271 mm + dx*hx + tp + p)", "Oberkante des Druckerbodens (Filament-Schublade: 9 + 12 Boden + 200 Spule + 50)")
par("zB", "hS - tp - p", "Unterkante Rahmen Druckerboden")
par("nFx", "floor((wb - 2*tb)/72 mm)", "Spulen je Reihe in der Filament-Schublade", unit="")
par("nFy", "floor((SL - 2*tb)/205 mm)", "Reihen in der Filament-Schublade", unit="")
par("a6", "0 mm", "Filament-Schublade herausgezogen um")
par("a7", "0 mm", "Drybox-Schublade unter dem Druckerboden herausgezogen um")
par("gap", "20 mm", "Abstand der Rückseite zur Wand (Wandhalter)")
par("aD", "p/2 + max(tx, max(uw*tw, ua*ta)) + gap", "Wandhalter: Reichweite von der Schraube bis zur Wand")

# ---------------------------------------------------------------- frame
folder("Gestell")
sketch("Profil 8 40x40 leicht", "XY")
o, cav, core = 2 / math.sqrt(2), 10, 7.75    # 2 mm webs; area 6.4 cm² (item: 6.46)
side = [(-20, 16), (-20 + 4 - 4 * math.cos(math.pi / 4), 16 + 4 * math.sin(math.pi / 4)), (-16, 20),
        (-4.1, 20), (-4.1, 15.5), (-cav, 15.5), (-cav, cav + o), (-(core - o), core), (core - o, core), (cav, cav + o),
        (cav, 15.5), (4.1, 15.5), (4.1, 20)]


def turn(pts, k):
    for _ in range(k):
        pts = [(y, -x) for x, y in pts]
    return [[round(x, 4), round(y, 4)] for x, y in pts]


poly([q for k in range(4) for q in turn(side, k)])
for k in range(4):
    poly(turn([(11.3, 11.3), (11.3, 18.3), (17.1, 18.3), (18.3, 17.1), (18.3, 11.3)], k))
add("sketch.circle.center", center=[0, 0], radius=3.4)
add("sketch.finish")
for where, s in (("vorn", "-"), ("hinten", "")):
    members(f"Pfosten {where}", "XZ", f"{s}({PY})", [[[f"{t}({PX})", "-hc"], [f"{t}({PX})", "-zT"]] for t in ("-", "")])
level("unten", "zU")
level("oben", "zO")

folder("Winkel")
wedges("unten", "zU")
wedges("oben", "zO")

folder("Platten")
plate("Tischplatte", "H - tp", False, "ov", "tx")
plate("Bodenplatte", "zU + p", True)
plate_holes("Schraublöcher Bodenplatte", "zU", ["Bodenplatte"])
# the table top's screws from above: six, and the two at the back (from below, these stay for the wall brackets)
BACK = [b for b in BOLTS[:4] if not b[1].startswith("-")]
folder("Tischplatte von oben")
plate_holes("Schraublöcher Tischplatte", "zU", ["Tischplatte"], [b for b in BOLTS if b not in BACK])
folder("Tischplatte hinten")
plate_holes("Schraublöcher Tischplatte hinten", "zU", ["Tischplatte"], BACK)
folder("Winkel Tischplatte")
plate_brackets("Tisch", "H - tp")

folder("Rollen")
for i, (sx, sy) in enumerate((("-", "-"), ("", "-"), ("-", ""), ("", ""))):
    t = ["VL", "VR", "HL", "HR"][i]
    x, y = f"{sx}({PX})", f"{sy}({PY})"
    add("solid.cylinder", diameter="75 mm", height="28 mm", base=[f"{x} - 14 mm", f"{y} + 30 mm", "37.5 mm"], axis="X",
        operation="new", body_name=f"Rad {t}", name=feat(f"K Rad {t}"))
    paint(RUBBER, f"Rad {t}")
    n = f"Gabel {t}"
    add("solid.cylinder", diameter="50 mm", height="hc - 84 mm", base=[x, y, "84 mm"], operation="new", body_name=n,
        name=feat("K " + n))
    for j, (c, sz) in enumerate((([f"{x} - 20 mm", f"{y} - 22 mm", "79 mm"], ["40 mm", "66 mm", "5 mm"]),
                                 ([f"{x} - 20 mm", f"{y} + 10 mm", "28 mm"], ["4 mm", "34 mm", "52 mm"]),
                                 ([f"{x} + 16 mm", f"{y} + 10 mm", "28 mm"], ["4 mm", "34 mm", "52 mm"]))):
        add("solid.box", corner=c, length=sz[0], width=sz[1], height=sz[2], operation="join", targets=[n],
            name=feat(f"K {n} {j + 1}"))
    paint(STEEL, n)

# ---------------------------------------------------------------- middle level and drawers
folder("Mittelebene")
level("mitte", "zM")
wedges("mitte", "zM")
plate("Mittelplatte", "hm - tp", True)
folder("Mittelplatte von oben")
plate_holes("Schraublöcher Mittelplatte", "zM", ["Mittelplatte"])
folder("Winkel Mittelplatte")
plate_brackets("Mitte", "hm - tp")


def drawer(n, slide, beam, zb, a, h, bottom, bh, zh=None, fb=None, ft=None, hp="65 mm"):
    """A drawer in the zone zb .. zb + h, pulled out by a; bottom, bh: the thickness of the box's bottom, the height of its walls;
    zh: the handle's middle above zb (None: in the middle of the front, within the box's wall); fb, ft: the front's lower and upper edge (zb + 3, zb + h);
    hp: the slide's middle above zb. The front spans the whole width less fs at each side, over the enclosure's edges."""
    fb, ft = fb or f"{zb} + 3 mm", ft or f"{zb} + {h}"
    y0, z0 = f"-B/2 - 1 mm - {a}", f"{zb} + 9 mm + {bottom}"
    level(beam, f"{zb} + {hp} - 20 mm", "Y")
    wedges(beam, f"{zb} + {hp} - 20 mm", "Y")
    for t, x in (("links", f"-({X1})"), ("rechts", "wb/2")):
        box(f"{slide} {t}", [x, "-B/2 + 2 mm", f"{zb} + {hp} - 22.5 mm"], ["sp", "SL", "45 mm"], STEEL)
    box(f"{n} Front", ["-L/2 - ts + fs", f"{y0} - tf", fb], ["L + 2*ts - 2*fs", "tf", f"{ft} - ({fb})"], FRONT)
    box(f"{n} Boden", ["-wb/2", y0, f"{zb} + 9 mm"], ["wb", "SL", bottom], WOOD)
    for t, x in (("links", "-wb/2"), ("rechts", "wb/2 - tb")):
        box(f"{n} {t}", [x, y0, z0], ["tb", "SL", bh], WOOD)
    for t, y in (("vorn", y0), ("hinten", f"{y0} + SL - tb")):
        box(f"{n} {t}", ["-wb/2 + tb", y, z0], ["wb - 2*tb", "tb", bh], WOOD)
    g = n.replace("Schublade", "Griff")
    # in the middle of the front, but its screws at least 12 mm inside the box's front wall
    sketch("S " + g, "XY", f"min(max(({fb} + {ft})/2, {z0} + 12 mm), {z0} + {bh} - 12 mm) - 8 mm" if zh is None else f"{zb} + {zh} - 8 mm")
    poly([[f"{x:.9f} mm", f"{y0} - tf - {d:.9f} mm"] for x, d in BOW])
    add("sketch.finish")
    extrude(g, "S " + g, "16 mm", [g])
    paint(PRINT, g)
    return y0, z0


folder("Schubladen")
TOP = "H - tp - 3 mm"           # the top front reaches up to 3 mm below the table top, over the frame
# boxes end 10 below their zone's top; the top one 50 below it, under the table frame's brackets, its slide lower then (its
# beam's brackets hang into the zone below, beside the drawer there): at least 120 high, the others 100
for i in (1, 2):
    drawer(f"Schublade {i}", f"Vollauszug {i}", f"Schiene {i}", f"zO - {i}*sd", f"a{i}", "sd", "6 mm", "sd - 65 mm" if i == 1 else "sd - 25 mm",
           ft=TOP if i == 1 else None, hp="min(65 mm, sd - 75 mm)" if i == 1 else "65 mm")

# ---------------------------------------------------------------- drawer for Prusa USS Dryboxes: 91 wide, 220 deep, 219 high each
folder("Drybox-Schublade")
y0, z0 = drawer("Drybox-Schublade", "Vollauszug Drybox", "Drybox-Schiene", "zO - hx", "a4", "hx", "12 mm", "88 mm", "65 mm",
                 ft="zO + (1 - nd)*(p - 3 mm)")
n = "Drybox"
sketch("S Drybox", "YZ", "-(nX - 1)*46.5 mm - 45.5 mm")
yc = f"{y0} + SL/2 - (nY - 1)*112 mm"
poly([[f"{yc} + {y:.9f} mm", f"{z0} + {z:.9f} mm"] for y, z in [(-110, 0), (110, 0)] + arc(0, 109, 110, 0, 180, 24)])
add("sketch.circle.center", center=[yc, f"{z0} + 109 mm"], radius="23.5 mm")
add("sketch.finish")
extrude(n, "S Drybox", "91 mm", [n])
add("solid.pattern.rectangular", bodies=[n], dir1=[1, 0, 0], count1="nX", spacing1="93 mm", dir2=[0, 1, 0], count2="nY", spacing2="224 mm", name=feat("R Drybox"))
paint("#e8ebee", n)

# ---------------------------------------------------------------- drawer cabinet: three drawers fill the base down to the bottom plate;
# drawer 2 has its own height hf (c2 = 1) or all three share it; the lowest front reaches down over the bottom frame
folder("Schubladenschrank")
for i, (zb, h, a) in enumerate((("zO - k1", "k1", "a1"), ("zO - k1 - k2", "k2", "a2"), ("zF", "k1", "a5")), 1):
    drawer(f"Schrank-Schublade {i}", f"Vollauszug Schrank {i}", f"Schrankschiene {i}", zb, a, h, "6 mm", f"{h} - {65 if i == 1 else 25} mm",
           ft=TOP if i == 1 else None, fb="zU" if i == 3 else None, hp=f"min(65 mm, {h} - 75 mm)" if i == 1 else "65 mm")

# ---------------------------------------------------------------- spool pull-out: rows 175 mm apart, 110 mm higher each
folder("Spulenauszug")
y0 = "-B/2 + 5 mm - a3"
level("Spulen", "zS + 20 mm", "Y")
wedges("Spulen", "zS + 20 mm", "Y")
for t, x in (("links", f"-({X1})"), ("rechts", "wb/2")):
    box(f"Vollauszug Spulen {t}", [x, "-B/2 + 2 mm", "zS + 17.5 mm"], ["sp", "600 mm", "45 mm"], STEEL)
for t, off in (("links", "-wb/2"), ("rechts", "wb/2 - tb")):
    n = f"Wange {t}"
    sketch("S " + n, "YZ", off)
    poly([[f"{y0} + {y} mm", f"zS + {z} mm"] for y, z in ((0, 0), (600, 0), (600, 270), (370, 270), (0, 62))])
    add("sketch.finish")
    extrude(n, "S " + n, "tb", [n])
    paint(PRINT if False else WOOD, n)
for t, y, h in (("vorn", "0 mm", "60 mm"), ("hinten", "588 mm", "120 mm")):
    box(f"Spulenauszug Leiste {t}", ["-wb/2 + tb", f"{y0} + {y}", "zS"], ["wb - 2*tb", "12 mm", h], WOOD)
for r in range(3):
    for k, dy in enumerate((-62, 62)):
        n = f"Stange {2 * r + k + 1}"
        add("solid.cylinder", diameter="16 mm", height="wb - 2*tb", axis="X", operation="new", body_name=n, name=feat("K " + n),
            base=["-wb/2 + tb", f"{y0} + {115 + 175 * r + dy} mm", f"zS + {22.5 + 110 * r} mm"])
        paint(ALU, n)
    n = f"Spule {r + 1}"
    for j, (d, x, w) in enumerate(((180, -30, 60), (200, -33, 5), (200, 28, 5))):
        add("solid.cylinder", diameter=f"{d} mm", height=f"{w} mm", axis="X", name=feat(f"K {n} {j}"),
            base=[f"-(nS - 1)*36 mm + {x} mm", f"{y0} + {115 + 175 * r} mm", f"zS + {111 + 110 * r} mm"],
            **({"operation": "new", "body_name": n} if j == 0 else {"operation": "join", "targets": [n]}))
    add("solid.pattern.rectangular", bodies=[n], dir1=[1, 0, 0], count1="nS", spacing1="72 mm", name=feat(f"R {n}"))
    paint([SPOOL, "#3b7dd8", "#57a64a"][r], n)


# ---------------------------------------------------------------- printer cabinet: shelf, filament drawer, drybox drawer below it
folder("Druckerboden")
level("Druckerboden", "zB")
wedges("Druckerboden", "zB")
plate("Druckerboden", "hS - tp", True)
folder("Druckerboden von oben")
plate_holes("Schraublöcher Druckerboden", "zB", ["Druckerboden"])
folder("Winkel Druckerboden")
plate_brackets("Druckerboden", "hS - tp")

SHELF_TOP = "hS - 3 mm"         # the front below the shelf reaches up to 3 mm below its top, and down over the bottom frame
folder("Filament-Schublade")
y0, z0 = drawer("Filament-Schublade", "Vollauszug Filament", "Filamentschiene", "zF", "a6", "(zB - zF)", "12 mm", "zB - zF - 71 mm", ft=SHELF_TOP, fb="zU")
n = "Spule F"                    # upright, their axes along the width; rows 205 apart
for j, (d, x, w) in enumerate(((180, -28, 56), (200, -33, 5), (200, 28, 5))):
    add("solid.cylinder", diameter=f"{d} mm", height=f"{w} mm", axis="X", name=feat(f"K {n} {j}"),
        base=[f"-(nFx - 1)*36 mm + {x} mm", f"{y0} + SL/2 - (nFy - 1)*102.5 mm", f"{z0} + 100 mm"],
        **({"operation": "new", "body_name": n} if j == 0 else {"operation": "join", "targets": [n]}))
add("solid.pattern.rectangular", bodies=[n], dir1=[1, 0, 0], count1="nFx", spacing1="72 mm", dir2=[0, 1, 0], count2="nFy", spacing2="205 mm", name=feat(f"R {n}"))
paint(SPOOL, n)

folder("Drybox unter Druckerboden")
y0, z0 = drawer("Drybox-Schublade D", "Vollauszug Drybox D", "Drybox-Schiene D", "zB - hx", "a7", "hx", "12 mm", "88 mm", "65 mm", ft=SHELF_TOP, fb="zU")
n = "Drybox D"
sketch("S Drybox D", "YZ", "-(nX - 1)*46.5 mm - 45.5 mm")
yc = f"{y0} + SL/2 - (nY - 1)*112 mm"
poly([[f"{yc} + {y:.9f} mm", f"{z0} + {z:.9f} mm"] for y, z in [(-110, 0), (110, 0)] + arc(0, 109, 110, 0, 180, 24)])
add("sketch.circle.center", center=[yc, f"{z0} + 109 mm"], radius="23.5 mm")
add("sketch.finish")
extrude(n, "S Drybox D", "91 mm", [n])
add("solid.pattern.rectangular", bodies=[n], dir1=[1, 0, 0], count1="nX", spacing1="93 mm", dir2=[0, 1, 0], count2="nY", spacing2="224 mm", name=feat("R Drybox D"))
paint("#e8ebee", n)


# ---------------------------------------------------------------- plexiglass
def door_grip(n, x, y, z):
    """Printed bow handle, upright: x = its left side, y = the door's outer face, z = its middle."""
    sketch("S " + n, "YZ", x)
    poly([[f"{y} - {d:.9f} mm", f"{z} + {h:.9f} mm"] for h, d in BOW])
    add("sketch.finish")
    extrude(n, "S " + n, "16 mm", [n])
    paint(PRINT, n)


def hinges(name, zs, left=True):
    """Printed hinges, 61 mm high: one part on the post's slot, one on the door's outer face, a pin M5 through both."""
    s = "-" if left else ""
    for i, z in enumerate(zs):
        for part, pts, off, h in (("Pfosten", HINGE_POST, "0 mm", "34 mm"), ("Tür", HINGE_DOOR, "35 mm", "26 mm")):
            n = f"Scharnier {name} {i + 1} {part}"
            sketch("S " + n, "XY", f"{z} + {off}")
            poly([[f"{s}(L/2 - {u:.9f} mm)", f"-B/2 - {e:.9f} mm - gd - ta" if d is None else f"-B/2 - {d} mm"] for u, e, d in pts])
            add("sketch.finish")
            extrude(n, "S " + n, h, [n])
            paint(PRINT, n)


def magnets(name, x, below, above):
    """Printed magnet holders inside a door: one stands at the height below, one hangs under above; x = their middle."""
    for t, z in (("unten", below), ("oben", f"{above} - 12.5 mm")):
        box(f"Magnethalter {name} {t}", [f"{x} - 10 mm", "-B/2 - 2.6 mm", z], ["20 mm", "29.6 mm", "12.5 mm"], PRINT)


def panels(name, z0, z1, zh, t="ta", color=ACRYL):
    """Side and back panels t thick outside the frame, z0..z1, screwed into the slots at the heights zh (+ beam middles)."""
    box(f"{name} links", [f"-L/2 - {t}", "-B/2", z0], [t, "B", f"{z1} - ({z0})"], color)
    box(f"{name} rechts", ["L/2", "-B/2", z0], [t, "B", f"{z1} - ({z0})"], color)
    box(f"{name} hinten", [f"-L/2 - {t}", "B/2", z0], [f"L + 2*{t}", t, f"{z1} - ({z0})"], color)
    posts, beams = zh
    holes(f"Löcher {name} Seiten", "YZ", "0 mm", [[f"{s}({PY})", z] for s in ("-", "") for z in posts] + [["0 mm", z] for z in beams],
          [f"{name} links", f"{name} rechts"])
    holes(f"Löcher {name} hinten", "XZ", "0 mm", [[f"{s}({PX})", f"-({z})"] for s in ("-", "") for z in posts] + [["0 mm", f"-({z})"] for z in beams],
          [f"{name} hinten"])


DOOR_Y = "-B/2 - gd - ta"
folder("Umhausung oben")
level("Haube", "H + hu")
wedges("Haube", "H + hu")
sketch("S Ausklinkung Tischplatte", "XY", "H - tp - 1 mm")
for sx in ("-", ""):
    for sy in ("-", ""):
        add("sketch.rectangle.two_point", p0=[f"{sx}(L/2 + 1 mm)", f"{sy}(B/2 + {'ov + ' if sy else ''}1 mm)"], p1=[f"{sx}(L/2 - p - 1 mm)", f"{sy}(B/2 - p - 1 mm)"])
add("sketch.finish")
extrude("Ausklinkung Tischplatte", "S Ausklinkung Tischplatte", "tp + 2 mm", [], operation="cut", targets=["Tischplatte"])
panels("Scheibe oben", "H - tp", "H + hu + p", (["H + 50 mm", "H + hu/2", "H + hu - 60 mm"], ["H + hu + p/2"]))
box("Scheibe Dach", ["-L/2 - ta", "-B/2", "H + hu + p"], ["L + 2*ta", "B + ta", "ta"], ACRYL)
holes("Löcher Dach", "XY", "0 mm", [list(b) for b in BOLTS], ["Scheibe Dach"])
DZ = "12 mm*min(1, max(0, (ov - gd)/1 mm))"      # over an overhanging table top the door starts 2 mm above it
box("Tür oben", ["-L/2 + 31 mm", DOOR_Y, f"H - 10 mm + {DZ}"], ["L - 41 mm", "ta", f"hu + 25 mm - {DZ}"], ACRYL)
hinges("oben", ["H + 60 mm", "H + hu/2 - 30 mm", "H + hu - 121 mm"])
magnets("oben", "L/2 - 95 mm", "H", "H + hu")
door_grip("Türgriff oben", "L/2 - 64 mm", DOOR_Y, "H + hu/2")

SCREWS = (["zU + p/2", "(zU + zO)/2", "zO + p/2"], ["zU + p/2", "zO + p/2"])
folder("Wände unten Sperrholz")
panels("Wand unten", "zU", "H - tp", SCREWS, "tw", POPLAR)
folder("Wände unten Plexiglas")
panels("Scheibe unten", "zU", "H - tp", SCREWS)
folder("Unterbau geschlossen")
z0, z1 = "zU + p - 15 mm", "zM + 15 mm"
box("Tür unten links", ["-L/2 + 31 mm", DOOR_Y, z0], ["L/2 - 32.5 mm", "ta", f"{z1} - ({z0})"], ACRYL)
box("Tür unten rechts", ["1.5 mm", DOOR_Y, z0], ["L/2 - 32.5 mm", "ta", f"{z1} - ({z0})"], ACRYL)
hinges("unten links", [f"{z0} + 30 mm", f"{z1} - 91 mm"])
hinges("unten rechts", [f"{z0} + 30 mm", f"{z1} - 91 mm"], False)
door_grip("Türgriff unten links", "-44 mm", DOOR_Y, f"({z0} + {z1})/2")
door_grip("Türgriff unten rechts", "28 mm", DOOR_Y, f"({z0} + {z1})/2")
magnets("unten links", "-17 mm", "zU + p + tp", "zM")
magnets("unten rechts", "17 mm", "zU + p + tp", "zM")

# doors in front of the printer compartment: above the drawer's front (hS - 1), without a drawer over the shelf's beam
folder("Druckerfach Türen")
z0, z1 = "hS - 1 mm - fo*(tp + 14 mm)", "zO + 15 mm"
box("Tür Fach links", ["-L/2 + 31 mm", DOOR_Y, z0], ["L/2 - 32.5 mm", "ta", f"{z1} - ({z0})"], ACRYL)
box("Tür Fach rechts", ["1.5 mm", DOOR_Y, z0], ["L/2 - 32.5 mm", "ta", f"{z1} - ({z0})"], ACRYL)
hinges("Fach links", [f"{z0} + 30 mm", f"{z1} - 91 mm"])
hinges("Fach rechts", [f"{z0} + 30 mm", f"{z1} - 91 mm"], False)
door_grip("Türgriff Fach links", "-44 mm", DOOR_Y, f"({z0} + {z1})/2")
door_grip("Türgriff Fach rechts", "28 mm", DOOR_Y, f"({z0} + {z1})/2")
magnets("Fach links", "-17 mm", "hS", "zO")
magnets("Fach rechts", "17 mm", "hS", "zO")

# printed wall brackets on the table top's two back screws (ph from the posts), reaching aD back to the wall; profile as
# ../../web/src/table.js anchorProfile: legs 8, wall leg 60 high, gusset min(14, aD - 15)
folder("Wandbefestigung")
for t, s in (("links", "-"), ("rechts", "")):
    n = f"Wandhalter {t}"
    sketch("S " + n, "YZ", f"{s}(L/2 - p - ph) - 20 mm")
    g = "min(14 mm, aD - 15 mm)"
    poly([[f"{PY} + {a}", f"H + {b}"] for a, b in (("-20 mm", "0 mm"), ("aD", "0 mm"), ("aD", "60 mm"), ("aD - 8 mm", "60 mm"),
                                                   ("aD - 8 mm", f"8 mm + {g}"), (f"aD - 8 mm - {g}", "8 mm"), ("-20 mm", "8 mm"))])
    add("sketch.finish")
    extrude(n, "S " + n, "40 mm", [n])
    paint(PRINT, n)

# ---------------------------------------------------------------- colours, folders, rows
for c, bodies in colors.items():
    add("appearance.assign", bodies=bodies, color=c, **({"opacity": 0.22} if c == ACRYL else {}))
for n, fs in folders.items():
    add("timeline.group", name=n, features=fs)

OPT = ["Mittelebene", "Schubladen", "Drybox-Schublade", "Schubladenschrank", "Spulenauszug", "Umhausung oben", "Wände unten Sperrholz", "Wände unten Plexiglas", "Unterbau geschlossen",
       "Druckerboden", "Filament-Schublade", "Drybox unter Druckerboden", "Druckerfach Türen", "Wandbefestigung",
       "Tischplatte von oben", "Tischplatte hinten", "Winkel Tischplatte", "Mittelplatte von oben", "Winkel Mittelplatte", "Druckerboden von oben", "Winkel Druckerboden"]
ROWS = {"Basis": [], "Filament-Tisch": ["Spulenauszug"], "Schubladen": ["Mittelebene", "Schubladen"],
        "Drybox-Schublade": ["Mittelebene", "Drybox-Schublade"],
        "Umhausung oben": ["Mittelebene", "Schubladen", "Umhausung oben"],
        "Unterbau geschlossen": ["Mittelebene", "Schubladen", "Wände unten Sperrholz", "Unterbau geschlossen"],
        "Unterbau Plexiglas": ["Mittelebene", "Schubladen", "Wände unten Plexiglas", "Unterbau geschlossen"],
        "Vollausbau": ["Mittelebene", "Schubladen", "Umhausung oben", "Wände unten Sperrholz", "Unterbau geschlossen"],
        "Schubladenschrank": ["Schubladenschrank", "Wände unten Sperrholz"],
        "Schubladen eigene Höhen": ["Schubladenschrank"],
        "Druckerschrank Filament": ["Druckerboden", "Filament-Schublade", "Wände unten Sperrholz", "Druckerfach Türen", "Wandbefestigung"],
        "Druckerschrank Drybox": ["Druckerboden", "Drybox unter Druckerboden"],
        "Druckerschrank offen": ["Druckerboden", "Wände unten Plexiglas", "Druckerfach Türen"]}
# plates screwed from above in these rows (their holes); from below (Jan, 2026-12-27): brackets, and the table top's two back holes for the wall brackets
for name, on in ROWS.items():
    on += ["Tischplatte von oben", "Tischplatte hinten"] + (["Mittelplatte von oben"] if "Mittelebene" in on else []) + (["Druckerboden von oben"] if "Druckerboden" in on else [])
ROWS["Platten von unten"] = ["Mittelebene", "Schubladen", "Winkel Tischplatte", "Winkel Mittelplatte"]
ROWS["Druckerschrank von unten"] = ["Druckerboden", "Filament-Schublade", "Wandbefestigung", "Tischplatte hinten", "Winkel Tischplatte", "Winkel Druckerboden"]
MAIN = len(cmds)
add("config.configure", params=["ob", "nd", "nx", "c2", "uw", "ua", "fi", "dx", "fo"], folders=OPT)
for i, (name, on) in enumerate(ROWS.items()):
    v = {"param:ob": "1" if "Umhausung oben" in on else "0", "param:nd": "0" if "Drybox-Schublade" in on else "1",
         "param:nx": "1" if "Drybox-Schublade" in on else "0", "param:c2": "1" if name == "Schubladen eigene Höhen" else "0",
         "param:uw": "1" if "Wände unten Sperrholz" in on else "0", "param:ua": "1" if "Wände unten Plexiglas" in on else "0",
         "param:fi": "1" if "Filament-Schublade" in on else "0", "param:dx": "1" if "Drybox unter Druckerboden" in on else "0",
         "param:fo": "1" if name == "Druckerschrank offen" else "0", **{f"suppress_folder:{f}": f not in on for f in OPT}}
    add("config.row", **({"name": "Default", "rename": name} if i == 0 else {"name": name}), values=v, reply="short")
add("config.activate", row="Umhausung oben")

if __name__ == "__main__":
    json.dump({"commands": cmds}, open(os.path.join(HERE, "all.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(len(cmds), "commands,", sum(map(len, colors.values())), "coloured bodies;", {k: len(v) for k, v in folders.items()})
