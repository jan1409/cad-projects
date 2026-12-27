// The printer table generator over its whole range (npm test): every preset at its default size (and with plates from below), 600 random tables and 300 random printer cabinets,
// then the lists of tables (node/list_test.mjs).
// A table either names its problem (too low, too shallow ...) or all of this holds: every number is finite, no two parts
// overlap (boxes round the parts; with the pull-outs in, half out and out), the profile list adds up, every part that is
// cut has a size, the DXFs close, both languages write their lists without gaps. --step: also the STEP file's volumes
// (replicad). Prints one row per preset and one for the random tables; "| ok |" at the end means it passed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { translator } from "../../../site/shared/i18n.js";
import S from "../src/strings.js";
import { anchorPlace, partBox, partVolume, prismBox, tableEnv, tableParts, visible } from "../src/table.js";
import { anchorScrew, bracketScrew, cutLists, dxfFiles, flatPart, shoppingCsv, shoppingList, plateScrew, printFiles } from "../src/shopping.js";
import { buildSteps, labelList, needRows, partNames } from "../src/guide.js";
import { checklistHtml, labelsHtml, manualHtml } from "../src/manual.js";
import { stepShapes } from "../src/step.js";
import { drillJigs, jigOutline, JIG } from "../src/jigs.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const spec = JSON.parse(fs.readFileSync(path.join(here, "../../spec/table_params.json"), "utf8")), P = spec.parameters;
const defaults = Object.fromEntries(Object.entries(P).map(([k, p]) => [k, p.default]));

// boxes that stand for a part: notched plates as a cross, so that the posts may pass; brackets as steps
function boxes(part) {
  const list = part.prisms.map(prismBox);
  if (part.kind === "plate" && part.cut.id === "plateNotched") {
    const [[lo, hi]] = list, n = 41, ys = part.prisms[0].poly.filter((q) => Math.abs(q[0] - hi[0]) < 1e-6).map((q) => q[1]); // the full width between the notches
    return [[[lo[0] + n, lo[1], lo[2]], [hi[0] - n, hi[1], hi[2]]], [[lo[0], Math.min(...ys), lo[2]], [hi[0], Math.max(...ys), hi[2]]]];
  }
  if (part.kind === "bracket") { // a wedge: 40 x 40, its slope as steps
    const [[lo, hi]] = list, p = part.prisms[0], k = p.axis === "y" ? 0 : 1, at = p.poly[0][p.axis === "y" ? 1 : 0], left = Math.abs(at - lo[k]) < 1e-6;
    return [0, 6, 12, 18, 24, 30, 36].map((d) => {
      const a = 40 - Math.max(0, d - 6), l = [...lo], h = [...hi];
      h[2] = hi[2] - d; l[2] = Math.max(lo[2], h[2] - 6);
      if (left) h[k] = at + a; else l[k] = at - a;
      return [l, h];
    });
  }
  return list;
}
// pairs whose boxes may overlap although the parts do not: round parts, hinges and handles on their doors
const ROUND = ["castor", "foot", "spool"]; // and the door's leaf of a hinge, in front of the pane
const loose = (a, b) => (ROUND.includes(a.kind) && (ROUND.includes(b.kind) || b.kind === "rod")) || (a.kind === "hinge" && (b.kind === "door" || b.kind === "handle"));
function overlaps(parts, out) {
  const all = parts.map((part) => ({ part, boxes: boxes(part).map(([lo, hi]) => {
    const d = part.pull ? -part.pull.travel * out : 0;
    return [[lo[0], lo[1] + d, lo[2]], [hi[0], hi[1] + d, hi[2]]];
  }) }));
  const bad = [];
  for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) {
    const a = all[i].part, b = all[j].part;
    if (loose(a, b) || loose(b, a)) continue;
    if (out && [a, b].some((q) => q.kind === "hinge" || (q.door && q.kind !== "magnet"))) continue; // the doors stand open then, beside the pull-outs
    if (all[i].boxes.some((p) => all[j].boxes.some((q) => [0, 1, 2].every((k) => Math.min(p[1][k], q[1][k]) - Math.max(p[0][k], q[0][k]) > 0.01))))
      bad.push(`${a.kind} / ${b.kind} (out ${out})`);
  }
  return bad;
}

