// What to buy and to cut for a printer table, read from its part list (table.js): the shopping list, the profile cuts
// with a sawing plan, boards and panes, the frames' heights, threads and holes, the building steps; CSV and DXF.
// Texts are keys of strings.js; `t` is the page's translator (vendor/i18n.js).
import { drillJigs } from "./jigs.js";
import { source, sourceName } from "./sources.js";
import { AXES } from "./table.js";

const KERF = 3; // saw blade, mm
const r1 = (v) => Math.round(v * 10) / 10;
export const mm = (t, v) => t.num(r1(v));
export const sheetSize = (t, r) => `${mm(t, r.a)} × ${mm(t, r.b)} × ${mm(t, r.t)}`;

// ---------- cuts ----------
// {profiles: [{kind, len, n}], total, bars: [[lengths]], sheets: [{id, a, b, t, n, part}]}
export function cutLists(env, parts) {
  const profiles = [], sheets = [];
  const count = (list, same, make) => {
    const row = list.find(same);
    if (row) row.n++;
    else list.push({ ...make, n: 1 });
  };
  for (const part of parts) {
    if (["post", "beamX", "beamY"].includes(part.kind)) count(profiles, (r) => r.kind === part.kind && r.len === part.len, { kind: part.kind, len: part.len });
    const c = part.cut;
    if (c) count(sheets, (r) => r.id === c.id && Math.abs(r.a - c.a) + Math.abs(r.b - c.b) + Math.abs(r.t - c.t) < 1e-6, { ...c, part });
  }
  // longest first into the first bar with room
  const lens = profiles.flatMap((r) => Array(r.n).fill(r.len)).sort((a, b) => b - a), bars = [];
  for (const l of lens) {
    const bar = bars.find((q) => q.reduce((s, x) => s + x + KERF, 0) + l <= env.bar);
    if (bar) bar.push(l);
    else bars.push([l]);
  }
  return { profiles, total: lens.reduce((a, b) => a + b, 0), bars, sheets };
}
export const barRest = (env, bar) => env.bar - bar.reduce((s, x) => s + x, 0) - KERF * (bar.length - 1);

// how many sheets of 2440 × 1220 mm the pieces [a, b] take, sawn in rows from edge to edge (every way to turn them is tried)
export function sheetsFor(pieces, sheet = [2440, 1220], saw = 4) {
  let best = Infinity;
  for (let k = 0; k < 2 ** pieces.length; k++) for (const [W, H] of [sheet, [...sheet].reverse()]) {
    const list = pieces.map(([a, b], i) => ((k >> i) & 1 ? [b, a] : [a, b])).sort((p, q) => q[1] - p[1]), rows = [], used = []; // rows: their widths; used: each sheet's height
    if (list.some(([w, h]) => w > W || h > H)) continue;
    for (const [w, h] of list) {
      const r = rows.findIndex((x) => x + saw + w <= W), s = used.findIndex((x) => x + saw + h <= H);
      if (r >= 0) { rows[r] += saw + w; continue; }
      rows.push(w);
      if (s >= 0) used[s] += saw + h;
      else used.push(h);
    }
    best = Math.min(best, used.length);
  }
  return best;
}

