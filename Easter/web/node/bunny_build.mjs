// Easter bunny headless: build one configuration as the page does and check the print files.
//   - the bunny can be built (bunnyProblems); the four parts and the five fit-test parts build (the lower part with its
//     legs: they print in place with it, src/bunny_legs.js); every welded mesh is closed and its volume within 0.2 % of
//     the exact B-rep volume; every part lies on z = 0 in its print pose and fits the X1C's 256 mm build volume; the
//     lower part is zs + hc tall, the lid H - zs; the legs' pads are found (painted in their filament)
//   - overhangs as printed (egg_build.mjs's rule): no down-facing patch wider than one line (LEDGE: the detent bumps)
//     leans more than aov + 2°, except triangles on the 45° cone under the tail ball (an exact cone about its own axis,
//     whose chords tessellate into 47-50° facets; the lid's ceiling cone counts: printMesh flips its skewed triangles,
//     bunny.js coneFlips); no convex ridge that leads outward as a corner leans more than aov + 2°
//     (site/shared/texture/overhang.js ridgeCheck: a folded ear's tip, bunny_spec.md "Fold")
//   - the 3MF reads back: four objects, the painted triangles as the colours ask (default here: lid 2, ears 3, inner
//     ear 4), all parts apart on the plate's bed
//   node node/bunny_build.mjs [variant=round] [height=100] [fold=both] [...] [--out dir]
//   (--out writes an STL per part, the 3MF for Bambu Studio and PrusaSlicer and the fit test's 3MF)
//   node node/bunny_build.mjs --sweep     -> ../../export/web/bunny_sweep.md (corners of the range, both styles)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import opencascade from "replicad-opencascadejs";
import * as R from "replicad";
import { zipSync, unzipSync, strFromU8 } from "fflate";
import { bunnyEnv, bunnyTag, bunnyProblems, bunnyNotes, bunnyPaint, makeLower, makeLid, makeEar, lidOuter, fitPart, printMesh, partStates,
  plateObjects, meshBox, printLift, sideOf, PARTS, FIT_PARTS } from "../src/bunny.js";
import { meshStats, threemfEntries, stlBytes, paintCode } from "../src/paint3mf.js";
import { exactVolume, group } from "../src/occ.js";
import { legSolids } from "../src/bunny_legs.js";
import { overhangs, MESH } from "./egg_build.mjs";
import { ridgeCheck } from "../../../site/shared/texture/overhang.js";

const spec = JSON.parse(fs.readFileSync(new URL("../../spec/bunny_params.json", import.meta.url)));
const P = spec.parameters;
const KEYS = Object.keys(P).filter((k) => k !== "slicer");
const BED = 256;
const COLOURS = { lid_filament: 2, ear_filament: 3, inner_filament: 4 }; // the check's colours unless given

export function bunnyInputs(pairs) {
  const variant = pairs.find((p) => p.startsWith("variant="))?.slice(8) ?? "egg";
  if (!spec.variants[variant]) throw new Error(`unknown variant ${variant}`);
  const inputs = { ...Object.fromEntries(KEYS.map((k) => [k, P[k].default])), ...spec.variants[variant].defaults, ...COLOURS };
  for (const pair of pairs) {
    const k = pair.slice(0, pair.indexOf("=")), v = pair.slice(pair.indexOf("=") + 1);
    if (k === "variant") continue;
    if (!KEYS.includes(k)) throw new Error(`unknown parameter ${k}`);
    const d = P[k];
    inputs[k] = d.type === "bool" ? v === "true" || v === "1" : d.type === "text" ? v.replaceAll("\\n", "\n")
      : d.type === "choice" && typeof d.default === "string" ? v : Number(v);
    if (d.type === "choice" && !d.options.some(([o]) => o === inputs[k])) throw new Error(`${k}=${v} is not one of ${d.options.map(([o]) => o)}`);
  }
  return inputs;
}

// what lies wholly below half the 0.2 mm first layer prints from the bed (the slicer's first slice is solid there): the
// head can bulge a few hundredths of a millimetre into an ear's back face near the root, a scoop no slicer sees
export const BED_Z = 0.1;
// a corner ridge that ends within the 0.2 mm first layer prints on the bed: the legs' tongues (bunny_spec.md "Legs")
// have their side chamfers start 0.2 behind the back chamfer's foot, a 45°/45° corner 0.2 mm high
export const LAYER1 = 0.2;

