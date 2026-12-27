"""SolidCraft master of the printer table's printed fittings (hinge, handle, door magnet, fit test), as commands for
solidcraft-cli (see README.md): writes all.json. Shapes and numbers: ../../spec/fittings_spec.md.

Frames: the hinge stands as it is mounted (x: u from the table's side inwards, y: e out of the post's front, z up; the
pin's axis is parallel to z); the magnet block beside it (x: v from the post's inner face, y: e); the handle lies on its
side (z across its width). All print as they stand here, without supports."""
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
cmds, folders, _folder = [], {}, None
ORANGE, DARK = "#e0672a", "#4a4f55"


def add(command, **params):
    cmds.append({"command": command, "params": params})


def par(name, expr, comment):
    add("parameters.add", name=name, expression=expr, comment=comment)


def folder(name):
    global _folder
    _folder = name
    folders[name] = []


def feat(name):
    folders[_folder].append(name)
    return name


def sketch(name, plane, offset="0 mm"):
    add("sketch.create", plane=plane, offset=offset, name=feat(name))


def polygon(name, pts, plane="XY", offset="0 mm"):
    sketch("S " + name, plane, offset)
    add("sketch.line", points=pts, closed=True)
    add("sketch.finish")


def extrude(name, pts, distance, plane="XY", offset="0 mm", **kw):
    polygon(name, pts, plane, offset)
    add("solid.extrude", sketch="S " + name, distance=distance, name=feat(name), **kw)


def drop(x, z, d, down=True):
    """A hole that prints lying without supports: a circle (32 flats that touch it) with a 45 deg roof. x, z: its middle,
    expressions; d: diameter, an expression. down: the sketch's y points down (plane XZ), so the roof goes to -y."""
    n, pts, s = 32, [], -1 if down else 1
    for k in range(n + 1):                                                  # from 45 deg clockwise round to 135 deg
        a = math.radians(45 - k * 270 / n)
        f = 1 if k in (0, n) else 1 / math.cos(math.radians(135 / n))
        pts.append((f * math.cos(a), f * math.sin(a)))
    pts.append((0, math.sqrt(2)))
    return [[f"{x} + ({c:.9f})*({d})/2", f"{'-' if down else ''}({z}) + ({s * q:.9f})*({d})/2"] for c, q in pts]


def cut(name, pts, plane, offset, target, distance=None):
    polygon(name, pts, plane, offset)
    how = {"distance": distance} if distance else {"through_all": True, "through_all2": True}
    add("solid.extrude", sketch="S " + name, operation="cut", targets=[target], name=feat(name), **how)


def chamfer(name, body, d, *picks):
    add("solid.chamfer", edges=[list(p) for p in picks], distance=d, body=body, name=feat(name))


def fillet(name, body, r, *picks):
    add("solid.fillet", edges=[list(p) for p in picks], radius=r, body=body, name=feat(name))


# ---------------------------------------------------------------- parameters
par("ta", "5 mm", "Dicke der Plexiglas-Scheiben (4, 5 oder 6)")
par("gd", "4 mm", "Abstand der Türen vor den Pfosten (Dichtband)")
par("hp", "34 mm", "Höhe des Scharnierteils am Pfosten")
par("ht", "26 mm", "Höhe des Scharnierteils an der Tür")
par("bo", "5.3 mm", "Bohrung für den Bolzen M5")
par("nb", "7.8 mm", "Breite der Nasen in der Nut (Nut 8: 8,2)")
par("dm", "10.2 mm", "Bohrung für den Magneten 10 x 3")
par("gk", "6.5 mm", "Loch für den Gewindeeinsatz M5 x 9,5 im Griff (Jan: bewährt)")
par("fa", "0.4 mm", "Fase an den Druckkanten")
par("sl", "2.5 mm", "Dicke der Nutensteinleiste (wie die Nasen: 2,5 tief in der Nut)")
par("db", "6.8 mm", "Bohrungen der Bohrschablone und der Nutensteinleiste (für 6,6 mm)")
par("jx", "0 mm", "Bohrschablone: wie weit die Platte seitlich über den Rahmen steht (Tischplatte über den Wänden: tx)")
par("jy", "0 mm", "Bohrschablone: wie weit die Platte vorn oder hinten übersteht (Tischplatte vorn: ov)")
par("wa", "1 mm", "Unterlegscheibe M5 zwischen den Scharnierteilen")
par("pg", "0.2 mm", "Plattenwinkel: Luft unter der Platte (die Holzschraube zieht ihn an)")
par("zd", "hp + wa", "Unterseite des Scharnierteils an der Tür")
par("ep", "gd + ta", "Vorderseite der Tür vor dem Pfosten")
par("ea", "ep + 7.5 mm", "Achse des Scharniers vor dem Pfosten")
UA, R = 31.5, 6.5                                # the axis: u, the knuckle's radius
EA, HP, HT = 4 + 5 + 7.5, 34, 26                 # at the defaults (picks are plain numbers)
ZD = HP + 1


