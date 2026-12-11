"""SolidCraft master of the printer table, as commands for solidcraft-cli (see README.md): writes all.json."""
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
cmds, folders = [], {}          # folder -> timeline features, in order
_folder = None

ALU, DARK, PLATE, WOOD, FRONT, PRINT = "#c8ccd1", "#858c93", "#3a3e44", "#b98d58", "#3b4046", "#e0672a"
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


def plate(name, z, notched):
    n = "(p + 1 mm)"
    a, b = "L/2", "B/2"
    pts = [[f"-{a} + {n}", f"-{b}"], [f"{a} - {n}", f"-{b}"], [f"{a} - {n}", f"-{b} + {n}"], [a, f"-{b} + {n}"],
           [a, f"{b} - {n}"], [f"{a} - {n}", f"{b} - {n}"], [f"{a} - {n}", b], [f"-{a} + {n}", b],
           [f"-{a} + {n}", f"{b} - {n}"], [f"-{a}", f"{b} - {n}"], [f"-{a}", f"-{b} + {n}"], [f"-{a} + {n}", f"-{b} + {n}"]]
    if not notched:
        pts = [[f"-{a}", f"-{b}"], [a, f"-{b}"], [a, b], [f"-{a}", b]]
    sketch("S " + name, "XY", z)
    poly(pts)
    add("sketch.finish")
    extrude(name, "S " + name, "tp", [name])
    paint(PLATE, name)


def plate_holes(name, z, targets):
    """Countersunk M6 through the plate into the beams' slots: a clearance hole per beam third."""
    sketch("S " + name, "XY", z)
    for x, y in [(s + "L/4", t + f"({PY})") for s in ("-", "") for t in ("-", "")] + \
                [(s + f"({PX})", t + "B/4") for s in ("-", "") for t in ("-", "")]:
        add("sketch.circle.center", center=[x, y], radius="3.3 mm")
    add("sketch.finish")
    add("solid.extrude", sketch="S " + name, through_all=True, operation="cut", targets=targets, name=feat(name))


def holes(name, plane, offset, centers, targets, r="3.5 mm"):
    sketch("S " + name, plane, offset)
    for c in centers:
        add("sketch.circle.center", center=c, radius=r)
    add("sketch.finish")
    add("solid.extrude", sketch="S " + name, through_all=True, through_all2=True, operation="cut", targets=targets,
        name=feat(name))


X1, Y1 = "L/2 - p", "B/2 - p"                # the posts' inner faces
PX, PY = "L/2 - p/2", "B/2 - p/2"            # the posts' axes

# ---------------------------------------------------------------- parameters
par("L", "800 mm", "Länge (Breite von vorn)")
par("B", "800 mm", "Tiefe")
par("H", "900 mm", "Höhe bis Oberkante Tischplatte")
par("hu", "850 mm", "Umhausung oben: lichte Höhe über der Tischplatte")
par("sd", "150 mm", "Höhe je Schublade (mindestens 140)")
par("tp", "18 mm", "Dicke der Platten")
par("ta", "5 mm", "Dicke der Plexiglas-Scheiben")
par("a1", "0 mm", "Schublade 1 (oben) herausgezogen um")
par("a2", "0 mm", "Schublade 2 herausgezogen um")
par("a3", "0 mm", "Spulenauszug herausgezogen um")
par("ob", "0", "1 = Pfosten laufen für die Umhausung oben durch (setzt die Konfiguration)", unit="")
par("p", "40 mm", "Profilmaß (Nut 8, 40x40): nicht ändern")
par("hc", "100 mm", "Bauhöhe der Rollen")
par("gw", "45 mm", "Abstand Pfostenende bis Unterkante Bodenrahmen (Platz für die Winkel)")
par("sp", "13 mm", "Platz je Seite für den Vollauszug (12,7 + Luft)")
par("tb", "12 mm", "Wandstärke der Schubladenkästen")
par("tf", "16 mm", "Dicke der Schubladenfronten")
par("gd", "4 mm", "Abstand der Türen vor den Pfosten (Dichtband)")
par("zU", "hc + gw", "Unterkante Bodenrahmen")
par("zO", "H - tp - p", "Unterkante Tischrahmen")
par("hm", "zO - 2*sd", "Oberkante der Mittelplatte")
par("zM", "hm - tp - p", "Unterkante Mittelrahmen")
par("zT", "H - tp + ob*(tp + hu + p)", "Oberkante der Pfosten")
par("wb", "L - 2*p - 2*sp", "Außenbreite der Schubladenkästen")
par("SL", "max(min(floor((B - 50 mm)/50 mm)*50 mm, 700 mm), 250 mm)", "Länge der Schubladenschienen")
par("zS", "zO - 480 mm", "Unterkante Spulenauszug")
par("nS", "floor((wb - 2*tb)/72 mm)", "Spulen je Reihe", unit="")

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
plate("Tischplatte", "H - tp", False)
plate("Bodenplatte", "zU + p", True)
plate_holes("Schraublöcher Platten", "zU", ["Tischplatte", "Bodenplatte"])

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
plate_holes("Schraublöcher Mittelplatte", "zM", ["Mittelplatte"])