// the mesh without the triangles on the exact 45° cone under the tail ball, in the print pose: its B-rep face leans 45°
// exactly, but chords of an unevenly tessellated cone reach 47–50°. (The lid's ceiling cone, a cone about Z, is not
// left out: printMesh flips its skewed triangles, bunny.js coneFlips, and its facets lean 45.5° at most)
export function offCone(env, part, w) {
  const cones = []; // on a cone: |hypot(x - cx, y - cy) + k z + c| < 0.02
  if (env.tail && env.tail_part === part && !env.tail_support) { // a supporting tail's cone lies below the bed
    const dz = -printLift(env, part), tip = env.tail_c[2] - env.tail_rr * Math.SQRT2; // apex down
    cones.push({ cy: env.tail_c[1], k: -1, c: tip - dz });
  }
  if (!cones.length) return w;
  const on = (v, q) => Math.abs(Math.hypot(w.pos[3 * v], w.pos[3 * v + 1] - q.cy) + q.k * w.pos[3 * v + 2] + q.c) < 0.02;
  const tri = [];
  for (let i = 0; i < w.tri.length; i += 3) {
    if (!cones.some((q) => on(w.tri[i], q) && on(w.tri[i + 1], q) && on(w.tri[i + 2], q))) tri.push(w.tri[i], w.tri[i + 1], w.tri[i + 2]);
  }
  return { pos: w.pos, tri };
}

