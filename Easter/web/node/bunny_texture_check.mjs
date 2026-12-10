// Easter bunny with a texture skin, headless: build the plain parts (OCC: makeLower / makeLid with plain), replace their
// outer surface by the ring-grid skin of site/shared/texture (one grid for both parts), add the feet and the tail and
// cut the ear pockets by mesh booleans (manifold-3d), as the page's texture worker does (src/bunny_skin.js), and check:
//   - the OCC remainder has exactly one boundary loop per part, in the split plane; untextured, each part (skin +
//     attachments) within 0.2 % of the exact B-rep volume of the full smooth part (makeLower / makeLid), or within the
//     remainder's area times the mesh tolerance if that is more: the skin's points lie on the surface, but the
//     remainder's chords lie up to MESH.tolerance inside the cavity (a large thin lid: 0.22 %)
//   - per texture: both parts closed (every edge once each way); heights >= 0 (the wall stays at least t); the seam
//     outlines of both parts the same points; the keep-outs: within KEEP.gap of the ears the skin stays flat, and
//     nowhere does the texture reach an ear (its distance to the blade minus its height >= 0.2 mm); by the feet and the
//     tail it may rise where the print rule raises it under the texture (height.js raiseUnderneath: where the surface
//     leans close to aov, as the round head's lower part at the bed, 41.6 deg at base 60 %, the ramp-in has no lean
//     left), which the overhang checks and the slicer cover ("raised by feet / tail" in the summary);
//     as printed (the lid on its rim) no patch of the skin wider than a line leans more than aov + 0.5 degrees, none of
//     the OCC remainder and the attachments more than aov + 2 (bunny_build.mjs's rules: the tail's exact 45-degree
//     cone and what lies below z 0.1 apart), and no convex ridge leads outward by more
//     (overhang.js ridgeCheck)
//   - --slice: PrusaSlicer (XL profile) with automatic supports must not support anything: no support outside the
//     smooth surface at its layer (the texture) and none inside (the untextured remainder: the ceiling cone's skewed
//     triangles were supported until bunny.js coneFlips); a copy rotated by 5 degrees as well, both must have some to fail
//   - colours (lid_filament, relief_filament, stamp_filament, colour_edge: bunny_skin.js bunnyPaintParts): each painted
//     part closed with the unpainted volume, every triangle on its side of each colour edge, no relief specks under
//     PAINT_SPECK left; the colour changes of the plate (both parts and the ears, paint.js colourChanges);
//     --slice-colours: the painted 3MF sliced by tools/slice_paint_check.py (PrusaSlicer, CORE One L INDX): every
//     filament printed, its tool changes within 5 % of the estimate
//   node node/bunny_texture_check.mjs [variant=egg|round] [texture=all|patterns|maps|ridges,grooves,...] [height=150] [...]
//        [tex_zone=both|lid|lower|two texture2=diamonds] [text=Anna] [face=face_eyes] [L=0.35] [--slice] [--slice-colours]
//        [--out dir]  (writes the printed STLs and, with colours, the painted 3MFs)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import opencascade from "replicad-opencascadejs";
import * as R from "replicad";
import Module from "manifold-3d";
import * as fflate from "fflate";
import { bunnyEnv, bunnyProblems, bunnyPaint, makeLower, makeLid, makeEar, lidOuter, bunnyAttachments, printMesh, partStates, printLift, liftMesh,
  meshBox, meshArea, plateObjects } from "../src/bunny.js";
import { bunnyRemainder, bunnyTexturedParts, bunnyPaintParts, trimMesh, weldMesh, keepDistances, KEEP } from "../src/bunny_skin.js";
import { legSolids } from "../src/bunny_legs.js";
import { exactVolume } from "../src/occ.js";
import { bunnyInputs, offCone, BED_Z, LAYER1 } from "./bunny_build.mjs";
import { overhangs, MESH } from "./egg_build.mjs";
import * as skin from "../../../site/shared/texture/skin.js";
import * as join from "../../../site/shared/texture/join.js";
import { surfaceHeights, texturedRows } from "../../../site/shared/texture/height.js";
import { applyStamp, stampRasters, stampReach } from "../../../site/shared/texture/stamp.js";
import { textShape } from "../../../site/shared/texture/text.js";
import { MOTIFS, motifLayers } from "../../../site/shared/texture/motifs.js";
import { polysBox, transformPolys } from "../../../site/shared/texture/vector.js";
import { FONT_IDS } from "../../../site/shared/texture/fonts/fonts.js";
import { ridgeCheck } from "../../../site/shared/texture/overhang.js";
import { TEXTURES, TEXTURE_IDS } from "../../../site/shared/texture/procedural.js";
import { PATTERNS, PATTERN_IDS } from "../../../site/shared/texture/patterns.js";
import { MAP_IDS, mapTexture } from "../../../site/shared/texture/maps.js";
import { stlChunks, joinChunks, threemfFiles, zipChunks } from "../../../site/shared/texture/io.js";
import { paintRegions, filamentLayers, colourChanges, colourIslands } from "../../../site/shared/texture/paint.js";

