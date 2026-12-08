// Card images of the Easter bunnies: the default bunny of a variant built by src/bunny.js (the generator's own geometry),
// closed, ears plugged in, seen from the front right, a little above (a saved render setup "Card"); written as a coloured
// STEP (lower part, head, ears), inserted into an empty SolidCraft design, rendered with a transparent background, then
// cropped and quantised by tools/card_image.py.
//   node node/bunny_card.mjs [variant=egg|round] [--yaw -0.9] [--pitch 0.2] [--width 1600 --height 1600] [height=150 ...]
//   -> ../bunny/card_<variant>.png
//   (raw files in ../../export/card/); SOLIDCRAFT_CLI overrides the path of solidcraft-cli.exe
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import opencascade from "replicad-opencascadejs";
import * as R from "replicad";
import { bunnyEnv, makeLower, makeLid, makeEar, lidOuter, earToBody, bunnySizes } from "../src/bunny.js";
import { bunnyInputs } from "./bunny_build.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../.."), repo = path.resolve(root, "..");
const CLI = process.env.SOLIDCRAFT_CLI ?? "C:/Program Files/SolidCraft/solidcraft-cli.exe";
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const spec = JSON.parse(fs.readFileSync(path.join(root, "spec/bunny_params.json")));
const pairs = args.filter((a) => a.includes("="));
const variant = pairs.find((p) => p.startsWith("variant="))?.slice(8) ?? "egg";
// one colour per part: the colours of the 3MF are the user's choice, the card shows the parts apart
const inputs = { ...bunnyInputs(pairs), lid_filament: 1, ear_filament: 1, inner_filament: 0 };
const env = bunnyEnv(spec, inputs);
const wasm = fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm"));
R.setOC(await opencascade({ locateFile: () => wasm }));

const [cLower, cEars, , cLid] = spec.colors;
const hull = lidOuter(R, env);
const parts = [
  { shape: makeLower(R, env), name: "Lower", color: cLower },
  { shape: makeLid(R, env), name: "Head", color: cLid },
  ...[1, -1].map((side) => ({ shape: earToBody(env, side, makeEar(R, env, side, hull)), name: side === 1 ? "EarRight" : "EarLeft", color: cEars })),
];
const out = path.join(root, "export/card");
fs.mkdirSync(out, { recursive: true });
const tag = `bunny_${variant}`, step = path.join(out, `${tag}_card.step`), script = path.join(out, `${tag}_card_script.json`);
const design = path.join(out, `${tag}_card.sc`), raw = path.join(out, `${tag}_card_raw.png`);
const blob = R.exportSTEP(parts.map(({ shape, name, color }) => ({ shape, name, color })));
fs.writeFileSync(step, Buffer.from(await blob.arrayBuffer()));
const total = bunnySizes(env).total;
const commands = [
  { command: "file.insert_step", params: { path: step, flatten: true, link: false } },
  ...parts.map(({ name, color }) => ({ command: "appearance.assign", params: { bodies: [name], color } })),
  { command: "render.settings.set", params: { name: "Card", set: { camera: {
    target: [0, 0, 0.5 * total], yaw: Number(opt("--yaw", "-0.9")), pitch: Number(opt("--pitch", "0.2")), distance: 4.2 * total, fov: 0.5,
  } } } },
];
fs.writeFileSync(script, JSON.stringify({ commands }, null, 1));
execFileSync(CLI, ["run", script, "--save", design, "--quiet"], { stdio: "inherit" });
execFileSync(CLI, ["render", design, "--setup", "Card", "--out", raw, "--transparent", "--overwrite", "--width", opt("--width", "1600"), "--height", opt("--height", "1600")],
  { stdio: "inherit" });
if (!args.includes("--raw")) {
  execFileSync(path.join(repo, ".venv/Scripts/python.exe"), [path.join(repo, "tools/card_image.py"), raw, path.join(root, `web/bunny/card_${variant}.png`)], { stdio: "inherit" });
}
