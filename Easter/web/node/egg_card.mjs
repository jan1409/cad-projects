// Card image of the Easter egg: the default egg built by src/egg.js (the generator's own geometry), the lid lifted off
// and turned to where it goes on (its pins over the slots), one L-groove towards the camera (a saved render setup
// "Card": from the front right, a little above); written as a coloured STEP, inserted into an empty SolidCraft design,
// rendered with a transparent background, then cropped and quantised by tools/card_image.py.
//   node node/egg_card.mjs [--lift 0.22] [--turn 20] [--pitch 0.32] [--width 1600 --height 1600] [pattern=smooth ...]
//   -> ../egg/card.png
//   (raw files in ../../export/card/); SOLIDCRAFT_CLI overrides the path of solidcraft-cli.exe
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import opencascade from "replicad-opencascadejs";
import * as R from "replicad";
import { eggEnv, makeHalf } from "../src/egg.js";
import { inputsFrom } from "./egg_build.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../.."), repo = path.resolve(root, "..");
const CLI = process.env.SOLIDCRAFT_CLI ?? "C:/Program Files/SolidCraft/solidcraft-cli.exe";
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const spec = JSON.parse(fs.readFileSync(path.join(root, "spec/egg_params.json")));
const env = eggEnv(spec, inputsFrom(args.filter((a) => a.includes("="))));
const wasm = fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm"));
R.setOC(await opencascade({ locateFile: () => wasm }));

// a slot (at lock, lock + 120°, lock + 240°) turned to azimuth -45° + --turn: its groove runs back from there to the
// locked pin position
const lock = spec.shape.lock, turn = -45 - (lock + 240) + 360 + Number(opt("--turn", "20")), lift = Number(opt("--lift", "0.22")) * env.H;
const lower = makeHalf(R, env, "lower").rotate(turn, [0, 0, 0], [0, 0, 1]);
const lid = makeHalf(R, env, "lid").rotate(lock + turn, [0, 0, 0], [0, 0, 1]).translate([0, 0, lift]);
const out = path.join(root, "export/card");
fs.mkdirSync(out, { recursive: true });
const step = path.join(out, "egg_card.step"), script = path.join(out, "egg_card_script.json");
const design = path.join(out, "egg_card.sc"), raw = path.join(out, "egg_card_raw.png");
const blob = R.exportSTEP([{ shape: lower, name: "Lower", color: spec.colors[0] }, { shape: lid, name: "Lid", color: spec.colors[1] }]);
fs.writeFileSync(step, Buffer.from(await blob.arrayBuffer()));
const commands = [
  { command: "file.insert_step", params: { path: step, flatten: true, link: false } },
  { command: "appearance.assign", params: { bodies: ["Lower"], color: spec.colors[0] } },
  { command: "appearance.assign", params: { bodies: ["Lid"], color: spec.colors[1] } },
  { command: "render.settings.set", params: { name: "Card", set: { camera: {
    target: [0, 0, 0.6 * (env.H + lift)], yaw: -Math.PI / 4, pitch: Number(opt("--pitch", "0.32")), distance: 4.2 * env.H, fov: 0.5,
  } } } },
];
fs.writeFileSync(script, JSON.stringify({ commands }, null, 1));
execFileSync(CLI, ["run", script, "--save", design, "--quiet"], { stdio: "inherit" });
execFileSync(CLI, ["render", design, "--setup", "Card", "--out", raw, "--transparent", "--overwrite", "--width", opt("--width", "1600"), "--height", opt("--height", "1600")],
  { stdio: "inherit" });
execFileSync(path.join(repo, ".venv/Scripts/python.exe"), [path.join(repo, "tools/card_image.py"), raw, path.join(root, "web/egg/card.png")], { stdio: "inherit" });