// ---------- shopping list ----------
// [{id, rows: [{id, key, vars, n, unit, art, src}]}]; a row's id also keeps the price the user typed in. Counts come from the
// parts alone, so a building step can ask for its own parts. art: item's number, src: a dealer (sources.js)
export function shoppingList(env, parts) {
  const of = (kind) => parts.filter((p) => p.kind === kind), n = (kind) => of(kind).length;
  const cuts = cutLists(env, parts), groups = [];
  const group = (id, list) => {
    const rows = list.filter((r) => r && r.n > 0);
    if (rows.length) groups.push({ id, rows });
  };
  const row = (id, key, count, vars = {}, art = null, unit = "pc") => ({ id, key, n: count, vars, art, unit, src: source(id, env) });
  const beams = n("beamX") + n("beamY");
  group("profile", [
    row("profile", "table.itProfile", Math.ceil(cuts.total / 100) / 10, { cuts: n("post") + beams, bars: cuts.bars.length, l: env.bar / 1000 }, "0.0.026.33", "m"),
    env.bracket ? row("bracket", "table.itBracket", n("bracket"), {}, "0.0.411.15") : row("jointScrew", "table.itJointScrew", 2 * beams),
    !env.top && !env.top_plate && row("cap", "table.itCap", n("post"), {}, "0.0.026.01"),
  ]);
  const castors = of("castor").filter((p) => p.wheel).length, sheetsOf = (id) => parts.filter((p) => p.cut?.id === id).length;
  group("base", env.base === "castors"
    ? [row("castor", "table.itCastor", castors, { h: env.hb }, env.hb >= 95 && env.hb <= 100 ? "0.0.420.16" : null), row("castorScrew", "table.itCastorScrew", castors)]
    : [row("foot", "table.itFoot", n("foot"), {}, "0.0.364.68")]);
  const KEYS = {
    plate: "table.itPlate", plateNotched: "table.itPlateNotched", paneSide: "table.itPaneSide", paneBack: "table.itPaneBack", paneRoof: "table.itPaneRoof",
    door: "table.itDoor", drawerFront: "table.itDrawerFront", drawerBottom: "table.itDrawerBottom", drawerSide: "table.itDrawerSide", drawerEnd: "table.itDrawerEnd",
    cheek: "table.itCheek", strip: "table.itStrip",
  };
  const sheets = (ids) => cuts.sheets.filter((s) => ids.includes(s.id))
    .map((s) => row(`${s.id} ${r1(s.a)} ${r1(s.b)} ${s.t}`, KEYS[s.id], s.n, { a: r1(s.a), b: r1(s.b), t: s.t }));
  const walls = of("wall").map((p) => p.cut), [wallSide, wallBack] = ["wallSide", "wallBack"].map((id) => walls.find((c) => c.id === id));
  group("plates", [...sheets(["plate", "plateNotched"]),
    wallSide && row(`wallboard ${env.tw}`, env.tw === 3 ? "table.itWallMdf" : "table.itWallPly", sheetsFor(walls.map((c) => [c.a, c.b])),
      { t: env.tw, a: r1(wallSide.a), b: r1(wallBack.a), h: r1(wallSide.b) })]);
  const doors = cuts.sheets.filter((s) => s.id === "door");
  group("acrylic", [...sheets(["paneSide", "paneBack", "paneRoof", "door"]),
    row("tape", "table.itTape", Math.ceil(doors.reduce((a, d) => a + d.n * 2 * (d.a + d.b), 0) / 500) / 2, { d: env.S.gd }, null, "m"),
    row("magnet10", "table.itMagnet", n("magnet")), row("washer18", "table.itCatch", n("magnet"))]);
  const slides = new Map();
  for (const s of of("slide")) slides.set(s.len, (slides.get(s.len) ?? 0) + 0.5);
  const rods = of("rod");
  group("pulls", [...[...slides].map(([l, k]) => row(`slides ${l}`, "table.itSlides", k, { l })),
    ...sheets(["drawerFront", "drawerSide", "drawerEnd", "drawerBottom", "cheek", "strip"]),
    rods.length && row(`rod ${r1(rods[0].len)}`, "table.itRod", rods.length, { l: r1(rods[0].len) })]);
  const handles = of("handle"), doorHandles = handles.filter((p) => p.door).length, drawerHandles = handles.length - doorHandles, hinges = n("hinge") / 2;
  const magnets = n("magnet"), through = of("magnet").filter((p) => p.through).length, thick = parts.filter((p) => p.cut?.id === "drawerBottom" && p.cut.t > 6).length;
  const plateBolts = 8 * n("plate"), bolts = (kind) => of(kind).reduce((a, p) => a + p.prisms[0].holes.length, 0), slideBolts = 3 * n("slide");
  group("screws", [
    row(`m6cs ${env.tp}`, "table.itPlateScrew", plateBolts, { l: plateScrew(env.tp) }),
    row("m6x16", "table.itPaneScrew", bolts("pane") + (wallScrew(env.tw) === 16 ? bolts("wall") : 0)),
    row("m6x20w", "table.itWallScrew", wallScrew(env.tw) === 20 ? bolts("wall") : 0),
    row("m6x20", "table.itRodScrew", 2 * rods.length),
    row("m6x20p", "table.itPrintM6", hinges + magnets - through),
    row(`m6mag ${magnetScrew(env.tp)}`, "table.itMagnetScrew", through, { l: magnetScrew(env.tp) }),
    row("m6nut", "table.itNutM6", plateBolts + bolts("pane") + bolts("wall") + hinges + magnets, {}, "0.0.026.23"),
    row("m5x10", "table.itSlideScrew", slideBolts),
    row("m5nut", "table.itNutM5", slideBolts),
    row("m5x70", "table.itPin", hinges),
    row("m5x40", "table.itDrawerHandleScrew", 2 * drawerHandles),
    row("m5x20", "table.itHingeScrew", 2 * hinges),
    row("m5x16", "table.itDoorHandleScrew", 2 * doorHandles),
    row("m5lock", "table.itLock", 3 * hinges),
    row("m5w", "table.itWasherM5", 4 * hinges + 2 * doorHandles),
    row("w35x12", "table.itWood12", slideBolts),
    row("w4x40", "table.itWood40", 8 * sheetsOf("drawerFront") + 4 * sheetsOf("cheek") + 12 * thick),
    row("w4x25", "table.itWood25", 4 * sheetsOf("drawerFront")),
    row("w3x16", "table.itWood16", 12 * (sheetsOf("drawerFront") - thick)),
  ]);
  group("printed", [row("handle", "table.itHandle", handles.length), row("m5insert", "table.itInsert", 2 * handles.length), row("strip", "table.itStrip", env.jigs ? strips(parts) : 0), row("hinge", "table.itHinge", hinges, { t: env.ta }), row("magnetholder", "table.itMagnetHolder", magnets)]);
  return groups;
}
// countersunk M6 through the plate into the slot: 9 to 12 mm below it (4.5 mm lip, slot 12.25 deep)
export const plateScrew = (tp) => [20, 25, 30, 35].find((l) => l >= tp + 9 && l <= tp + 12);
// M6 with a washer through a wooden wall into the slot: at most 12 mm below it
export const wallScrew = (tw) => (tw <= 6 ? 16 : 20);
// M6 through a magnet holder (9 mm) and the plate below it: 8 to 12 mm into the slot
export const magnetScrew = (tp) => (tp <= 18 ? 35 : 40);
// slot-nut strips: one under each screw of the plates and the roof (they stay in the slot)
const strips = (parts) => parts.filter((p) => p.kind === "plate" || p.cut?.id === "paneRoof").reduce((a, p) => a + p.prisms[0].holes.length, 0);
// the STLs in print/ (../../solidcraft/fittings_gen) that a table needs; the drill templates come from jigs.js
export function printFiles(env, parts) {
  const has = (kind) => parts.some((p) => p.kind === kind);
  return [...(has("handle") ? ["handle.stl"] : []), ...(has("hinge") ? [`hinge_post_${env.ta}mm.stl`, "hinge_door.stl", "door_magnet.stl", "fit_test.stl"] : []),
    ...(env.jigs && strips(parts) ? ["slot_nut_strip.stl"] : [])];
}
export const printNotes = (t, parts) => [t("table.printedNote"), ...(parts.some((p) => p.kind === "hinge") ? [t("table.printedFit")] : [])];
export const itemUrl = (art) => `https://www.item24.com/de-de/x-${Number(art.replaceAll(".", ""))}`;

