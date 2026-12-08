// Easter egg with a texture skin or facets, headless: build the smooth halves (OCC), replace their outer surface by the
// ring-grid skin of site/shared/texture (one grid for both halves, so the seam rows are the same points) or by the facet
// net (facets.js, one net for both halves) and check the parts.
//   - the OCC remainder (collar, bayonet, cavity / bore, pins) has exactly one boundary loop per half, in the split
//     plane (eggRemainder); the skin alone, closed by the foot disc, within 0.03 % of the exact solid of revolution of
//     the envelope; untextured, each half within 0.2 % of the exact B-rep volume (the remainder's chords: OCC mesh
//     tolerance 0.01 mm)
//   - per texture: both halves closed (every edge once each way); the seam rows bit-identical; heights >= 0 (the wall
//     stays at least t); the seam row repeats every 120 degrees (the lid fits in all three locked positions); as
//     printed (the lid on its rim) no patch wider than a line leans more than aov + 0.5 degrees off the bed (as
//     egg_build's overhangs: the detent bumps' 0.5 mm ledges pass; the skin's facets on the 45-degree foot cone reach
//     45.24); no wider than printSizes
//   - no fold: no edge between two rows runs backwards along the surface and downwards at once (radial heights keep
//     the rows' z, so they never fold; a step down by more than a row's spacing just makes a shelf facing up)
//   - per facet variant (pattern=facets): the same, and no ridge leads outwards across the layers by more than
//     aov + 0.5 degrees (overhang.js ridgeCheck); every facet at least 0 mm outside the smooth egg (sampled about every
//     0.5 mm: the wall keeps t); the measured amp within eggEnv's bound (printSizes before the facets exist)
//   - --slice: PrusaSlicer (XL profile) with automatic supports must not support the texture: no support outside the
//     smooth envelope at its layer (when there is, a copy rotated by 5 degrees is sliced as well, and both must have
//     some to fail). Supports inside the cavity stand under the untextured remainder's 45-degree surfaces, where
//     PrusaSlicer flickers (see supports()): listed as notes
//   - colours (lid_filament, relief_filament, stamp_filament, colour_edge: egg.js eggPaint): each painted half closed,
//     with the volume of the unpainted one (the cuts lie on its triangles), every triangle on its side of each colour
//     edge (its mean value; a vertex on the line may lie up to a fifth of its edge off it; the relief's specks under
//     PAINT_SPECK go to their neighbours, and none may be left), the share of each filament; the colour changes the
//     plate needs (paint.js colourChanges). --slice-colours: the painted 3MF sliced by tools/slice_paint_check.py
//     (PrusaSlicer with the CORE One L INDX; slicers=prusa,bambu,orca for more): every filament printed, its tool
//     changes within 5 % of the estimate (it counts a few more where a colour only grazes a layer); --out also writes the painted 3MFs (prusa, bambu)
//   node node/egg_texture_check.mjs [height=100] [width=75] [split=42] [wall=1.6] [texture=all|patterns|maps|image|hexagons,...] [image=file.png]
//        [tex_size=6] [tex_height=0.8] [tex_slant=0] [tex_map=uniform] [tex_invert=0] [tex_ramp=4] [L=0.35]
//        [pattern=facets [facets=8:1,8:0,5:2r,...]] (size:depth, r: raised) [pattern=smooth] [--slice] [--out dir]
//        [tex_zone=both|lid|lower|two texture2=ribs] [text=Anna\nAnna] [text_font=fredoka] [text_size=8] [motif=bunny]
//        [motif_size=20] [motif_count=1] [stamp_place=lid] [stamp_pos=30] [stamp_height=0.8] [tip=rosette] [tip_size=24]
//        [lid_filament=2] [relief_filament=2] [stamp_filament=3] [colour_edge=50] [--slice-colours [slicers=prusa,bambu,orca]]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import opencascade from "replicad-opencascadejs";
import * as R from "replicad";
import { eggEnv, eggRemainder, eggTexturedParts, eggFacetedParts, eggPaint, eggProfile, makeHalf, printSizes, printLift, liftMesh, meshBox, meshArea, plateObjects } from "../src/egg.js";
import { inputsFrom, MESH, overhangs } from "./egg_build.mjs";
import * as skin from "../../../site/shared/texture/skin.js";
import * as join from "../../../site/shared/texture/join.js";
import { revolvedHeights, surfaceHeights, texturedRows } from "../../../site/shared/texture/height.js";
import { applyStamp, stampRasters, stampReach } from "../../../site/shared/texture/stamp.js";
import { textShape } from "../../../site/shared/texture/text.js";
import { MOTIFS, motifLayers } from "../../../site/shared/texture/motifs.js";
import { polysBox, transformPolys } from "../../../site/shared/texture/vector.js";
import { FONT_IDS } from "../../../site/shared/texture/fonts/fonts.js";
import { facetNet, facetPiece, surfaceDistance } from "../../../site/shared/texture/facets.js";
import { ridgeCheck } from "../../../site/shared/texture/overhang.js";
import { TEXTURES, TEXTURE_IDS } from "../../../site/shared/texture/procedural.js";
import { PATTERNS, PATTERN_IDS } from "../../../site/shared/texture/patterns.js";
import { MAP_IDS, mapTexture, imageTexture } from "../../../site/shared/texture/maps.js";
import { readPNG } from "../../../site/shared/texture/raster.js";
import * as fflate from "fflate";
import { stlChunks, joinChunks, threemfFiles, zipChunks } from "../../../site/shared/texture/io.js";
import { paintRegions, filamentLayers, colourChanges, colourIslands } from "../../../site/shared/texture/paint.js";

