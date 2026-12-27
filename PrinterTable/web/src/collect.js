// Lists of tables (Jan, 2026-12-27): saved configurations go into lists with a count each; a list makes one shopping list
// for all of them, one bar plan for all profiles and one sawing plan per board material (src/nest.js), from the stock the
// user keeps (bar lengths and sheet sizes with prices, kerf, trim) and the leftovers in store, which are used first.
// Small parts get a reserve and round up to their pack size. The store is the page's (localStorage) and travels as a JSON
// file. Texts are keys of strings.js; `t` is the page's translator.
import { barPlan, sheetPlan } from "./nest.js";
import { groupName, mm, rowName, shoppingList } from "./shopping.js";
import { source, sourceName } from "./sources.js";

export const PROFILES = new Set(["post", "beamX", "beamY"]);
// sheet rows of a table's list: in a list they are sawn from whole sheets instead
const SHEET_ROWS = new Set(["plate", "plateNotched", "paneSide", "paneBack", "paneRoof", "door", "drawerFront", "drawerBottom", "drawerSide", "drawerEnd", "cheek", "strip", "wallboard"]);
// parts seen from outside keep the grain's direction (Jan: fronts and table top); the others may turn
export const GRAIN_FIXED = new Set(["plate", "plateNotched", "drawerFront", "wallSide", "wallBack", "cheek"]);
// rows that get a reserve and a pack size: screws, slot nuts, brackets, magnets, washers, inserts
const SMALL = new Set(["bracket", "jointScrew", "castorScrew", "magnet10", "washer18", "m5insert"]);
const isSmall = (group, id) => group === "screws" || SMALL.has(id.split(" ")[0]);
const PACKS = { m5insert: 50 }; // known pack sizes (sources.js hints)
const GROUPS = ["profile", "base", "plates", "acrylic", "pulls", "screws", "printed"];

// ---------- materials ----------
// a board part's material: acrylic, MDF (3 mm walls) or wood of its thickness (the drawers' 6 mm bottoms and 6 mm walls share
// poplar plywood)
export const sheetKey = (part) => `${part.mat === "acrylic" ? "acrylic" : part.mat === "mdf" ? "mdf" : "wood"}-${part.cut.t}`;
export function materialDefault(key) {
  const [fam, ts] = key.split("-"), t = Number(ts);
  if (fam === "acrylic") return { name: "table.matAcrylic", row: "table.itSheetAcrylic", grain: false, sizes: [{ w: 2050, h: 1520, price: null }] };
  if (fam === "mdf") return { name: "table.matMdf", row: "table.itSheetMdf", grain: false, sizes: [{ w: 2440, h: 1220, price: null }] };
  if (t <= 8) return { name: "table.matPly", row: "table.itSheetPly", grain: true, sizes: [{ w: 2440, h: 1220, price: null }] };
  if (t === 19) return { name: "table.matChip", row: "table.itSheetChip", grain: false, sizes: [{ w: 2800, h: 2070, price: null }] };
  if (t === 16) return { name: "table.matBoard", row: "table.itSheetBoard", grain: true, sizes: [{ w: 2500, h: 1250, price: null }] };
  return { name: "table.matMultiplex", row: "table.itSheetMultiplex", grain: true, sizes: [{ w: 2500, h: 1250, price: null }] };
}
export function material(store, key) {
  const d = materialDefault(key), own = store.sheets.materials[key];
  return { key, t: Number(key.split("-")[1]), name: d.name, row: d.row, grain: own?.grain ?? d.grain, sizes: own?.sizes?.length ? own.sizes : d.sizes };
}
export const materialName = (t, m) => t(m.name, { t: m.t });
// where to buy whole sheets: the dealers of the table's list, without their cutting hint (Jan saws himself)
const materialSource = (key) => {
  const [fam, t] = key.split("-");
  const src = fam === "acrylic" ? source(`paneSide 0 0 ${t}`) : fam === "mdf" || Number(t) <= 8 ? source(`wallboard ${t}`) : source(`plate 0 0 ${t}`);
  return src && { ...src, hint: undefined };
};

