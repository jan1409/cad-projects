// Easter egg headless: build one configuration and check the print files.
//   - the egg can be built (eggProblems); both halves and both fit rings build; every welded mesh is closed and its
//     volume within 0.2 % of the exact B-rep volume; every part lies on z = 0 at its computed height, no wider than the egg
//   - overhangs as printed: no down-facing triangle leans more than aov + 2° from vertical (the tessellation: triangles of
//     the 45° foot cones between the fins come out at up to 46.4°), except on the bed and on ledges narrower than one line
//     (LEDGE: the detent bumps stand 0.5 mm into the groove); no convex edge between two down-facing triangles leans
//     more than acl + 1° (the fins' leading edges on the foot cone)
//   - the 3MF reads back (both halves, the lid painted with filament 2) and both halves lie on a 256 mm bed apart
//   node node/egg_build.mjs [height=100] [width=75] [split=42] [wall=1.6] [pattern=fins] [fins=36] [twist=110]
//                           [fin_width=2] [depth=2.5] [--out dir]
//   (--out writes the STL per half and per fit ring, the 3MF for Bambu Studio and PrusaSlicer and the fit test's 3MF)
//   node node/egg_build.mjs --sweep     -> ../../export/web/egg_sweep.md (corners of the range)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import opencascade from "replicad-opencascadejs";
import * as R from "replicad";
import { zipSync, unzipSync, strFromU8 } from "fflate";
import { eggEnv, eggTag, eggProblems, eggNotes, makeHalf, fitRing, printLift, liftMesh, printSizes, plateObjects, meshBox, BED } from "../src/egg.js";
import { weld, meshStats, threemfEntries, stlBytes, paintCode } from "../src/paint3mf.js";

const spec = JSON.parse(fs.readFileSync(new URL("../../spec/egg_params.json", import.meta.url)));
const P = spec.parameters;
const KEYS = Object.keys(P).filter((k) => k !== "slicer");
export const MESH = { tolerance: 0.01, angularTolerance: 0.1 };
const deg = Math.PI / 180;
const LEDGE = 0.6; // mm: a down-facing ledge at most this wide prints without support (about one line)

export function inputsFrom(pairs) {
  const inputs = Object.fromEntries(KEYS.map((k) => [k, P[k].default]));
  for (const pair of pairs) {
    const k = pair.slice(0, pair.indexOf("=")), v = pair.slice(pair.indexOf("=") + 1);
    if (!KEYS.includes(k)) throw new Error(`unknown parameter ${k}`);
    inputs[k] = P[k].type === "text" ? v.replace(/\\n/g, "\n") : P[k].type === "choice" && typeof P[k].default === "string" ? v : Number(v);
    if (P[k].type === "choice" && !P[k].options.some(([o]) => o === inputs[k])) throw new Error(`${k}=${v} is not one of ${P[k].options.map(([o]) => o)}`);
  }
  return inputs;
}

// exact volume of a B-rep (replicad's measureVolume integrates curved faces coarsely)
const exactVolume = (oc, solid) => {
  const props = new oc.GProp_GProps();
  oc.BRepGProp.VolumePropertiesGK(solid.wrapped, props, 1e-9, false, false, false, false, false);
  const v = props.Mass();
  props.delete();
  return v;
};

