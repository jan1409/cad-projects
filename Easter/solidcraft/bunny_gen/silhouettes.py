"""Silhouette sheet of the parametric Easter bunny (phase H0): proportions, print poses and overhangs per style.

Front view, side view and half section with the outline coloured by its lean in the print pose, a size line-up, the
ears in their print pose (flat, with the tongue; the folded ear's tip rising) and Jan's reference photo. The photos are
third-party product photos: the sheet goes to Easter/export/ (git-ignored) and is never published.
Run: .venv/Scripts/python.exe silhouettes.py [style=egg|round|both] [out=dir]
"""
import math
import os
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import Polygon as MPoly, Circle  # noqa: E402
from shapely.geometry import Polygon  # noqa: E402

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geom  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
PHOTOS = {"egg": ["Osterhase_Beispiel2.png"], "round": ["Osterhase_Beispiel3.png", "Osterhase_Beispiel1.jpg"]}
C_LOWER, C_LID, C_EAR, C_IN, C_FOOT = "#e9d8b8", "#d9c39b", "#e8c9b0", "#f2b8c6", "#e2cfa9"
NAMES = {"egg": "Ei-Hase", "round": "Kugelkopf-Hase"}


def lean_colour(a):
    return "#2e9e44" if a <= 40.0 else ("#e69500" if a <= 45.05 else "#d62728")


def folded(g, side):
    f = g["fold"]
    return f == "both" or (f == "left" and side < 0) or (f == "right" and side > 0)


def dish_poly(g, side):
    """The dish's top outline in (a, v) as geom.ear_shape gives it (a folded ear's corners drawn as the clip rimf short
    of the fold line), or None (no dish)."""
    kind = g["dish_kind"][side]
    if not kind:
        return None
    d, rim, n = g["dish"], g["dish_rim"], 60
    vs = [d["vb"] + (d["vt"] - d["vb"]) * i / n for i in range(n + 1)]
    pts = [geom.ear_off(g, 1, v, rim) for v in vs] + [geom.bezier(d["top"], i / n) for i in range(1, n)]
    pts += [geom.ear_off(g, -1, v, rim) for v in reversed(vs)] + [geom.bezier(d["bottom"], i / n) for i in range(1, n)]
    poly = Polygon(pts).buffer(0)
    if kind == "corner":
        y = -d["rimf"]
        poly = poly.intersection(Polygon([geom.from_fold(g, x, yy) for x, yy in ((-400, y), (400, y), (400, -400),
                                                                                 (-400, -400))]))
    return poly


def ear_polys(g, side, w):
    """The ear's face at w (ear-local) in body coordinates: [(part, [(x, y, z)...])], part 'base' / 'tip'; the
    inner-ear recess outlines likewise ('in')."""
    out2d = Polygon(geom.ear_outline(g))
    rec = dish_poly(g, side)
    fr = geom.ear_frame(g, side)
    res = []
    if folded(g, side):
        bt = math.radians(g["fold_tilt"])
        d = (math.cos(bt), math.sin(bt))
        big = 400
        p0 = (-d[0] * big, g["fold_v"] - d[1] * big)
        p1 = (d[0] * big, g["fold_v"] + d[1] * big)
        nperp = (-math.sin(bt), math.cos(bt))
        beyond = Polygon([p0, p1, (p1[0] + nperp[0] * big, p1[1] + nperp[1] * big),
                          (p0[0] + nperp[0] * big, p0[1] + nperp[1] * big)])
        parts = [("base", out2d.difference(beyond)), ("tip", out2d.intersection(beyond))]
    else:
        parts = [("base", out2d)]
    if rec is not None:
        parts.append(("in", rec))
    for name, poly in parts:
        geoms = getattr(poly, "geoms", [poly])
        for pg in geoms:
            if pg.is_empty or pg.geom_type != "Polygon":
                continue
            pts = []
            for a, v in pg.exterior.coords:
                aa, vv, ww = geom.fold_map(g, a, v, w) if name == "tip" else (a, v, w)
                pts.append(geom.to_body(fr, aa, vv, ww))
            res.append((name, pts))
    return res


def body_outline(g):
    out, seam = geom.outline(g)
    return out, seam


