// Card image of the battery box page: a box built by src/battery.js (the generator's own geometry) with batteries at
// their maximum size standing in it, a few pockets left empty; written as a coloured STEP, inserted into an empty
// SolidCraft design, rendered with a transparent background (as Easter/web/node/egg_card.mjs), then cropped and
// quantised by tools/card_image.py.
//   node node/battery_card.mjs [--empty 5] [--yaw -0.7] [--pitch 0.55] [--distance 4.2] [key=value ...]
//   -> ../battery/card.png   (page inputs as battery_build.mjs --page; default AA 3 x 2 x 3, 2 x 2 per cell)
//   raw files in ../../export/card/; SOLIDCRAFT_CLI overrides the path of solidcraft-cli.exe
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import opencascade from "replicad-opencascadejs";
import * as R from "replicad";
import { pageEnv, makePart, cellSolids } from "../src/battery.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../.."), repo = path.resolve(root, "..");
const CLI = process.env.SOLIDCRAFT_CLI ?? "C:/Program Files/SolidCraft/solidcraft-cli.exe";
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const spec = JSON.parse(fs.readFileSync(path.join(root, "spec/battery_params.json")));
const binSpec = JSON.parse(fs.readFileSync(path.join(root, "spec/bin_params.json")));
const P = spec.parameters;
const inputs = { ...Object.fromEntries(Object.entries(P).filter(([k]) => !k.startsWith("_")).map(([k, p]) => [k, p.default])),
  cell: "AA", per_cell: 2, x_count: 3, y_count: 2 };
for (const a of args.filter((x) => x.includes("="))) {
  const [k, v] = a.split("=");
  inputs[k] = P[k].type === "choice" ? v : Number(v);
}
const env = pageEnv(spec, binSpec, inputs);
if (!env.ok) throw new Error(env.problems.map((p) => p.text).join("; "));
const wasm = fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm"));
R.setOC(await opencascade({ locateFile: () => wasm }));

const COLORS = { box: "#8aa1c2", cells: "#cc9266" }; // the Gridfinity cards' box and part colours (Fusion screenshots)
const box = makePart(R, spec, binSpec, env).box();
// leave the pockets nearest the front right corner (towards the camera) empty
const cells = cellSolids(R, env), corner = [env.W / 2, -env.D / 2];
const order = env.pockets.map((p, i) => [Math.hypot(p.x - corner[0], p.y - corner[1]), i]).sort((a, b) => a[0] - b[0]);
const empty = new Set(order.slice(0, Number(opt("--empty", "5"))).map(([, i]) => i));
const kept = cells.filter((c, i) => !empty.has(i));
const out = path.join(root, "export/card");
fs.mkdirSync(out, { recursive: true });
const step = path.join(out, "battery_card.step"), script = path.join(out, "battery_card_script.json");
const design = path.join(out, "battery_card.sc"), raw = path.join(out, "battery_card_raw.png");
const names = kept.map((c, i) => `Battery_${i + 1}`);
const blob = R.exportSTEP([{ shape: box, name: "Box", color: COLORS.box }, ...kept.map((shape, i) => ({ shape, name: names[i], color: COLORS.cells }))]);
fs.writeFileSync(step, Buffer.from(await blob.arrayBuffer()));
const top = Math.max(env.top, env.cellTop), size = Math.hypot(env.W, env.D);
const commands = [
  { command: "file.insert_step", params: { path: step, flatten: true, link: false } },
  { command: "appearance.assign", params: { bodies: ["Box"], color: COLORS.box } },
  { command: "appearance.assign", params: { bodies: names, color: COLORS.cells } },
  { command: "render.settings.set", params: { name: "Card", set: { camera: {
    target: [0, 0, 0.4 * top], yaw: Number(opt("--yaw", "-0.7")), pitch: Number(opt("--pitch", "0.55")),
    distance: Number(opt("--distance", "4.2")) * size, fov: 0.5,
  } } } },
];
fs.writeFileSync(script, JSON.stringify({ commands }, null, 1));
execFileSync(CLI, ["run", script, "--save", design, "--quiet"], { stdio: "inherit" });
execFileSync(CLI, ["render", design, "--setup", "Card", "--out", raw, "--transparent", "--overwrite", "--width", opt("--width", "1600"), "--height", opt("--height", "1200")],
  { stdio: "inherit" });
execFileSync(path.join(repo, ".venv/Scripts/python.exe"), [path.join(repo, "tools/card_image.py"), raw, path.join(root, "web/battery/card.png")], { stdio: "inherit" });
