// The generator without a browser: node table_build.mjs [key=value …] [--preset id] [--lang de] [--out dir]
// prints the table's shopping list and building steps; --out writes the build sheet (without pictures), checklist, labels, CSV and DXFs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { translator } from "../../../site/shared/i18n.js";
import S from "../src/strings.js";
import { tableEnv, tableParts } from "../src/table.js";
import { cutLists, dxfFiles, shoppingCsv, shoppingList } from "../src/shopping.js";
import { buildSteps } from "../src/guide.js";
import { checklistHtml, labelsHtml, manualHtml } from "../src/manual.js";

const here = path.dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const spec = JSON.parse(fs.readFileSync(path.join(here, "../../spec/table_params.json"), "utf8"));
const inputs = Object.fromEntries(Object.entries(spec.parameters).map(([k, p]) => [k, p.default]));
Object.assign(inputs, spec.presets.find((p) => p.id === opt("--preset"))?.set);
for (const a of args) if (/^\w+=/.test(a)) {
  const [k, v] = a.split("="), p = spec.parameters[k];
  if (!p) throw new Error(`unknown parameter ${k}`);
  inputs[k] = p.type === "bool" ? v === "1" || v === "true" : p.type === "choice" && typeof p.default === "string" ? v : Number(v);
}
const lang = opt("--lang") ?? "en", t = translator(S, lang), env = tableEnv(spec, inputs);
if (!env.ok) {
  console.log("does not fit:", JSON.stringify(env.problems));
  process.exit(1);
}
const parts = tableParts(env), csv = shoppingCsv(t, shoppingList(env, parts));
console.log(csv);
buildSteps(t, env, parts).forEach((s, i) => console.log(`${i + 1}. [${s.phase}] ${s.title}\n   - ${[s.lead, ...s.items.map((x) => `• ${x}`), ...s.text].filter(Boolean).join("\n   - ")}`));
console.log(`(${parts.length} parts, tipping factor ${env.tip?.toFixed(2)}, ${env.mass.toFixed(1)} kg, spool pull-out ${env.spoolMass.toFixed(1)} kg)`);
if (opt("--out")) {
  const dir = opt("--out");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "BUILD_SHEET.html"), manualHtml(t, env, parts, { title: spec.title[lang] }));
  fs.writeFileSync(path.join(dir, "CHECKLIST.html"), checklistHtml(t, env, parts, { title: spec.title[lang] }));
  fs.writeFileSync(path.join(dir, "LABELS.html"), labelsHtml(t, env, parts, { title: spec.title[lang] }));
  fs.writeFileSync(path.join(dir, "shopping_list.csv"), csv);
  for (const f of dxfFiles(cutLists(env, parts))) fs.writeFileSync(path.join(dir, f.name), f.data);
}