async function one(args) {
  const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : null;
  const pairs = args.filter((a) => a.includes("="));
  const inputs = bunnyInputs(pairs);
  const env = bunnyEnv(spec, inputs);
  const tag = pairs.filter((p) => !p.startsWith("variant=")).join(" ") || "defaults";
  const wasm = fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm"));
  const oc = await opencascade({ locateFile: () => wasm });
  R.setOC(oc);
  const t0 = Date.now();
  let cells = ["-", "-", "-", "-", "-"], result = "ok";
  try {
    const bad = [];
    const problems = bunnyProblems(env);
    if (problems.length) bad.push(`cannot be built (${problems.join(", ")})`);
    const notes = bunnyNotes(env), paint = bunnyPaint(env, inputs), lim = spec.shape.aov + 2;
    const built = {}, times = {};
    const timed = (key, f) => { const t = Date.now(), r = f(); times[key] = (times[key] ?? 0) + (Date.now() - t) / 1000; return r; };
    built.lower = timed("lower", () => makeLower(R, env));
    const plainLower = built.lower;
    if (env.legs) built.lower = timed("legs", () => group(R, [built.lower.clone(), ...legSolids(R, env).map((l) => l.solid)]));
    built.lid = timed("lid", () => makeLid(R, env));
    const hull = lidOuter(R, env);
    built.ear_right = timed("ears", () => makeEar(R, env, 1, hull));
    built.ear_left = timed("ears", () => makeEar(R, env, -1, hull));
    for (const part of FIT_PARTS) {
      const src = part === "fit_lower" ? plainLower : part === "fit_lid" || part === "fit_head" ? built.lid : null;
      built[part] = timed("fit", () => fitPart(R, env, part, src, hull));
    }
    const meshes = {}, ovh = [];
    let grams = 0, tris = 0;
    for (const part of [...PARTS, ...FIT_PARTS]) {
      const s = built[part], pm = printMesh(env, part, s.mesh(MESH)), w = pm.mesh;
      pm.states = partStates(part, w.tri.length / 3, pm.inner, paint);
      if (part.startsWith("ear_") && env.dish_kind[sideOf(part)] && !pm.inner) bad.push(`${part}: no inner ear found`);
      if (part === "lower" && env.legs && !pm.inner) bad.push("lower: no pads found on the legs");
      const st = meshStats(w), vol = exactVolume(R, s);
      meshes[part] = pm;
      if (st.open) bad.push(`${part}: ${st.open} open edges`);
      if (Math.abs(st.volume - vol) > 0.002 * vol) bad.push(`${part}: mesh volume ${st.volume.toFixed(1)} vs B-rep ${vol.toFixed(1)}`);
      if (Math.abs(st.bbox[0][2]) > 1e-4) bad.push(`${part}: starts at z ${st.bbox[0][2].toFixed(4)}`);
      const size = [0, 1, 2].map((i) => st.bbox[1][i] - st.bbox[0][i]);
      if (Math.max(...size) > BED) bad.push(`${part}: ${size.map((x) => x.toFixed(1)).join(" × ")} mm, over ${BED}`);
      if (part === "lower" && Math.abs(size[2] - (env.zs + env.shape.hc)) > 1e-3) bad.push(`lower: ${size[2].toFixed(3)} tall, expected ${(env.zs + env.shape.hc).toFixed(3)}`);
      if (part === "lid" && Math.abs(size[2] - (env.H - env.zs)) > 1e-3) bad.push(`lid: ${size[2].toFixed(3)} tall, expected ${(env.H - env.zs).toFixed(3)}`);
      const o = overhangs(offCone(env, part, w), lim, BED_Z), wide = o.wide;
      if (wide.length) bad.push(`${part}: ${wide.length} overhang patch(es) beyond ${lim}° (up to ${o.worst.toFixed(1)}°) at z ${wide.slice(0, 4).map((b) => `${b.z0.toFixed(1)}-${b.z1.toFixed(1)} (${b.width.toFixed(2)} wide)`).join(", ")}`);
      const rc = ridgeCheck(w.pos, w.tri, lim, { zBed: BED_Z, layer1: LAYER1 });
      if (rc.count) bad.push(`${part}: ${rc.count} ridge(s) lean beyond ${lim}° (up to ${rc.worst.toFixed(1)}°)`);
      if (PARTS.includes(part)) {
        ovh.push(`${part.replace("ear_", "")} ${o.patches ? `${o.patches}/${o.worst.toFixed(0)}°` : "0"}`);
        grams += (vol / 1000) * 1.24;
        tris += w.tri.length / 3;
      }
    }
    // the 3MF as the page writes it: all four parts on one plate, painted as the colours ask
    const items = PARTS.map((part) => ({ mesh: meshes[part].mesh, states: meshes[part].states, name: part }));
    const plate = plateObjects(items);
    const zip = zipSync(threemfEntries({ objects: plate.objects, flavour: "prusa" }), { level: 6 });
    const model = strFromU8(unzipSync(zip)["3D/3dmodel.model"]);
    if ((model.match(/<triangle /g) ?? []).length !== tris || (model.match(/<object /g) ?? []).length !== items.length) bad.push("3MF does not read back");
    const painted = items.reduce((n, it) => n + (it.states ? it.states.filter((x) => x).length : 0), 0);
    const codes = [...model.matchAll(/slic3rpe:mmu_segmentation="([0-9A-F]+)"/g)].length;
    if (codes !== painted) bad.push(`3MF: ${codes} painted triangles, expected ${painted}`);
    for (const f of paint.filaments.filter((x) => x > 1)) if (!model.includes(`paint_color="${paintCode(f)}"`)) bad.push(`3MF: no paint for filament ${f}`);
    const fp = plate.objects.map((o) => { const [lo, hi] = meshBox(o.mesh); return [lo[0] + o.offset[0], lo[1] + o.offset[1], hi[0] + o.offset[0], hi[1] + o.offset[1]]; });
    for (const [x0, y0, x1, y1] of fp) if (x0 < 0 || y0 < 0 || x1 > plate.bed || y1 > plate.bed) bad.push(`3MF: a part leaves the ${plate.bed} mm bed`);
    for (let i = 0; i < fp.length; i++) for (let j = i + 1; j < fp.length; j++) {
      const [a, b] = [fp[i], fp[j]];
      if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]) bad.push(`3MF: ${PARTS[i]} and ${PARTS[j]} overlap on the plate`);
    }
    const sz = (part) => { const [lo, hi] = meshBox(meshes[part].mesh); return [0, 1, 2].map((i) => hi[i] - lo[i]); };
    cells = [`${env.style} H${env.H}${notes.length ? ` (${notes.join(", ")})` : ""}`, `${sz("lower")[2].toFixed(1)} / ${sz("lid")[2].toFixed(1)} × Ø${(2 * env.b).toFixed(1)}; ear ${sz("ear_right").map((x) => x.toFixed(0)).join("×")}`,
      `${Math.round(grams)}`, `${plate.bed}`, ovh.join(", "), `${times.lower.toFixed(1)}${times.legs ? ` + ${times.legs.toFixed(1)}` : ""} / ${times.lid.toFixed(1)} / ${times.ears.toFixed(1)} / ${times.fit.toFixed(1)}`];
    if (out) {
      fs.mkdirSync(out, { recursive: true });
      const base = `easter_bunny_${bunnyTag(env)}`;
      for (const part of [...PARTS, ...FIT_PARTS]) fs.writeFileSync(path.join(out, `${base}_${part}.stl`), stlBytes(meshes[part].mesh, `easter bunny ${part}`));
      fs.writeFileSync(path.join(out, `${base}_prusa.3mf`), zip);
      fs.writeFileSync(path.join(out, `${base}_bambu.3mf`), zipSync(threemfEntries({ objects: plate.objects, flavour: "bambu" }), { level: 6 }));
      const fit = plateObjects(FIT_PARTS.map((part) => ({ mesh: meshes[part].mesh, states: null, name: part })));
      fs.writeFileSync(path.join(out, `${base}_fit_test_prusa.3mf`), zipSync(threemfEntries({ objects: fit.objects, flavour: "prusa" }), { level: 6 }));
    }
    if (bad.length) result = bad.join("; ");
  } catch (e) {
    result = `FAILED: ${e?.message ?? `OCC exception ${e}`}`;
    if (process.env.BUNNY_DEBUG) console.error(e?.stack ?? e);
  }
  console.log(`| ${tag} | ${cells.join(" | ")} | ${((Date.now() - t0) / 1000).toFixed(1)} | ${result} |`);
}