const T = {
  ...skin, ...join, surfaceHeights, texturedRows, applyStamp, stampRasters, stampReach, textShape, MOTIFS, motifLayers, polysBox, transformPolys, paintRegions,
  TEXTURES: { ...TEXTURES, ...PATTERNS },
};
for (const id of MAP_IDS) T.TEXTURES[id] = mapTexture(id, fs.readFileSync(new URL(`../../../site/shared/texture/maps/${id}.png`, import.meta.url)), fflate.unzlibSync);
const fonts = Object.fromEntries(FONT_IDS.map((id) => [id, JSON.parse(fs.readFileSync(new URL(`../../../site/shared/texture/fonts/${id}.json`, import.meta.url)))]));
const spec = JSON.parse(fs.readFileSync(new URL("../../spec/bunny_params.json", import.meta.url)));
const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(k + "=")) ?? `${k}=${d}`).slice(k.length + 1);
const L = Number(opt("L", 0.35)), out = args.includes("--out") ? args[args.indexOf("--out") + 1] : null;
const pairs = args.filter((a) => a.includes("=") && !/^(L|texture|slicers)=/.test(a));
const inputs = bunnyInputs(pairs);
const textures = !args.some((a) => a.startsWith("texture=")) ? [inputs.texture] : opt("texture", "") === "all" ? [...TEXTURE_IDS, ...PATTERN_IDS]
  : opt("texture", "") === "patterns" ? PATTERN_IDS : opt("texture", "") === "maps" ? MAP_IDS : opt("texture", "").split(",");
const problems = [], notes = [];

const wasm = fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm"));
R.setOC(await opencascade({ locateFile: () => wasm }));
const MFmod = await Module();
MFmod.setup();
const MF = { Manifold: MFmod.Manifold, Mesh: MFmod.Mesh };

