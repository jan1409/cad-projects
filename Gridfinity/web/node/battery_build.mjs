// Gridfinity battery boxes headless: build the parts of battery_params.json "parts" (or one), check that every part
// is a closed mesh, export STL + STEP.
//   node node/battery_build.mjs [--out <dir>]            -> every part, one process each
//   node node/battery_build.mjs <part> [--out <dir>]     -> one part
//   node node/battery_build.mjs --page key=value ...     -> one box of the generator page (pageEnv: defaults of
//                                                           "parameters", e.g. cell=9V x_count=1 y_count=5); files only with --out
// Default out: ../export/battery/. OpenCascade's WASM heap only grows, hence one process per part.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const spec = JSON.parse(fs.readFileSync(new URL("../../spec/battery_params.json", import.meta.url)));
const binSpec = JSON.parse(fs.readFileSync(new URL("../../spec/bin_params.json", import.meta.url)));

const PARTS = Object.keys(spec.parts).filter((k) => !k.startsWith("_"));

export function openEdges(buf) { // binary STL -> number of edges not shared by exactly two triangles (welded at 1 um)
  const dv = new DataView(buf), n = dv.getUint32(80, true), count = new Map();
  const key = (o) => [0, 4, 8].map((d) => Math.round(dv.getFloat32(o + d, true) * 1000)).join(",");
  for (let i = 0; i < n; i++) {
    const o = 84 + i * 50 + 12, v = [key(o), key(o + 12), key(o + 24)];
    for (const [a, b] of [[v[0], v[1]], [v[1], v[2]], [v[2], v[0]]]) {
      const k = a < b ? a + "|" + b : b + "|" + a;
      count.set(k, (count.get(k) || 0) + 1);
    }
  }
  let bad = 0;
  for (const c of count.values()) if (c !== 2) bad++;
  return bad;
}

async function one(name, out, page = null) {
  const opencascade = (await import("replicad-opencascadejs")).default;
  const R = await import("replicad");
  const { partEnv, pageEnv, makePart } = await import("../src/battery.js");
  const wasm = fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm"));
  R.setOC(await opencascade({ locateFile: () => wasm }));
  const t0 = Date.now();
  let info = "", vol = "-", open = "-", result = "ok";
  try {
    const env = page ? pageEnv(spec, binSpec, page) : partEnv(spec, binSpec, name);
    const bad = env.problems.filter((p) => !p.case); // case heights are battery_case_fit.mjs's matter
    if (bad.length) throw new Error(bad.map((p) => p.text).join("; "));
    const shape = makePart(R, spec, binSpec, env).box();
    info = env.kind === "bin" ? "standard box, no magnets" : `${env.count} × ${env.cell}${env.packing === "dense" ? " dense" : ""}, F ${env.F.toFixed(2)}`;
    vol = (R.measureVolume(shape) / 1000).toFixed(2);
    const stl = await shape.blobSTL({ tolerance: 0.01, angularTolerance: 0.1, binary: true }).arrayBuffer();
    open = openEdges(stl);
    if (out) {
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(path.join(out, `${name}.stl`), Buffer.from(stl));
      fs.writeFileSync(path.join(out, `${name}.step`), Buffer.from(await shape.blobSTEP().arrayBuffer()));
    }
    shape.delete();
    if (open) result = "OPEN STL";
  } catch (e) {
    result = `FAILED: ${e.message}`;
  }
  console.log(`| ${name} | ${info} | ${vol} | ${open} | ${((Date.now() - t0) / 1000).toFixed(1)} | ${result} |`);
}

const args = process.argv.slice(2);
const outArg = args.includes("--out") ? args[args.indexOf("--out") + 1] : null;
const out = outArg ?? fileURLToPath(new URL("../../export/battery/", import.meta.url));
const part = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--out" && !a.includes("="));
if (args.includes("--page")) {
  const P = spec.parameters, page = Object.fromEntries(Object.entries(P).filter(([k]) => !k.startsWith("_")).map(([k, p]) => [k, p.default]));
  for (const a of args.filter((x) => x.includes("="))) {
    const [k, v] = a.split("=");
    if (!(k in page)) throw new Error(`unknown input ${k}; inputs: ${Object.keys(page).join(", ")}`);
    page[k] = P[k].type === "choice" ? v : Number(v);
  }
  const tag = `page_${page.layout === "lie" ? "AA" : page.cell}_${page.x_count}x${page.y_count}x${page.z_count}_${page.layout === "lie" ? "lying" : page.packing === "dense" ? "dense" : `${page.per_cell}x${page.per_cell}`}`;
  await one(tag, outArg, page);
} else if (part) {
  if (!PARTS.includes(part)) throw new Error(`unknown part ${part}; parts: ${PARTS.join(", ")}`);
  await one(part, out);
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log("| Part | Content | cm³ | open STL edges | build s | result |\n|---|---|---|---|---|---|");
  let failures = 0;
  for (const name of PARTS) {
    let line;
    try {
      line = execFileSync(process.execPath, [fileURLToPath(import.meta.url), name, "--out", out], { encoding: "utf8", maxBuffer: 1 << 26 })
        .split("\n").find((l) => l.startsWith("|"));
    } catch {
      line = undefined;
    }
    line ??= `| ${name} | - | - | - | - | FAILED: process crashed |`;
    if (!line.endsWith("| ok |")) failures++;
    console.log(line);
  }
  process.exitCode = failures ? 1 : 0;
}
