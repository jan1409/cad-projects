// One case of bunny_check.mjs: build the four bodies with src/bunny.js (with legs also the eight leg bodies of
// src/bunny_legs.js, the pads apart as in the master) and hold them against SolidCraft's STEP of the assembled bunny
// (Easter/export/bunny_h2/<case>/assembled/bunny_<case>.step, check_print.py's export).
// Booleans between two solids whose faces coincide within microns (our Bézier pieces against SolidCraft's fit splines)
// break down in OpenCascade (empty or whole results, minutes per cut, fuzzy values crash), and volumes of pieces cut
// off SolidCraft's bodies carry up to ±3 mm³ of noise per 45° sector (its STEP, or the booleans on it). So the bodies
// are compared without booleans:
//   - exact integrals (BRepGProp, Gauss-Kronrod to 1e-9): volume and surface area within 0.2 mm³ (mm²) + 1e-5 of the
//     volume (the egg's tolerance), centre of mass and the moments of inertia about 6 axes within that times the body's
//     size (its first power for the centre's moment, its square for the inertia)
//   - the deviation both ways (a Hausdorff distance on samples): points that lie exactly on one body's boundary (its
//     B-rep vertices and every k-th node of its mesh, about 600) and their distance to the other body's boundary, at
//     most DEV
//   node node/bunny_check_case.mjs <case> [--keep]   (--keep: STLs of both bodies into export/web/bunny_check/<case>/)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import opencascade from "replicad-opencascadejs";
import * as R from "replicad";
import { spec, CASES, caseInputs } from "./bunny_cases.mjs";
import { bunnyEnv, makeLower, makeLid, makeEar, lidOuter, earToBody, soleY } from "../src/bunny.js";
import { legSolids } from "../src/bunny_legs.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXPORT = path.resolve(HERE, "../../export");
const wasm = fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm"));
const oc = await opencascade({ locateFile: () => wasm });
R.setOC(oc);

const [name] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const keep = process.argv.includes("--keep");
if (!CASES[name]) throw new Error(`unknown case ${name}`);
const env = bunnyEnv(spec, caseInputs(...CASES[name]));
const stepFile = path.join(EXPORT, "bunny_h2", name, "assembled", `bunny_${name}.step`);
const step = await R.importSTEP(new Blob([fs.readFileSync(stepFile)]));
const solids = [...R.iterTopo(step.wrapped, "solid")].map((s) => R.cast(s));

// the legs (the pads apart, as the master's bodies Ballen_*), by name
const tl0 = performance.now();
const legs = env.legs ? legSolids(R, env, { padsApart: true }) : [];
const tl1 = performance.now();
const centre = (s) => { const [lo, hi] = s.boundingBox.bounds; return lo.map((x, i) => (x + hi[i]) / 2); };
const legAt = legs.filter((l) => !l.name.startsWith("Ballen")).map((l) => [l.name, centre(l.solid)]);

// SolidCraft's bodies by place: the pads lie wholly beyond the sole (a body of four separate domes per paw: four
// solids in the STEP, taken together), a leg's other bodies where ours are (the box's centre within 1 mm), the lower
// part stands on z = 0, the ears reach above the lid on +-X
const ref = {}, pads = {};
for (const s of solids) {
  const [lo, hi] = s.boundingBox.bounds, cx = (lo[0] + hi[0]) / 2, c = centre(s);
  if (env.legs && hi[1] <= soleY(env) + 0.01) {
    (pads[cx > 0 ? "Ballen_rechts" : "Ballen_links"] ??= []).push(s);
    continue;
  }
  const leg = legAt.find(([, q]) => Math.hypot(...q.map((x, i) => x - c[i])) < 1);
  const part = leg ? leg[0] : lo[2] < 1 ? "lower" : Math.abs(cx) > env.b / 3 ? (cx > 0 ? "ear_right" : "ear_left") : "lid";
  if (ref[part]) throw new Error(`${name}: two solids taken for ${part}`);
  ref[part] = s;
}
for (const [part, list] of Object.entries(pads)) {
  if (list.length !== env.leg.pads.length) throw new Error(`${name}: ${list.length} solids taken for ${part} (${env.leg.pads.length} pads)`);
  ref[part] = R.makeCompound(list);
}

const t0 = performance.now(), built = {};
built.lower = makeLower(R, env);
const t1 = performance.now();
built.lid = makeLid(R, env);
const t2 = performance.now();
const hull = lidOuter(R, env);
// the ears as the master has them: the dish without its rounds (bunny_spec.md "Dish in the master"), the fold's
// triangles with their sliver ridges ("Fold")
for (const [part, side] of [["ear_right", 1], ["ear_left", -1]]) built[part] = earToBody(env, side, makeEar(R, env, side, hull, { dishRounds: false, masterFold: true }));
const t3 = performance.now();