function check(inputs) {
  const env = tableEnv(spec, inputs);
  if (!env.ok) return { env, bad: env.problems.some((p) => Object.values(p.vars).some((v) => !Number.isFinite(v))) ? ["problem without a number"] : [] };
  const parts = tableParts(env), bad = [];
  if (JSON.stringify(parts).includes("null")) bad.push("a number is missing");
  for (const p of parts) if (!(partVolume(p) > 0) || p.prisms.some((q) => !(q.len > 0))) bad.push(`${p.kind}: no volume`);
  for (const out of [0, 0.5, 1]) bad.push(...overlaps(parts, out));
  const low = Math.min(...parts.flatMap((p) => p.prisms.map((q) => prismBox(q)[0][2])));
  if (Math.abs(low) > 1e-9) bad.push(`stands at z ${low}`);
  const cuts = cutLists(env, parts), n = (kind) => parts.filter((p) => p.kind === kind).length;
  const total = 4 * env.post + env.levels.reduce((a, l) => a + (l.x ? 2 * (env.L - 80) : 0) + (l.y ? 2 * (env.B - 80) : 0), 0);
  if (Math.abs(cuts.total - total) > 1e-6) bad.push(`profiles add up to ${cuts.total}, not ${total}`);
  if (cuts.bars.some((b) => b.length > 1 && b.reduce((a, l) => a + l + 3, -3) > env.bar)) bad.push("a bar is too full");
  if (env.bracket && n("bracket") !== 2 * (n("beamX") + n("beamY"))) bad.push(`${n("bracket")} brackets`);
  // the steps together need what the list says: what they show under "for this step" adds up to it (boards and plates by their names)
  const t = translator(S, "en"), all = shoppingList(env, parts).flatMap((g) => g.rows);
  const steps = buildSteps(t, env, parts), shown = new Map();
  for (const s of steps) for (const r of needRows(env, s)) shown.set(r.id, (shown.get(r.id) ?? 0) + r.n);
  for (const r of all) {
    if (r.unit === "pc" && r.id !== "profile" && !/^(plate|plateNotched|paneSide|paneBack|paneRoof|door|drawerFront|drawerBottom|drawerSide|drawerEnd|cheek|strip|wallboard) /.test(r.id) && shown.get(r.id) !== r.n)
      bad.push(`${r.id}: ${r.n} on the list, ${shown.get(r.id) ?? 0} shown in the steps`);
    if (r.src && !r.src.diy && !(r.src.shop && /^https:\/\/\S+$/.test(r.src.url))) bad.push(`${r.id}: broken dealer`);
  }
  // the cheeks' holes meet the round bars and lie in the board
  const bars = parts.filter((p) => p.kind === "rod").map((p) => p.prisms[0].circle.c.map((v) => v.toFixed(6)).join()).sort().join(" ");
  for (const p of parts.filter((q) => q.kind === "door")) { // two holes per hinge, two for the handle, well inside the pane
    const { holes, w, h } = flatPart(p);
    if (holes.length < 6 || holes.some((q) => q.x < 14.9 || q.y < 14.9 || q.x > w - 14.9 || q.y > h - 14.9)) bad.push("a hole at the door's edge");
    if (holes.some((q, i) => holes.some((r, j) => j < i && Math.hypot(q.x - r.x, q.y - r.y) < 12))) bad.push("two holes of a door meet");
  }
  for (const name of printFiles(env, parts)) if (!fs.existsSync(path.join(here, "../print", name))) bad.push(`no ${name}`);
  for (const p of parts.filter((q) => q.kind === "wood" && q.cut?.drill)) {
    const { holes, w, h } = flatPart(p);
    if (p.cut.drill.map((d) => d.c.map((v) => v.toFixed(6)).join()).sort().join(" ") !== bars) bad.push("the cheeks' holes miss the round bars");
    if (holes.some((q) => q.x < 12 || q.y < 12 || q.x > w - 12 || q.y > h - 12)) bad.push("a hole at the cheek's edge");
  }
  // wooden walls: only below, on one to three sheets, no acrylic there then
  const wood = env.low && env.wall === "wood", board = all.find((r) => r.id.startsWith("wallboard"));
  if (n("wall") !== (wood ? 3 : 0) || n("pane") !== (env.top ? 4 : 0) + (env.low && !wood ? 3 : 0)) bad.push(`${n("wall")} walls, ${n("pane")} panes`);
  if (wood ? !(board?.n >= 1 && board.n <= 3 && board.src.url) : board) bad.push(`${board?.n} sheets for the walls`);
  if (wood && env.L <= 1200 && env.B <= 1200 && parts.find((p) => p.kind === "wall").cut.b <= 800 && board.n !== 1) bad.push(`${board.n} sheets where one will do`);
  // drawers: at least 100 high (with brackets the top one 120); own heights kept, the rest even; filling the base: down to the bottom plate, the lowest
  // front over the bottom frame, no middle plate, no lower doors; the top front up to 3 mm below the table top
  const zones = [...env.drawerZ.map((z, k) => [z, env.drawerH[k]]), ...env.dryZ.map((z) => [z, env.S.dry.zone])], fronts = parts.filter((p) => p.cut?.id === "drawerFront").map(partBox);
  if (env.drawerH.some((h, k) => h < (k === 0 && env.bracket ? 120 : 100) - 1e-9)) bad.push("a drawer too low");
  // the width is the whole table's (the castors' swivel plates aside): nothing beyond it, and with an enclosure its panels or the table top reach it; the
  // table top over the lower walls is flush with them; the fronts leave fs at each side
  const xs = parts.filter((q) => q.kind !== "castor").flatMap((q) => { const [lo, hi] = partBox(q); return [-lo[0], hi[0]]; }), wide = Math.max(...xs);
  if (wide > inputs.L / 2 + 1e-9 || ((env.top || env.low) && Math.abs(wide - inputs.L / 2) > 1e-9)) bad.push(`${2 * wide} wide instead of ${inputs.L}`);
  if (env.tx) {
    const [lo, hi] = partBox(parts.find((q) => q.plate === "top")), walls = parts.filter((q) => q.kind === "wall" || q.kind === "pane").map(partBox);
    if (Math.abs(hi[0] - Math.max(...walls.map((w) => w[1][0]))) > 1e-9 || Math.abs(hi[1] - Math.max(...walls.map((w) => w[1][1]))) > 1e-9 || Math.abs(lo[2] - Math.max(...walls.map((w) => w[1][2]))) > 1e-9)
      bad.push("the table top is not flush with the walls");
  }
  // the handles' screws lie at least 12 mm inside the box's front wall
  for (const h of parts.filter((q) => q.kind === "handle" && q.pull)) {
    const [lo, hi] = partBox(h), zm = (lo[2] + hi[2]) / 2, wall = parts.filter((q) => q.pull === h.pull && q.cut?.id === "drawerEnd").map(partBox).sort((u, v) => u[0][1] - v[0][1])[0];
    if (zm < wall[0][2] + 12 - 1e-9 || zm > wall[1][2] - 12 + 1e-9) bad.push(`the handle of ${h.pull.id} misses the box's wall`);
  }
  if (fronts.some((q) => Math.abs(q[1][0] - (inputs.L / 2 - env.fs)) > 1e-9 || Math.abs(q[0][0] + inputs.L / 2 - env.fs) > 1e-9)) bad.push("a front does not keep its margin");
  if (env.layout === "custom") env.drawerH.forEach((h, k) => { if (inputs[`fix${k + 1}`] && h !== inputs[`h${k + 1}`]) bad.push(`drawer ${k + 1}: ${h} instead of its own height`); });
  const free = env.drawerH.filter((h, k) => env.layout === "even" || (env.layout === "custom" && !inputs[`fix${k + 1}`]));
  if (free.some((h) => Math.abs(h - free[0]) > 1e-9)) bad.push("the other drawers are not even");
  if (zones.length) {
    if (Math.abs(Math.max(...fronts.map((b) => b[1][2])) - ((env.shelf ? env.hS : env.H - env.tTop) - 3)) > 1e-9) bad.push("the top front does not reach the table top (or the shelf)");
    if (env.fill && (Math.abs(Math.min(...zones.map(([z]) => z)) - env.floorTop) > 1e-6 || Math.abs(Math.min(...fronts.map((b) => b[0][2])) - env.zU) > 1e-9 || env.mids.length || parts.some((p) => p.door?.id === "low")))
      bad.push("the drawers do not fill the base");
  }
  // printer shelf: at its height, the compartment above at least 200 clear, the drawer below on the floor when the shelf is as low as it
  // goes (its front over the bottom frame), every spool there, the lower doors in front of the compartment only
  if (env.shelf) {
    const shelf = parts.find((p) => p.plate === "shelf");
    if (!shelf || Math.abs(partBox(shelf)[1][2] - env.hS) > 1e-9) bad.push("the printer shelf is not at its height");
    if (env.comp.h < 200 - 1e-9) bad.push("the printer compartment is too low");
    if (env.shelf_under !== "none" && env.shelf_auto && (Math.abs(Math.min(...zones.map(([z]) => z)) - env.floorTop) > 1e-6 || Math.abs(Math.min(...fronts.map((b) => b[0][2])) - env.zU) > 1e-9))
      bad.push("the drawer below the shelf does not reach the floor");
    if (n("spool") !== (env.fil?.count ?? 0)) bad.push(`${n("spool")} spools in the filament drawer`);
    for (const d of parts.filter((p) => p.door?.id === "low")) {
      const [lo, hi] = partBox(d);
      if (lo[2] < env.hS - env.tp - 15 - 1e-9 || hi[2] > env.zO + 15 + 1e-9) bad.push("a lower door is not in front of the printer");
    }
  }
  if (n("anchor") !== (env.anchor ? 2 : 0) || (env.anchor && !anchorScrew(env))) bad.push(`${n("anchor")} wall brackets`);
  if (env.top_plate && env.ov === 17 && fronts.length && Math.abs(parts.find((p) => p.plate === "top").prisms[0].poly[0][1] - fronts[0][0][1]) > 1e-9) bad.push("the table top is not flush with the fronts");
  // drill templates: on every plate's corner its holes meet the plate's holes, and its fences lie along the plate's edges
  const jigs = drillJigs(env), inside = (poly, [x, y]) => poly.reduce((c, [ax, ay], i) => {
    const [bx, by] = poly[(i + 1) % poly.length];
    return (ay > y) !== (by > y) && x < ax + ((y - ay) * (bx - ax)) / (by - ay) ? !c : c;
  }, false);
  // (a corner without holes, of a plate screwed from below, needs none; its template's holes cover the plate's there)
  if (env.jigs) for (const pl of parts.filter((q) => q.kind === "plate")) {
    const pr = pl.prisms[0], [lo, hi] = partBox(pl);
    for (const [sxs, sys] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const sx = (sxs < 0 ? -lo[0] : hi[0]) - env.L / 2, sy = (sys < 0 ? -lo[1] : hi[1]) - env.B / 2;
      const near = pr.holes.filter((q) => q.c[0] * sxs > 0 && q.c[1] * sys > 0);
      if (!near.length) continue;
      const hand = sxs === sys ? "left" : "right", j = jigs.find((q) => Math.abs(q.sx - sx) < 1e-9 && Math.abs(q.sy - sy) < 1e-9 && (q.hand === "" || q.hand === hand));
      if (!j) { bad.push(`no drill template for a corner of the ${pl.plate} plate`); continue; }
      const w = ([u, v]) => [sxs < 0 ? lo[0] + u : hi[0] - u, sys < 0 ? lo[1] + v : hi[1] - v], o = jigOutline(env, j);
      if (near.some((q) => !o.holes.some((h) => Math.hypot(q.c[0] - w(h)[0], q.c[1] - w(h)[1]) < 1e-6)) || (near.length === 2 && o.holes.length !== 2)) bad.push(`${j.name} misses the ${pl.plate} plate's holes`);
      const edge = [[o.fences[0][0][0], o.fences[0][1][0]].flatMap((u) => [[u, 1], [u, -1]]), [o.fences[1][0][1], o.fences[1][2][1]].flatMap((v) => [[1, v], [-1, v]])].flat();
      if (edge.some(([u, v], k) => inside(pr.poly, w([u, v])) !== (k % 2 === 0))) bad.push(`${j.name}: a fence is off the ${pl.plate} plate's edge`);
    }
  }
  if (!plateScrew(env.tp)) bad.push(`no screw for ${env.tp} mm plates`);
  // plates from below: 8 brackets under each but the bottom plate, no holes then but the table top's two for the wall brackets
  // (just where these bolt), every bracket on a beam's inner face just below its plate, a wood screw for the plate's thickness
  const plates = parts.filter((q) => q.kind === "plate"), below = plates.filter((q) => env.below && q.plate !== "bottom");
  if (n("pbracket") !== 8 * below.length) bad.push(`${n("pbracket")} plate brackets for ${below.length} plates`);
  for (const pl of plates) {
    const want = !below.includes(pl) ? 8 : pl.plate === "top" && env.anchor && !env.top ? 2 : 0, holes = pl.prisms[0].holes;
    if (holes.length !== want) bad.push(`${pl.plate} plate: ${holes.length} holes instead of ${want}`);
    if (want === 2) { const xs = anchorPlace(env).xs; if (holes.some((q) => !xs.some((x) => Math.abs(q.c[0] - x) < 1e-9) || q.c[1] < 0)) bad.push("the table top's holes miss the wall brackets"); }
  }
  for (const b of parts.filter((q) => q.kind === "pbracket")) {
    const [lo, hi] = partBox(b), pl = plates.find((q) => q.level === b.level), z = pl.prisms[0].w0;
    const face = b.prisms[0].axis === "x" ? Math.min(Math.abs(lo[1]), Math.abs(hi[1])) : Math.min(Math.abs(lo[0]), Math.abs(hi[0])), out = b.prisms[0].axis === "x" ? Math.max(Math.abs(lo[1]), Math.abs(hi[1])) : Math.max(Math.abs(lo[0]), Math.abs(hi[0]));
    const inner = b.prisms[0].axis === "x" ? env.B / 2 - env.p : env.L / 2 - env.p;
    if (Math.abs(out - inner) > 1e-9 || Math.abs(inner - face - env.S.pbracket.reach) > 1e-9 || Math.abs(hi[2] - (z - env.S.pbracket.gap)) > 1e-9 || lo[2] < z - env.p) bad.push("a plate bracket is off its beam");
  }
  if (n("pbracket") && !(bracketScrew(env.tp) >= env.S.pbracket.flat + 10 && bracketScrew(env.tp) <= env.S.pbracket.flat + env.tp - 3)) bad.push(`no wood screw for ${env.tp} mm plates`);
  if (n("wood") + n("plate") + n("pane") + n("wall") + n("door") !== cuts.sheets.reduce((a, s) => a + s.n, 0)) bad.push("a part is not on the cutting plan");
  for (const f of dxfFiles(cuts)) if (!/^0\r\nSECTION[\s\S]+EOF\r\n$/.test(f.data) || /NaN|undefined/.test(f.data)) bad.push(`${f.name} is broken`);
  for (const l of ["en", "de"]) {
    const t = translator(S, l), steps = buildSteps(t, env, parts), names = partNames(t, env, parts), title = spec.title[l];
    const text = manualHtml(t, env, parts, { title, prices: { profile: 12.5 } }) + shoppingCsv(t, shoppingList(env, parts), { profile: 12.5 }) + checklistHtml(t, env, parts, { title }) + labelsHtml(t, env, parts, { title });
    const gap = /undefined|NaN|null|\{\w+(?::\d)?\}|\btable\.[a-z]\w*/.exec(text);
    if (gap) bad.push(`${l}: "${gap[0]}" in the lists`);
    for (const p of parts) if (steps.filter((s) => s.add.includes(p)).length !== 1) bad.push(`${p.kind}: not in one building step`);
    for (const s of steps) {
      if (s.view && !s.add.length) bad.push(`building step "${s.title}" shows nothing new`);
      if (!(s.text.length || s.items.length) || !s.check.length) bad.push(`building step "${s.title}" has no actions or no checklist line`);
      if (s.view && s.view.dims.some((d) => [...d.a, ...d.b].some((v) => !Number.isFinite(v)))) bad.push(`building step "${s.title}": a dimension is not finite`);
    }
    // every profile, board and pane has a name of its own, and a label
    const named = parts.filter((p) => ["post", "beamX", "beamY", "plate", "wall", "pane", "door"].includes(p.kind) || (p.cut && p.pull));
    if (named.some((p) => !names.has(p))) bad.push(`${l}: a part without a name`);
    if (new Set([...names.values()].map((v) => v.code)).size !== names.size) bad.push(`${l}: two parts share a name`);
    if (labelList(env, parts, names).length !== names.size) bad.push(`${l}: labels missing`);
    if ((text.match(/<(section|div|table|ul|li|svg|p)\b/g) ?? []).length !== (text.match(/<\/(section|div|table|ul|li|svg|p)>/g) ?? []).length) bad.push(`${l}: the build sheet's tags do not match`);
  }
  return { env, parts, bad };
}