// ---------- store ----------
export function emptyStore() {
  return {
    v: 1, configs: [], lists: [], active: null,
    bars: { kerf: 3, trim: 0, stock: [{ len: 2000, price: null }, { len: 3000, price: null }, { len: 6000, price: null }] },
    sheets: { kerf: 4, trim: 10, materials: {} },
    rests: { bars: [], sheets: [] }, reserve: { pct: 5, min: 2 }, packs: {},
  };
}
const num = (v, lo, hi, d) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : d);
const price = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const str = (v, d = "") => (typeof v === "string" ? v.slice(0, 80) : d);
const arr = (v) => (Array.isArray(v) ? v : []);
let seq = 0;
export const newId = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
// a store read from storage or a file: only known fields of the right kind survive
export function cleanStore(raw) {
  const d = emptyStore(), r = raw && typeof raw === "object" ? raw : {};
  const configs = arr(r.configs).filter((c) => c && typeof c.id === "string" && c.inputs && typeof c.inputs === "object")
    .map((c) => ({ id: c.id.slice(0, 40), name: str(c.name, "?"), inputs: { ...c.inputs }, saved: str(c.saved) }));
  const ids = new Set(configs.map((c) => c.id));
  const lists = arr(r.lists).filter((l) => l && typeof l.id === "string").map((l) => ({
    id: l.id.slice(0, 40), name: str(l.name, "?"),
    items: arr(l.items).filter((i) => i && ids.has(i.config)).map((i) => ({ config: i.config, n: Math.round(num(i.n, 1, 99, 1)) })),
  }));
  const bars = r.bars ?? {}, sheets = r.sheets ?? {}, rests = r.rests ?? {};
  const stock = arr(bars.stock).map((s) => ({ len: Math.round(num(s?.len, 100, 12000, 0)), price: price(s?.price) })).filter((s) => s.len > 0);
  const materials = {};
  for (const [k, m] of Object.entries(sheets.materials && typeof sheets.materials === "object" ? sheets.materials : {})) {
    if (!/^(wood|mdf|acrylic)-\d+$/.test(k) || !m || typeof m !== "object") continue;
    const sizes = arr(m.sizes).map((s) => ({ w: Math.round(num(s?.w, 100, 6000, 0)), h: Math.round(num(s?.h, 100, 6000, 0)), price: price(s?.price) })).filter((s) => s.w && s.h);
    materials[k] = { ...(typeof m.grain === "boolean" ? { grain: m.grain } : {}), sizes };
  }
  const packs = {};
  for (const [k, v] of Object.entries(r.packs && typeof r.packs === "object" ? r.packs : {})) if (num(v, 1, 10000, 0)) packs[k.slice(0, 200)] = Math.round(v);
  return {
    v: 1, configs, lists, active: lists.some((l) => l.id === r.active) ? r.active : lists[0]?.id ?? null,
    bars: { kerf: num(bars.kerf, 0, 10, d.bars.kerf), trim: num(bars.trim, 0, 200, d.bars.trim), stock: stock.length ? stock : d.bars.stock },
    sheets: { kerf: num(sheets.kerf, 0, 10, d.sheets.kerf), trim: num(sheets.trim, 0, 100, d.sheets.trim), materials },
    rests: {
      bars: arr(rests.bars).map((b) => ({ len: Math.round(num(b?.len, 1, 12000, 0)), n: Math.round(num(b?.n, 1, 999, 1)) })).filter((b) => b.len),
      sheets: arr(rests.sheets).filter((s) => /^(wood|mdf|acrylic)-\d+$/.test(s?.key))
        .map((s) => ({ key: s.key, w: Math.round(num(s.w, 1, 6000, 0)), h: Math.round(num(s.h, 1, 6000, 0)), n: Math.round(num(s.n, 1, 999, 1)) })).filter((s) => s.w && s.h),
    },
    reserve: { pct: num(r.reserve?.pct, 0, 100, d.reserve.pct), min: Math.round(num(r.reserve?.min, 0, 100, d.reserve.min)) },
    packs,
  };
}
// two stores in one (a file read in): configurations and lists by id, the file's win; its stock and rests replace ours
export function mergeStores(ours, theirs) {
  const by = (a, b) => [...a.filter((x) => !b.some((y) => y.id === x.id)), ...b];
  return cleanStore({ ...theirs, configs: by(ours.configs, theirs.configs), lists: by(ours.lists, theirs.lists), active: theirs.active ?? ours.active,
    packs: { ...ours.packs, ...theirs.packs } });
}
// a saved configuration's inputs: the defaults, then what is still valid of the saved values
export function configInputs(spec, saved) {
  const P = spec.parameters, inputs = Object.fromEntries(Object.entries(P).map(([k, p]) => [k, p.default]));
  for (const [k, v] of Object.entries(saved ?? {})) {
    const p = P[k];
    if (p && (p.type === "choice" ? p.options.some(([o]) => o === v) : p.type === "bool" ? typeof v === "boolean" : typeof v === "number" && v >= p.min && v <= p.max)) inputs[k] = v;
  }
  return inputs;
}
export const letter = (i) => (i < 26 ? String.fromCharCode(65 + i) : letter(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

// ---------- the list ----------
// entries: [{letter, name, n, env, parts, names: Map part → {code}}] (tables that fit). → {groups: [{id, rows}], bars, sheets:
// [{key, mat, plan, pieces}], pieces: {bars, sheets}}. A row: {id, ids, key, vars, n, need, pack, unit, art, src, small, stock?};
// stock: {kind: "bar", len} | {kind: "sheet", key, w, h}: its price is kept with the stock.
export const rowKey = (r) => `${r.key} ${JSON.stringify(r.vars)}`;
export function collect(entries, store) {
  const merged = new Map();
  for (const e of entries) for (const g of shoppingList(e.env, e.parts)) for (const r of g.rows) {
    const head = r.id.split(" ")[0];
    if (head === "profile" || SHEET_ROWS.has(head)) continue;
    const k = rowKey(r);
    if (!merged.has(k)) merged.set(k, { ...r, group: g.id, ids: [], n: 0 });
    const m = merged.get(k);
    m.n += r.n * e.n;
    if (!m.ids.includes(r.id)) m.ids.push(r.id);
  }
  const { pct, min } = store.reserve;
  for (const [k, r] of merged) {
    if (r.unit === "m") { r.n = Math.ceil(r.n * 2 - 1e-9) / 2; continue; }
    r.need = r.n;
    r.small = isSmall(r.group, r.id);
    if (r.small && r.n > 0) {
      r.pack = store.packs[k] ?? PACKS[r.id.split(" ")[0]] ?? null;
      const want = Math.ceil(Math.max(r.n * (1 + pct / 100), r.n + min) - 1e-9);
      r.n = r.pack ? Math.ceil(want / r.pack) * r.pack : want;
    }
  }
  // pieces of every copy, named by the table's letter and the part's code
  const barPieces = [], sheetPieces = new Map();
  for (const e of entries) for (let c = 0; c < e.n; c++) for (const p of e.parts) {
    const code = `${e.letter}-${e.names.get(p)?.code ?? "?"}`;
    if (PROFILES.has(p.kind)) barPieces.push({ len: p.len, code, kind: p.kind });
    else if (p.cut) {
      const key = sheetKey(p);
      if (!sheetPieces.has(key)) sheetPieces.set(key, []);
      sheetPieces.get(key).push({ a: p.cut.a, b: p.cut.b, fixed: GRAIN_FIXED.has(p.cut.id), code, id: p.cut.id });
    }
  }
  const bars = barPlan(barPieces, { stock: store.bars.stock, rests: store.rests.bars, kerf: store.bars.kerf, trim: store.bars.trim });
  const order = (k) => ["wood", "mdf", "acrylic"].indexOf(k.split("-")[0]) * 100 + Number(k.split("-")[1]);
  const sheets = [...sheetPieces.keys()].sort((a, b) => order(a) - order(b)).map((key) => {
    const mat = material(store, key), pieces = sheetPieces.get(key);
    const plan = sheetPlan(pieces, { stock: mat.sizes, grain: mat.grain, rests: store.rests.sheets.filter((r) => r.key === key), kerf: store.sheets.kerf, trim: store.sheets.trim });
    return { key, mat, plan, pieces };
  });
  const rows = [...merged.values()];
  rows.push(...bars.bought.map((b) => ({ id: `bar ${b.len}`, ids: [], key: "table.itBar", vars: { l: b.len / 1000 }, n: b.n, unit: "pc", art: "0.0.026.33",
    src: source("profile"), group: "profile", stock: { kind: "bar", len: b.len }, price: b.price })));
  for (const s of sheets) rows.push(...s.plan.bought.map((b) => ({ id: `sheet ${s.key} ${b.w}x${b.h}`, ids: [], key: s.mat.row, vars: { t: s.mat.t, w: b.w, h: b.h },
    n: b.n, unit: "pc", art: null, src: materialSource(s.key), group: s.key.startsWith("acrylic") ? "acrylic" : "plates", stock: { kind: "sheet", key: s.key, w: b.w, h: b.h }, price: b.price })));
  const groups = GROUPS.map((id) => ({ id, rows: rows.filter((r) => r.group === id && r.n > 0).sort((a, b) => (a.stock ? 0 : 1) - (b.stock ? 0 : 1)) })).filter((g) => g.rows.length);
  return { groups, bars, sheets, pieces: { bars: barPieces.length, sheets: [...sheetPieces.values()].reduce((s, l) => s + l.length, 0) } };
}
// a row's price each: the stock's, or the one typed in the table's list (prices by row id)
export const rowPrice = (r, prices) => (r.stock ? r.price ?? null : r.ids.map((id) => prices[id]).find((v) => v > 0) ?? null);
export function listSum(groups, prices) {
  const rows = groups.flatMap((g) => g.rows), priced = rows.filter((r) => rowPrice(r, prices) > 0);
  return { sum: priced.reduce((s, r) => s + rowPrice(r, prices) * r.n, 0), missing: rows.length - priced.length };
}
// after sawing: the rests used leave the store, the new ones (bars ≥ minBar, offcuts ≥ minSheet on both sides) come in
export function takePlan(store, result, { minBar = 200, minSheet = 150 } = {}) {
  const rests = { bars: result.bars.unused.map((b) => ({ ...b })), sheets: store.rests.sheets.filter((r) => !result.sheets.some((s) => s.key === r.key)) };
  const addBar = (len) => {
    const row = rests.bars.find((b) => b.len === len);
    if (row) row.n++;
    else rests.bars.push({ len, n: 1 });
  };
  for (const b of result.bars.bars) if (b.left >= minBar) addBar(Math.floor(b.left));
  for (const s of result.sheets) {
    const add = (w, h) => {
      const row = rests.sheets.find((r) => r.key === s.key && r.w === w && r.h === h);
      if (row) row.n++;
      else rests.sheets.push({ key: s.key, w, h, n: 1 });
    };
    for (const r of s.plan.unused) for (let k = 0; k < r.n; k++) add(r.w, r.h);
    for (const sh of s.plan.sheets) for (const o of sh.offcuts) if (Math.min(o.w, o.h) >= minSheet) add(Math.floor(Math.max(o.w, o.h)), Math.floor(Math.min(o.w, o.h)));
  }
  rests.bars.sort((a, b) => b.len - a.len);
  return { ...store, rests };
}

// ---------- files ----------
export function listCsv(t, groups, prices) {
  const de = t.lang === "de", sep = de ? ";" : ",";
  const cell = (v) => (typeof v === "number" ? (de ? String(v).replace(".", ",") : String(v)) : /["\n;,]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
  const lines = [[t("table.thGroup"), t("table.thCount"), t("table.thUnit"), t("table.thNeed"), t("table.thPack"), t("table.thPart"), t("table.thArticle"), t("table.thPrice"), t("table.thSum"),
    t("table.thShop"), t("table.thLink")]];
  for (const g of groups) for (const r of g.rows) {
    const i = lines.length + 1, p = rowPrice(r, prices);
    lines.push([groupName(t, g.id), r.n, r.unit === "m" ? "m" : t("table.pieces"), r.small ? r.need : "", r.pack ?? "", rowName(t, r), r.art ?? "", p > 0 ? p : "", `=B${i}*H${i}`,
      r.src ? sourceName(t, r.src) : "", r.src?.url ?? ""]);
  }
  lines.push(["", "", "", "", "", t("table.total"), "", "", `=${de ? "SUMME" : "SUM"}(I2:I${lines.length})`, "", ""]);
  return "﻿" + lines.map((l) => l.map(cell).join(sep)).join("\r\n") + "\r\n";
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// one sheet of the plan as SVG, in mm, the sheet's lower left corner at the origin, the grain along its width
export function sheetSvg(t, sheet, { grain }) {
  const { w, h } = sheet, Y = (y) => h - y, f = (v) => Math.round(v * 10) / 10, size = Math.max(w, h);
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(-size * 0.02)} ${f(-size * 0.05)} ${f(w + size * 0.04)} ${f(h + size * 0.07)}" class="sheet-svg" role="img"`
    + ` aria-label="${esc(t("table.svgSheet", { w, h }))}">`];
  out.push(`<rect x="0" y="0" width="${w}" height="${h}" class="sv-board"/>`);
  if (sheet.trim > 0) out.push(`<rect x="${sheet.trim}" y="${sheet.trim}" width="${f(w - 2 * sheet.trim)}" height="${f(h - 2 * sheet.trim)}" class="sv-trim"/>`);
  for (const o of sheet.offcuts) {
    out.push(`<rect x="${f(o.x)}" y="${f(Y(o.y + o.h))}" width="${f(o.w)}" height="${f(o.h)}" class="sv-off"/>`);
    const label = t("table.svgRest", { a: Math.round(o.w), b: Math.round(o.h) }), fs = Math.min(o.w / (label.length * 0.58 + 1), o.h / 2.5, size / 45);
    if (fs > size / 140) out.push(`<text x="${f(o.x + o.w / 2)}" y="${f(Y(o.y + o.h / 2) + fs / 3)}" font-size="${f(fs)}" class="sv-offt">${esc(label)}</text>`);
  }
  for (const q of sheet.placed) {
    out.push(`<rect x="${f(q.x)}" y="${f(Y(q.y + q.h))}" width="${f(q.w)}" height="${f(q.h)}" class="sv-piece${grain && q.piece.fixed ? " sv-grain" : ""}"/>`);
    const fs = Math.min(q.w / (q.piece.code.length * 0.62 + 1), q.h / 3, size / 30);
    const cx = q.x + q.w / 2, cy = Y(q.y + q.h / 2);
    if (fs > size / 200) {
      out.push(`<text x="${f(cx)}" y="${f(cy)}" font-size="${f(fs)}" class="sv-code">${esc(q.piece.code)}</text>`);
      out.push(`<text x="${f(cx)}" y="${f(cy + fs * 1.05)}" font-size="${f(fs * 0.62)}" class="sv-size">${esc(`${f(q.piece.a)} × ${f(q.piece.b)}`)}${grain && q.piece.fixed ? " ↔" : ""}</text>`);
    }
  }
  const r = size / 75;
  for (const [i, c] of sheet.cuts.entries()) {
    out.push(`<line x1="${f(c.x1)}" y1="${f(Y(c.y1))}" x2="${f(c.x2)}" y2="${f(Y(c.y2))}" class="sv-cut"/>`);
    const mx = (c.x1 + c.x2) / 2, my = Y((c.y1 + c.y2) / 2);
    out.push(`<circle cx="${f(mx)}" cy="${f(my)}" r="${f(r)}" class="sv-num"/><text x="${f(mx)}" y="${f(my + r * 0.4)}" font-size="${f(r * 1.15)}" class="sv-numt">${i + 1}</text>`);
  }
  if (grain) out.push(`<text x="0" y="${f(-size * 0.015)}" font-size="${f(size / 45)}" class="sv-note">${esc(t("table.svgGrain"))}</text>`);
  out.push("</svg>");
  return out.join("");
}
export const SVG_CSS = `.sheet-svg{width:100%;height:auto;display:block}.sv-board{fill:#efe6d6;stroke:#6b5a3e;stroke-width:2}.sv-trim{fill:none;stroke:#6b5a3e;stroke-width:1;stroke-dasharray:8 6}
.sv-piece{fill:#cfe0f7;stroke:#1d3f7a;stroke-width:2}.sv-grain{fill:#bcd3f3}.sv-off{fill:#e3e3e3;stroke:#9a9a9a;stroke-width:1;stroke-dasharray:6 5}
.sv-code{font-family:IBM Plex Mono,Consolas,monospace;font-weight:600;text-anchor:middle;fill:#0f2449}.sv-size{font-family:IBM Plex Sans,Arial,sans-serif;text-anchor:middle;fill:#24406f}
.sv-offt{font-family:IBM Plex Sans,Arial,sans-serif;text-anchor:middle;fill:#777}.sv-cut{stroke:#c0392b;stroke-width:2.5}.sv-num{fill:#fff;stroke:#c0392b;stroke-width:2}
.sv-numt{font-family:IBM Plex Sans,Arial,sans-serif;font-weight:600;text-anchor:middle;fill:#c0392b}.sv-note{font-family:IBM Plex Sans,Arial,sans-serif;fill:#6b5a3e}`;

// the whole plan to print: what to buy, the bars, every sheet with its cuts, the rests
export function planHtml(t, result, { title, list, tables, prices = {}, store, date = new Date() }) {
  const n = (v) => t.num(v), money = (v) => t("table.valPrice", { v });
  const head = `<!DOCTYPE html><html lang="${t.lang}"><head><meta charset="utf-8"><title>${esc(title)} · ${esc(list)}</title><style>
@page{size:A4 landscape;margin:12mm}body{font:11pt/1.4 "IBM Plex Sans",Arial,sans-serif;color:#17202a;margin:0 auto;max-width:270mm}h1{font-size:18pt;margin:0 0 2mm}
h2{font-size:14pt;margin:8mm 0 2mm;break-after:avoid}h3{font-size:12pt;margin:5mm 0 2mm;break-after:avoid}table{border-collapse:collapse;width:100%;font-size:10pt}
th,td{border-bottom:1px solid #ccc;padding:1.2mm 2mm 1.2mm 0;text-align:left;vertical-align:top}.r{text-align:right;font-variant-numeric:tabular-nums}.muted{color:#5a6571}
.sheet{break-inside:avoid;margin-bottom:6mm}.bar{display:flex;border:1px solid #6b7785;height:9mm;margin:1mm 0 3mm;font-size:8pt}.bar span{border-right:1px solid #6b7785;background:#d9dfe6;
overflow:hidden;white-space:nowrap;padding:0 1mm;line-height:9mm}.bar span.rest{background:none;color:#5a6571}${SVG_CSS}</style></head><body>`;
  const out = [head, `<h1>${esc(title)}: ${esc(list)}</h1><p class="muted">${esc(t("table.planLead", { date: date.toLocaleDateString(t.lang === "de" ? "de-DE" : "en-GB") }))}</p>`];
  out.push(`<h2>${esc(t("table.hTables"))}</h2><table><tr><th>${esc(t("table.thCode"))}</th><th>${esc(t("table.thTable"))}</th><th class="r">${esc(t("table.thCount"))}</th></tr>`,
    ...tables.map((e) => `<tr><td>${esc(e.letter)}</td><td>${esc(e.name)} <span class="muted">${esc(e.size)}</span></td><td class="r">${n(e.n)}</td></tr>`), "</table>");
  out.push(`<h2>${esc(t("table.hBuy"))}</h2><table><tr><th class="r">${esc(t("table.thCount"))}</th><th>${esc(t("table.thPart"))}</th><th class="r">${esc(t("table.thSum"))}</th></tr>`);
  for (const g of result.groups) {
    out.push(`<tr><th colspan="3">${esc(groupName(t, g.id))}</th></tr>`);
    for (const r of g.rows) {
      const p = rowPrice(r, prices), extra = r.small && r.n !== r.need ? ` <span class="muted">${esc(t("table.needNote", { need: r.need }))}</span>` : "";
      out.push(`<tr><td class="r">${r.unit === "m" ? esc(t("table.metres", { v: r.n })) : n(r.n)}</td><td>${esc(rowName(t, r))}${extra}</td><td class="r">${p > 0 ? esc(money(p * r.n)) : ""}</td></tr>`);
    }
  }
  const { sum, missing } = listSum(result.groups, prices);
  out.push(`<tr><th></th><th>${esc(t("table.total"))}${missing ? ` <span class="muted">${esc(t("table.missing", { n: missing }))}</span>` : ""}</th><th class="r">${esc(money(sum))}</th></tr></table>`);
  // bars
  out.push(`<h2>${esc(t("table.hListBars", { k: store.bars.kerf }))}</h2>`);
  for (const [i, b] of result.bars.bars.entries()) {
    out.push(`<div><strong>${esc(t(b.rest ? "table.barFromRest" : "table.barNew", { n: i + 1, l: mm(t, b.len) }))}</strong> <span class="muted">${esc(t("table.barRest", { v: b.left }))}</span></div><div class="bar">`,
      ...b.pieces.map((p) => `<span style="flex-basis:${((100 * p.len) / b.len).toFixed(2)}%">${esc(p.code)} · ${esc(mm(t, p.len))}</span>`),
      `<span class="rest" style="flex:1"></span></div>`);
  }
  // sheets
  for (const s of result.sheets) {
    out.push(`<h2>${esc(t("table.hListSheets", { name: materialName(t, s.mat), k: store.sheets.kerf, m: store.sheets.trim }))}</h2>`);
    for (const [i, sh] of s.plan.sheets.entries()) {
      out.push(`<div class="sheet"><h3>${esc(t(sh.rest ? "table.sheetFromRest" : "table.sheetNew", { n: i + 1, of: s.plan.sheets.length, w: sh.w, h: sh.h }))}</h3>`, sheetSvg(t, sh, { grain: s.mat.grain }));
      out.push(`<table><tr><th>${esc(t("table.thCode"))}</th><th class="r">${esc(t("table.thSize"))}</th><th>${esc(t("table.thGrain"))}</th></tr>`,
        ...[...sh.placed].sort((a, b) => a.piece.code.localeCompare(b.piece.code, undefined, { numeric: true }))
          .map((q) => `<tr><td>${esc(q.piece.code)}</td><td class="r">${esc(`${mm(t, q.piece.a)} × ${mm(t, q.piece.b)}`)}</td><td>${s.mat.grain && q.piece.fixed ? esc(t("table.grainKeep")) : ""}</td></tr>`), "</table></div>");
    }
    if (s.plan.unplaced.length) out.push(`<p><strong>${esc(t("table.unplaced", { n: s.plan.unplaced.length, list: s.plan.unplaced.map((p) => p.code).join(", ") }))}</strong></p>`);
  }
  out.push("</body></html>");
  return out.join("\n");
}
