// The browser port's ears as the reference for the SolidCraft master's (Easter/solidcraft/bunny_gen/check_sc.py): ear B
// is built in src/bunny.js step for step as gen.py builds it (ruled-loft chamfer, round, drafted dish, fold with the
// collar), so their exact volumes agree to 0.01 mm³ at the defaults. The dish without its rounds, as the master has it
// (makeEar's dishRounds: false; bunny_spec.md "Dish in the master").
//   node node/bunny_ears_ref.mjs '{"key": {"style": "egg", "H": 100, ...}, ...}'   (geom.py's names)
// Prints {key: {Ohr_rechts, Ohr_links, dish_kind}}; each set builds in its own process (the WASM heap only grows), up to
// 3 at a time.
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const [arg, one] = process.argv.slice(2);
if (arg === "--one") {
  const { default: opencascade } = await import("replicad-opencascadejs");
  const R = await import("replicad");
  R.setOC(await opencascade({ locateFile: () => fileURLToPath(import.meta.resolve("replicad-opencascadejs/wasm")) }));
  const { geomInputs } = await import("./bunny_cases.mjs");
  const { bunnyEnv, makeEar, lidOuter } = await import("../src/bunny.js");
  const { exactVolume } = await import("../src/occ.js");
  const env = bunnyEnv(...geomInputs(JSON.parse(one)));
  const hull = lidOuter(R, env);
  const out = { dish_kind: env.dish_kind };
  for (const [side, name] of [[1, "Ohr_rechts"], [-1, "Ohr_links"]]) out[name] = exactVolume(R, makeEar(R, env, side, hull, { dishRounds: false, masterFold: true }));
  process.stdout.write(JSON.stringify(out));
} else {
  const sets = Object.entries(JSON.parse(arg)), out = {};
  const runOne = ([key, p]) => new Promise((resolve) => {
    execFile(process.execPath, [fileURLToPath(import.meta.url), "--one", JSON.stringify(p)], { maxBuffer: 1 << 24 }, (err, stdout, stderr) => {
      out[key] = err ? { error: (stderr || String(err)).slice(-600) } : JSON.parse(stdout);
      resolve();
    });
  });
  const queue = [...sets];
  await Promise.all([0, 1, 2].map(async () => { while (queue.length) await runOne(queue.shift()); }));
  process.stdout.write(JSON.stringify(out));
}