def draw_body(ax, g, view, x0=0.0, alpha=1.0, seam_line=True):
    out, seam = body_outline(g)
    low = [(r, z) for r, z in out[:seam + 1]]
    lid = [(r, z) for r, z in out[seam:]]
    for pts, col in ((low, C_LOWER), (lid, C_LID)):
        poly = [(x0 + r, z) for r, z in pts] + [(x0 - r, z) for r, z in reversed(pts)]
        ax.add_patch(MPoly(poly, closed=True, fc=col, ec="#7a6a50", lw=0.8, alpha=alpha, zorder=3))
    if seam_line:
        ax.plot([x0 - g["b"], x0 + g["b"]], [g["zs"], g["zs"]], color="#7a6a50", lw=0.6, ls="--", zorder=4)


def half_ellipse(cx, ax_, az, n=40):
    return [(cx + ax_ * math.cos(math.pi * i / n), az * math.sin(math.pi * i / n)) for i in range(n + 1)]


def draw_front(ax, g, x0=0.0, face=True, labels=False):
    # ears behind the head first (their root sinks into it), the body, then folded tips that come forward
    later = []
    for side in (1, -1):
        for name, pts in ear_polys(g, side, g["ear_t"] / 2):
            xz = [(x0 + x, z) for x, y, z in pts]
            if name == "tip":
                later.append((xz, sum(p[1] for p in pts) / len(pts)))
                continue
            ax.add_patch(MPoly(xz, closed=True, fc=C_IN if name == "in" else C_EAR, ec="#8a6a55", lw=0.7, zorder=2))
    draw_body(ax, g, "front", x0)
    for xz, ymean in later:
        ax.add_patch(MPoly(xz, closed=True, fc="#dcb79d", ec="#8a6a55", lw=0.7, zorder=6 if ymean < 0 else 2))
    if g["feet"]:
        f = g["foot"]
        for sx in (1, -1):
            ax.add_patch(MPoly(half_ellipse(x0 + sx * f["x"], f["ax"], f["az"]), fc=C_FOOT, ec="#7a6a50", lw=0.8,
                               zorder=5))
    if face:  # optional face (stamp motifs): eyes and nose, shown light
        if g["style"] == "egg":
            ze = g["zE"] + 0.42 * g["a3"]
        else:
            ze = g["zE"] + 0.12 * g["a3"]
        re = geom.r_out(g, ze)
        for sx in (1, -1):
            ax.add_patch(Circle((x0 + sx * 0.33 * re, ze), 0.07 * re, fc="#5a4a3a", alpha=0.35, zorder=7))
        ax.add_patch(MPoly([(x0 - 0.08 * re, ze - 0.2 * re), (x0 + 0.08 * re, ze - 0.2 * re), (x0, ze - 0.3 * re)],
                           fc="#c0707a", alpha=0.45, zorder=7))
    ax.plot([x0 - 2.2 * g["b"], x0 + 2.2 * g["b"]], [0, 0], color="#555", lw=1, zorder=8)


def draw_side(ax, g):
    # front (-Y) to the left: horizontal axis = y
    for side in (1, -1):
        for name, pts in ear_polys(g, side, g["ear_t"] / 2) + ear_polys(g, side, -g["ear_t"] / 2):
            yz = [(y, z) for x, y, z in pts]
            ax.add_patch(MPoly(yz, closed=True, fc=C_EAR, ec="#8a6a55", lw=0.5, zorder=2, alpha=0.9))
    draw_body(ax, g, "side")
    if g["tail"] and g.get("tail_part"):
        _, yc, zc = g["tail_c"]
        rt = g["tail_rr"]
        apex = (yc, zc - math.sqrt(2) * rt)
        t1 = (yc + rt / math.sqrt(2), zc - rt / math.sqrt(2))
        t2 = (yc - rt / math.sqrt(2), zc - rt / math.sqrt(2))
        ax.add_patch(MPoly([t1, apex, t2], fc="#efe3cc", ec="#7a6a50", lw=0.6, zorder=4))
        ax.add_patch(Circle((yc, zc), rt, fc="#efe3cc", ec="#7a6a50", lw=0.8, zorder=4))
    if g["feet"]:
        f = g["foot"]
        ax.add_patch(MPoly(half_ellipse(-f["y"], f["ay"], f["az"]), fc=C_FOOT, ec="#7a6a50", lw=0.8, zorder=5))
    ax.plot([-2.2 * g["b"], 2.2 * g["b"]], [0, 0], color="#555", lw=1, zorder=8)
    ax.annotate("vorn", (-1.9 * g["b"], 4), fontsize=7, color="#555")