// down-facing triangles of a mesh (as it prints) that lean more than lim degrees from vertical, off the bed, grouped
// into patches (sharing a vertex); a patch counts when it is wider than LEDGE: its extent in x-y across its long axis
export function overhangs(mesh, lim, zBed = 0) {
  const { pos, tri } = mesh, nt = tri.length / 3, smin = -Math.sin(lim * deg), bad = [];
  let worst = 0;
  for (let f = 0; f < nt; f++) {
    const [p, q, r] = [3 * tri[3 * f], 3 * tri[3 * f + 1], 3 * tri[3 * f + 2]];
    if (Math.max(pos[p + 2], pos[q + 2], pos[r + 2]) < zBed + 1e-6) continue; // on the bed
    const ux = pos[q] - pos[p], uy = pos[q + 1] - pos[p + 1], uz = pos[q + 2] - pos[p + 2];
    const vx = pos[r] - pos[p], vy = pos[r + 1] - pos[p + 1], vz = pos[r + 2] - pos[p + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
    if (len < 1e-12) continue;
    if (nz / len < smin) { bad.push(f); worst = Math.max(worst, Math.asin(-nz / len) / deg); }
  }
  const parent = new Map(bad.map((f) => [f, f]));
  const find = (f) => { while (parent.get(f) !== f) { parent.set(f, parent.get(parent.get(f))); f = parent.get(f); } return f; };
  const byVertex = new Map();
  for (const f of bad) for (let c = 0; c < 3; c++) {
    const v = tri[3 * f + c], g = byVertex.get(v);
    if (g === undefined) byVertex.set(v, f); else parent.set(find(f), find(g));
  }
  const patches = new Map(); // root -> vertex ids
  for (const f of bad) {
    const root = find(f), set = patches.get(root) ?? new Set();
    for (let c = 0; c < 3; c++) set.add(tri[3 * f + c]);
    patches.set(root, set);
  }
  const wide = [];
  for (const set of patches.values()) {
    const v = [...set], n = v.length;
    let mx = 0, my = 0, z0 = Infinity, z1 = -Infinity;
    for (const i of v) { mx += pos[3 * i] / n; my += pos[3 * i + 1] / n; z0 = Math.min(z0, pos[3 * i + 2]); z1 = Math.max(z1, pos[3 * i + 2]); }
    let sxx = 0, sxy = 0, syy = 0;
    for (const i of v) { const dx = pos[3 * i] - mx, dy = pos[3 * i + 1] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
    const a = 0.5 * Math.atan2(2 * sxy, sxx - syy) + Math.PI / 2; // the minor axis
    let lo = Infinity, hi = -Infinity;
    for (const i of v) { const w = (pos[3 * i] - mx) * Math.cos(a) + (pos[3 * i + 1] - my) * Math.sin(a); lo = Math.min(lo, w); hi = Math.max(hi, w); }
    if (hi - lo > LEDGE) wide.push({ width: hi - lo, z0, z1 });
  }
  return { triangles: bad.length, patches: patches.size, wide, worst };
}

// convex sharp edges between two down-facing triangles (the fins' leading edges, where a side face meets the envelope)
// that lean more than lim degrees from vertical, off the bed; edges under 0.05 mm are tessellation noise
export function edgeLeans(mesh, lim) {
  const { pos, tri } = mesh, nt = tri.length / 3, n = new Float64Array(tri.length);
  for (let f = 0; f < nt; f++) {
    const [p, q, r] = [3 * tri[3 * f], 3 * tri[3 * f + 1], 3 * tri[3 * f + 2]];
    const ux = pos[q] - pos[p], uy = pos[q + 1] - pos[p + 1], uz = pos[q + 2] - pos[p + 2];
    const vx = pos[r] - pos[p], vy = pos[r + 1] - pos[p + 1], vz = pos[r + 2] - pos[p + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz) || 1;
    n.set([nx / len, ny / len, nz / len], 3 * f);
  }
  const seen = new Map(), sharp = Math.cos(20 * deg);
  let count = 0, worst = 0;
  for (let f = 0; f < nt; f++) for (let c = 0; c < 3; c++) {
    const u = tri[3 * f + c], v = tri[3 * f + ((c + 1) % 3)], w = tri[3 * f + ((c + 2) % 3)];
    const key = u < v ? `${u},${v}` : `${v},${u}`, other = seen.get(key);
    if (!other) { seen.set(key, [f, w]); continue; }
    const [g, w2] = other;
    if (n[3 * f + 2] > -0.02 || n[3 * g + 2] > -0.02) continue; // both faces down-facing
    if (n[3 * f] * n[3 * g] + n[3 * f + 1] * n[3 * g + 1] + n[3 * f + 2] * n[3 * g + 2] > sharp) continue; // a smooth surface
    const dx = pos[3 * w] - pos[3 * u], dy = pos[3 * w + 1] - pos[3 * u + 1], dz = pos[3 * w + 2] - pos[3 * u + 2];
    if (n[3 * g] * dx + n[3 * g + 1] * dy + n[3 * g + 2] * dz > -1e-9) continue; // concave
    const ex = pos[3 * v] - pos[3 * u], ey = pos[3 * v + 1] - pos[3 * u + 1], ez = pos[3 * v + 2] - pos[3 * u + 2], el = Math.hypot(ex, ey, ez);
    if (el < 0.05 || Math.max(pos[3 * u + 2], pos[3 * v + 2]) < 1e-6) continue;
    const lean = Math.acos(Math.min(1, Math.abs(ez) / el)) / deg;
    if (lean > lim) { count++; worst = Math.max(worst, lean); }
  }
  return { count, worst };
}

async function one(args) {
  const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : null;
  const inputs = inputsFrom(args.filter((a) => a.includes("=")));
  const env = eggEnv(spec, inputs);
  const tag = `${eggTag(env)}_k${inputs.width}_s${inputs.split}_t${inputs.wall}${env.finned ? `_w${env.wf}_d${env.d}` : ""}`;
  const wasm = fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm"));
  const oc = await opencascade({ locateFile: () => wasm });
  R.setOC(oc);
  const t0 = Date.now();
  let cells = ["-", "-", "-", "-", "-"], result = "ok";
  try {
    const bad = [];
    const problems = eggProblems(env);
    if (problems.length) bad.push(`cannot be built (${problems.join(", ")})`);
    const notes = eggNotes(env);
    const sz = printSizes(env), meshes = {}, times = {};
    let grams = 0;
    const ovh = [];
    for (const half of ["lower", "lid"]) {
      const t1 = Date.now();
      const solid = makeHalf(R, env, half);
      times[half] = (Date.now() - t1) / 1000;
      for (const [part, s] of [[half, solid], [`fit_${half}`, fitRing(R, env, half, solid)]]) {
        const m = s.mesh(MESH), w = liftMesh(weld(m.vertices, m.triangles), printLift(env, part));
        const st = meshStats(w), vol = exactVolume(oc, s);
        meshes[part] = w;
        if (st.open) bad.push(`${part}: ${st.open} open edges`);
        if (Math.abs(st.volume - vol) > 0.002 * vol) bad.push(`${part}: mesh volume ${st.volume.toFixed(1)} vs B-rep ${vol.toFixed(1)}`);
        if (Math.abs(st.bbox[0][2]) > 1e-6) bad.push(`${part}: starts at z ${st.bbox[0][2]}`);
        const width = Math.max(st.bbox[1][0] - st.bbox[0][0], st.bbox[1][1] - st.bbox[0][1]);
        if (width > 2 * env.b + 1e-3) bad.push(`${part}: ${width.toFixed(3)} wide, the egg ${(2 * env.b).toFixed(3)}`);
        if (part === half && Math.abs(st.bbox[1][2] - sz[half][2]) > 1e-3) bad.push(`${part}: ${st.bbox[1][2].toFixed(3)} tall, expected ${sz[half][2].toFixed(3)}`);
        const o = overhangs(w, spec.shape.aov + 2);
        if (o.wide.length) {
          const z = o.wide.map((b) => `${b.z0.toFixed(1)}-${b.z1.toFixed(1)} (${b.width.toFixed(2)} wide)`).slice(0, 4).join(", ");
          bad.push(`${part}: ${o.wide.length} overhang patch(es) beyond ${spec.shape.aov}° (up to ${o.worst.toFixed(1)}°) at z ${z}`);
        }
        const ed = edgeLeans(w, spec.shape.acl + 1);
        if (ed.count) bad.push(`${part}: ${ed.count} edge(s) lean beyond ${spec.shape.acl}° (up to ${ed.worst.toFixed(1)}°)`);
        ovh.push(`${part.replace("fit_", "fit ")} ${o.patches ? `${o.patches} ledge(s) ${o.worst.toFixed(0)}°` : "0"}`);
        if (part === half) grams += (vol / 1000) * 1.24;
        s.delete();
      }
    }
    // the 3MF as the page writes it: both halves, the lid painted with filament 2
    const items = [{ mesh: meshes.lower, slot: 1, name: "lower half" }, { mesh: meshes.lid, slot: 2, name: "lid" }];
    const objects = plateObjects(items);
    const zip = zipSync(threemfEntries({ objects, flavour: "prusa" }), { level: 6 });
    const model = strFromU8(unzipSync(zip)["3D/3dmodel.model"]);
    const tris = items.reduce((s, { mesh }) => s + mesh.tri.length / 3, 0), painted = meshes.lid.tri.length / 3;
    if ((model.match(/<triangle /g) ?? []).length !== tris || (model.match(/<object /g) ?? []).length !== items.length) bad.push("3MF does not read back");
    const codes = [...model.matchAll(/slic3rpe:mmu_segmentation="([0-9A-F]+)"/g)].length;
    if (codes !== painted) bad.push(`3MF: ${codes} painted triangles, expected ${painted}`);
    if (!model.includes(`paint_color="${paintCode(2)}"`)) bad.push("3MF: no paint for filament 2");
    // both halves on the 256 mm bed, apart (round footprints: their circles)
    const fp = objects.map((o) => {
      const [lo, hi] = meshBox(o.mesh);
      return { x0: lo[0] + o.offset[0], y0: lo[1] + o.offset[1], x1: hi[0] + o.offset[0], y1: hi[1] + o.offset[1] };
    });
    for (const f of fp) if (f.x0 < 0 || f.y0 < 0 || f.x1 > BED || f.y1 > BED) bad.push(`3MF: a half leaves the ${BED} mm bed`);
    const c = fp.map((f) => [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, (f.x1 - f.x0) / 2]);
    if (Math.hypot(c[0][0] - c[1][0], c[0][1] - c[1][1]) < c[0][2] + c[1][2] + 5) bad.push("3MF: the halves touch on the bed");
    cells = [`${sz.lower[2].toFixed(1)} / ${sz.lid[2].toFixed(1)} × Ø${(2 * env.b).toFixed(1)}`, Math.round(grams).toString(),
      `${tris}`, ovh.join(", "), `${times.lower.toFixed(1)} / ${times.lid.toFixed(1)}`];
    if (notes.length) cells[0] += ` (${notes.join(", ")} lowered)`;
    if (out) {
      fs.mkdirSync(out, { recursive: true });
      const base = `easter_egg_${eggTag(env)}`;
      for (const part of ["lower", "lid", "fit_lower", "fit_lid"]) fs.writeFileSync(path.join(out, `${base}_${part}.stl`), stlBytes(meshes[part], `easter egg ${part}`));
      fs.writeFileSync(path.join(out, `${base}_prusa.3mf`), zip);
      fs.writeFileSync(path.join(out, `${base}_bambu.3mf`), zipSync(threemfEntries({ objects, flavour: "bambu" }), { level: 6 }));
      const fit = plateObjects([{ mesh: meshes.fit_lower, slot: 1, name: "collar ring" }, { mesh: meshes.fit_lid, slot: 1, name: "lid ring" }]);
      fs.writeFileSync(path.join(out, `${base}_fit_test_bambu.3mf`), zipSync(threemfEntries({ objects: fit, flavour: "bambu" }), { level: 6 }));
    }
    if (bad.length) result = bad.join(", ");
  } catch (e) {
    result = `FAILED: ${e.message}`;
  }
  console.log(`| ${tag} | ${cells.join(" | ")} | ${((Date.now() - t0) / 1000).toFixed(1)} | ${result} |`);
}

const args = process.argv.slice(2);
const main = process.argv[1] === fileURLToPath(import.meta.url); // (bunny_build.mjs imports the checks)
if (main && args[0] === "--sweep") {
  // corners of the range: size, width, split, wall, fin count (clamped at the top), twist both ways and straight
  const configs = [
    [],
    ["pattern=smooth"],
    ["height=60", "width=68", "split=40", "wall=1.2", "depth=1.5", "fins=60"],
    ["height=60", "width=82", "split=45", "fins=60", "twist=-140", "fin_width=1.6", "depth=3.5"],
    ["height=160", "width=82", "split=45", "wall=2", "fins=60", "twist=140", "fin_width=2.4", "depth=3.5"],
    ["height=160", "width=68", "split=40", "fins=12", "twist=0", "fin_width=1.6", "depth=1.5"],
    ["height=100", "fins=12", "twist=-140", "fin_width=2.4", "depth=3.5"],
    ["height=60", "width=68", "split=40", "wall=1.2", "pattern=smooth"],
    ["height=160", "width=82", "split=45", "wall=2", "pattern=smooth"],
  ];
  const rows = ["| Config | lower / lid as printed mm | g | triangles | overhang ledges | lower / lid s | build s | result |",
    "|---|---|---|---|---|---|---|---|"];
  let failures = 0;
  for (const c of configs) {
    let line;
    try {
      line = execFileSync(process.execPath, [fileURLToPath(import.meta.url), ...c], { encoding: "utf8", maxBuffer: 1 << 26 }).split("\n").find((l) => l.startsWith("|"));
    } catch {
      line = undefined;
    }
    line ??= `| ${c.join(" ")} | - | - | - | - | - | - | FAILED: process crashed |`;
    if (!line.endsWith("| ok |")) failures++;
    rows.push(line);
    console.log(line);
  }
  const outFile = new URL("../../export/web/egg_sweep.md", import.meta.url);
  fs.mkdirSync(new URL(".", outFile), { recursive: true });
  fs.writeFileSync(outFile, `# Easter egg sweep\n\n${configs.length} configurations, ${failures} problem(s).\n\n${rows.join("\n")}\n`);
  console.log(`done: ${configs.length} configurations, ${failures} problem(s)`);
  process.exitCode = failures ? 1 : 0;
} else if (main) {
  await one(args);
}