def knuckle(name, target, z, h):
    add("solid.cylinder", radius=R, height=h, base=[UA, "ea", z], axis="Z", operation="join", targets=[target], name=feat(name))


# ---------------------------------------------------------------- hinge, on the post
folder("Scharnier am Pfosten")
P = "Scharnier_Pfosten"
extrude(P, [[3, 0], [25, 0], [25, 5], [28, 8], [28, "ea"], [25.5, "ea"], [25.5, 12.5], [3, 12.5]], "hp", body_name=P)
knuckle("Auge Pfosten", P, 0, "hp")
fillet("Rundung Pfosten", P, 3, (3, 12.5, HP / 2))
mid = [(14, 0), (25, 2.5), (26.5, 6.5), (28, 9.5), (UA + R, EA), (25.5, 13.25), (14, 12.5)]
chamfer("Fase Pfosten", P, "fa", *[(x, y, z) for z in (0, HP) for x, y in mid])
for n, pts in (("unten", [[0.5, 0], [-2.5, 0], [-2.5, 4], [0, 6.5], [0.5, 6.5]]),
               ("oben", [[0.5, "hp"], [-2.5, "hp"], [-2.5, "hp - 4 mm"], [0, "hp - 6.5 mm"], [0.5, "hp - 6.5 mm"]])):
    extrude("Nase " + n, pts, "nb", "YZ", "20 mm - nb/2", operation="join", targets=[P])
cut("M6 Pfosten", drop("20 mm", "hp/2", "6.4 mm"), "XZ", "0 mm", P)
cut("Kopf Pfosten", drop("20 mm", "hp/2", "12 mm"), "XZ", "9 mm", P, "30 mm")
add("solid.cylinder", diameter="bo", height="hp + 2 mm", base=[UA, "ea", -1], axis="Z", operation="cut", targets=[P], name=feat("Bolzen Pfosten"))

# ---------------------------------------------------------------- hinge, on the door
folder("Scharnier an der Tür")
D = "Scharnier_Tuer"
extrude(D, [[31, "ep"], [76, "ep"], [76, "ep + 6 mm"], [UA, "ep + 6 mm"]], "ht", "XY", "zd", body_name=D)
knuckle("Auge Tür", D, "zd", "ht")
fillet("Rundung Tür", D, 3, (76, 15, ZD + HT / 2))
mid = [(55, 9), (76, 10.5), (UA, EA + R), (31.04, 9.5)]
chamfer("Fase Tür", D, "fa", *[(x, y, z) for z in (ZD, ZD + HT) for x, y in mid])
for k, u in enumerate((46, 66)):
    cut(f"M5 Tür {k + 1}", drop(f"{u} mm", "zd + ht/2", "5.5 mm"), "XZ", "0 mm", D)
add("solid.cylinder", diameter="bo", height="ht + 2 mm", base=[UA, "ea", "zd - 1 mm"], axis="Z", operation="cut", targets=[D], name=feat("Bolzen Tür"))

# ---------------------------------------------------------------- door magnet, beside the hinge
folder("Türmagnet")
M, X, HM = "Tuermagnet", 100, 20
extrude(M, [[X, -27], [X + 12.5, -27], [X + 12.5, 2.6], [X, 2.6]], f"{HM} mm", body_name=M)
fillet("Rundung Magnet", M, 2, (X + 12.5, -27, 10), (X + 12.5, 2.6, 10))
chamfer("Fase Magnet", M, "fa", *[(x, y, z) for z in (0, HM) for x, y in ((X, -12), (X + 5, -27), (X + 5, 2.6))])
cut("M6 Magnet", drop("-20 mm", f"{HM / 2} mm", "6.4 mm", down=False), "YZ", "0 mm", M)
cut("Kopf Magnet", drop("-20 mm", f"{HM / 2} mm", "12 mm", down=False), "YZ", f"{X + 9} mm", M, "10 mm")
cut("Magnettasche", drop(f"{X + 6.5} mm", f"{HM / 2} mm", "dm"), "XZ", "-0.5 mm", M, "10 mm")