const { unzlibSync } = fflate;
const T = {
  ...skin, ...join, revolvedHeights, surfaceHeights, texturedRows, facetNet, facetPiece, applyStamp, stampRasters, stampReach, textShape,
  MOTIFS, motifLayers, polysBox, transformPolys, paintRegions, TEXTURES: { ...TEXTURES, ...PATTERNS },
};
// the grey-scale maps (maps/<id>.png) and an image (image=file.png, as the page's upload: grey, mirrored)
for (const id of MAP_IDS) T.TEXTURES[id] = mapTexture(id, fs.readFileSync(new URL(`../../../site/shared/texture/maps/${id}.png`, import.meta.url)), unzlibSync);
if (process.argv.some((a) => a.startsWith("image="))) {
  const img = readPNG(fs.readFileSync(process.argv.find((a) => a.startsWith("image=")).slice(6)), unzlibSync);
  T.TEXTURES.image = imageTexture(img);
}
const fonts = Object.fromEntries(FONT_IDS.map((id) => [id, JSON.parse(fs.readFileSync(new URL(`../../../site/shared/texture/fonts/${id}.json`, import.meta.url)))]));
const spec = JSON.parse(fs.readFileSync(new URL("../../spec/egg_params.json", import.meta.url)));
const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(k + "=")) ?? `${k}=${d}`).slice(k.length + 1);
const L = Number(opt("L", 0.35)), out = args.includes("--out") ? args[args.indexOf("--out") + 1] : null;
const faceted = opt("pattern", "texture") === "facets", smoothStamps = opt("pattern", "texture") === "smooth";
const textures = opt("texture", "all") === "all" ? TEXTURE_IDS : opt("texture", "") === "patterns" ? PATTERN_IDS
  : opt("texture", "") === "maps" ? MAP_IDS : opt("texture", "").split(",");
const pairs = args.filter((a) => a.includes("=") && !/^(L|texture|pattern|facets|image|slicers)=/.test(a));
const inputs = { ...inputsFrom(pairs), pattern: "smooth" };
const problems = [], notes = [];
// the variants to check: textures, or facets as size:depth[r]
const variants = faceted
  ? opt("facets", "8:1,8:0,8:2,5:1,5:2r,12:1.5r,16:1").split(",").map((v) => {
    const [size, rest] = v.split(":"), invert = rest.endsWith("r"), depth = Number(rest.replace("r", ""));
    return { name: `facets${size}_${invert ? "r" : "d"}${depth}`, inputs: { ...inputs, pattern: "facets", facet_size: Number(size), facet_depth: depth, facet_invert: invert } };
  })
  : smoothStamps ? [{ name: "smooth", inputs: { ...inputs, pattern: "smooth" } }]
    : textures.map((texture) => ({ name: texture, inputs: { ...inputs, pattern: "texture", texture } }));

