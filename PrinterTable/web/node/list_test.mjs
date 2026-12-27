// Lists of tables (src/collect.js, src/nest.js), run by node/table_test.mjs (npm test) and alone: random cutting plans; every
// preset as a list (each a different count); lists of random tables. A list passes when its shopping list is the sum of its
// tables' lists (small parts: at least that, with the reserve, a whole number of packs), every profile and board of every copy
// is placed once on a bar or sheet that holds it (node/nest_check.mjs), only boards larger than every sheet stay unplaced,
// the leftovers taken into the store come back as rests that the next plan uses, the store survives a round trip and junk,
// and the CSV and the printable plan come out in both languages without unknown keys or open placeholders.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { translator } from "../../../site/shared/i18n.js";
import S from "../src/strings.js";
import { tableEnv, tableParts } from "../src/table.js";
import { shoppingList } from "../src/shopping.js";
import { partNames } from "../src/guide.js";
import { cleanStore, collect, configInputs, emptyStore, GRAIN_FIXED, letter, listCsv, material, mergeStores, PROFILES, planHtml, rowKey, sheetKey, takePlan } from "../src/collect.js";
import { checkBars, checkSheets, randomRuns } from "./nest_check.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const spec = JSON.parse(fs.readFileSync(path.join(here, "../../spec/table_params.json"), "utf8")), P = spec.parameters;
const T = { en: translator(S, "en"), de: translator(S, "de") };

function entriesOf(configs, t = T.de) {
  return configs.map((c, i) => {
    const env = tableEnv(spec, configInputs(spec, c.inputs));
    if (!env.ok) return null;
    const parts = tableParts(env);
    return { letter: letter(i), name: c.name, n: c.n, env, parts, names: partNames(t, env, parts), size: `${env.LA} × ${env.B} × ${env.H}` };
  }).filter(Boolean);
}