let failed = false;
const row = (name, n, bad) => {
  failed ||= bad.length > 0;
  console.log(`| ${name} | ${n} | ${bad.length ? `FAIL ${[...new Set(bad)].slice(0, 6).join("; ")}` : "ok"} |`);
};
for (const p of spec.presets) {
  const r = check({ ...defaults, ...p.set });
  row(`preset ${p.id}`, r.parts?.length ?? 0, r.env.ok ? r.bad : ["does not fit", ...r.bad]);
}
// every preset with its plates screwed from below
{
  const badBelow = [];
  for (const p of spec.presets) { const r = check({ ...defaults, ...p.set, plate_fix: "below" }); badBelow.push(...(r.env.ok ? r.bad : ["does not fit"]).map((b) => `${p.id}: ${b}`)); }
  row("presets, plates from below", spec.presets.length, badBelow);
}
// random tables (seeded, so a failure comes back)
let seed = 7;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const bad = [];
let fit = 0;
for (let k = 0; k < 600; k++) {
  const inputs = Object.fromEntries(Object.entries(P).map(([key, p]) => [key, p.type === "bool" ? rand() < 0.5 : p.type === "choice" ? p.options[Math.floor(rand() * p.options.length)][0]
    : p.type === "int" ? p.min + Math.floor(rand() * (p.max - p.min + 1)) : p.min + Math.round((rand() * (p.max - p.min)) / p.step) * p.step]));
  if (k % 2) Object.assign(inputs, { mid: Math.min(inputs.mid, 1), drawers: Math.min(inputs.drawers, 2), spool_rows: Math.min(inputs.spool_rows, 1), dry: k % 4 === 1 ? 0 : Math.min(inputs.dry, 1) }); // more that fit
  const r = check(inputs);
  fit += r.env.ok;
  if (r.bad.length) bad.push(...r.bad.map((b) => `${b} [${Object.entries(inputs).filter(([key]) => visible(key, inputs)).map(([key, v]) => `${key}=${v}`).join(" ")}]`));
}
if (fit < 150) bad.push(`only ${fit} of 600 fit`);
row("600 random tables", fit, bad);
// random printer cabinets: a shelf in all of them, taller ones
const badShelf = [];
let fitShelf = 0;
for (let k = 0; k < 300; k++) {
  const inputs = Object.fromEntries(Object.entries(P).map(([key, p]) => [key, p.type === "bool" ? rand() < 0.5 : p.type === "choice" ? p.options[Math.floor(rand() * p.options.length)][0]
    : p.type === "int" ? p.min + Math.floor(rand() * (p.max - p.min + 1)) : p.min + Math.round((rand() * (p.max - p.min)) / p.step) * p.step]));
  Object.assign(inputs, { shelf: true, H: 900 + 10 * Math.floor(rand() * 61), shelf_auto: k % 3 > 0 });
  const r = check(inputs);
  fitShelf += r.env.ok;
  if (r.bad.length) badShelf.push(...r.bad.map((b) => `${b} [${Object.entries(inputs).filter(([key]) => visible(key, inputs)).map(([key, v]) => `${key}=${v}`).join(" ")}]`));
}
if (fitShelf < 100) badShelf.push(`only ${fitShelf} of 300 fit`);
row("300 random printer cabinets", fitShelf, badShelf);
// lists of tables: shopping lists, bar and sheet plans (node/list_test.mjs)
for (const [name, n, b] of (await import("./list_test.mjs")).listRows()) row(name, n, b);

if (process.argv.includes("--step")) {
  const R = await import("replicad");
  const { default: opencascade } = await import("replicad-opencascadejs"), wasm = fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm"));
  R.setOC(await opencascade({ locateFile: () => wasm }));
  const set = { ...defaults, ...spec.presets.find((p) => p.id === "full").set }, parts = tableParts(tableEnv(spec, set)), shapes = stepShapes(R, parts), off = []; // no spools or dryboxes in this one
  shapes.forEach((s, i) => {
    const want = partVolume(parts[i]), got = R.measureVolume(s.shape);
    if (Math.abs(want - got) > 1 + want * 1e-4) off.push(`${s.name}: ${got.toFixed(0)} instead of ${want.toFixed(0)} mm³`);
  });
  const file = Buffer.from(await R.exportSTEP(shapes, { unit: "MM", modelUnit: "MM" }).arrayBuffer());
  if (!file.toString("latin1", 0, 20).startsWith("ISO-10303-21")) off.push("no STEP file");
  if (process.argv.includes("--write")) fs.writeFileSync(path.join(here, "../../export/table_web.step"), file);
  row(`STEP, ${(file.length / 1e6).toFixed(1)} MB`, shapes.length, off);
}
process.exit(failed ? 1 : 0);