def draw_section(ax, g):
    S = geom.sections(g)
    for key, col in (("lower", C_LOWER), ("lid", C_LID)):
        geoms = getattr(S[key], "geoms", [S[key]])
        for pg in geoms:
            ax.add_patch(MPoly(list(pg.exterior.coords), fc=col, ec="#9a8a70", lw=0.4, zorder=2))
            for hole in pg.interiors:
                ax.add_patch(MPoly(list(hole.coords), fc="white", ec="#9a8a70", lw=0.4, zorder=2))
    for key, beds in (("lower", (0.0,)), ("lid", (g["zs"],))):
        for a, (p0, p1) in geom.face_leans(S[key], beds):
            ax.plot([p0[0], p1[0]], [p0[1], p1[1]], color=lean_colour(a), lw=2.0, solid_capstyle="butt", zorder=4)
    out, seam = geom.outline(g)
    # bosses and pockets (not axisymmetric: drawn at their radius, dashed)
    bo = g["boss"][1]
    block = Polygon(geom.boss_outline(bo)).intersection(S["lid_inner"])   # the part that fills the cavity
    for pg in getattr(block, "geoms", [block]):
        if pg.geom_type == "Polygon" and not pg.is_empty:
            ax.add_patch(MPoly(list(pg.exterior.coords), fill=False, ec="#6b4f9e", lw=0.9, ls="--", zorder=5))
    xl = g["b"] * 1.12
    ax.plot([0, xl], [g["zs"], g["zs"]], color="#555", lw=0.6, ls=":", zorder=5)
    ax.annotate("Naht = Bajonett\n(Zapfen 0°/110°/235°)", (xl + 2, g["zs"] - 3), fontsize=7)
    ax.annotate("Ohr-Konsole mit Tasche\n(45° aus der Wand)", (bo["rho_a"] + 3, bo["z_a"] - 4), fontsize=7,
                color="#6b4f9e")
    ax.annotate("Unterteil:\ndruckt stehend", (xl + 2, g["zs"] * 0.4), fontsize=7)
    ax.annotate("Deckel:\ndruckt auf dem Rand,\nKopf oben", (xl + 2, g["zs"] + (g["H"] - g["zs"]) * 0.2), fontsize=7)


def ear_print(ax, g):
    """The ear as it prints: flat, back on the bed (top view, a horizontal, v vertical), the tongue pointing down in
    the lid's frame; on the right a side view of the folded ear across its fold line."""
    out2d = Polygon(geom.ear_outline(g))
    ax.add_patch(MPoly(list(out2d.exterior.coords), fc=C_EAR, ec="#8a6a55", lw=0.8, zorder=2))
    rec = dish_poly(g, 1)
    for pg in getattr(rec, "geoms", [rec]) if rec is not None else []:
        ax.add_patch(MPoly(list(pg.exterior.coords), fc=C_IN, ec="#8a6a55", lw=0.6, zorder=3))
    # head surface across the root (side +1) and the tongue
    fr, (da, dv), (ca, cv) = g["pocket"][1]
    xs = [g["ear_wb"] / 2 * (i / 20 * 2 - 1) for i in range(21)]
    surf = [(a, -geom.entry_depth(g, fr, a, 0.0, 0.0, 0.0, -1.0)) for a in xs]
    ax.plot(*zip(*surf), color="#7a6a50", ls="--", lw=0.8, zorder=4)
    sh, s2, u0 = g["tongue_shift"], g["sw"] / 2, g["u0"]
    right, left = geom.tongue_outline(g)                    # the tongue as built, with its slanted top
    arc = [(s2 * math.cos(math.pi * i / 12), u0 - s2 * math.sin(math.pi * i / 12)) for i in range(1, 12)]
    tongue = [((-sh + c) * ca + u * da, (-sh + c) * cv + u * dv) for c, u in right + arc + left]
    ax.add_patch(MPoly(tongue, fc="#d9b89c", ec="#8a6a55", lw=0.7, zorder=3))
    if folded(g, -1) or folded(g, 1):
        bt = math.radians(g["fold_tilt"])
        L = g["ear_W"]
        ax.plot([-L * math.cos(bt), L * math.cos(bt)], [g["fold_v"] - L * math.sin(bt), g["fold_v"] + L * math.sin(bt)],
                color="#b04060", lw=0.8, ls="-.", zorder=5)
        ax.annotate(f"Knick {g['fold_ang']:.0f}°", (g["ear_W"] * 0.55, g["fold_v"] + 2), fontsize=7, color="#b04060")
    ax.annotate("Zunge (Widerhaken wie Steckstern)", (g["ear_W"] * 0.1, -g["uend"] - 4), fontsize=7)
    ax.annotate("Kopffläche", (g["ear_wb"] / 2 + 1, surf[-1][1]), fontsize=6, color="#7a6a50")
    ax.set_title("Ohr in Drucklage (flach, Rückseite auf dem Bett)", fontsize=9)


