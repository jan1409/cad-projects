// The generator's drill templates (src/jigs.js) against the SolidCraft master of the fittings (body "Bohrschablone", built at
// x + 200 with jx, jy), by exact booleans: the volume of each one outside the other. Several overhangs (side, front / back).
// Writes the generator's templates as STLs into ../../export/jigs/ (for the print checks of fittings_gen/check.py --jigs).
// Usage: node jig_check.mjs [table_fittings.sc]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { jigSolid } from "../src/jigs.js";

const here = path.dirname(fileURLToPath(import.meta.url)), CLI = "C:/Program Files/SolidCraft/solidcraft-cli.exe";
const sc = process.argv[2] ?? path.join(here, "../../export/table_fittings.sc"), outDir = path.join(here, "../../export/jigs");
const R = await import("replicad");
const { default: opencascade } = await import("replicad-opencascadejs"), wasm = fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm"));
R.setOC(await opencascade({ locateFile: () => wasm }));
const spec = JSON.parse(fs.readFileSync(path.join(here, "../../spec/table_params.json"), "utf8")), geo = { p: spec.shape.p, S: spec.shape };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "jig-check-"));
fs.mkdirSync(outDir, { recursive: true });
const volume = (s) => {
  const oc = R.getOC(), props = new oc.GProp_GProps();
  oc.BRepGProp.VolumePropertiesGK(s.wrapped, props, 1e-9, false, false, false, false, false);
  const m = props.Mass();
  props.delete();
  return m;
};
let fails = 0;
for (const [sx, sy] of [[0, 0], [6, 17], [8, 30], [0, 17], [3, 0], [17, 6]]) {
  const script = path.join(tmp, "s.json"), step = path.join(tmp, "o.step");
  fs.writeFileSync(script, JSON.stringify({ commands: [{ command: "parameters.change", params: { changes: { jx: `${sx} mm`, jy: `${sy} mm` } } }] }));
  execFileSync(CLI, ["run", script, "--in", sc, "--out", step, "--quiet"]);
  const all = await R.importSTEP(new Blob([fs.readFileSync(step)]));
  const mine = jigSolid(R, geo, { sx, sy, hand: "" }).translate([200, 0, 0]), box = mine.boundingBox;
  // the master's solid whose box matches the template's
  let found = null;
  for (const s of [...R.iterTopo(all.wrapped, "solid")].map((w) => R.cast(w))) {
    const b = s.boundingBox;
    if ([0, 1, 2].every((i) => Math.abs(b.bounds[0][i] - box.bounds[0][i]) < 0.01 && Math.abs(b.bounds[1][i] - box.bounds[1][i]) < 0.01)) found = s;
  }
  let msg;
  if (!found) msg = "no solid of the master in its box";
  else {
    const a = volume(mine.clone().cut(found.clone())), b = volume(found.clone().cut(mine.clone())), v = volume(mine);
    msg = `${v.toFixed(1)} mm³, generator outside the master ${a.toFixed(4)}, master outside the generator ${b.toFixed(4)} mm³`;
    if (a > 0.01 || b > 0.01) found = null;
  }
  for (const hand of ["", "right"]) {
    const blob = jigSolid(R, geo, { sx, sy, hand }).blobSTL({ tolerance: 0.01, angularTolerance: 0.05, binary: true });
    fs.writeFileSync(path.join(outDir, `drill_template_${sx}_${sy}${hand && "_right"}.stl`), Buffer.from(await blob.arrayBuffer()));
  }
  console.log(found ? "ok  " : "FAIL", `side ${sx}, front ${sy}:`, msg);
  fails += !found;
}
fs.rmSync(tmp, { recursive: true });
console.log(fails ? `${fails} failed` : "all ok");
process.exit(fails ? 1 : 0);
