// The printed wall brackets (src/jigs.js anchorSolid) for several tables: box, volume (profile × width less the two teardrop
// holes, exactly) and each hole's place (the volume left in a small box round it). Writes them as STLs into ../../export/jigs/
// for the print checks of ../../solidcraft/fittings_gen/check.py --jigs (overhangs, PrusaSlicer without supports).
// Usage: node anchor_check.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ANCHOR_HOLES, anchorPrints, anchorSolid } from "../src/jigs.js";
import { tableEnv } from "../src/table.js";

const here = path.dirname(fileURLToPath(import.meta.url)), outDir = path.join(here, "../../export/jigs");
const R = await import("replicad");
const { default: opencascade } = await import("replicad-opencascadejs"), wasm = fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm"));
R.setOC(await opencascade({ locateFile: () => wasm }));
const spec = JSON.parse(fs.readFileSync(path.join(here, "../../spec/table_params.json"), "utf8"));
const defaults = Object.fromEntries(Object.entries(spec.parameters).map(([k, p]) => [k, p.default]));
const printer = spec.presets.find((p) => p.id === "printer").set;
fs.mkdirSync(outDir, { recursive: true });
const volume = (s) => {
  const oc = R.getOC(), props = new oc.GProp_GProps();
  oc.BRepGProp.VolumePropertiesGK(s.wrapped, props, 1e-9, false, false, false, false, false);
  const m = props.Mass();
  props.delete();
  return m;
};
const area = (p) => Math.abs(p.reduce((a, [x, y], i) => a + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0)) / 2;
// the teardrop's outline as the generator draws it (37 points round, the tip)
const drop = (d) => [...Array.from({ length: 37 }, (_, k) => { const a = ((135 + (270 * k) / 36) * Math.PI) / 180; return [(d / 2) * Math.cos(a), (d / 2) * Math.sin(a)]; }), [0, (d / 2) * Math.SQRT2]];
const CASES = [{}, { gap: 0 }, { gap: 100 }, { tp: 21 }, { tp: 15, gap: 5 }, { low: true, wall: "wood", tw: 8, top_over: false }, { low: true, wall: "acrylic" },
  { top: true, hu: 600, ta: 6 }, { top_plate: false }, { shelf: false, H: 900 }];
let fails = 0;
for (const c of CASES) {
  const env = tableEnv(spec, { ...defaults, ...printer, ...c });
  if (!env.ok) { console.log("FAIL", JSON.stringify(c), env.problems.map((p) => p.code)); fails++; continue; }
  const [d] = anchorPrints(env), s = anchorSolid(R, d), b = s.boundingBox.bounds, { t, up, w, reach } = d;
  const want = area(d.poly) * w - area(drop(ANCHOR_HOLES.screw)) * t - area(drop(ANCHOR_HOLES.wall)) * t, v = volume(s);
  const zw = t + (up - t) / 2 + 4; // the wall hole's middle above the surface
  // the material left in a box round each hole: the box less the hole
  const near = (lo, hi) => volume(s.clone().intersect(R.makeBaseBox(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]).translate([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]])));
  const screw = near([-5, 0, w / 2 - 6], [5, t, w / 2 + 6]), screwWant = 10 * t * 12 - area(drop(ANCHOR_HOLES.screw)) * t;
  const wallH = near([reach - t, zw - 5, w / 2 - 6], [reach, zw + 5, w / 2 + 6]), wallWant = 10 * t * 12 - area(drop(ANCHOR_HOLES.wall)) * t;
  const boxOk = [[-20, 0, 0], [reach, up, w]].every((q, i) => q.every((x, j) => Math.abs(b[i][j] - x) < 1e-3));
  const ok = boxOk && Math.abs(v - want) < 0.05 && Math.abs(screw - screwWant) < 0.05 && Math.abs(wallH - wallWant) < 0.05;
  const name = `wall_bracket_${Object.entries(c).map(([k, x]) => `${k}${x}`).join("_") || "default"}.stl`;
  fs.writeFileSync(path.join(outDir, name), Buffer.from(await s.blobSTL({ tolerance: 0.01, angularTolerance: 0.05, binary: true }).arrayBuffer()));
  console.log(ok ? "ok  " : "FAIL", JSON.stringify(c), `reach ${reach.toFixed(1)} mm, ${v.toFixed(1)} mm³ (${want.toFixed(1)}), holes ${screw.toFixed(1)}/${screwWant.toFixed(1)} ${wallH.toFixed(1)}/${wallWant.toFixed(1)}${boxOk ? "" : ", box " + JSON.stringify(b)}`);
  fails += !ok;
}
console.log(fails ? `${fails} failed` : "all ok");
process.exit(fails ? 1 : 0);