def fold_side(ax, g):
    """Side view across the fold line: base on the bed, bend, tip rising at fold_ang; 45 deg overhang limit."""
    te, Rb, ph = g["ear_t"], g["fold_r"], math.radians(g["fold_ang"])
    Lb, Lt = 22.0, 0.45 * g["ear_L"]
    ax.add_patch(MPoly([(-Lb, 0), (0, 0), (0, te), (-Lb, te)], fc=C_EAR, ec="#8a6a55", lw=0.8))
    cx, cz, Ro = 0.0, te + Rb, Rb + te
    q = math.pi / 4
    foot = [(0.0, 0.0), (math.sqrt(2) * Ro - cz, 0.0)]          # 45 deg line from the bed, tangent to the arc at 45 deg
    arc_o = [(cx + Ro * math.sin(a), cz - Ro * math.cos(a)) for a in [q + (ph - q) * i / 30 for i in range(31)]]
    arc_i = [(cx + Rb * math.sin(a), cz - Rb * math.cos(a)) for a in [ph * i / 30 for i in range(31)]]
    ax.add_patch(MPoly(foot + arc_o + list(reversed(arc_i)), fc=C_EAR, ec="#8a6a55", lw=0.8))
    ax.annotate("45°-Fuß unter dem Bogen (keine Rundung am Bett)", (-Lb, -4.5), fontsize=7, color="#555")
    dirx, dirz = math.cos(ph), math.sin(ph)
    o0, i0 = arc_o[-1], arc_i[-1]
    ax.add_patch(MPoly([o0, (o0[0] + Lt * dirx, o0[1] + Lt * dirz), (i0[0] + Lt * dirx, i0[1] + Lt * dirz), i0],
                       fc="#dcb79d", ec="#8a6a55", lw=0.8))
    ax.plot([-Lb - 3, 12], [0, 0], color="#555", lw=1)
    ax.plot([0, -Lt * 0.8], [te, te + Lt * 0.8], color="#d62728", lw=0.7, ls=":")
    ax.annotate("45°-Grenze", (-Lt * 0.75, te + Lt * 0.62), fontsize=7, color="#d62728")
    ax.annotate(f"Spitze steigt um {g['fold_ang']:.0f}° (60–120° druckbar)", (-Lb, -9), fontsize=7)
    ax.set_title("Knickohr im Druck (Schnitt quer zur Knicklinie)", fontsize=9)
    ax.set_aspect("equal")
    ax.set_xlim(-Lb - 4, 14)
    ax.set_ylim(-11, te + Lt + 4)
    ax.axis("off")