# ---------------------------------------------------------------- handle, 128 mm between its screws
folder("Griff")
G, W = "Griff", 16
Y = lambda d: -60 - d                                                       # noqa: E731
extrude(G, [[-71, Y(0)], [-57, Y(0)], [-57, Y(25)], [57, Y(25)], [57, Y(0)], [71, Y(0)], [71, Y(36)], [-71, Y(36)]], f"{W} mm", body_name=G)
fillet("Rundung Griff außen", G, 20, (-71, Y(36), 8), (71, Y(36), 8))
fillet("Rundung Griff innen", G, 10, (-57, Y(25), 8), (57, Y(25), 8))
chamfer("Fase Griff", G, 2.5, *[(0, Y(d), z) for d in (25, 36) for z in (0, W)])
for k, x in enumerate((-64, 64)):
    cut(f"Einsatz Griff {k + 1}", drop(f"{x} mm", f"{W / 2} mm", "gk"), "XZ", f"{Y(14)} mm", G, "15 mm")   # 14 deep: room for the screw behind the insert

# ---------------------------------------------------------------- fit test: the pin, the magnet, the slot
folder("Passprobe")
T = "Passprobe"
extrude(T, [[22, -135], [22, -121], [-22, -121], [-22, -133], [-20, -135]], "15 mm", body_name=T)
chamfer("Fase Probe", T, "fa", *[(x, y, z) for z in (0, 15) for x, y in ((0, -135), (22, -128), (0, -121), (-22, -126), (-21, -134))])
for k, (d_pin, d_mag, w) in enumerate(((5.2, 10.1, 7.6), (5.3, 10.2, 7.8), (5.4, 10.3, 8.0))):
    x = -14 + 14 * k
    extrude(f"Nase Probe {k + 1}", [[x - w / 2, -121.5], [x + w / 2, -121.5], [x + w / 2, -118.5], [x - w / 2, -118.5]], "15 mm", operation="join", targets=[T])
    add("solid.cylinder", diameter=f"{d_pin} mm", height="17 mm", base=[x, -126, -1], axis="Z", operation="cut", targets=[T], name=feat(f"Bolzen Probe {k + 1}"))
    cut(f"Magnet Probe {k + 1}", drop(f"{x} mm", "6.5 mm", f"{d_mag} mm"), "XZ", "-136 mm", T, "4.1 mm")

# ---------------------------------------------------------------- slot-nut strip: in the beam's top slot, against the post; a hole
# over the plate's screw (100 from the post) and one for the door magnet's (55); it stays in the slot (../../spec/jigs_spec.md)
folder("Nutensteinleiste")
N, NY = "Nutensteinleiste", -160
extrude(N, [[0, NY], [115, NY], [115, f"{NY} mm + nb"], [0, f"{NY} mm + nb"]], "sl", body_name=N)
chamfer("Fase Leiste", N, "fa", (57.5, NY, 0), (57.5, NY + 7.8, 0), (0, NY + 3.9, 0), (115, NY + 3.9, 0))
for x in (55, 100):
    add("solid.cylinder", diameter="db", height="sl + 2 mm", base=[x, f"{NY} mm + nb/2", -1], axis="Z", operation="cut", targets=[N], name=feat(f"Loch Leiste {x}"))

# ---------------------------------------------------------------- drill template for a plate's corner, laid for printing (upside down:
# the top on the bed, the fences up), the left one; the table's generator builds the same (../../web/src/jigs.js) for its plates
folder("Bohrschablone")
J, X0 = "Bohrschablone", 200
xe, ye, ay, bx = "jx + 165 mm", "jy + 165 mm", "jy + 38 mm", "jx + 38 mm"                  # holes 140 / 20 from the corner, plus jx, jy
extrude(J, [[f"{X0} mm", "0 mm"], [f"{X0} mm + {xe}", "0 mm"], [f"{X0} mm + {xe}", f"-({ay})"], [f"{X0} mm + {bx}", f"-({ay})"],
            [f"{X0} mm + {bx}", f"-({ye})"], [f"{X0} mm", f"-({ye})"]], "8 mm", body_name=J)
