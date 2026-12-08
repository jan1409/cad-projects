// Easter bunny: the browser port (src/bunny.js) against the SolidCraft master.
//   1. bunnyEnv against geom.derive (Easter/solidcraft/bunny_gen/env_json.py): every number both have, within 1e-6
//      (relative above 1), the fitted ones included (ear root, tongue, pocket depths, boss blocks, tail)
//   2. the four bodies against SolidCraft's STEP (solidcraft-cli export of the check_print.py cases,
//      Easter/export/bunny_h2/<case>/assembled/bunny_<case>.step, the bunny assembled), without booleans (they break
//      down on faces that coincide within microns): exact volume, area, centre and inertia within 0.2 mm³ + 1e-5 of
//      the volume, and the deviation both ways within 5 µm (bunny_check_case.mjs)
//   node node/bunny_check.mjs [case ...] [--env]    (--env: only step 1; cases: egg egg_H100 ... round_steep)
// Each case's geometry runs in its own process (the WASM heap only grows).
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const PY = path.join(ROOT, ".venv/Scripts/python.exe");
import { spec, CASES, caseInputs } from "./bunny_cases.mjs";

const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
function compare(prefix, py, js, bad) {
  let n = 0;
  for (const [k, v] of Object.entries(py)) {
    const w = js?.[k], name = prefix + k;
    if (w === undefined) continue;
    if (typeof v === "number" && typeof w === "number") { n++; if (!near(v, w)) bad.push(`${name}: geom ${v} js ${w}`); }
    else if (Array.isArray(v) && Array.isArray(w) && v.length !== w.length) { n++; bad.push(`${name}: geom ${v.length} values, js ${w.length}`); }
    else if (v && typeof v === "object" && w && typeof w === "object") n += compare(name + ".", v, w, bad); // (arrays too)
    else if (v !== null && typeof v !== "object") { n++; if (v !== w) bad.push(`${name}: geom ${v} js ${w}`); }
  }
  return n;
}

async function envCheck(names) {
  const { bunnyEnv } = await import("../src/bunny.js");
  const req = Object.fromEntries(names.map((c) => [c, { style: CASES[c][0], ...CASES[c][1] }]));
  const py = JSON.parse(execFileSync(PY, [path.join(ROOT, "Easter/solidcraft/bunny_gen/env_json.py"), JSON.stringify(req)], { encoding: "utf8", maxBuffer: 1 << 26 }));
  let fails = 0;
  for (const c of names) {
    const t0 = performance.now(), env = bunnyEnv(spec, caseInputs(...CASES[c])), ms = performance.now() - t0, bad = [];
    const n = compare("", py[c], env, bad);
    console.log(`${bad.length ? "FAIL" : "ok  "} env ${c}: ${n} numbers, ${ms.toFixed(0)} ms${bad.length ? "\n       " + bad.slice(0, 12).join("\n       ") : ""}`);
    fails += bad.length ? 1 : 0;
  }
  return fails;
}

const args = process.argv.slice(2);
const names = args.filter((a) => !a.startsWith("--"));
for (const c of names) if (!CASES[c]) throw new Error(`unknown case ${c}`);
const todo = names.length ? names : Object.keys(CASES);
let fails = await envCheck(todo);
if (!args.includes("--env")) {
  for (const c of todo) {
    try {
      process.stdout.write(execFileSync(process.execPath, [path.join(HERE, "bunny_check_case.mjs"), c], { encoding: "utf8", maxBuffer: 1 << 26 }));
    } catch (e) {
      process.stdout.write(e.stdout ?? "");
      process.stderr.write(e.stderr ?? String(e));
      fails++;
    }
  }
}
console.log(fails ? `${fails} FAIL` : "all ok");
process.exit(fails ? 1 : 0);
