// A battery layout of battery_params.json "layouts" in the closed Rugged Case (6 x 5 x z): exact intersections of the
// boxes and of maximum-size cells with the case base, the lid and the window, plus the play of the cells (lifted until
// they touch). For a case other than 6 high it also checks that lid, window, latch and seal are the 6-high ones moved
// up (Jan keeps his lid and reprints only the base).
//   node node/battery_case_fit.mjs [stand7|lie6] [--window-t 1.6]   -> ../export/battery/case_fit_<layout>.md
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import opencascade from "replicad-opencascadejs";
import * as R from "replicad";
import { makeCase } from "../src/case.js";
import { partEnv, makePart, cellSolids } from "../src/battery.js";

const wasm = fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm"));
R.setOC(await opencascade({ locateFile: () => wasm }));
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../../spec/${f}`, import.meta.url)));
const caseSpec = read("case_params.json"), binSpec = read("bin_params.json"), spec = read("battery_params.json");
const args = process.argv.slice(2);
const wt = args.includes("--window-t") ? Number(args[args.indexOf("--window-t") + 1]) : spec.case.window_t;
const name = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--window-t") ?? "stand7";
const layout = spec.layouts[name];
if (!layout) throw new Error(`unknown layout ${name}`);
const zc = layout.z_count;

const t0 = Date.now();
const caseIn = { ...spec.case, z_count: zc, window_t: wt };
const kase = makeCase(R, caseSpec, caseIn);
const lid = kase.lid(), base = kase.base(), win = kase.window();
console.log(`case 6 x 5 x ${zc} built in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
const vol = (a, b) => { try { return R.measureVolume(a.clone().intersect(b.clone())); } catch { return NaN; } };
const at = (s, x, y, z) => s.clone().translate(x, y, z);
const rows = [], notes = [];
const row = (what, v, expect = "free") => {
  const ok = expect === "free" ? v < 0.001 : expect === "same" ? Math.abs(v) < 0.01 : v > 0.001;
  rows.push(`| ${what} | ${v.toFixed(3)} | ${expect} | ${ok ? "ok" : "FAIL"} |`);
  console.log(rows.at(-1));
};
const note = (s) => { notes.push(`- ${s}`); console.log(s); };

// the lid and its parts do not depend on the height: compare with the 6-high case moved up
if (zc !== 6) {
  const k6 = makeCase(R, caseSpec, { ...caseIn, z_count: 6 }), dz = 7 * (zc - 6);
  for (const [part, a, b] of [["lid", lid, k6.lid()], ["window", win, k6.window()], ["latch", kase.latch(), k6.latch()],
    ["seal", kase.seal(), k6.seal()]]) {
    // exact: both differences empty (volumes of intersections are integrated, ±0.1 mm³ on the lid's rounds)
    const b6 = at(b, 0, 0, dz), cutVol = (p, q) => { try { return R.measureVolume(p.clone().cut(q.clone())); } catch { return NaN; } };
    row(`${part}: ${zc}-high vs 6-high moved up ${dz} (both differences, volume ${R.measureVolume(a).toFixed(1)})`,
      cutVol(a, b6) + cutVol(b6, a), "same");
  }
}

// parts in the case frame, lifted 0.01 (free) and as placed (for the cells)
const placed = []; // { part, env, box, z }
for (const [part, x, y, zIn] of layout.parts) {
  const env = partEnv(spec, binSpec, part, { case_z: zc });
  if (!env.ok) throw new Error(`${part}: ${env.problems.map((p) => p.text).join("; ")}`);
  const z = zIn === "seat" ? placed.at(-1).z + placed.at(-1).env.seat : zIn;
  const box = at(makePart(R, spec, binSpec, env).box(), x, y, z);
  placed.push({ part, env, box, x, y, z });
}
const label = (p) => `${p.part}${p.z ? ` (z ${p.z.toFixed(2)})` : ""}`;
for (const p of placed) {
  const lifted = at(p.box, 0, 0, 0.01);
  row(`${label(p)} ∩ lid`, vol(lifted, lid));
  row(`${label(p)} ∩ base`, vol(lifted, base));
  for (const q of placed) if (q !== p && q.z < p.z && q.x === p.x && q.y === p.y) { // the part it stands on
    row(`${label(p)} ∩ ${label(q)} (standing on its lip)`, vol(p.box, q.box));
    row(`${label(p)} ∩ ${label(q)}, 0.06 lower`, vol(at(p.box, 0, 0, -0.06), q.box), "touches");
  }
}
// cells: free in their box, and how far they lift until they touch the lid, the window or a box above
for (const p of placed) {
  if (p.env.kind === "bin") continue;
  const cells = R.makeCompound(cellSolids(R, p.env)).translate(p.x, p.y, p.z);
  const above = [lid, win, ...placed.filter((q) => q.z > p.z).map((q) => q.box)];
  row(`${label(p)}: ${p.env.count} ${p.env.cell} ∩ own box`, vol(cells, p.box));
  row(`${label(p)}: ${p.env.count} ${p.env.cell} ∩ lid, window, boxes above`, Math.max(...above.map((o) => vol(cells, o))));
  let d = 0.05;
  for (; d <= 12; d += 0.05) if (above.some((o) => vol(at(cells, 0, 0, d), o) > 0.001)) break;
  const depth = p.env.kind === "stand" ? p.env.F - p.env.floorMax : p.env.F - p.env.zt; // the shallowest pocket
  note(`${label(p)}: the ${p.env.cell} cells touch the lid or a box above when lifted ${d.toFixed(2)} mm; ` +
    `their ${p.env.kind === "stand" ? "pockets" : "troughs"} are ${depth.toFixed(2)} deep${p.env.kind === "stand" && p.env.floorMax > p.env.floorZ ? " or more" : ""}`);
}

const out = new URL(`../../export/battery/case_fit_${name}.md`, import.meta.url);
fs.writeFileSync(out, [`# Battery layout ${name} in a closed 6 × 5 × ${zc} Rugged Case (window ${wt} mm)`, "",
  "| Check | mm³ | Expected | Result |", "|---|---|---|---|", ...rows, "", ...notes, ""].join("\n"));
const fails = rows.filter((r) => r.endsWith("FAIL |")).length;
console.log(`${fails ? `${fails} FAILED` : "all ok"} in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${fileURLToPath(out)}`);
process.exitCode = fails ? 1 : 0;