extrude("Anschlag vorn", [[f"{X0} mm + jx + 45 mm", "-1 mm"], [f"{X0} mm + {xe}", "-1 mm"], [f"{X0} mm + {xe}", "6 mm"], [f"{X0} mm + jx + 45 mm", "6 mm"]],
        "20 mm", operation="join", targets=[J])
extrude("Anschlag seitlich", [[f"{X0 - 6} mm", f"-(jy + 45 mm)"], [f"{X0 + 1} mm", f"-(jy + 45 mm)"], [f"{X0 + 1} mm", f"-({ye})"], [f"{X0 - 6} mm", f"-({ye})"]],
        "20 mm", operation="join", targets=[J])
for k, (x, y) in enumerate((("jx + 140 mm", "jy + 20 mm"), ("jx + 20 mm", "jy + 140 mm"))):
    add("solid.cylinder", diameter="db", height="10 mm", base=[f"{X0} mm + {x}", f"-({y})", -1], axis="Z", operation="cut", targets=[J], name=feat(f"Bohrung Schablone {k + 1}"))

# ---------------------------------------------------------------- plate bracket (plates screwed from below; Jan, 2026-12-27), lying on
# its side for printing: x = u from the beam's inner face inwards, y = -d (d down from the beam's top), z across (its width along
# the beam). Upright leg 9 (M6x20 into the inner slot's nut, 9 under the head, as the hinge), tongue nb x 2.5 in the slot at
# d 20, flat leg 5 under the plate with a wood screw at u 24; its top pg below the beam's top. The table's master and generator
# draw it without tongue and holes (../../web/src/table.js plateBracketProfile)
folder("Plattenwinkel")
W, X0, Y0, BW = "Plattenwinkel", 420, 0, 24
LEG, FLAT, REACH, DOWN, K, SCREW = 9, 5, 32, 30, 5, 24
pw = [(0, "pg"), (REACH, "pg"), (REACH, f"pg + {FLAT} mm"), (LEG + K, f"pg + {FLAT} mm"), (LEG, f"pg + {FLAT + K} mm"), (LEG, DOWN), (0, DOWN),
      (0, "20 mm + nb/2"), (-2.5, "20 mm + nb/2"), (-2.5, "20 mm - nb/2"), (0, "20 mm - nb/2")]
ex = lambda d: d if isinstance(d, str) else f"{d} mm"                     # noqa: E731
extrude(W, [[f"{X0 + u} mm", f"{Y0} mm - ({ex(d)})"] for u, d in pw], f"{BW} mm", body_name=W)
num = lambda d: d if not isinstance(d, str) else eval(d.replace("pg", "0.2").replace("nb", "7.8").replace(" mm", ""))   # noqa: E731
pts = [(X0 + u, Y0 - num(d)) for u, d in pw]
mids = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for k, (a, b) in enumerate(zip(pts, pts[1:] + pts[:1])) if k not in (7, 8, 9)]   # not the tongue
chamfer("Fase Plattenwinkel", W, "fa", *[(x, y, z) for z in (0, BW) for x, y in mids])
cut("M6 Plattenwinkel", drop(f"{Y0} mm - 20 mm", f"{BW / 2} mm", "6.4 mm", down=False), "YZ", "0 mm", W)
cut("Holzschraube Plattenwinkel", drop(f"{X0 + SCREW} mm", f"{BW / 2} mm", "4.5 mm"), "XZ", "0 mm", W)

for c, bodies in ((ORANGE, [P, D, M, G, N, J, W]), (DARK, [T])):
    add("appearance.assign", bodies=bodies, color=c)
for n, fs in folders.items():
    add("timeline.group", name=n, features=fs)
add("body.print_face", body=D, point=[60, 12, ZD])

if __name__ == "__main__":
    json.dump({"commands": cmds}, open(os.path.join(HERE, "all.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(len(cmds), "commands")
