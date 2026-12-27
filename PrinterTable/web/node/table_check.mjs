// The generator's parts against the SolidCraft master, body by body (box to 0.01 mm, volume to 0.1 mm³ + 2e-5: the master rounds its profile), for
// every configuration row at several sizes. Needs SolidCraft's CLI and ../../solidcraft/printer_table.sc.
// Not compared: castors, spools and dryboxes (drawn as overlapping solids here) beyond their number.
// Usage: node table_check.mjs [file.sc] [--row=NAME]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { partBox, partVolume, tableEnv, tableParts } from "../src/table.js";

const here = path.dirname(fileURLToPath(import.meta.url)), CLI = "C:/Program Files/SolidCraft/solidcraft-cli.exe";
const args = process.argv.slice(2), only = args.find((a) => a.startsWith("--row="))?.slice(6);
const sc = args.find((a) => !a.startsWith("--")) ?? path.join(here, "../../solidcraft/printer_table.sc");
const spec = JSON.parse(fs.readFileSync(path.join(here, "../../spec/table_params.json"), "utf8"));
const defaults = Object.fromEntries(Object.entries(spec.parameters).map(([k, p]) => [k, p.default]));
// "dry": the master has no drawers above its drybox drawer; the closed base has wooden walls unless the row says otherwise
// printer cabinets: the master stands on castors, is 900 high by default, and its rows choose what is below the shelf, walls, doors and brackets
const PRINTER = { base: "castors", H: 900, shelf_auto: true, anchor: false, low: false };
const MORE = { "Drybox-Schublade": { drawers: 0 }, "Unterbau Plexiglas": { wall: "acrylic" },
  "Schubladen eigene Höhen": { layout: "custom", fix2: true, h2: 160, low: false }, // the master's drawer 2 of the cabinet: hf 160
  "Druckerschrank Filament": { ...PRINTER, shelf_under: "filament", low: true, wall: "wood", low_door: "double", anchor: true },
  "Druckerschrank Drybox": { ...PRINTER, shelf_under: "dry" },
  "Druckerschrank offen": { ...PRINTER, shelf_under: "none", low: true, wall: "acrylic", low_door: "double" },
  "Platten von unten": { plate_fix: "below" }, "Druckerschrank von unten": { ...PRINTER, shelf_under: "filament", anchor: true, plate_fix: "below" } };
const ROWS = { Basis: "basic", "Filament-Tisch": "filament", Schubladen: "drawers", "Drybox-Schublade": "dry", "Umhausung oben": "top", "Unterbau geschlossen": "low", "Unterbau Plexiglas": "low", Vollausbau: "full",
  Schubladenschrank: "cabinet", "Schubladen eigene Höhen": "cabinet",
  "Druckerschrank Filament": "printer", "Druckerschrank Drybox": "printer", "Druckerschrank offen": "printer", "Platten von unten": "drawers", "Druckerschrank von unten": "printer" };
const SIZES = [{}, { L: 500, B: 700, H: 800, hu: 400 }, { L: 1500, B: 1000, H: 1200, hu: 1000 }, { L: 800, B: 600, H: 900, sd: 140 },
  { L: 1200, B: 650, H: 1000, sd: 220, tp: 21, ta: 4, tw: 8, hu: 600 }, { tp: 15, ta: 6, tw: 3, H: 800 }, { ov: 0, hu: 700 }, { ov: 30, tp: 16 },
  { sd: 120, H: 760 }, { fs: 4, top_over: false, tw: 8 }, { H: 1200, gap: 0 }, { H: 1400, hs: 700, gap: 100, tp: 21 }];
// the generator's inputs as the master's parameters: its width is LA (the frame's L follows from it), top_over is the flag to
const master = (size) => Object.fromEntries(Object.entries(size).map(([k, v]) => (k === "L" ? ["LA", `${v} mm`] : k === "top_over" ? ["to", v ? "1" : "0"] : [k, `${v} mm`])));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "table-check-"));
let fails = 0, cases = 0;
for (const [row, preset] of Object.entries(ROWS).filter(([r]) => !only || r === only)) for (const size of SIZES) {
  const env = tableEnv(spec, { ...defaults, ...spec.presets.find((p) => p.id === preset).set, ...MORE[row], ...size });
  if (!env.ok) { console.log(`skip  ${row} ${JSON.stringify(size)}: ${env.problems.map((p) => p.code)}`); continue; }
  const f = path.join(tmp, "s.json"), out = path.join(tmp, "o.json");
  fs.writeFileSync(f, JSON.stringify({ commands: [{ command: "config.activate", params: { row } },
    ...(Object.keys(size).length ? [{ command: "parameters.change", params: { changes: master(size) } }] : []),
    { command: "inspect.measure", params: {} }] }));
  execFileSync(CLI, ["run", f, "--in", sc, "--results", "--quiet", "--json-out", out]);
  const res = JSON.parse(fs.readFileSync(out, "utf8")), bodies = (res.results ?? res).at(-1).bodies;
  const bad = [], loose = { castor: 0, spool: 0, drybox: 0 };
  let mine = tableParts(env).map((p) => ({ kind: p.kind, box: partBox(p).flat(), vol: partVolume(p) }));
  for (const b of bodies) {
    const bb = b.bbox ?? b.bounding_box, box = [...bb.min, ...bb.max], vol = b.volume_mm3 ?? b.volume;
    if (/^(Rad|Gabel|Spule) |^Drybox( D)?( \(|$)/.test(b.name)) { loose[b.name.startsWith("Spule") ? "spool" : b.name.startsWith("Drybox") ? "drybox" : "castor"]++; continue; }
    const k = mine.findIndex((m) => m.box.every((x, j) => Math.abs(x - box[j]) < 0.01) && Math.abs(m.vol - vol) < 0.1 + vol * 2e-5);
    if (k < 0) bad.push(`${b.name}: not in the generator (${box.map((x) => x.toFixed(2))}; ${vol.toFixed(1)} mm³)`);
    else mine.splice(k, 1);
  }
  for (const kind of Object.keys(loose)) {
    const n = mine.filter((m) => m.kind === kind).length;
    if (n !== loose[kind]) bad.push(`${kind}: ${n} instead of ${loose[kind]}`);
  }
  mine = mine.filter((m) => !(m.kind in loose));
  bad.push(...mine.map((m) => `${m.kind}: not in the master (${m.box.map((x) => x.toFixed(2))}; ${m.vol.toFixed(1)} mm³)`));
  console.log(bad.length ? "FAIL " : "ok   ", row, JSON.stringify(size), `${bodies.length} bodies`);
  bad.slice(0, 8).forEach((b) => console.log("       " + b));
  cases++;
  fails += bad.length > 0;
}
fs.rmSync(tmp, { recursive: true });
console.log(`${cases} cases, ${fails} failed`);
process.exit(fails ? 1 : 0);