const oc = await opencascade();
R.setOC(oc);
const exactVolume = (solid) => {
  const props = new oc.GProp_GProps();
  oc.BRepGProp.VolumePropertiesGK(solid.wrapped, props, 1e-9, false, false, false, false, false);
  const v = props.Mass();
  props.delete();
  return v;
};

// smooth halves: their remainders and exact volumes
const env0 = eggEnv(spec, inputs), base = {}, volume = {};
for (const half of ["lower", "lid"]) {
  const t0 = performance.now(), solid = makeHalf(R, env0, half);
  volume[half] = exactVolume(solid);
  try {
    base[half] = eggRemainder(T, env0, solid.mesh(MESH), half);
  } catch (e) {
    problems.push(String(e.message));
  }
  solid.delete();
  const b = base[half];
  if (b) {
    const z = b.loop.map((v) => b.kept.pos[3 * v + 2]);
    if (Math.max(...z.map((x) => Math.abs(x - env0.zs))) > 1e-4) problems.push(`${half}: the remainder's loop leaves the split plane`);
    console.log(`${half}: remainder ${b.kept.tri.length / 3} tri, loop of ${b.loop.length} points (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  }
}
if (problems.length) { console.log(`PROBLEMS:\n  ${problems.join("\n  ")}`); process.exit(1); }

if (!faceted) { // untextured: the skin alone against the exact solid of revolution, the halves against the B-rep
  const prof = eggProfile(env0, L), g = T.ringGrid(prof.rows, L), gpos = T.gridPositions(g, null);
  const { b, zs, a1, a2, rf, rt, zt } = env0, h1 = zs - zt;
  const exact = (Math.PI / 3) * zt * (rf * rf + rf * rt + rt * rt) + Math.PI * b * b * (h1 - h1 ** 3 / (3 * a1 * a1)) + (2 / 3) * Math.PI * b * b * a2;
  const alone = T.assembleRevolved({ kept: { pos: new Float64Array(0), tri: new Uint32Array(0) }, g, gpos, tri: T.gridTriangles(g), i0: 0, i1: prof.tip, fans: [{ row: 0, z: 0, facing: -1 }] });
  const c = T.meshCheck(alone), dv = (c.volume - exact) / exact;
  console.log(`skin: ${g.M} rows, ${g.nEq} columns at the seam; alone ${c.open} open edges, volume ${(dv * 100).toFixed(4)} % off the exact solid of revolution`);
  if (c.open) problems.push(`skin: ${c.open} open edges`);
  if (Math.abs(dv) > 3e-4) problems.push(`skin: volume ${(dv * 100).toFixed(4)} % off the exact solid of revolution`);
  const env = eggEnv(spec, { ...inputs, pattern: "texture", texture: "ribs", tex_zone: "both", text: "", motif: "none", tip: "none" });
  env.tex.amp = 0;
  const parts = eggTexturedParts(T, env, base, L);
  for (const half of ["lower", "lid"]) {
    const m = T.meshCheck(parts[half]), d = (m.volume - volume[half]) / volume[half];
    if (m.open) problems.push(`untextured ${half}: ${m.open} open edges`);
    if (Math.abs(d) > 2e-3) problems.push(`untextured ${half}: volume ${(d * 100).toFixed(3)} % off the B-rep`);
    console.log(`untextured ${half}: ${m.triangles} tri, volume ${(d * 100).toFixed(3)} % off the B-rep`);
  }
}

const PS = "C:/Program Files/Prusa3D/PrusaSlicer/prusa-slicer-console.exe";
// PrusaSlicer's supports for a part as printed: {lines (";TYPE:Support material" blocks), skin, inside (support
// extrusions outside / inside the smooth envelope at their layer, rBase(z) as printed)}. A support outside the envelope
// stands under the texture; one inside stands in the cavity, under the untextured remainder (bore chamfer, the lid's
// inner cone: exactly 45 degrees, where PrusaSlicer's threshold-40 detection flickers with the outer contour: the
// default lid with basket at -40 degrees slant gets some at 0 and 90 degrees of rotation, none at 10, 30 or 120; the
// smooth egg alone none at any)
function supports(mesh, name, rBase, rotate = 0) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "egg-tex-")), stl = path.join(dir, `${name}.stl`), gcode = path.join(dir, `${name}.gcode`);
  fs.writeFileSync(stl, joinChunks([...stlChunks(mesh)]));
  execFileSync(PS, ["--datadir", path.join(process.env.APPDATA, "PrusaSlicer"), "--printer-profile", "Original Prusa XL - 5T Input Shaper 0.4 nozzle",
    "--print-profile", "0.20mm STRUCTURAL @XLIS 0.4", "--material-profile", "Generic PETG @XL", "--no-binary-gcode", "--center", "180,180",
    "--rotate", String(rotate), "--support-material", "--support-material-auto", "--export-gcode", "-o", gcode, stl], { stdio: "ignore" });
  const text = fs.readFileSync(gcode, "utf8");
  fs.rmSync(dir, { recursive: true, force: true });
  let z = 0, inSupport = false, lines = 0, skin = 0, inside = 0;
  for (const ln of text.split("\n")) {
    if (ln.startsWith(";Z:")) z = Number(ln.slice(3));
    else if (ln.startsWith(";TYPE:")) { inSupport = ln.startsWith(";TYPE:Support material"); if (inSupport) lines++; }
    else if (inSupport && ln.startsWith("G1 ") && / E\.?\d/.test(ln)) { // extrusions (PrusaSlicer writes E.0329)
      const x = / X(-?[\d.]+)/.exec(ln), y = / Y(-?[\d.]+)/.exec(ln);
      if (!x || !y) continue;
      const r = Math.hypot(Number(x[1]) - 180, Number(y[1]) - 180);
      if (r > rBase(z) - 0.5 * inputs.wall) skin++; else inside++;
    }
  }
  return { lines, skin, inside };
}

// the smallest distance of a mesh's triangles t0..t1-1 from the smooth egg (mm, negative inside), sampled about every
// 0.5 mm; the start for each point's search: the nearest of every 20th row
function clearance(m, rows, t0, t1) {
  const P = m.pos, Tr = m.tri;
  let dmin = Infinity;
  for (let f = t0; f < t1; f++) {
    const [p, q, r] = [3 * Tr[3 * f], 3 * Tr[3 * f + 1], 3 * Tr[3 * f + 2]];
    const e = Math.max(Math.hypot(P[q] - P[p], P[q + 1] - P[p + 1], P[q + 2] - P[p + 2]), Math.hypot(P[r] - P[q], P[r + 1] - P[q + 1], P[r + 2] - P[q + 2]));
    const k = Math.max(2, Math.ceil(e / 0.5));
    for (let a = 0; a <= k; a++) for (let b = 0; a + b <= k; b++) {
      const wa = a / k, wb = b / k, wc = 1 - wa - wb;
      const x = wa * P[p] + wb * P[q] + wc * P[r], y = wa * P[p + 1] + wb * P[q + 1] + wc * P[r + 1], z = wa * P[p + 2] + wb * P[q + 2] + wc * P[r + 2];
      let best = 0, bd = Infinity;
      for (let i = 0; i < rows.r.length; i += 20) { const d = Math.hypot(Math.hypot(x, y) - rows.r[i], z - rows.z[i]); if (d < bd) { bd = d; best = i; } }
      dmin = Math.min(dmin, surfaceDistance(rows, x, y, z, rows.s[best])[0]);
    }
  }
  return dmin;
}

// the halves in their colours (eggPaint): closed, the same volume, each triangle on its side of every colour edge, the
// filaments' shares; the plate's colour changes; with --slice-colours the 3MF sliced (tools/slice_paint_check.py)
function paintCheck(name, env, parts) {
  const t0 = performance.now(), painted = eggPaint(T, env, parts), ms = performance.now() - t0, row = [];
  for (const half of ["lower", "lid"]) {
    const { mesh, states, taken, specks, layers = [] } = painted[half], c = T.meshCheck(mesh), v0 = T.meshCheck(parts[half]).volume, nt = mesh.tri.length / 3;
    if (c.open) problems.push(`${name} ${half} painted: ${c.open} open edges`);
    if (Math.abs(c.volume - v0) > 1e-6 * v0) problems.push(`${name} ${half} painted: the volume changed by ${(c.volume - v0).toExponential(2)} mm³`);
    // layer k paints a triangle unless an earlier one did: above its level (mean value) it must be taken by k or before,
    // taken by k it must lie above (but for the specks given to their neighbours); no island of a layer with a speck
    // limit is smaller than that
    let wrong = 0, dropped = 0;
    layers.forEach(({ c: f, tau }, k) => {
      for (let i = 0; i < nt; i++) {
        if (specks?.[i]) { dropped += k === 0; continue; }
        const m = (f[mesh.tri[3 * i]] + f[mesh.tri[3 * i + 1]] + f[mesh.tri[3 * i + 2]]) / 3, by = taken[i];
        if ((m >= tau + 0.07 && !(by && by <= k + 1)) || (by === k + 1 && m < tau - 0.07)) wrong++;
      }
    });
    if (wrong) problems.push(`${name} ${half} painted: ${wrong} triangles on the wrong side of a colour edge`);
    if (taken) {
      const isl = colourIslands(mesh, taken);
      const small = isl.area.filter((a, i) => isl.layer[i] && a < (layers[isl.layer[i] - 1].speck ?? 0)).length;
      if (small) problems.push(`${name} ${half} painted: ${small} colour specks left`);
      if (dropped) row.push(`${half} specks: ${dropped} tri repainted, ${isl.area.length} islands`);
    }
    const area = {};
    for (let i = 0; i < nt; i++) {
      const st = (states && states[i]) || 1;
      area[st] = (area[st] ?? 0) + meshArea({ pos: mesh.pos, tri: mesh.tri.subarray(3 * i, 3 * i + 3) });
    }
    const total = Object.values(area).reduce((a, b) => a + b, 0);
    row.push(`${half} ${nt} tri (+${nt - parts[half].tri.length / 3}), ${Object.entries(area).map(([f, a]) => `F${f} ${((100 * a) / total).toFixed(1)} %`).join(" ")}`);
  }
  const objects = ["lower", "lid"].map((h) => ({ ...painted[h].mesh, states: painted[h].states, dz: printLift(env, h) }));
  const est = colourChanges(filamentLayers(objects));
  console.log(`  colours ${env.paint.filaments.join("+")} (${ms.toFixed(0)} ms): ${row.join("; ")}; about ${est.changes} changes, ${est.multi} of ${est.layers} layers multi-colour`);
  const slicing = args.includes("--slice-colours");
  if (!slicing && !out) return;
  const dir = out ?? fs.mkdtempSync(path.join(os.tmpdir(), "egg-colours-"));
  fs.mkdirSync(dir, { recursive: true });
  const plate = plateObjects(["lower", "lid"].map((h) => ({ mesh: liftMesh(painted[h].mesh, printLift(env, h)), states: painted[h].states, name: `egg ${h}` })));
  const file = (flavour) => {
    const f = path.join(dir, `${name}_colours_${flavour}.3mf`);
    fs.writeFileSync(f, joinChunks(zipChunks(fflate, threemfFiles(plate, flavour))));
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
    const missing = env.paint.filaments.filter((f) => !tools.has(f));
    if (missing.length) problems.push(`${name}: ${slicer} prints no filament ${missing.join(", ")}`);
    if (Math.abs(sum.tool_changes - est.changes) > Math.max(5, 0.05 * est.changes)) problems.push(`${name}: ${slicer} changes the tool ${sum.tool_changes} times, the estimate is ${est.changes}`);
    console.log(`  ${slicer}: ${sum.tool_changes} tool changes (estimate ${est.changes}), ${sum.multi} of ${sum.layers} layers multi-colour, ${sum.time ?? "?"}, filament ${(sum.grams ?? []).map((g) => g.toFixed(1)).join(" / ")} g`);
  }
}

const cache = {};
for (const { name, inputs: vin } of variants) {
  const env = eggEnv(spec, vin), bound = env.fac?.amp;
  if (smoothStamps && !env.stamps) { problems.push("pattern=smooth needs a text, a motif or a tip"); break; }
  const t0 = performance.now(), parts = env.faceted ? eggFacetedParts(T, env, base, cache) : eggTexturedParts(T, env, base, L, cache, fonts), ms = performance.now() - t0;
  const { prof } = parts, row = [];
  let summary;
  if (env.faceted) {
    const { net, amp } = parts;
    if (amp > bound + 1e-9) problems.push(`${name}: the facets stand out ${amp.toFixed(3)} mm, more than eggEnv's bound ${bound.toFixed(3)}`);
    env.fac.amp = amp;
    const seamIds = parts.lower.ring.seam, n = seamIds.length, Pl = parts.lower.pos;
    let sym = 0;
    const c = Math.cos((2 * Math.PI) / 3), s = Math.sin((2 * Math.PI) / 3);
    for (let j = 0; j < n; j++) {
      const a = 3 * seamIds[j], b = 3 * seamIds[(j + n / 3) % n];
      sym = Math.max(sym, Math.hypot(c * Pl[a] - s * Pl[a + 1] - Pl[b], s * Pl[a] + c * Pl[a + 1] - Pl[b + 1], Pl[a + 2] - Pl[b + 2]));
    }
    if (sym > 1e-9) problems.push(`${name}: the seam ring does not repeat every 120 degrees (off by ${sym.toExponential(2)} mm)`);
    summary = `N ${env.fac.N}, ${net.rings.length} rings (${net.rings.filter((r) => r.aligned).length} lined up), H ${net.H.toFixed(2)}, amp ${amp.toFixed(2)} (bound ${bound.toFixed(2)}), ${net.cells.kis}/${net.cells.count} cells sunk ${net.cells.dmin.toFixed(2)}..${net.cells.dmax.toFixed(2)} mm`;
  } else {
    const { h, g } = parts;
    let hmin = Infinity, hmax = 0;
    for (let v = 0; v < h.length; v++) { hmin = Math.min(hmin, h[v]); hmax = Math.max(hmax, h[v]); }
    if (hmin < -1e-12) problems.push(`${name}: heights down to ${hmin.toFixed(4)} (the wall would get thinner)`);
    const s0 = g.start[prof.seam], n = g.n[prof.seam];
    let sym = 0;
    for (let j = 0; j < n; j++) sym = Math.max(sym, Math.abs(h[s0 + j] - h[s0 + ((j + n / 3) % n)]));
    if (sym > 1e-6) problems.push(`${name}: the seam row does not repeat every 120 degrees (off by ${sym.toExponential(2)} mm)`);
    // folds: an edge between two rows may run backwards along the smooth surface or downwards, not both
    if (cache.foldGrid !== g) Object.assign(cache, { foldGrid: g, foldEdges: T.crossEdges(g, T.gridTriangles(g)) });
    const P = T.gridPositions(g, h), { offset, pairs: cross } = cache.foldEdges, Rw = prof.rows;
    let folds = 0, at = null;
    for (let i = 0; i + 1 < g.M; i++) {
      const tr = Rw.r[i + 1] - Rw.r[i], tz = Rw.z[i + 1] - Rw.z[i];
      for (let q = offset[i]; q < offset[i + 1]; q++) {
        const a = 3 * cross[2 * q], b = 3 * cross[2 * q + 1];
        const dr = Math.hypot(P[b], P[b + 1]) - Math.hypot(P[a], P[a + 1]), dz = P[b + 2] - P[a + 2];
        if (dz <= 0 && dr * tr + dz * tz <= 0) { folds++; at ??= Rw.z[i]; }
      }
    }
    if (folds) problems.push(`${name}: ${folds} skin edges fold over (from z ${at.toFixed(1)})`);
    // stamps keep off the seam row (it stays plain, so the halves meet in every locked position)
    for (const pl of parts.placed) if (pl.rows[0] <= prof.seam && pl.rows[1] >= prof.seam) problems.push(`${name}: the ${pl.what} reaches the seam row`);
    if (parts.notes.length) notes.push(`${name}: ${parts.notes.join(", ")}`);
    summary = `${env.tex ? `N ${env.tex.N}, ` : ""}h max ${hmax.toFixed(2)} mm${parts.placed.length ? `, stamps ${parts.placed.map((pl) => `${pl.what}@${pl.s0.toFixed(1)}`).join(" ")}` : ""}`;
  }
  const ring = (p) => Float64Array.from(p.ring[env.faceted ? "seam" : prof.seam].flatMap((v) => [p.pos[3 * v], p.pos[3 * v + 1], p.pos[3 * v + 2]]));
  const ra = ring(parts.lower), rb = ring(parts.lid);
  if (ra.length !== rb.length || ra.some((x, i) => x !== rb[i])) problems.push(`${name}: the seam rings of the two halves differ`);
  const size = printSizes(env);
  for (const half of ["lower", "lid"]) {
    const m = parts[half], c = T.meshCheck(m), printed = liftMesh(m, printLift(env, half));
    const lean = overhangs(printed, env.shape.aov + 0.5), [lo, hi] = meshBox(printed);
    const width = Math.max(hi[0] - lo[0], hi[1] - lo[1]);
    if (c.open) problems.push(`${name} ${half}: ${c.open} open edges`);
    if (lean.wide.length) problems.push(`${name} ${half}: ${lean.wide.length} patch(es) lean more than ${env.shape.aov + 0.5}° (up to ${lean.worst.toFixed(2)}°) at z ${lean.wide.map((w) => w.z0.toFixed(1)).join(", ")}`);
    // (1e-4: the meshes are float32, and 37.4 mm is stored as 37.4000015)
    if (width > size[half][0] + 1e-4) problems.push(`${name} ${half}: ${width.toFixed(2)} mm wide, more than ${size[half][0].toFixed(2)}`);
    if (hi[2] > size[half][2] + 1e-4) problems.push(`${name} ${half}: ${hi[2].toFixed(2)} mm high, more than ${size[half][2].toFixed(2)}`);
    if (Math.abs(lo[2]) > 1e-9) problems.push(`${name} ${half}: not on the bed as printed (z ${lo[2]})`);
    let extra = "";
    if (env.faceted) {
      const ridges = ridgeCheck(printed.pos, printed.tri, env.shape.aov + 0.5), gap = clearance(m, prof.rows, m.skin.t0, m.skin.t1);
      if (ridges.count) problems.push(`${name} ${half}: ${ridges.count} ridges lead outwards across the layers at up to ${ridges.worst.toFixed(1)}°`);
      if (gap < -1e-3) problems.push(`${name} ${half}: facets reach ${(-gap).toFixed(3)} mm into the smooth egg (the wall gets thinner)`);
      extra = `, ridges ${ridges.count}, gap ${gap.toFixed(3)}`;
    }
    let sup = "";
    if (args.includes("--slice")) {
      // the smooth envelope's radius at a printed height (rows run foot -> tip with rising z)
      const lift = printLift(env, half), Rw = prof.rows, tip = Rw.r.length - 1;
      const rBase = (zp) => {
        const z = zp - lift;
        if (half === "lower" && z > env.zs) return env.b;
        if (z >= Rw.z[tip]) return 0;
        let a = 0, b = tip;
        while (b - a > 1) { const mid = (a + b) >> 1; if (Rw.z[mid] <= z) a = mid; else b = mid; }
        return Rw.r[a] + ((Rw.r[b] - Rw.r[a]) * (z - Rw.z[a])) / Math.max(1e-12, Rw.z[b] - Rw.z[a]);
      };
      const s = supports(printed, `${name}_${half}`, rBase), s5 = s.skin ? supports(printed, `${name}_${half}`, rBase, 5) : null;
      sup = `, supports ${s.lines ? `${s.lines} (skin ${s.skin}, inside ${s.inside})` : "0"}${s5 ? ` (rotated 5°: skin ${s5.skin})` : ""}`;
      if (s.skin && s5.skin) problems.push(`${name} ${half}: PrusaSlicer supports the ${env.faceted ? "facets" : "texture"} (${s.skin} support moves outside the smooth envelope, ${s5.skin} rotated by 5°)`);
      if (s.inside) notes.push(`${name} ${half}: ${s.lines} support lines inside the cavity, under the untextured remainder (PrusaSlicer at its exactly-45° surfaces, see supports())`);
    }
    row.push(`${half} ${c.triangles} tri, ${(c.volume / 1000).toFixed(1)} cm³, ledges ${lean.patches}${extra}${sup}`);
    if (out) {
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(path.join(out, `${name}_${half}.stl`), joinChunks([...stlChunks(printed)]));
    }
  }
  console.log(`${name.padEnd(env.faceted ? 14 : 9)} ${summary} (${ms.toFixed(0)} ms): ${row.join("; ")}`);
  if (env.paint.filaments.length > 1) paintCheck(name, env, parts);
}
if (notes.length) console.log(`NOTES:\n  ${notes.join("\n  ")}`);
console.log(problems.length ? `PROBLEMS:\n  ${problems.join("\n  ")}` : "ok");
process.exitCode = problems.length ? 1 : 0;