// volume, centre of mass, surface area, moments of inertia about 6 axes through the point o (the reference's centre: the
// three axes and three diagonals, which fix the whole inertia tensor)
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1]];
function integrals(solid, o = null) {
  const pv = new oc.GProp_GProps(), ps = new oc.GProp_GProps();
  oc.BRepGProp.VolumePropertiesGK(solid.wrapped, pv, 1e-9, false, false, true, true, false); // centre and inertia too
  oc.BRepGProp.SurfaceProperties(solid.wrapped, ps, 1e-9, false);
  const c = pv.CentreOfMass(), centre = [c.X(), c.Y(), c.Z()];
  const I = AXES.map((d) => { const ax = R.makeAx1(o ?? centre, d), m = pv.MomentOfInertia(ax); ax.delete(); return m; });
  const out = { v: pv.Mass(), a: ps.Mass(), c: centre, I };
  for (const x of [pv, ps, c]) x.delete();
  return out;
}
const volume = (solid) => {
  const p = new oc.GProp_GProps();
  oc.BRepGProp.VolumePropertiesGK(solid.wrapped, p, 1e-9, false, false, false, false, false);
  const v = p.Mass();
  p.delete();
  return v;
};
// points exactly on a body's boundary: its B-rep vertices and every k-th node of its mesh (about n in all)
function boundaryPoints(solid, n = 600) {
  const pts = [...R.iterTopo(solid.wrapped, "vertex")].map((v) => { const p = oc.BRep_Tool.Pnt(v); const q = [p.X(), p.Y(), p.Z()]; p.delete(); return q; });
  const m = solid.mesh({ tolerance: 0.05, angularTolerance: 0.2 }), nv = m.vertices.length / 3, step = Math.max(1, Math.floor(nv / Math.max(1, n - pts.length)));
  for (let i = 0; i < nv; i += step) pts.push([m.vertices[3 * i], m.vertices[3 * i + 1], m.vertices[3 * i + 2]]);
  return pts;
}
// the largest distance from the points to the boundary of a solid (its faces), and where. The distance solver can miss
// a spline face's nearest point for one exact point (egg, right ear, 2026-12-09: 129 µm there, 0–0.9 µm 1 µm beside
// it). It never reports less than the true distance, and the distance changes by at most the step: a point over DEV
// is measured again 1 µm beside it along the axes, d(p) ≤ d(q) + 1 µm
function deviation(pts, solid) {
  const faces = R.makeCompound([...R.iterTopo(solid.wrapped, "face")].map((f) => R.cast(f))), q = new R.DistanceQuery(faces);
  const dist = (p) => { const v = R.makeVertex(p), d = q.distanceTo(v); v.delete(); return d; };
  let worst = [0, null];
  for (const p of pts) {
    let d = dist(p);
    for (let k = 0; k < 6 && d > DEV; k++) {
      const p2 = p.slice();
      p2[k % 3] += k < 3 ? 1e-3 : -1e-3;
      d = Math.min(d, dist(p2) + 1e-3);
    }
    if (d > worst[0]) worst = [d, p];
  }
  q.delete();
  return worst;
}
const DEV = 0.005; // mm

let fails = 0;
const rows = [];
for (const l of legs) built[l.name] = l.solid;
for (const part of ["lower", "lid", "ear_right", "ear_left", ...legs.map((l) => l.name)]) {
  const a = built[part], b = ref[part];
  if (!b) { rows.push(`FAIL ${part}: not in the STEP`); fails++; continue; }
  const B = integrals(b), A = integrals(a, B.c), bb = b.boundingBox.bounds;
  const L = Math.hypot(...bb[1].map((x, i) => x - bb[0][i])), tol = 0.2 + 1e-5 * B.v;
  const dc = Math.hypot(...A.c.map((x, i) => x - B.c[i])) * B.v; // first moment, mm⁴
  const dI = Math.max(...A.I.map((x, i) => Math.abs(x - B.I[i]))); // mm⁵
  const [d1, p1] = deviation(boundaryPoints(a), b), [d2, p2] = deviation(boundaryPoints(b), a);
  const checks = [["volume", Math.abs(A.v - B.v), tol], ["area", Math.abs(A.a - B.a), tol], ["centre", dc, tol * L],
    ["inertia", dI, tol * L * L], ["js→sc", d1, DEV], ["sc→js", d2, DEV]];
  const bad = checks.filter(([, d, lim]) => !(d <= lim));
  if (bad.length) fails++;
  if (bad.length) for (const [tag, d, p] of [["js→sc", d1, p1], ["sc→js", d2, p2]]) if (d > DEV) console.log(`  ${part} ${tag} ${(1000 * d).toFixed(1)} µm at ${p.map((x) => x.toFixed(2))}`);
  rows.push(`${bad.length ? "FAIL" : "ok  "} ${part.padEnd(14)} V ${A.v.toFixed(2).padStart(9)} (${(A.v - B.v).toFixed(3)})  ` +
    checks.map(([k, d, lim]) => `${k} ${(d / lim).toFixed(3)}`).join("  ") + "  (share of the tolerance)");
  if (keep) {
    const dir = path.join(EXPORT, "web", "bunny_check", name);
    fs.mkdirSync(dir, { recursive: true });
    for (const [tag, s] of [["js", a], ["sc", b]]) {
      fs.writeFileSync(path.join(dir, `${part}_${tag}.stl`), Buffer.from(await s.blobSTL({ tolerance: 0.01, angularTolerance: 0.1, binary: true }).arrayBuffer()));
    }
  }
}
const t4 = performance.now();
console.log(`${name}: built in ${((t3 - t0) / 1000).toFixed(1)} s (lower ${((t1 - t0) / 1000).toFixed(1)}, lid ${((t2 - t1) / 1000).toFixed(1)}, ears ${((t3 - t2) / 1000).toFixed(1)}${legs.length ? `, legs ${((tl1 - tl0) / 1000).toFixed(1)}` : ""}), compared in ${((t4 - t3) / 1000).toFixed(1)} s`);
for (const r of rows) console.log("  " + r);
process.exit(fails ? 1 : 0);