export function checkList(entries, store) {
  const bad = [], res = collect(entries, store), rows = res.groups.flatMap((g) => g.rows);
  // shopping rows: the sum of the tables' rows (sheets and profiles go to the plans)
  const want = new Map();
  for (const e of entries) for (const g of shoppingList(e.env, e.parts)) for (const r of g.rows) {
    const head = r.id.split(" ")[0];
    if (head === "profile" || /^(plate|plateNotched|pane\w+|door|drawer\w+|cheek|strip|wallboard)$/.test(head)) continue;
    want.set(rowKey(r), (want.get(rowKey(r)) ?? 0) + r.n * e.n);
  }
  for (const [k, n] of want) {
    const r = rows.find((q) => rowKey(q) === k);
    if (!n) continue;
    if (!r) { bad.push(`row missing ${k}`); continue; }
    if (r.unit === "m") { if (r.n < n - 1e-9 || r.n > n + 0.5) bad.push(`${k}: ${r.n} m for ${n}`); continue; }
    if (Math.abs((r.need ?? r.n) - n) > 1e-9) bad.push(`${k}: need ${r.need} for ${n}`);
    if (!r.small && r.n !== n) bad.push(`${k}: ${r.n} for ${n}`);
    if (r.small) {
      const least = Math.ceil(Math.max(n * (1 + store.reserve.pct / 100), n + store.reserve.min) - 1e-9);
      if (r.n < least) bad.push(`${k}: ${r.n} below the reserve ${least}`);
      if (r.pack && r.n % r.pack) bad.push(`${k}: ${r.n} not in packs of ${r.pack}`);
      if (r.pack ? r.n >= least + r.pack : r.n !== least) bad.push(`${k}: ${r.n} more than needed (${least}, pack ${r.pack})`);
    }
  }
  for (const r of rows) if (!r.stock && !want.has(rowKey(r))) bad.push(`row without a table: ${rowKey(r)}`);
  // bars: every profile of every copy
  const profiles = entries.reduce((s, e) => s + e.n * e.parts.filter((p) => PROFILES.has(p.kind)).length, 0);
  const barPieces = res.bars.bars.flatMap((b) => b.pieces).concat(res.bars.unplaced);
  if (barPieces.length !== profiles) bad.push(`${barPieces.length} bar pieces for ${profiles} profiles`);
  bad.push(...checkBars(res.bars, barPieces, store.bars));
  if (res.bars.unplaced.length) bad.push(`${res.bars.unplaced.length} profiles longer than every bar`);
  const bought = rows.filter((r) => r.stock?.kind === "bar").reduce((s, r) => s + r.n, 0);
  if (bought !== res.bars.bars.filter((b) => !b.rest).length) bad.push("bars bought ≠ bars in the plan");
  // sheets: every board of every copy, per material
  const boards = entries.reduce((s, e) => s + e.n * e.parts.filter((p) => p.cut).length, 0);
  if (res.pieces.sheets !== boards) bad.push(`${res.pieces.sheets} sheet pieces for ${boards} boards`);
  for (const s of res.sheets) {
    bad.push(...checkSheets(s.plan, s.pieces, { kerf: store.sheets.kerf, grain: s.mat.grain }).map((e) => `${s.key}: ${e}`));
    const m = store.sheets.trim;
    for (const p of s.plan.unplaced) {
      const fits = s.mat.sizes.some((z) => [[p.a, p.b], ...(s.mat.grain && p.fixed ? [] : [[p.b, p.a]])].some(([w, h]) => w <= z.w - 2 * m && h <= z.h - 2 * m));
      if (fits) bad.push(`${s.key}: ${p.code} fits a sheet but is not placed`);
    }
    const n = rows.filter((r) => r.stock?.kind === "sheet" && r.stock.key === s.key).reduce((a, r) => a + r.n, 0);
    if (n !== s.plan.sheets.filter((q) => !q.rest).length) bad.push(`${s.key}: sheets bought ≠ sheets in the plan`);
    for (const sh of s.plan.sheets) for (const q of sh.placed) if (s.mat.grain && GRAIN_FIXED.has(q.piece.id) && q.turned) bad.push(`${q.piece.code} turned against the grain`);
  }
  // texts
  for (const [lang, t] of Object.entries(T)) {
    const csv = listCsv(t, res.groups, {}), html = planHtml(t, res, { title: "Table", list: "List <&>", tables: entries, store, prices: {} });
    for (const [what, text] of [["csv", csv], ["plan", html]]) {
      const keys = text.match(/table\.[A-Za-z]\w+/g);
      if (keys) bad.push(`${lang} ${what}: unknown ${[...new Set(keys)].slice(0, 3).join(" ")}`);
      const open = text.replace(/<style>[\s\S]*?<\/style>/, "").match(/\{\w+(:\d)?\}/g);
      if (open) bad.push(`${lang} ${what}: open ${open[0]}`);
    }
    if (html.includes("List <&>")) bad.push("the list name is not escaped");
  }
  return { bad, res };
}