// the plain parts' remainders and attachments; the full smooth parts' exact volumes; the ears (for the plate)
const env0 = bunnyEnv(spec, { ...inputs, pattern: "smooth", text: "", face: "none" });
if (bunnyProblems(env0).length) { console.log(`PROBLEMS:\n  the bunny cannot be built: ${bunnyProblems(env0).join(", ")}`); process.exit(1); }
const base = {}, volume = {};
for (const part of ["lower", "lid"]) {
  const t0 = performance.now(), plain = part === "lower" ? makeLower(R, env0, true) : makeLid(R, env0, true);
  const full = part === "lower" ? makeLower(R, env0) : makeLid(R, env0);
  volume[part] = exactVolume(R, full);
  try {
    base[part] = bunnyRemainder(T, env0, plain.mesh(MESH), part);
  } catch (e) {
    problems.push(String(e.message));
    continue;
  }
  const att = bunnyAttachments(R, env0, part);
  base[part].att = { add: att.add.map((s) => weldMesh(s.mesh(MESH))), sub: att.sub.map((s) => weldMesh(s.mesh(MESH))), trim: trimMesh(env0, part) };
  if (part === "lower" && env0.legs) { // the legs as they print, appended to the lower part (as bunny/worker.js sends them)
    const legs = legSolids(R, env0).map((l) => l.solid), ms = legs.map((s) => weldMesh(s.mesh(MESH)));
    const pos = new Float64Array(ms.reduce((n, m) => n + m.pos.length, 0)), tri = new Uint32Array(ms.reduce((n, m) => n + m.tri.length, 0));
    let nv = 0, nt = 0;
    for (const m of ms) {
      pos.set(m.pos, 3 * nv);
      for (let i = 0; i < m.tri.length; i++) tri[nt + i] = m.tri[i] + nv;
      nv += m.pos.length / 3;
      nt += m.tri.length;
    }
    base.lower.legs = { pos, tri };
    volume.lower += legs.reduce((v, s) => v + exactVolume(R, s), 0);
  }
  const b = base[part], z = b.loop.map((v) => b.kept.pos[3 * v + 2]);
  if (Math.max(...z.map((x) => Math.abs(x - env0.zs))) > 1e-4) problems.push(`${part}: the remainder's loop leaves the split plane`);
  console.log(`${part}: remainder ${b.kept.tri.length / 3} tri, loop of ${b.loop.length} points, ${att.add.length} added, ${att.sub.length} cut (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
}
if (problems.length) { console.log(`PROBLEMS:\n  ${problems.join("\n  ")}`); process.exit(1); }
const hull = lidOuter(R, env0), ears = {};
for (const [part, side] of [["ear_right", 1], ["ear_left", -1]]) ears[part] = printMesh(env0, part, makeEar(R, env0, side, hull).mesh(MESH));

const cache = {};
{ // untextured: skin and attachments against the full B-rep
  const env = bunnyEnv(spec, { ...inputs, pattern: "texture", texture: "ribs", tex_zone: "both", text: "", face: "none" });
  env.tex.amp = 0;
  const t0 = performance.now(), parts = bunnyTexturedParts(T, MF, env, base, L, cache), ms = performance.now() - t0;
  const { g } = parts;
  console.log(`skin: ${g.M} rows, ${g.nEq} columns at the widest (${ms.toFixed(0)} ms with the booleans)`);
  for (const part of ["lower", "lid"]) {
    const m = T.meshCheck(parts[part]), d = (m.volume - volume[part]) / volume[part];
    const { pos, tri } = base[part].kept;
    let area = 0;
    for (let k = 0; k < tri.length; k += 3) {
      const [a, b, c] = [tri[k], tri[k + 1], tri[k + 2]].map((v) => [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
    }
    const allowed = Math.max(2e-3, (MESH.tolerance * area) / volume[part]);
    if (m.open) problems.push(`untextured ${part}: ${m.open} open edges`);
    if (Math.abs(d) > allowed) problems.push(`untextured ${part}: volume ${(d * 100).toFixed(3)} % off the B-rep (allowed ${(allowed * 100).toFixed(3)} %)`);
    console.log(`untextured ${part}: ${m.triangles} tri, volume ${(d * 100).toFixed(3)} % off the B-rep (allowed ${(allowed * 100).toFixed(3)} %)`);
  }
}

const PS = "C:/Program Files/Prusa3D/PrusaSlicer/prusa-slicer-console.exe";
// PrusaSlicer's supports for a part as printed: {lines, skin, inside} (support moves outside / inside the smooth surface
// at their layer, rBase(z) as printed)
function supports(mesh, name, rBase, rotate = 0) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bunny-tex-")), stl = path.join(dir, `${name}.stl`), gcode = path.join(dir, `${name}.gcode`);
  fs.writeFileSync(stl, joinChunks([...stlChunks(mesh)]));
  execFileSync(PS, ["--datadir", path.join(process.env.APPDATA, "PrusaSlicer"), "--printer-profile", "Original Prusa XL - 5T Input Shaper 0.4 nozzle",
    "--print-profile", "0.20mm STRUCTURAL @XLIS 0.4", "--material-profile", "Generic PETG @XL", "--no-binary-gcode", "--center", "180,180",
    "--rotate", String(rotate), "--support-material", "--support-material-auto", "--export-gcode", "-o", gcode, stl], { stdio: "ignore" });
  const text = fs.readFileSync(gcode, "utf8");
  fs.rmSync(dir, { recursive: true, force: true });
  let z = 0, inSupport = false, lines = 0, skinMoves = 0, inside = 0;
  for (const ln of text.split("\n")) {
    if (ln.startsWith(";Z:")) z = Number(ln.slice(3));
    else if (ln.startsWith(";TYPE:")) { inSupport = ln.startsWith(";TYPE:Support material"); if (inSupport) lines++; }
    else if (inSupport && ln.startsWith("G1 ") && / E\.?\d/.test(ln)) { // extrusions (PrusaSlicer writes E.0329)
      const x = / X(-?[\d.]+)/.exec(ln), y = / Y(-?[\d.]+)/.exec(ln);
      if (!x || !y) continue;
      if (Math.hypot(Number(x[1]) - 180, Number(y[1]) - 180) > rBase(z) - 0.5 * inputs.wall) skinMoves++; else inside++;
    }
  }
  return { lines, skin: skinMoves, inside };
}

// the parts in their colours: closed, the same volume, each triangle on its side of every colour edge, no specks; the
// plate's colour changes (with the ears); with --slice-colours the 3MF sliced (tools/slice_paint_check.py)
function paintCheck(name, env, P, parts) {
  const t0 = performance.now(), painted = bunnyPaintParts(T, P, parts), ms = performance.now() - t0, row = [];
  for (const part of ["lower", "lid"]) {
    const { mesh, states, taken, specks, layers = [] } = painted[part], c = T.meshCheck(mesh), v0 = T.meshCheck(parts[part]).volume, nt = mesh.tri.length / 3;
    if (c.open) problems.push(`${name} ${part} painted: ${c.open} open edges`);
    if (Math.abs(c.volume - v0) > 1e-6 * v0) problems.push(`${name} ${part} painted: the volume changed by ${(c.volume - v0).toExponential(2)} mm³`);
    let wrong = 0;
    layers.forEach(({ c: f, tau }, k) => {
      for (let i = 0; i < nt; i++) {
        if (specks?.[i]) continue;
        const m = (f[mesh.tri[3 * i]] + f[mesh.tri[3 * i + 1]] + f[mesh.tri[3 * i + 2]]) / 3, by = taken[i];
        if ((m >= tau + 0.07 && !(by && by <= k + 1)) || (by === k + 1 && m < tau - 0.07)) wrong++;
      }
    });
    if (wrong) problems.push(`${name} ${part} painted: ${wrong} triangles on the wrong side of a colour edge`);
    if (taken) {
      const isl = colourIslands(mesh, taken);
      const small = isl.area.filter((a, i) => isl.layer[i] && a < (layers[isl.layer[i] - 1].speck ?? 0)).length;
      if (small) problems.push(`${name} ${part} painted: ${small} colour specks left`);
    }
    const area = {};
    for (let i = 0; i < nt; i++) {
      const st = (states && states[i]) || 1;
      area[st] = (area[st] ?? 0) + meshArea({ pos: mesh.pos, tri: mesh.tri.subarray(3 * i, 3 * i + 3) });
    }
    const total = Object.values(area).reduce((a, b) => a + b, 0);
    row.push(`${part} ${nt} tri, ${Object.entries(area).map(([f, a]) => `F${f} ${((100 * a) / total).toFixed(1)} %`).join(" ")}`);
  }
  const earItems = Object.entries(ears).map(([k, e]) => ({ mesh: e.mesh, states: partStates(k, e.mesh.tri.length / 3, e.inner, P), name: `bunny ${k}` }));
  const objects = [...["lower", "lid"].map((h) => ({ ...painted[h].mesh, states: painted[h].states, dz: printLift(env, h) })),
    ...earItems.map((e) => ({ ...e.mesh, states: e.states, dz: 0 }))];
  const est = colourChanges(filamentLayers(objects));
  console.log(`  colours ${P.filaments.join("+")} (${ms.toFixed(0)} ms): ${row.join("; ")}; about ${est.changes} changes, ${est.multi} of ${est.layers} layers multi-colour`);
  const slicing = args.includes("--slice-colours");
  if (!slicing && !out) return;
  const dir = out ?? fs.mkdtempSync(path.join(os.tmpdir(), "bunny-colours-"));
  fs.mkdirSync(dir, { recursive: true });
  const plate = plateObjects([...["lower", "lid"].map((h) => ({ mesh: liftMesh(painted[h].mesh, printLift(env, h)), states: painted[h].states, name: `bunny ${h}` })), ...earItems]);
  const file = (flavour) => {
    const f = path.join(dir, `${name}_colours_${flavour}.3mf`);
    fs.writeFileSync(f, joinChunks(zipChunks(fflate, threemfFiles(plate.objects, flavour))));
    return f;
  };
  const files = { prusa: file("prusa"), bambu: file("bambu") };
  if (!slicing) return;
  for (const slicer of opt("slicers", "prusa").split(",")) {
    const tool = fileURLToPath(new URL("../../../tools/slice_paint_check.py", import.meta.url));
    const cmd = [tool, "--slicer", slicer, files[slicer === "prusa" ? "prusa" : "bambu"], "--summary", ...(slicer === "prusa" ? ["--printer", "c1l-indx"] : [])];
    let text;
    try {
      text = execFileSync("python", ["-I", ...cmd], { encoding: "utf8" });
    } catch (e) {
      problems.push(`${name}: ${slicer} could not slice the colours (${String(e.stdout || e.message).trim().split("\n").pop()})`);
      continue;
    }
    const lines = text.split("\n"), sum = JSON.parse(lines.find((l) => l.startsWith("SUMMARY ")).slice(8));
    const tools = new Set(lines.filter((l) => l.includes(" tools ")).flatMap((l) => [...l.matchAll(/T(\d+)/g)].map((m) => Number(m[1]) + 1)));
    const missing = P.filaments.filter((f) => !tools.has(f));
    if (missing.length) problems.push(`${name}: ${slicer} prints no filament ${missing.join(", ")}`);
    if (Math.abs(sum.tool_changes - est.changes) > Math.max(5, 0.05 * est.changes)) problems.push(`${name}: ${slicer} changes the tool ${sum.tool_changes} times, the estimate is ${est.changes}`);
    console.log(`  ${slicer}: ${sum.tool_changes} tool changes (estimate ${est.changes}), ${sum.multi} of ${sum.layers} layers multi-colour, ${sum.time ?? "?"}, filament ${(sum.grams ?? []).map((x) => x.toFixed(1)).join(" / ")} g`);
  }
}

// the seam outline of a part: its points in the split plane at least b - 0.01 off the axis, sorted
function seamOutline(m, env) {
  const pts = [];
  for (let v = 0; v < m.pos.length / 3; v++) {
    const x = m.pos[3 * v], y = m.pos[3 * v + 1];
    if (m.pos[3 * v + 2] === env.zs && Math.hypot(x, y) > env.b - 0.01) pts.push([Math.fround(x), Math.fround(y)]);
  }
  return pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

for (const texture of textures) {
  const vin = { ...inputs, texture }, env = bunnyEnv(spec, vin), P = bunnyPaint(env, vin), name = env.textured ? texture : "smooth";
  const t0 = performance.now(), parts = bunnyTexturedParts(T, MF, env, base, L, cache, fonts), ms = performance.now() - t0;
  const { h, g, prof } = parts, row = [];
  let hmin = Infinity, hmax = 0;
  for (let v = 0; v < h.length; v++) { hmin = Math.min(hmin, h[v]); hmax = Math.max(hmax, h[v]); }
  if (hmin < -1e-12) problems.push(`${name}: heights down to ${hmin.toFixed(4)} (the wall would get thinner)`);
  // keep-outs: flat within KEEP.gap of an attachment; the ears' blades clear of the relief
  // per grid and keep-outs: a texture can change the grid (its kept columns) while the keep-outs stay the same
  const keepFor = `${cache.key}|${cache.maskKey}`;
  if (cache.keepFor !== keepFor) {
    Object.assign(cache, { keepFor, dAll: keepDistances(env, g, cache.gpos0), dEars: keepDistances(env, g, cache.gpos0, { rest: false }) });
  }
  let flat = 0, raised = 0, clear = Infinity;
  for (let v = 0; v < g.nv; v++) {
    if (cache.dEars[v] < KEEP.gap) flat = Math.max(flat, h[v]);
    else if (cache.dAll[v] < KEEP.gap) raised = Math.max(raised, h[v]);
    if (cache.dEars[v] < 6 && h[v] > 1e-6) clear = Math.min(clear, cache.dEars[v] - h[v]);
  }
  if (flat > 0.05) problems.push(`${name}: the skin stands ${flat.toFixed(2)} mm out within ${KEEP.gap} mm of an ear`);
  if (clear < 0.2) problems.push(`${name}: the relief comes within ${clear.toFixed(2)} mm of an ear`);
  const sa = seamOutline(parts.lower, env), sb = seamOutline(parts.lid, env);
  if (sa.length !== sb.length || sa.some((p, i) => Math.abs(p[0] - sb[i][0]) > 2e-5 || Math.abs(p[1] - sb[i][1]) > 2e-5)) problems.push(`${name}: the seam outlines of the parts differ (${sa.length} / ${sb.length} points)`);
  if (parts.notes.length) notes.push(`${name}: ${parts.notes.join(", ")}`);
  const lim = env.shape.aov + 0.5;
  for (const part of ["lower", "lid"]) {
    const m = parts[part], c = T.meshCheck(m), printed = liftMesh(m, printLift(env, part));
    // the skin at aov + 0.5°; the OCC remainder and the attachments at bunny_build.mjs's aov + 2° (chords across a
    // narrow ring of a 45° cone lean 45.7°: the round bunny's shoulder cone at belly 65, neck 35)
    const skinPart = { pos: printed.pos, tri: printed.tri.subarray(3 * m.skin.t0, 3 * m.skin.t1) };
    const restPart = { pos: printed.pos, tri: Uint32Array.from([...printed.tri.subarray(0, 3 * m.skin.t0), ...printed.tri.subarray(3 * m.skin.t1)]) }; // with the legs
    const leanSkin = overhangs(skinPart, lim, BED_Z), leanRest = overhangs(offCone(env, part, restPart), env.shape.aov + 2, BED_Z);
    const ridges = ridgeCheck(printed.pos, printed.tri, lim, { zBed: BED_Z, layer1: LAYER1 });
    const [lo] = meshBox(printed);
    if (c.open) problems.push(`${name} ${part}: ${c.open} open edges`);
    for (const [what, o, l] of [["skin", leanSkin, lim], ["remainder", leanRest, env.shape.aov + 2]]) {
      if (o.wide.length) problems.push(`${name} ${part}: ${o.wide.length} ${what} patch(es) lean more than ${l}° (up to ${o.worst.toFixed(2)}°) at z ${o.wide.map((w) => w.z0.toFixed(1)).join(", ")}`);
    }
    if (ridges.count) problems.push(`${name} ${part}: ${ridges.count} ridges lead outwards across the layers at up to ${ridges.worst.toFixed(1)}°`);
    if (Math.abs(lo[2]) > 1e-9) problems.push(`${name} ${part}: not on the bed as printed (z ${lo[2]})`);
    let sup = "";
    if (args.includes("--slice")) {
      const lift = printLift(env, part), Rw = prof.rows, tip = Rw.r.length - 1;
      const rBase = (zp) => { // the smooth surface's radius at a printed height
        const z = zp - lift;
        if (part === "lower" && z > env.zs) return env.b;
        if (z >= Rw.z[tip]) return 0;
        let a = 0, b = tip;
        while (b - a > 1) { const mid = (a + b) >> 1; if (Rw.z[mid] <= z) a = mid; else b = mid; }
        return Rw.r[a] + ((Rw.r[b] - Rw.r[a]) * (z - Rw.z[a])) / Math.max(1e-12, Rw.z[b] - Rw.z[a]);
      };
      const s = supports(printed, `${name}_${part}`, rBase), s5 = s.lines ? supports(printed, `${name}_${part}`, rBase, 5) : null;
      sup = `, supports ${s.lines ? `${s.lines} (skin ${s.skin}, inside ${s.inside})` : "0"}${s5 ? ` (rotated 5°: skin ${s5.skin}, inside ${s5.inside})` : ""}`;
      if (s.skin && s5.skin) problems.push(`${name} ${part}: PrusaSlicer supports the outside (${s.skin} support moves outside the smooth surface, ${s5.skin} rotated by 5°)`);
      if (s.inside && s5.inside) problems.push(`${name} ${part}: PrusaSlicer supports the inside (${s.inside} support moves, ${s5.inside} rotated by 5°)`);
    }
    row.push(`${part} ${c.triangles} tri, ${(c.volume / 1000).toFixed(1)} cm³, ledges ${leanSkin.patches + leanRest.patches}${sup}`);
    if (out) {
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(path.join(out, `${name}_${part}.stl`), joinChunks([...stlChunks(printed)]));
    }
  }
  const summary = `${env.tex ? `N ${env.tex.N}${env.tex2 ? `/${env.tex2.N}` : ""}, ` : ""}h max ${hmax.toFixed(2)} mm, flat ${flat.toFixed(3)}${raised > 0.05 ? `, raised by feet / tail ${raised.toFixed(2)}` : ""}, ear clearance ${clear.toFixed(2)}${parts.placed.length ? `, stamps ${parts.placed.map((pl) => `${pl.what}@${pl.s0.toFixed(1)}`).join(" ")}` : ""}`;
  console.log(`${name.padEnd(11)} ${summary} (${ms.toFixed(0)} ms): ${row.join("; ")}`);
  if (P.filaments.length > 1) paintCheck(name, env, P, parts);
}
if (notes.length) console.log(`NOTES:\n  ${notes.join("\n  ")}`);
console.log(problems.length ? `PROBLEMS:\n  ${problems.join("\n  ")}` : "ok");
process.exitCode = problems.length ? 1 : 0;