// texts of the lists, for page, CSV and build sheet
const jigUse = (t, u) => ({ plates: t("table.jigPlates"), top: t("table.jigTop"), topFrontLeft: t("table.jigTopFrontLeft"), topFrontRight: t("table.jigTopFrontRight"), topBack: t("table.jigTopBack") })[u];
export const groupName = (t, id) => ({
  profile: t("table.grProfile"), base: t("table.grBase"), plates: t("table.grPlates"), acrylic: t("table.grAcrylic"), pulls: t("table.grPulls"),
  screws: t("table.grScrews"), printed: t("table.grPrinted"),
})[id];
export const rowName = (t, r) => t(r.key, r.vars);
export const rowCount = (t, r) => (r.unit === "m" ? t("table.metres", { v: r.n }) : t.num(r.n));
export function priceSum(groups, prices) {
  const rows = groups.flatMap((g) => g.rows), priced = rows.filter((r) => prices[r.id] > 0);
  return { sum: priced.reduce((s, r) => s + prices[r.id] * r.n, 0), missing: rows.length - priced.length, any: priced.length > 0 };
}
export const profileName = (t, kind) => ({ post: t("table.cutPost"), beamX: t("table.cutBeamX"), beamY: t("table.cutBeamY") })[kind];
export const sheetName = (t, s) => ({
  plate: t("table.shPlate"), plateNotched: t("table.shPlateNotched"), paneSide: t("table.shPaneSide"), paneBack: t("table.shPaneBack"), paneRoof: t("table.shPaneRoof"),
  wallSide: t("table.shWallSide"), wallBack: t("table.shWallBack"), door: t("table.shDoor"), drawerFront: t("table.shDrawerFront"), drawerBottom: t("table.shDrawerBottom"), drawerSide: t("table.shDrawerSide"),
  drawerEnd: t("table.shDrawerEnd"), cheek: t("table.shCheek"), strip: t("table.shStrip"),
})[s.id];
const levelName = (t, l) => ({
  bottom: t("table.lvBottom"), top: t("table.lvTop"), mid: t("table.lvMid", { n: l.n }), drawer: t("table.lvDrawer", { n: l.n }), dry: t("table.lvDry", { n: l.n }), spools: t("table.lvSpools"),
  hood: t("table.lvHood"),
})[l.id];
// the frames from the floor up: heights of the beams' undersides above the posts' lower ends and above the floor
export const levelRows = (t, env) => env.levels.map((l) => ({
  name: levelName(t, l), beams: l.x ? t("table.lvBoth") : t("table.lvDepth"), post: l.z - env.hb, floor: l.z,
}));
// threads and holes
export function workList(t, env, parts = []) {
  const out = [t(env.base === "castors" ? "table.wkCastor" : "table.wkFoot")];
  if (!env.bracket) {
    const heights = (axis) => env.levels.filter((l) => l[axis]).map((l) => mm(t, l.z - env.hb + env.p / 2)).join("; ");
    out.push(t("table.wkBeams", { n: env.levels.reduce((a, l) => a + (l.x ? 4 : 0) + (l.y ? 4 : 0), 0) }), t("table.wkPosts", { x: heights("x"), y: heights("y") }));
  }
  const jigs = drillJigs(env);
  if (env.top_plate || env.bottom_plate || env.mids.length) out.push(jigs.length ? t("table.wkPlatesJig", { list: jigs.map((j) => t("table.jigFor", { file: j.name, use: j.use.map((u) => jigUse(t, u)).join(", ") })).join("; ") }) : t("table.wkPlates"));
  const wood = env.low && env.wall === "wood";
  if (wood) out.push(t("table.wkWalls"));
  if (env.top || (env.low && !wood)) out.push(t("table.wkPanes"));
  else if (env.lowDoors) out.push(t("table.wkDoors"));
  if ((env.top && env.top_door === "double") || (env.lowDoors && env.low_door === "double")) out.push(t("table.wkDoorPair"));
  const grips = [...env.drawerZ.keys()].map((k) => parts.find((p) => p.kind === "handle" && p.pull?.id === `drawer${k + 1}`).grip);
  if (env.drawers) out.push(grips.every((z) => Math.abs(z - grips[0]) < 0.05) ? t("table.wkFronts", { z: mm(t, grips[0]) }) : t("table.wkFrontsEach", { z: grips.map((z) => mm(t, z)).join("; ") }));
  const dry = [...new Set(parts.filter((p) => p.kind === "handle" && p.pull?.id.startsWith("dry")).map((p) => p.grip))];
  if (env.dry) out.push(t("table.wkDryFronts", { z: dry.length ? dry.map((z) => mm(t, z)).join("; ") : mm(t, 62) }));
  if (env.drawers || env.dry || env.top || env.lowDoors) out.push(t("table.wkHandles"));
  if (env.spools) out.push(t("table.wkRods"));
  return out;
}
// Building it: [{title, text: [sentences], add: [the parts that come on]}]; every part comes on in one of the steps
export function buildSteps(t, env, parts) {
  const steps = [], step = (title, text, take = () => false) => {
    const add = parts.filter(take);
    steps.push({ title, text, add });
  };
  step(t("table.tiSaw"), [t("table.stSaw")]);
  step(t("table.tiPosts"), [t(env.base === "castors" ? "table.stCastors" : "table.stFeet")], (p) => ["post", "castor", "foot"].includes(p.kind));
  // the frames from the floor up, each with its plate; drawers' beams together
  const box = (id) => id === "drawer" || id === "dry";
  for (let i = 0; i < env.levels.length; i++) {
    const first = i, { id } = env.levels[i];
    while (box(id) && box(env.levels[i + 1]?.id)) i++;
    const own = (p) => p.level >= first && p.level <= i, plate = parts.some((p) => p.kind === "plate" && own(p));
    const z = env.levels.slice(first, i + 1).map((l) => mm(t, l.z - env.hb)).join("; ");
    const how = id === "bottom" ? t(env.bracket ? "table.stPostsBracket" : "table.stPostsScrew") : box(id) || id === "spools" ? t("table.stSideBeams")
      : id === "hood" ? t("table.stHood") : t("table.stNext");
    const text = [how, t("table.stHeight", { z })];
    if (plate) text.push(...(env.jigs ? [t("table.stStrips")] : []), id === "top" && !env.top ? t("table.stPlateOn") : t("table.stPlateIn"));
    step(box(id) ? t("table.tiDrawerBeams") : id === "spools" ? t("table.tiSpoolBeams") : levelName(t, env.levels[first]), text, own);
  }
  const pullOf = (p) => p.of ?? (p.pull ? (p.pull.id === "spools" ? "spools" : p.pull.id.startsWith("dry") ? "dry" : "drawers") : null);
  if (env.drawers) step(t("table.tiDrawers"), [t("table.stSlides"), t("table.stBoxes"), t("table.stDrawerHandle")], (p) => pullOf(p) === "drawers");
  if (env.dry) step(t("table.tiDry"), [t("table.stSlides"), t("table.stDryBoxes"), t("table.stDrawerHandle"),
    t("table.stDryFill", { n: env.dryFit.count / env.dry, per: env.dryFit.per, rows: env.dryFit.rows, ...Object.fromEntries(["w", "d", "h"].map((k, j) => [k, env.S.dry.box[j]])) })], (p) => pullOf(p) === "dry");
  if (env.spools) step(t("table.lvSpools"), [t("table.stSlides"), t("table.stCheeks"), t("table.stSpools")], (p) => pullOf(p) === "spools");
  const has = (kind) => parts.some((p) => p.kind === kind);
  if (has("wall")) step(t("table.tiWalls"), [t("table.stWalls", { l: wallScrew(env.tw) }), ...(env.tw === 3 ? [t("table.stWallsWhite")] : [])], (p) => p.kind === "wall");
  if (has("pane")) step(t("table.tiPanes"), [t("table.stPanes")], (p) => p.kind === "pane");
  if (env.top || env.lowDoors) {
    const z = [...new Set(parts.filter((p) => p.kind === "hinge" && !p.door).map((p) => p.prisms[0].w0 - env.hb))].sort((a, b) => a - b).map((v) => mm(t, v)).join("; ");
    step(t("table.tiDoors"), [t("table.stDoors", { d: env.S.gd }), t("table.stHinges", { z }), t("table.stHang"), t("table.stDoorHandle"), t("table.stMagnets")],
      (p) => ["door", "hinge", "magnet"].includes(p.kind) || p.door);
  }
  return steps;
}
export const warningText = (t, w) => ({
  tip: () => t("table.warnTip", w.vars), slide: () => t("table.warnSlide", w.vars), slideDry: () => t("table.warnSlideDry", w.vars), bar: () => t("table.warnBar", w.vars), door: () => t("table.warnDoor"),
})[w.code]();