export function listRows() {
  const out = [];
  // the cutting plans alone
  out.push(["cutting plans, 60 random runs", 60, randomRuns(60)]);
  // every preset in one list, counts 1, 2, 3 …
  const store = { ...emptyStore(), packs: {} };
  store.bars.stock = [{ len: 2000, price: 22 }, { len: 3000, price: 30 }, { len: 6000, price: 52 }];
  const presets = spec.presets.map((p, i) => ({ id: `c${i}`, name: p.id, inputs: { ...p.set }, n: 1 + (i % 3) }));
  const entries = entriesOf(presets), first = checkList(entries, store);
  out.push(["list of every preset", entries.length, [...(entries.length === presets.length ? [] : ["a preset does not fit"]), ...first.bad]]);
  // with packs, other reserve, leftovers taken in: the next plan uses them
  {
    const bad = [];
    const s2 = cleanStore(JSON.parse(JSON.stringify({ ...store, reserve: { pct: 10, min: 4 } })));
    const m6 = first.res.groups.flatMap((g) => g.rows).find((r) => r.small);
    s2.packs[rowKey(m6)] = 25;
    const taken = takePlan(s2, first.res);
    if (!taken.rests.bars.length && !taken.rests.sheets.length) bad.push("no leftovers taken in");
    const again = checkList(entries, taken);
    bad.push(...again.bad.map((b) => `with rests: ${b}`));
    const usedBars = again.res.bars.bars.filter((b) => b.rest).length, usedSheets = again.res.sheets.reduce((a, s) => a + s.plan.sheets.filter((q) => q.rest).length, 0);
    if (taken.rests.bars.length && !usedBars) bad.push("bar rests not used");
    if (taken.rests.sheets.length && !usedSheets) bad.push("sheet rests not used");
    if (again.res.bars.cost > first.res.bars.cost + 1e-6) bad.push("rests made the bars dearer");
    // store round trip, junk, merging
    const round = cleanStore(JSON.parse(JSON.stringify(taken)));
    if (JSON.stringify(round) !== JSON.stringify(cleanStore(taken))) bad.push("store round trip changed it");
    const junk = cleanStore({ configs: [{ id: 3 }, null, { id: "x", inputs: { L: "a" }, name: 7 }], lists: [{ id: "l", items: [{ config: "nope" }, { config: "x", n: 1e9 }] }],
      bars: { stock: [{ len: -5 }], kerf: "3" }, sheets: { materials: { "evil-1": {}, "wood-18": { sizes: [{ w: 1e9, h: 5 }] } } }, rests: { sheets: [{ key: "wood-18", w: 400, h: 300 }] } });
    if (junk.configs.length !== 1 || junk.lists[0].items.length !== 1 || junk.lists[0].items[0].n !== 1 || junk.bars.stock.length !== 3 || junk.bars.kerf !== 3) bad.push("junk survived cleanStore");
    if (Object.keys(junk.sheets.materials).join() !== "wood-18" || junk.sheets.materials["wood-18"].sizes.length) bad.push("junk material survived");
    if (configInputs(spec, junk.configs[0].inputs).L !== P.L.default) bad.push("a junk input survived");
    const merged = mergeStores(cleanStore({ configs: [{ id: "a", name: "A", inputs: {} }], lists: [{ id: "l1", name: "L", items: [{ config: "a", n: 2 }] }] }),
      cleanStore({ configs: [{ id: "a", name: "A2", inputs: {} }, { id: "b", name: "B", inputs: {} }], lists: [] }));
    if (merged.configs.length !== 2 || merged.configs.find((c) => c.id === "a").name !== "A2" || merged.lists.length !== 1) bad.push("merging stores");
    out.push(["list with packs, reserve and rests", again.res.pieces.sheets, bad]);
  }
  // lists of random tables: grain off for one material, other kerf, several sheet sizes
  let seed = 11;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const bad = [];
  let lists = 0;
  for (let k = 0; k < 25; k++) {
    const configs = [];
    while (configs.length < 1 + (k % 4)) {
      const inputs = Object.fromEntries(Object.entries(P).map(([key, p]) => [key, p.type === "bool" ? rand() < 0.5 : p.type === "choice" ? p.options[Math.floor(rand() * p.options.length)][0]
        : p.type === "int" ? p.min + Math.floor(rand() * (p.max - p.min + 1)) : p.min + Math.round((rand() * (p.max - p.min)) / p.step) * p.step]));
      Object.assign(inputs, { mid: Math.min(inputs.mid, 1), drawers: Math.min(inputs.drawers, 2), spool_rows: Math.min(inputs.spool_rows, 1), dry: Math.min(inputs.dry, 1) });
      if (tableEnv(spec, configInputs(spec, inputs)).ok) configs.push({ id: `r${configs.length}`, name: `R${configs.length}`, inputs, n: 1 + Math.floor(rand() * 3) });
    }
    const st = emptyStore();
    st.sheets.kerf = [3, 4, 5][k % 3];
    st.sheets.trim = [0, 10, 15][k % 3];
    st.sheets.materials["wood-18"] = { grain: k % 2 === 0, sizes: [{ w: 2500, h: 1250, price: 70 }, { w: 2800, h: 2070, price: 120 }] };
    if (k % 5 === 0) st.rests = { bars: [{ len: 1200, n: 2 }], sheets: [{ key: "wood-18", w: 1000, h: 600, n: 1 }] };
    const r = checkList(entriesOf(configs), st);
    lists++;
    bad.push(...r.bad.map((b) => `list ${k}: ${b}`));
  }
  out.push([`${lists} lists of random tables`, lists, bad]);
  return out;
}

if (process.argv[1]?.endsWith("list_test.mjs")) {
  let failed = false;
  for (const [name, n, bad] of listRows()) {
    failed ||= bad.length > 0;
    console.log(`| ${name} | ${n} | ${bad.length ? `FAIL ${[...new Set(bad)].slice(0, 8).join("; ")}` : "ok"} |`);
  }
  process.exitCode = failed ? 1 : 0;
}