folder("Schubladen")
for i in (1, 2):
    zb, y0 = f"zO - {i}*sd", f"-B/2 - 1 mm - a{i}"
    n = f"Schublade {i}"
    level(f"Schiene {i}", f"{zb} + 45 mm", "Y")
    wedges(f"Schiene {i}", f"{zb} + 45 mm", "Y")
    for t, x in (("links", f"-({X1})"), ("rechts", "wb/2")):
        box(f"Vollauszug {i} {t}", [x, "-B/2 + 2 mm", f"{zb} + 42.5 mm"], ["sp", "SL", "45 mm"], STEEL)
    box(f"{n} Front", ["-L/2 + 1 mm", f"{y0} - tf", f"{zb} + 3 mm"], ["L - 2 mm", "tf", "sd - 3 mm"], FRONT)
    box(f"{n} Boden", ["-wb/2", y0, f"{zb} + 9 mm"], ["wb", "SL", "6 mm"], WOOD)
    for t, x in (("links", "-wb/2"), ("rechts", "wb/2 - tb")):
        box(f"{n} {t}", [x, y0, f"{zb} + 15 mm"], ["tb", "SL", "sd - 65 mm"], WOOD)
    for t, y in (("vorn", y0), ("hinten", f"{y0} + SL - tb")):
        box(f"{n} {t}", ["-wb/2 + tb", y, f"{zb} + 15 mm"], ["wb - 2*tb", "tb", "sd - 65 mm"], WOOD)
    g = f"Griff {i}"
    sketch("S " + g, "XY", f"{zb} + sd/2 - 5 mm")
    poly([[f"{x} mm", f"{y0} - tf - {d} mm"] for x, d in ((-64, 0), (-64, 30), (64, 30), (64, 0), (52, 0), (52, 20), (-52, 20), (-52, 0))])
    add("sketch.finish")
    extrude(g, "S " + g, "14 mm", [g])
    paint(PRINT, g)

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


# ---------------------------------------------------------------- plexiglass
def door_grip(n, x, y, z):
    """Printed bow handle, upright: x = its left side, y = the door's outer face, z = its middle."""
    sketch("S " + n, "YZ", x)
    poly([[f"{y} - {d} mm", f"{z} + {h} mm"] for d, h in ((0, -60), (30, -60), (30, 60), (0, 60), (0, 48), (20, 48), (20, -48), (0, -48))])
    add("sketch.finish")
    extrude(n, "S " + n, "14 mm", [n])
    paint(PRINT, n)


def hinges(name, zs, left=True):
    """Printed hinges: on the post's slot and on the door's outer face; the door turns about the post's slot lip."""
    s = "-" if left else ""
    for i, z in enumerate(zs):
        n = f"Scharnier {name} {i + 1}"
        sketch("S " + n, "XY", z)
        poly([[f"{s}(L/2 - {x} mm)", f"-B/2 - {d}"] for x, d in ((5, "0 mm"), (28, "0 mm"), (28, "(gd + ta)"), (72, "(gd + ta)"),
                                                                 (72, "(gd + ta + 6 mm)"), (5, "(gd + ta + 6 mm)"))])
        add("sketch.finish")
        extrude(n, "S " + n, "50 mm", [n])
        paint(PRINT, n)


def panels(name, z0, z1, zh):
    """Side and back panels outside the frame, z0..z1, screwed into the slots at the heights zh (+ beam middles)."""
    box(f"Scheibe {name} links", ["-L/2 - ta", "-B/2", z0], ["ta", "B", f"{z1} - ({z0})"], ACRYL)
    box(f"Scheibe {name} rechts", ["L/2", "-B/2", z0], ["ta", "B", f"{z1} - ({z0})"], ACRYL)
    box(f"Scheibe {name} hinten", ["-L/2 - ta", "B/2", z0], ["L + 2*ta", "ta", f"{z1} - ({z0})"], ACRYL)
    posts, beams = zh
    holes(f"Löcher {name} Seiten", "YZ", "0 mm", [[f"{s}({PY})", z] for s in ("-", "") for z in posts] + [["0 mm", z] for z in beams],
          [f"Scheibe {name} links", f"Scheibe {name} rechts"])
    holes(f"Löcher {name} hinten", "XZ", "0 mm", [[f"{s}({PX})", f"-({z})"] for s in ("-", "") for z in posts] + [["0 mm", f"-({z})"] for z in beams],
          [f"Scheibe {name} hinten"])