const args = process.argv.slice(2), main = process.argv[1] === fileURLToPath(import.meta.url);
if (main && args[0] === "--sweep") {
  // both styles at the corners of their ranges, the ears' extremes, every fold, the base's ends, the supporting tail, the
  // legs (default, small and narrow, large)
  const configs = [
    ["variant=egg"],
    ["variant=round"],
    ["variant=egg", "height=100", "width=40", "split=35", "ear_length=30", "ear_width=30", "fold=both", "fold_at=40", "fold_angle=60", "base=40"],
    ["variant=egg", "height=220", "width=65", "split=45", "wall=2.4", "ear_length=60", "ear_width=45", "ear_splay=0", "fold=right", "fold_at=75", "fold_angle=120", "base=80", "tail_support=true"],
    ["variant=egg", "height=100", "width=65", "split=45", "ear_spacing=45", "ear_splay=25", "fold=none", "feet=none", "tail=false", "inner_ear=0"],
    ["variant=egg", "height=220", "width=40", "split=35", "ear_spacing=20", "fold=left", "fold_angle=90", "ear_fit=0.1"],
    ["variant=round", "height=100", "belly=45", "belly_at=28", "neck=35", "head=60", "head_top=85", "chin=30", "ear_length=30", "fold=both", "fold_angle=60", "base=40", "tail_support=true"],
    ["variant=round", "height=220", "belly=65", "belly_at=38", "neck=60", "head=85", "head_top=115", "chin=45", "wall=2.4", "ear_length=60", "ear_width=45", "base=80"],
    ["variant=round", "height=150", "belly=65", "belly_at=40", "neck=35"],
    ["variant=round", "height=100", "belly=65", "belly_at=28", "neck=60", "head=85", "chin=45", "ear_spacing=45", "feet=feet", "tail=false"],
    ["variant=round", "height=220", "belly=45", "belly_at=38", "neck=35", "head=60", "head_top=115", "ear_spacing=20", "ear_splay=25", "fold=right", "fold_at=75"],
    ["variant=egg", "feet=legs"],
    ["variant=round", "feet=legs", "height=100", "belly=45", "base=40", "tail_support=true"],
    ["variant=egg", "feet=legs", "height=220", "width=65", "base=80", "pad_filament=0"],
  ];
  const rows = ["| Config | bunny | lower / lid as printed mm; ear mm | g | plate mm | overhang ledges | lower / lid / ears / fit s | build s | result |",
    "|---|---|---|---|---|---|---|---|---|"];
  let failures = 0;
  for (const c of configs) {
    let line;
    try {
      line = execFileSync(process.execPath, [fileURLToPath(import.meta.url), ...c], { encoding: "utf8", maxBuffer: 1 << 26 }).split("\n").find((l) => l.startsWith("|"));
    } catch (e) {
      line = String(e.stdout ?? "").split("\n").find((l) => l.startsWith("|"));
    }
    line ??= `| ${c.join(" ")} | - | - | - | - | - | - | - | FAILED: process crashed |`;
    if (!line.endsWith("| ok |")) failures++;
    rows.push(line);
    console.log(line);
  }
  const outFile = new URL("../../export/web/bunny_sweep.md", import.meta.url);
  fs.mkdirSync(new URL(".", outFile), { recursive: true });
  fs.writeFileSync(outFile, `# Easter bunny sweep\n\n${configs.length} configurations, ${failures} problem(s).\n\n${rows.join("\n")}\n`);
  console.log(`done: ${configs.length} configurations, ${failures} problem(s)`);
  process.exitCode = failures ? 1 : 0;
} else if (main) {
  await one(args);
}
