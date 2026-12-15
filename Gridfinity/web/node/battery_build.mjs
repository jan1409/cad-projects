// Gridfinity battery boxes headless: build the parts of battery_params.json "parts" (or one), check that every part
// is a closed mesh, export STL + STEP.
//   node node/battery_build.mjs [--out <dir>]            -> every part, one process each
//   node node/battery_build.mjs <part> [--out <dir>]     -> one part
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

async function one(name, out) {
  const opencascade = (await import("replicad-opencascadejs")).default;
  const R = await import("replicad");
  const { partEnv, makePart } = await import("../src/battery.js");
  const wasm = fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm"));
  R.setOC(await opencascade({ locateFile: () => wasm }));
  const t0 = Date.now();
  let info = "", vol = "-", open = "-", result = "ok";
  try {
    const env = partEnv(spec, binSpec, name);
    if (!env.ok) throw new Error(env.problems.join("; "));
    const shape = makePart(R, spec, binSpec, env).box();
    info = env.kind === "bin" ? "standard box, no magnets" : `${env.count} × ${env.cell}, F ${env.F.toFixed(2)}`;
    vol = (R.measureVolume(shape) / 1000).toFixed(2);
    const stl = await shape.blobSTL({ tolerance: 0.01, angularTolerance: 0.1, binary: true }).arrayBuffer();
    open = openEdges(stl);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, `${name}.stl`), Buffer.from(stl));
    fs.writeFileSync(path.join(out, `${name}.step`), Buffer.from(await shape.blobSTEP().arrayBuffer()));
    shape.delete();
    if (open) result = "OPEN STL";
  } catch (e) {
    result = `FAILED: ${e.message}`;
  }
  console.log(`| ${name} | ${info} | ${vol} | ${open} | ${((Date.now() - t0) / 1000).toFixed(1)} | ${result} |`);
}

const args = process.argv.slice(2);
const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : fileURLToPath(new URL("../../export/battery/", import.meta.url));
const part = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--out");
if (part) {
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