DOOR_Y = "-B/2 - gd - ta"
folder("Umhausung oben")
level("Haube", "H + hu")
wedges("Haube", "H + hu")
sketch("S Ausklinkung Tischplatte", "XY", "H - tp - 1 mm")
for sx in ("-", ""):
    for sy in ("-", ""):
        add("sketch.rectangle.two_point", p0=[f"{sx}(L/2 + 1 mm)", f"{sy}(B/2 + 1 mm)"], p1=[f"{sx}(L/2 - p - 1 mm)", f"{sy}(B/2 - p - 1 mm)"])
add("sketch.finish")
extrude("Ausklinkung Tischplatte", "S Ausklinkung Tischplatte", "tp + 2 mm", [], operation="cut", targets=["Tischplatte"])
panels("oben", "H - tp", "H + hu + p", (["H + 50 mm", "H + hu/2", "H + hu - 60 mm"], ["H + hu + p/2"]))
box("Scheibe Dach", ["-L/2 - ta", "-B/2", "H + hu + p"], ["L + 2*ta", "B + ta", "ta"], ACRYL)
holes("Löcher Dach", "XY", "0 mm", [[f"{s}L/4", f"{t}({PY})"] for s in ("-", "") for t in ("-", "")] +
      [[f"{s}({PX})", f"{t}B/4"] for s in ("-", "") for t in ("-", "")], ["Scheibe Dach"])
box("Tür oben", ["-L/2 + 31 mm", DOOR_Y, "H - 10 mm"], ["L - 41 mm", "ta", "hu + 25 mm"], ACRYL)
hinges("oben", ["H + 60 mm", "H + hu/2 - 25 mm", "H + hu - 110 mm"])
door_grip("Türgriff oben", "L/2 - 64 mm", DOOR_Y, "H + hu/2")

folder("Unterbau geschlossen")
panels("unten", "zU", "H - tp", (["zU + p/2", "(zU + zO)/2", "zO + p/2"], ["zU + p/2", "zO + p/2"]))
z0, z1 = "zU + p - 15 mm", "zM + 15 mm"
box("Tür unten links", ["-L/2 + 31 mm", DOOR_Y, z0], ["L/2 - 32.5 mm", "ta", f"{z1} - ({z0})"], ACRYL)
box("Tür unten rechts", ["1.5 mm", DOOR_Y, z0], ["L/2 - 32.5 mm", "ta", f"{z1} - ({z0})"], ACRYL)
hinges("unten links", [f"{z0} + 30 mm", f"{z1} - 80 mm"])
hinges("unten rechts", [f"{z0} + 30 mm", f"{z1} - 80 mm"], False)
door_grip("Türgriff unten links", "-44 mm", DOOR_Y, f"({z0} + {z1})/2")
door_grip("Türgriff unten rechts", "30 mm", DOOR_Y, f"({z0} + {z1})/2")

# ---------------------------------------------------------------- colours, folders, rows
for c, bodies in colors.items():
    add("appearance.assign", bodies=bodies, color=c, **({"opacity": 0.22} if c == ACRYL else {}))
for n, fs in folders.items():
    add("timeline.group", name=n, features=fs)

OPT = ["Mittelebene", "Schubladen", "Spulenauszug", "Umhausung oben", "Unterbau geschlossen"]
ROWS = {"Basis": [], "Filament-Tisch": ["Spulenauszug"], "Schubladen": ["Mittelebene", "Schubladen"],
        "Umhausung oben": ["Mittelebene", "Schubladen", "Umhausung oben"],
        "Unterbau geschlossen": ["Mittelebene", "Schubladen", "Unterbau geschlossen"],
        "Vollausbau": ["Mittelebene", "Schubladen", "Umhausung oben", "Unterbau geschlossen"]}
MAIN = len(cmds)
add("config.configure", params=["ob"], folders=OPT)
for i, (name, on) in enumerate(ROWS.items()):
    v = {"param:ob": "1" if "Umhausung oben" in on else "0", **{f"suppress_folder:{f}": f not in on for f in OPT}}
    add("config.row", **({"name": "Default", "rename": name} if i == 0 else {"name": name}), values=v, reply="short")
add("config.activate", row="Umhausung oben")

if __name__ == "__main__":
    json.dump({"commands": cmds}, open(os.path.join(HERE, "all.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(len(cmds), "commands,", sum(map(len, colors.values())), "coloured bodies;", {k: len(v) for k, v in folders.items()})