def sheet(style, out_dir):
    g = geom.derive({"style": style})
    res, probs = geom.checks(g)
    fig = plt.figure(figsize=(17, 11.5), dpi=110)
    gs = fig.add_gridspec(2, 4, height_ratios=[1.25, 1], hspace=0.18, wspace=0.12)
    top = g["H"] + g["ear_L"] * 0.95
    a1 = fig.add_subplot(gs[0, 0])
    draw_front(a1, g)
    a1.set_title(f"Vorderansicht, H {g['H']:.0f} mm ohne Ohren (Gesicht optional)", fontsize=9)
    a2 = fig.add_subplot(gs[0, 1])
    draw_side(a2, g)
    a2.set_title("Seitenansicht (vorn links)", fontsize=9)
    a3 = fig.add_subplot(gs[0, 2])
    draw_section(a3, g)
    a3.set_title("Halbschnitt, Neigung in Drucklage: grün ≤ 40°, orange ≤ 45°, rot > 45°", fontsize=9)
    for a in (a1, a2):
        a.set_xlim(-1.45 * g["b"] - 25, 1.45 * g["b"] + 25)
        a.set_ylim(-5, top)
    a3.set_xlim(-2, g["b"] * 1.12 + 42)
    a3.set_ylim(-5, g["H"] + 5)
    for a in (a1, a2, a3):
        a.set_aspect("equal")
        a.axis("off")
    # photo(s)
    a4 = fig.add_subplot(gs[0, 3])
    names = PHOTOS[style]
    try:
        import PIL.Image
        ims = [PIL.Image.open(os.path.join(ROOT, "_input", "easter", n)).convert("RGB") for n in names]
        w = sum(im.width * 600 // im.height for im in ims)
        canvas = PIL.Image.new("RGB", (w, 600), "white")
        x = 0
        for im in ims:
            im = im.resize((im.width * 600 // im.height, 600))
            canvas.paste(im, (x, 0))
            x += im.width
        a4.imshow(canvas)
    except Exception as e:  # noqa: BLE001
        a4.text(0.1, 0.5, f"Foto fehlt: {e}", fontsize=7)
    a4.set_title("Vorlage (fremdes Foto, nur zum Vergleich)", fontsize=9)
    a4.axis("off")
    # size line-up
    a5 = fig.add_subplot(gs[1, 0:2])
    x0 = 0.0
    for H in (100, 150, 220):
        gh = geom.derive({"style": style, "H": H})
        x0 += 1.6 * gh["b"] + 20
        draw_front(a5, gh, x0=x0, face=False)
        tall = max(z for name in ("base", "tip") for side in (1, -1) for n, pts in ear_polys(gh, side, 0) if n == name
                   for x, y, z in pts)
        a5.annotate(f"H {H}\nmit Ohren {tall:.0f} mm\nÖffnung Ø {2 * gh['ri']:.0f}", (x0 - gh["b"], -30), fontsize=7,
                    zorder=10)
        x0 += 1.6 * gh["b"]
    a5.set_xlim(0, x0 + 10)
    a5.set_ylim(-36, 330)
    a5.set_aspect("equal")
    a5.axis("off")
    a5.set_title("Größen H 100 / 150 / 220 im gleichen Maßstab", fontsize=9)
    a6 = fig.add_subplot(gs[1, 2])
    ear_print(a6, g)
    a6.set_aspect("equal")
    a6.set_xlim(-g["ear_W"] * 0.75, g["ear_W"] * 1.4)
    a6.set_ylim(-g["uend"] - 7, g["ear_L"] + 3)
    a6.axis("off")
    a7 = fig.add_subplot(gs[1, 3])
    gf = geom.derive({"style": style, "fold": "left"}) if g["fold"] == "none" else g
    fold_side(a7, gf)
    txt = (f"{NAMES[style]}: Bauch Ø {2 * g['b']:.0f}, Teilung {g['zs']:.0f} mm, Fuß Ø {2 * g['rf']:.0f}, "
           f"Öffnung Ø {2 * g['ri']:.0f}, Deckelrand {g['rim']:.2f}, Wand {g['t']:.1f}\n"
           f"Ohren {g['ear_L']:.0f} × {g['ear_W']:.0f} × {g['ear_t']:.0f} mm, Wurzel {g['ear_at']:.0f}° vom Pol, "
           f"Zunge {g['uend']:.1f} mm, Taschenwand {g['pocket_side_wall']:.2f} mm; "
           f"Bajonett kodiert (Zapfen 0°/110°/235°); Schwanz r {g['tail_rr']:.0f} am "
           f"{dict(lower='Unterteil', lid='Deckel').get(g['tail_part'], '–')}\n"
           f"Prüfung (steilste Fläche im Druck): Unterteil {res['lower section (all faces)']:.1f}°, Deckel "
           f"{res['lid section (all faces)']:.1f}°, Kopfunterseite außen {res['lid outside (print on rim)']:.1f}°  —  "
           f"Probleme: {', '.join(probs) or 'keine'}; Mindestöffnung Ø {g['min_open']:.0f} "
           f"({'Klemme: ' + g['clamped'] if g['clamped'] else 'ohne Klemme'})"
           + (f", Schulter höchstens {g['max_shoulder']:.0f}°" if style == "round" else ""))
    fig.suptitle(f"Parametrischer Osterhase — {NAMES[style]} (Phase H0: Proportionen zur Freigabe)", fontsize=13,
                 y=0.985)
    fig.text(0.01, 0.005, txt, fontsize=8, family="monospace", va="bottom")
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, f"bunny_silhouette_{style}.png")
    fig.savefig(path, bbox_inches="tight")
    plt.close(fig)
    print(path)
    return path


RANGE = [
    ("egg", [({"k": 0.40}, "Breite 40 %"), ({}, "Standard"), ({"k": 0.65}, "Breite 65 %"), ({"s": 0.35}, "Teilung 35 %"),
             ({"s": 0.45}, "Teilung 45 %"), ({"ear_len": 0.30}, "Ohren 30 %"),
             ({"ear_len": 0.60, "ear_w": 0.30}, "Ohren 60 %, schmal"), ({"fold": "both"}, "Knick beidseits")]),
    ("round", [({"kb": 0.45}, "Bauch 45 %"), ({}, "Standard"), ({"kb": 0.65}, "Bauch 65 %"), ({"kn": 0.35}, "Hals 35 %"),
               ({"kn": 0.60}, "Hals 60 %"), ({"kh": 0.60}, "Kopf 60 %"), ({"kh": 0.85}, "Kopf 85 %"),
               ({"eh": 1.15, "aon": 30}, "Kopf hoch, Kinn 30°"), ({"kh": 0.85, "kn": 0.35, "sr": 0.38, "kb": 0.65},
                                                                  "Extrem: Halsklemme,\nSchulter ≤ 60°")]),
]


def range_sheet(out_dir):
    fig, axes = plt.subplots(2, 1, figsize=(17, 10), dpi=110)
    for ax, (style, items) in zip(axes, RANGE):
        x0 = 0.0
        for p, label in items:
            g = geom.derive({"style": style, **p})
            x0 += 1.45 * g["b"] + 8
            draw_front(ax, g, x0=x0, face=False)
            note = label
            if g["clamped"]:
                note += f"\n{g['clamped']} {g[g['clamped'] + '_wanted']:.2f} → {g[g['clamped']]:.2f}"
            if g["ear_at"] < g["ear_at_wanted"] - 0.5:
                note += f"\nOhr {g['ear_at_wanted']:.0f}° → {g['ear_at']:.0f}°"
            note += f"\nÖffnung Ø {2 * g['ri']:.0f}"
            if g["style"] == "round":
                note += f"\nSchulter {g['shoulder_lean']:.0f}°"
            ax.annotate(note, (x0 - g["b"], -12), fontsize=7, va="top")
            x0 += 1.45 * g["b"]
        ax.set_xlim(0, x0 + 5)
        ax.set_ylim(-42, 230)
        ax.set_aspect("equal")
        ax.axis("off")
        ax.set_title(f"{NAMES[style]}, H 150: Formbereich (je ein Parameter am Rand)", fontsize=10)
    fig.suptitle("Parametrischer Osterhase — Formbereiche (Phase H0)", fontsize=13)
    path = os.path.join(out_dir, "bunny_silhouette_range.png")
    fig.savefig(path, bbox_inches="tight")
    plt.close(fig)
    print(path)


if __name__ == "__main__":
    args = dict((a.split("=") + [""])[:2] for a in sys.argv[1:])
    out = args.get("out", os.path.join(ROOT, "Easter", "export", "bunny_h0"))
    styles = ["egg", "round"] if args.get("style", "both") == "both" else [args["style"]]
    for st in styles:
        sheet(st, out)
    if args.get("style", "both") == "both":
        range_sheet(out)