// ---------- files ----------
// A spreadsheet with the prices typed in so far; in German with semicolons and decimal commas, as Excel expects
export function shoppingCsv(t, groups, prices = {}) {
  const de = t.lang === "de", sep = de ? ";" : ",";
  const cell = (v) => (typeof v === "number" ? (de ? String(v).replace(".", ",") : String(v)) : /["\n;,]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
  const lines = [[t("table.thGroup"), t("table.thCount"), t("table.thUnit"), t("table.thPart"), t("table.thArticle"), t("table.thPrice"), t("table.thSum"), t("table.thShop"), t("table.thLink")]];
  for (const g of groups) for (const r of g.rows) {
    const i = lines.length + 1;
    lines.push([groupName(t, g.id), r.n, r.unit === "m" ? "m" : t("table.pieces"), rowName(t, r), r.art ?? "", prices[r.id] > 0 ? prices[r.id] : "", `=B${i}*F${i}`,
      r.src ? sourceName(t, r.src) : "", r.src?.url ?? ""]);
  }
  lines.push(["", "", "", t("table.total"), "", "", `=${de ? "SUMME" : "SUM"}(G2:G${lines.length})`, "", ""]);
  return "﻿" + lines.map((l) => l.map(cell).join(sep)).join("\r\n") + "\r\n";
}

// a flat part laid on the bench: outline and holes (cut.drill: holes that the 3-D part leaves out), lower left corner at 0, 0
export function flatPart(part) {
  const p = part.prisms[0];
  if (!part.cut.dxf) return { pts: [[0, 0], [part.cut.a, 0], [part.cut.a, part.cut.b], [0, part.cut.b]], holes: [], w: part.cut.a, h: part.cut.b };
  const swap = AXES[p.axis][0] === 2; // y prisms carry [z, x]: the width goes across
  const xy = ([u, v]) => (swap ? [v, u] : [u, v]), raw = p.poly.map(xy), x0 = Math.min(...raw.map((q) => q[0])), y0 = Math.min(...raw.map((q) => q[1]));
  const pts = raw.map(([x, y]) => [x - x0, y - y0]);
  const holes = [...(p.holes ?? []), ...(part.cut.drill ?? [])].map((h) => ({ x: xy(h.c)[0] - x0, y: xy(h.c)[1] - y0, r: h.r }));
  return { pts, holes, w: Math.max(...pts.map((q) => q[0])), h: Math.max(...pts.map((q) => q[1])) };
}
// R12 DXF of a flat part: outline on layer CUT, holes on layer HOLES, in mm
export function dxfOf(part) {
  const { pts, holes } = flatPart(part), f = (v) => String(Math.round(v * 1e4) / 1e4 || 0);
  const out = ["0", "SECTION", "2", "ENTITIES", "0", "POLYLINE", "8", "CUT", "66", "1", "70", "1", "10", "0", "20", "0", "30", "0"];
  for (const [x, y] of pts) out.push("0", "VERTEX", "8", "CUT", "10", f(x), "20", f(y), "30", "0");
  out.push("0", "SEQEND", "8", "CUT");
  for (const { x, y, r } of holes) out.push("0", "CIRCLE", "8", "HOLES", "10", f(x), "20", f(y), "30", "0", "40", f(r));
  return out.concat("0", "ENDSEC", "0", "EOF").join("\r\n") + "\r\n";
}
const DXF_NAMES = { plate: "plate", plateNotched: "plate_notched", paneSide: "pane_side", paneBack: "pane_back", paneRoof: "pane_roof", wallSide: "wall_side", wallBack: "wall_back", door: "door", cheek: "spool_cheek" };
export const dxfFiles = (cuts) => cuts.sheets.filter((s) => s.dxf).map((s) => ({
  name: `${DXF_NAMES[s.id]}_${Math.round(s.a)}x${Math.round(s.b)}x${s.t}_qty${s.n}.dxf`, data: dxfOf(s.part),
}));
export const tagOf = (env) => `${env.LA}x${env.B}x${env.H}` + (env.drawers ? `_${env.drawers}d` : "") + (env.dry ? `_${env.dry}dry` : "") + (env.spools ? `_${env.spools.n}s` : "") +
  (env.top ? "_top" : "") + (env.low ? "_low" : "");
