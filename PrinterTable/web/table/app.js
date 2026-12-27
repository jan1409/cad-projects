// Parametric printer table - UI. The parts come from src/table.js, the lists from src/shopping.js; both run here and
// at once. Only the STEP file needs the geometry kernel (worker.js, loaded when asked for).
// Texts: src/strings.js and the {en, de} labels of the spec; the language switch re-renders in place.
import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { zipSync } from "./vendor/fflate.js";
import { translator, applyDom, mountLangSwitch, num, pick } from "./vendor/i18n.js";
import { AXES, PROFILE, partBox, tableEnv, tableParts, visible } from "./src/table.js";
import { COLORS } from "./src/step.js";
import { madePrints } from "./src/jigs.js";
import { checklistHtml, labelsHtml, manualHtml } from "./src/manual.js";
import { barCodes, buildSteps, partNames } from "./src/guide.js";
import { barRest, cutLists, dxfFiles, groupName, itemUrl, levelRows, mm, priceSum, printFiles, printNotes, profileName, rowCount, rowName, sheetName, sheetSize,
  shoppingCsv, shoppingList, tagOf, warningText, workList } from "./src/shopping.js";
import { sourceHint, sourceName } from "./src/sources.js";
import S from "./src/strings.js";
import { mountLists } from "./lists.js";
import { SVG_CSS } from "./src/collect.js";

const $ = (id) => document.getElementById(id);
const t = translator(S);
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};
const spec = await (await fetch(new URL("./table_params.json", import.meta.url))).json();
const P = spec.parameters, KEYS = Object.keys(P);
const STORE = "printer-table-inputs", PRICES = "printer-table-prices", FILE = "Printer_Table";
const load = (key) => { try { return JSON.parse(localStorage.getItem(key) || "{}") ?? {}; } catch { return {}; } };
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ } };

// ---------- state ----------
const inputs = Object.fromEntries(KEYS.map((k) => [k, P[k].default]));
const valid = (p, v) => (p.type === "choice" ? p.options.some(([o]) => o === v) : p.type === "bool" ? typeof v === "boolean" : typeof v === "number" && v >= p.min && v <= p.max);
for (const [k, v] of Object.entries(load(STORE))) if (P[k] && valid(P[k], v)) inputs[k] = v;
const prices = Object.fromEntries(Object.entries(load(PRICES)).filter(([, v]) => v > 0));
let env = null, parts = []; // of the last table that fits
let current = true; // false: the inputs do not fit, the view still shows the last table

// ---------- parameters (generated from the spec) ----------
const labels = [], controls = {}; // key: {row: [name, control], set(value, forced)}
const button = (text, click) => {
  const b = el("button", { type: "button", textContent: text });
  b.addEventListener("click", click);
  return b;
};
for (const g of spec.groups) {
  const head = el("div", { className: "label", id: `group-${g.id}` }), box = el("div", { className: "params" });
  labels.push(() => { head.textContent = pick(g.label); });
  for (const key of KEYS.filter((k) => P[k].group === g.id)) {
    const p = P[key], text = el("span"), help = el("small"), field = p.type === "float" || p.type === "bool";
    const name = el(field ? "label" : "div", { className: "param-name", id: `name-${key}` }, text, help);
    if (field) name.htmlFor = key;
    labels.push(() => { text.textContent = pick(p.label); help.textContent = pick(p.help); });
    let control, set;
    if (p.type === "int") {
      const minus = button("−", () => setInput(key, inputs[key] - 1)), plus = button("+", () => setInput(key, inputs[key] + 1)), out = el("output", { id: key });
      labels.push(() => {
        minus.ariaLabel = t("table.decrease", { name: pick(p.label) });
        plus.ariaLabel = t("table.increase", { name: pick(p.label) });
      });
      control = el("div", { className: "stepper" }, minus, out, plus);
      set = (v) => { out.textContent = v; minus.disabled = v <= p.min; plus.disabled = v >= p.max; };
    } else if (p.type === "choice") {
      const buttons = p.options.map(([value, label]) => {
        const b = button("", () => setInput(key, value));
        labels.push(() => { b.textContent = pick(label); });
        return [value, b];
      });
      control = el("div", { className: "seg", id: key }, ...buttons.map(([, b]) => b));
      control.setAttribute("role", "group");
      control.setAttribute("aria-labelledby", `name-${key}`);
      set = (v) => buttons.forEach(([value, b]) => b.setAttribute("aria-pressed", String(value === v)));
    } else if (p.type === "bool") {
      control = el("input", { type: "checkbox", id: key });
      control.addEventListener("change", () => setInput(key, control.checked));
      set = (v, forced) => { control.checked = v || forced; control.disabled = forced; };
    } else {
      const input = el("input", { type: "number", id: key, inputMode: "decimal", min: p.min, max: p.max, step: p.step });
      input.addEventListener("change", () => setInput(key, input.value === "" ? NaN : Number(input.value)));
      control = el("div", { className: "num" }, input, el("span", { textContent: p.unit }));
      set = (v) => { input.value = v; };
    }
    controls[key] = { row: [name, control], set };
    box.append(name, control);
  }
  const section = el("section", {}, head, box);
  section.setAttribute("aria-labelledby", head.id);
  $("groups").append(section);
}
const presetButtons = spec.presets.map((p) => {
  const b = button("", () => { Object.assign(inputs, p.set); changed(); });
  labels.push(() => { b.textContent = pick(p.label); });
  return [p, b];
});
$("presets").append(...presetButtons.map(([, b]) => b));

function setInput(key, value) {
  const p = P[key];
  if (p.type === "int" || p.type === "float") {
    if (!Number.isFinite(value)) value = p.default;
    value = Math.min(p.max, Math.max(p.min, p.type === "int" ? Math.round(value) : Math.round(value * 10) / 10));
  }
  inputs[key] = value;
  changed();
}
function changed() {
  save(STORE, inputs);
  render();
}

// ---------- page ----------
let status = null; // [key, vars, kind], shown again after a language switch
function say(key, vars = {}, kind = "") {
  status = [key, vars, kind];
  $("status").textContent = t(key, vars);
  $("status").className = `status ${kind}`;
}
const problemText = (p) => ({
  height: () => t("table.errHeight", p.vars), depth: () => t("table.errDepth", p.vars),
  plate: () => (p.vars.lo <= p.vars.hi ? t("table.errPlate", p.vars) : t("table.errPlateNone", p.vars)), drawers: () => t("table.errDrawers", p.vars), topDrawer: () => t("table.errTopDrawer", p.vars),
  shelf: () => t("table.errShelf", p.vars), wallSheet: () => t("table.errWallSheet", p.vars),
})[p.code]();

function render() {
  const next = tableEnv(spec, inputs);
  current = next.ok;
  if (next.ok) {
    env = next;
    parts = tableParts(env);
    showParts();
  }
  for (const key of KEYS) {
    const { row, set } = controls[key];
    for (const e of row) e.hidden = !visible(key, inputs);
    set(inputs[key], next.forced.includes(key));
  }
  for (const [p, b] of presetButtons) b.setAttribute("aria-pressed", String(Object.entries(p.set).every(([k, v]) => inputs[k] === v)));
  const notice = (kind, text) => el("p", { className: `notice ${kind}`, textContent: text });
  $("notices").replaceChildren(
    ...next.problems.map((p) => notice("err", problemText(p))),
    ...(next.ok ? next.warnings.map((w) => notice("signal", warningText(t, w))) : []),
    ...(next.forced.includes("top_plate") ? [notice("", t("table.forcedTop"))] : []),
    ...(next.forced.includes("mid") ? [notice("", t("table.forcedMid"))] : []));
  $("chips").replaceChildren(...(next.ok ? [el("span", { className: "chip", textContent: t("table.okFits") })] : []),
    ...(next.ok && next.anchor ? [el("span", { className: "chip", textContent: t("table.okAnchor") })]
      : next.ok && next.tip >= spec.estimate.tip_min ? [el("span", { className: "chip", textContent: t("table.okTip") })] : []));
  if (next.ok) say("table.statusOk", { n: parts.length });
  else say("table.statusBad", {}, "err");
  renderData();
  renderLists();
  renderFiles();
  if (!$("pane-lists").hidden) lists.render();
}

function renderData() {
  const rows = [], cuts = env && cutLists(env, parts);
  if (current) {
    rows.push([t("table.rowSize"), t("table.valSize", { l: env.LA, b: env.B, h: env.top ? env.H + env.hu + env.p + env.ta : env.H })]);
    if (env.top) rows.push([t("table.rowInner"), t("table.valSize", { l: env.L - 2 * env.p, b: env.B - env.p, h: env.hu })]);
    if (env.shelf) rows.push([t("table.rowShelf"), t("table.valShelf", { v: env.hS })], [t("table.rowComp"), t("table.valSize", { l: env.comp.w, b: env.comp.d, h: env.comp.h })],
      [t("table.rowFits"), env.comp.fits.length ? env.comp.fits.join(", ") : t("table.fitsNone")]);
    if (env.fil) rows.push([t("table.rowFil"), num(env.fil.count)]);
    rows.push([t("table.rowProfile"), t("table.metres", { v: Math.ceil(cuts.total / 100) / 10 })]);
    if (env.drawers || env.dry) rows.push([t("table.rowSlides"), t("table.valMm", { v: env.SL })]);
    if (env.dry) rows.push([t("table.rowDry"), num(env.dryFit.count)]);
    if (env.spools) rows.push([t("table.rowSpools"), num(env.spools.count)]);
    rows.push([t("table.rowWeight"), t("table.valWeight", { v: env.mass })]);
    if (env.tip !== null) rows.push([t("table.rowTip"), t("table.valTip", { f: env.tip })]);
    const { sum, any } = priceSum(shoppingList(env, parts), prices);
    if (any) rows.push([t("table.rowPrice"), t("table.valPrice", { v: sum })]);
  }
  $("sheet").replaceChildren(...rows.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })]));
  const tipVars = current && { d: env.E.drawer_load, s: env.E.spool, b: env.E.drybox, p: env.load, q: env.load2 };
  $("tip-help").textContent = [current && env.tip !== null ? t(env.shelf ? "table.tipHelpShelf" : "table.tipHelp", tipVars) : "",
    current && env.shelf ? t("table.fitsHelp", { list: env.S.printers.map((q) => t("table.fitsPrinter", { name: q.name, w: q.size[0], d: q.size[1], h: q.size[2] })).join("; "), r: env.S.printer_room }) : ""].filter(Boolean).join(" ");
}

// a table from rows of cells; a cell is text, a node, or [text or node, class]
function grid(head, rows, foot) {
  const cells = (tag, row) => el("tr", {}, ...row.map((c) => {
    const [content, className = ""] = Array.isArray(c) ? c : [c];
    const e = el(tag, { className }, content);
    if (tag === "th") e.scope = "col";
    return e;
  }));
  return el("table", {}, el("thead", {}, cells("th", head)), el("tbody", {}, ...rows.map((r) => cells("td", r))), ...(foot ? [el("tfoot", {}, cells("td", foot))] : []));
}
// where to buy a row of the list: a dealer, item's number
const outside = (url, text) => el("a", { href: url, target: "_blank", rel: "noopener noreferrer", textContent: text });
function rowSource(r) {
  const out = [], hint = r.src ? sourceHint(t, r.src) : "";
  if (r.src) out.push(r.src.url ? outside(r.src.url, sourceName(t, r.src)) : sourceName(t, r.src), ...(hint ? [` (${hint})`] : []));
  if (r.art) out.push(...(out.length ? [" · "] : []), outside(itemUrl(r.art), t("table.itemNo", { art: r.art })));
  return out.length ? [el("small", {}, ...out)] : [];
}
const h2 = (text) => el("h2", { textContent: text }), note = (text) => el("p", { className: "note", textContent: text });

function renderLists() {
  if (!current) {
    for (const id of ["pane-list", "pane-cut"]) $(id).replaceChildren(note(t("table.statusBad")));
    return;
  }
  // shopping list with the user's prices
  const groups = shoppingList(env, parts), out = [note(t("table.listNote")), note(t("table.listPrices"))];
  const head = () => [[t("table.thCount"), "r n"], t("table.thPart"), [t("table.thPrice"), "r price"], [t("table.thSum"), "r sum"]];
  const totals = () => {
    const { sum, missing } = priceSum(groups, prices);
    total.textContent = t("table.valPrice", { v: sum });
    missingText.textContent = missing ? t("table.missing", { n: missing }) : "";
    renderData();
  };
  const total = el("span"), missingText = el("span");
  for (const g of groups) {
    out.push(h2(groupName(t, g.id)), grid(head(), g.rows.map((r) => {
      const price = el("input", { type: "number", min: 0, step: 0.01, inputMode: "decimal", value: prices[r.id] ?? "", ariaLabel: t("table.priceFor", { name: rowName(t, r) }) });
      const line = el("span");
      const show = () => { line.textContent = prices[r.id] > 0 ? t("table.valPrice", { v: prices[r.id] * r.n }) : ""; };
      show();
      price.addEventListener("input", () => {
        const v = Number(price.value);
        if (v > 0) prices[r.id] = v;
        else delete prices[r.id];
        save(PRICES, prices);
        show();
        totals();
      });
      return [[rowCount(t, r), "r n"], [el("span", {}, rowName(t, r), ...rowSource(r)), "part"], [price, "r price"], [line, "r sum"]];
    })));
    if (g.id === "printed") out.push(...printNotes(t, parts).map(note));
  }
  out.push(h2(t("table.total")), el("p", {}, el("strong", {}, total), " ", missingText));
  $("pane-list").replaceChildren(...out);
  totals();

  // cutting plan
  const cuts = cutLists(env, parts), r = (text) => [text, "r"], codes = barCodes(env, parts, partNames(t, env, parts));
  $("pane-cut").replaceChildren(
    h2(t("table.hProfiles")), grid([[t("table.thCount"), "r n"], t("table.thPart"), [t("table.thLength"), "r"]], cuts.profiles.map((q) => [[num(q.n), "r n"], profileName(t, q.kind), r(mm(t, q.len))])),
    h2(t("table.hBars", { l: env.bar / 1000 })), el("div", { className: "bars" }, ...cuts.bars.map((b, i) => {
      const track = el("div", { className: "track" }, ...b.map((l, k) => {
        const s = el("span", { textContent: `${codes[i][k]} · ${mm(t, l)}` });
        s.style.flexBasis = `${(100 * l) / env.bar}%`;
        return s;
      }));
      const rest = barRest(env, b);
      return el("div", { className: "bar" }, el("span", { textContent: t("table.bar", { n: i + 1 }) }), track, el("small", { textContent: rest >= 0 ? t("table.barRest", { v: rest }) : "" }));
    })),
    h2(t("table.hLevels")), grid([t("table.thFrame"), t("table.thBeams"), [t("table.thOverPost"), "r"], [t("table.thOverFloor"), "r"]],
      levelRows(t, env).map((l) => [l.name, l.beams, r(mm(t, l.post)), r(mm(t, l.floor))])), note(t("table.levelNote")),
    h2(t("table.hWork")), el("ul", {}, ...workList(t, env, parts).map((w) => el("li", { textContent: w }))),
    h2(t("table.hSheets")), grid([[t("table.thCount"), "r n"], t("table.thPart"), [t("table.thSize"), "r"]], cuts.sheets.map((s) => [[num(s.n), "r n"], sheetName(t, s), r(sheetSize(t, s))])),
    h2(t("table.hSteps")), el("ol", {}, ...buildSteps(t, env, parts).map((s) => el("li", {}, el("strong", { textContent: s.title }), ...s.check.flatMap((c) => [el("br"), el("small", { textContent: c })])))));
}

// lists of saved tables (lists.js): drawn while their tab is open
const lists = mountLists({
  el, t, spec, pane: $("pane-lists"), grid, h2, note, button, rowSource, give, openHtml: (html) => openPage(() => html),
  state: () => ({ ok: current, inputs: { ...inputs } }), apply: (next) => { Object.assign(inputs, next); changed(); },
  prices, savePrices: () => save(PRICES, prices), title: () => pick(spec.title),
});
document.head.append(el("style", { textContent: SVG_CSS }));
const tabs = [...$("tabs").children];
function selectTab(id) {
  for (const b of tabs) {
    const on = b.dataset.tab === id;
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
    $(`pane-${b.dataset.tab}`).hidden = !on;
  }
  if (id === "lists") lists.render();
}
tabs.forEach((b, i) => {
  b.addEventListener("click", () => selectTab(b.dataset.tab));
  b.addEventListener("keydown", (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    const n = tabs[(i + d + tabs.length) % tabs.length];
    selectTab(n.dataset.tab);
    n.focus();
  });
});
selectTab("view");

// ---------- files ----------
let stepWorker = null;
function renderFiles() {
  const list = [
    ["zip", t("table.fileZip"), t("table.fileZipSub")], ["csv", t("table.fileCsv"), t("table.fileCsvSub")], ["manual", t("table.fileManual"), t("table.fileManualSub")],
    ["checklist", t("table.fileChecklist"), t("table.fileChecklistSub")], ["labels", t("table.fileLabels"), t("table.fileLabelsSub")],
    ["dxf", t("table.fileDxf"), t("table.fileDxfSub")], ...(env && (printFiles(env, parts).length || madePrints(env).length) ? [["print", t("table.filePrint"), t("table.filePrintSub")]] : []),
    ["step", t("table.fileStep"), t("table.fileStepSub")],
  ];
  $("files").replaceChildren(...list.map(([key, label, sub]) => {
    const make = (name, click) => {
      const btn = button(name, click);
      btn.disabled = !current || (key === "step" && stepWorker !== null);
      btn.setAttribute("aria-label", `${name}: ${label}`);
      return btn;
    };
    const page = { manual, checklist: checklistPage, labels: labelsPage }[key];
    const buttons = el("div", { className: "buttons" }, ...(page ? [make(t("table.open"), () => openPage(page))] : []), make(t("table.download"), () => download(key)));
    return el("div", { className: `file${key === "zip" ? " primary" : ""}` }, el("strong", { textContent: label }), buttons, el("small", { textContent: sub }));
  }));
}
function give(data, name) {
  const a = el("a", { href: URL.createObjectURL(new Blob([data])), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
// texts are written at download time, in the page's current language
const manual = () => manualHtml(t, env, parts, { title: pick(spec.title), prices, pictures: stepPictures(buildSteps(t, env, parts)) });
const checklistPage = () => checklistHtml(t, env, parts, { title: pick(spec.title) });
const labelsPage = () => labelsHtml(t, env, parts, { title: pick(spec.title) });
let opened = null;
function openPage(make) {
  if (opened) URL.revokeObjectURL(opened);
  opened = URL.createObjectURL(new Blob([make()], { type: "text/html;charset=utf-8" }));
  window.open(opened, "_blank");
}
// the drill templates of this table, built by a worker of their own (it loads the geometry kernel)
function makeJigs(list) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    w.onmessage = ({ data }) => { w.terminate(); data.type === "jigs" ? resolve(data.files) : reject(new Error(data.message)); };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || "worker")); };
    w.postMessage({ jigs: list, geo: { p: env.p, S: { ph: env.S.ph } } });
  });
}
// the STL files beside the page and the drill templates, as ZIP entries
async function prints(dir) {
  const load = async (name) => {
    const res = await fetch(new URL(`./${name}`, import.meta.url));
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    return [dir + name, new Uint8Array(await res.arrayBuffer())];
  };
  const jigs = madePrints(env), made = jigs.length ? (say("table.statusJigs", {}, "busy"), await makeJigs(jigs)) : [];
  return Object.fromEntries([...await Promise.all(printFiles(env, parts).map(load)), ...made.map(([n, b]) => [dir + n, new Uint8Array(b)])]);
}
async function download(key) {
  const name = `${FILE}_${tagOf(env)}`, enc = (s) => new TextEncoder().encode(s);
  const csv = () => shoppingCsv(t, shoppingList(env, parts), prices);
  const dxf = (dir) => Object.fromEntries(dxfFiles(cutLists(env, parts)).map((f) => [dir + f.name, enc(f.data)]));
  if (key === "csv") give(csv(), `${name}_shopping_list.csv`);
  else if (key === "manual") give(manual(), `${name}_BUILD_SHEET.html`);
  else if (key === "checklist") give(checklistPage(), `${name}_CHECKLIST.html`);
  else if (key === "labels") give(labelsPage(), `${name}_LABELS.html`);
  else if (key === "dxf") give(zipSync(dxf(""), { level: 6 }), `${name}_dxf.zip`);
  else if (key === "step") buildStep(name);
  else {
    const texts = key === "zip" ? { "shopping_list.csv": enc(csv()), "BUILD_SHEET.html": enc(manual()), "CHECKLIST.html": enc(checklistPage()), "LABELS.html": enc(labelsPage()), ...dxf("dxf/") } : {};
    try {
      give(zipSync({ ...texts, ...(await prints(key === "zip" ? "print/" : "")) }, { level: 6 }), `${name}${key === "zip" ? "" : "_print"}.zip`);
      if (madePrints(env).length) say("table.statusOk", { n: parts.length });
    } catch (e) {
      say("table.statusFailed", { error: e.message }, "err");
    }
  }
}
function buildStep(name) {
  if (stepWorker) return;
  stepWorker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  say("table.statusStep", {}, "busy");
  renderFiles();
  const end = (key, vars, kind) => {
    stepWorker.terminate();
    stepWorker = null;
    say(key, vars, kind);
    renderFiles();
  };
  stepWorker.onmessage = ({ data }) => {
    if (data.type === "done") {
      give(data.step, `${name}.step`);
      end("table.statusStepDone");
    } else end("table.statusFailed", { error: data.message }, "err");
  };
  stepWorker.onerror = (e) => end("table.statusFailed", { error: e.message || "worker" }, "err");
  stepWorker.postMessage({ parts });
}

// ---------- 3-D view ----------
const canvas = $("view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 10, 20000);
camera.up.set(0, 0, 1);
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
orbit.maxPolarAngle = Math.PI * 0.55;
const lights = () => {
  const sun = new THREE.DirectionalLight(0xffffff, 1.7);
  sun.position.set(700, -1500, 2200);
  return [new THREE.HemisphereLight(0xffffff, 0x8f98a3, 1.9), sun];
};
scene.add(...lights());
const VIEW_FROM = new THREE.Vector3(-0.55, -1, 0.32).normalize();
const MATS = Object.fromEntries(Object.entries(COLORS).map(([k, color]) => [k, k === "acrylic"
  ? new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide, roughness: 0.2 })
  : new THREE.MeshStandardMaterial({ color, roughness: k === "alu" || k === "steel" ? 0.45 : 0.75, metalness: k === "alu" || k === "steel" ? 0.25 : 0 })]));
const LINE = new THREE.LineBasicMaterial({ color: 0x20262c, transparent: true, opacity: 0.45 });
const root = new THREE.Group();
scene.add(root);

// prism outlines pushed along z, at the origin; kept as long as the table uses them
let cache = new Map();
function prismGeometry(p, used) {
  const src = p.profile ? PROFILE : p, [cu, cv] = p.profile ?? p.circle?.c ?? p.poly[0];
  const rel = ([x, y]) => (p.profile ? [x, y] : [x - cu, y - cv]), key = p.circle ? `c ${p.circle.r} ${p.len}` : p.profile ? `p ${p.len}` :
    JSON.stringify([src.poly.map(rel), (src.holes ?? []).map((h) => [...rel(h.c), h.r]), p.len]);
  let geo = used.get(key) ?? cache.get(key);
  if (!geo) {
    const path = (pts) => pts.map((q) => new THREE.Vector2(...rel(q)));
    const shape = p.circle ? new THREE.Shape().absarc(0, 0, p.circle.r, 0, 2 * Math.PI) : new THREE.Shape(path(src.poly));
    if (!p.circle) {
      for (const q of src.inner ?? []) shape.holes.push(new THREE.Path(path(q)));
      for (const h of src.holes ?? []) shape.holes.push(new THREE.Path().absarc(...rel(h.c), h.r, 0, 2 * Math.PI, true));
    }
    const faces = new THREE.ExtrudeGeometry(shape, { depth: p.len, bevelEnabled: false, curveSegments: p.circle?.r > 30 ? 40 : 14 });
    geo = { faces, edges: new THREE.EdgesGeometry(faces, 25) };
  }
  used.set(key, geo);
  return { geo, at: [cu, cv] };
}
function prismObject(p, mat, used) {
  const { geo, at } = prismGeometry(p, used), obj = new THREE.Group(), [u, v, w] = AXES[p.axis];
  const unit = (i) => new THREE.Vector3().setComponent(i, 1);
  obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(unit(u), unit(v), unit(w)));
  obj.position.setComponent(u, at[0]).setComponent(v, at[1]).setComponent(w, p.w0);
  const mesh = new THREE.Mesh(geo.faces, MATS[mat]);
  if (mat === "acrylic") mesh.renderOrder = 2;
  obj.add(mesh, new THREE.LineSegments(geo.edges, LINE));
  return obj;
}
let pulls = [], doors = [], panes = [], shownSize = 0;
function showParts() {
  const used = new Map(), moving = new Map();
  root.clear();
  pulls = []; doors = []; panes = [];
  for (const part of parts) {
    let parent = root, offset = null;
    if (part.pull || part.door) {
      const id = part.pull?.id ?? `${part.door.id} ${part.door.dir}`;
      if (!moving.has(id)) {
        const g = new THREE.Group();
        if (part.pull) pulls.push({ g, travel: part.pull.travel });
        else {
          g.position.set(part.door.x, part.door.y, 0);
          doors.push({ g, dir: part.door.dir });
        }
        root.add(g);
        moving.set(id, g);
      }
      parent = moving.get(id);
      if (part.door) offset = parent.position;
    }
    for (const p of part.prisms) {
      const obj = prismObject(p, part.mat, used);
      if (offset) obj.position.sub(offset);
      parent.add(obj);
      if (part.mat === "acrylic" || part.kind === "wall") panes.push(obj);
    }
  }
  for (const [key, g] of cache) if (!used.has(key)) { g.faces.dispose(); g.edges.dispose(); }
  cache = used;
  for (const o of panes) o.visible = !view.panes;
  $("open-pulls").hidden = !pulls.length;
  $("open-doors").hidden = !doors.length;
  $("hide-panes").hidden = !panes.length;
  pose();
  frame();
}
// look at the whole table again when its size has changed noticeably
function frame() {
  const top = env.top ? env.H + env.hu + env.p : env.H, r = Math.hypot(env.L, env.B, top) / 2;
  if (Math.abs(r - shownSize) < 0.06 * r) return;
  const dir = shownSize ? camera.position.clone().sub(orbit.target).normalize() : VIEW_FROM;
  shownSize = r;
  orbit.target.set(0, 0, top / 2);
  // as near as the table's box allows, clear of the buttons below (resize() moves the picture up by half their height)
  resize();
  const lift = barHeight() / (canvas.parentElement.clientHeight || 600), room = 0.94 - lift; // 0 high: its tab is hidden
  fit(camera, orbit.target, dir, corners([-env.L / 2, -env.B / 2, 0], [env.L / 2, env.B / 2, top]), (q) => Math.max(Math.abs(q.x) / 0.9, Math.abs(q.y - lift) / room));
  orbit.update();
}
const corners = (lo, hi) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => new THREE.Vector3(k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]));
// moves the camera along dir until the farthest point fills the picture; size(q): how far out a projected point is, 1 = at the edge
function fit(cam, target, dir, points, size) {
  let d = 4000;
  for (let k = 0; k < 6; k++) {
    cam.position.copy(target).addScaledVector(dir, d);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    d *= Math.max(...points.map((c) => size(c.clone().project(cam))));
  }
}

// pictures for the build sheet: the whole table, then one per step with its new parts in blue (null where a step has no view).
// A step's view is a close-up of its focus box with dimensions drawn on top (guide.js); pull-outs that come on stand open.
const NEW = new THREE.MeshStandardMaterial({ color: 0x2f6be0, roughness: 0.7 });
const NEW_PANE = new THREE.MeshStandardMaterial({ color: 0x2f6be0, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
const DIM = "#c2410c";
function stepPictures(steps) {
  const stage = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 10, 20000), used = new Map(), lo = [0, 0, 0], hi = [0, 0, 0], OUT = 0.6;
  cam.up.set(0, 0, 1);
  stage.background = new THREE.Color(0xffffff);
  stage.add(...lights());
  const items = parts.map((part) => {
    const group = new THREE.Group(), [a, b] = partBox(part), out = part.pull ? OUT * part.pull.travel : 0;
    group.add(...part.prisms.map((p) => prismObject(p, part.mat, used)));
    stage.add(group);
    for (const i of [0, 1, 2]) { lo[i] = Math.min(lo[i], a[i] - (i === 1 ? out : 0)); hi[i] = Math.max(hi[i], b[i]); }
    return { part, group, out, step: steps.findIndex((s) => s.add.includes(part)) };
  });
  const ratio = renderer.getPixelRatio();
  renderer.setPixelRatio(1);
  // the camera along dir, the picture as wide and high as the box looks; px: its pixels
  const aim = (blo, bhi, dir, px) => {
    const target = new THREE.Vector3(...blo.map((v, i) => (v + bhi[i]) / 2)), points = corners(blo, bhi), reach = (q) => Math.max(Math.abs(q.x), Math.abs(q.y)) / 0.94;
    cam.aspect = 1;
    cam.updateProjectionMatrix();
    fit(cam, target, dir, points, reach);
    const seen = points.map((c) => c.clone().project(cam)), most = (k) => Math.max(...seen.map((q) => Math.abs(q[k])));
    cam.aspect = Math.min(1.9, Math.max(0.6, most("x") / most("y")));
    cam.updateProjectionMatrix();
    fit(cam, target, dir, points, reach);
    const w = Math.round(Math.sqrt(px * cam.aspect)), h = Math.round(w / cam.aspect);
    renderer.setSize(w, h, false);
    return [w, h];
  };
  const pose = (k) => { // k: the step, Infinity: all of it
    for (const { part, group, out, step } of items) {
      group.visible = step <= k;
      group.position.y = step === k ? -out : 0;
      for (const obj of group.children) obj.children[0].material = step === k ? (part.mat === "acrylic" ? NEW_PANE : NEW) : MATS[part.mat];
    }
  };
  // dimensions and labels on a 2-D copy of the picture: arrows between two points, or a label at one
  const annotate = (w, h, dims, shift) => {
    const out = document.createElement("canvas");
    out.width = w; out.height = h;
    const g = out.getContext("2d"), size = Math.max(15, Math.round(Math.sqrt(w * h) / 32)), at = (v) => {
      const q = new THREE.Vector3(v[0], v[1] - shift, v[2]).project(cam);
      return [((q.x + 1) / 2) * w, ((1 - q.y) / 2) * h];
    };
    g.drawImage(renderer.domElement, 0, 0, w, h);
    g.font = `600 ${size}px "IBM Plex Sans", "Segoe UI", sans-serif`;
    g.strokeStyle = g.fillStyle = DIM;
    g.lineWidth = Math.max(2, size / 8);
    const box = (text) => [g.measureText(text).width + size * 0.7, size * 1.45];
    const tag = (x, y, text) => {
      const [m, H] = box(text);
      x = Math.min(w - m / 2 - 2, Math.max(m / 2 + 2, x)); // inside the picture
      y = Math.min(h - H / 2 - 2, Math.max(H / 2 + 2, y));
      g.fillStyle = "rgba(255,255,255,.92)";
      g.fillRect(x - m / 2, y - H / 2, m, H);
      g.strokeRect(x - m / 2, y - H / 2, m, H);
      g.fillStyle = DIM;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, x, y + 1);
    };
    for (const d of dims) {
      const [ax, ay] = at(d.a), [bx, by] = at(d.b), len = Math.hypot(bx - ax, by - ay);
      if (len < 1) {
        g.beginPath(); g.arc(ax, ay, size / 4, 0, 2 * Math.PI); g.fill();
        const [m, H] = box(d.text);
        tag(ax + m / 2 + size * 0.6, ay - H / 2 - size * 0.6, d.text);
        continue;
      }
      const ux = (bx - ax) / len, uy = (by - ay) / len, head = Math.min(size * 0.7, len / 3);
      // the part of the line inside the picture (a tall height starts below it): arrowheads only at ends that show
      let s0 = 0, s1 = 1;
      for (const [p, q] of [[-(bx - ax), ax], [bx - ax, w - ax], [-(by - ay), ay], [by - ay, h - ay]]) {
        if (p === 0) { if (q < 0) s1 = -1; continue; }
        const r = q / p;
        if (p < 0) s0 = Math.max(s0, r); else s1 = Math.min(s1, r);
      }
      if (s0 >= s1) continue;
      const [cx, cy, dx, dy] = [ax + s0 * (bx - ax), ay + s0 * (by - ay), ax + s1 * (bx - ax), ay + s1 * (by - ay)];
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(dx, dy); g.stroke();
      for (const [x, y, s] of [[ax, ay, 1], [bx, by, -1]].filter(([, , s]) => (s > 0 ? s0 : 1 - s1) < 1e-9)) {
        g.beginPath(); g.moveTo(x, y);
        g.lineTo(x + s * head * ux - head * 0.45 * uy, y + s * head * uy + head * 0.45 * ux);
        g.lineTo(x + s * head * ux + head * 0.45 * uy, y + s * head * uy - head * 0.45 * ux);
        g.closePath(); g.fill();
      }
      // beside the line, the box clear of it: half its extent across the line plus a gap
      const [m, H] = box(d.text), off = (m / 2) * Math.abs(uy) + (H / 2) * Math.abs(ux) + size * 0.45;
      tag((cx + dx) / 2 - uy * off, (cy + dy) / 2 + ux * off, d.text);
    }
    return out.toDataURL("image/jpeg", 0.86);
  };
  pose(Infinity);
  aim(lo, hi, VIEW_FROM, 900000);
  renderer.render(stage, cam);
  const cover = renderer.domElement.toDataURL("image/jpeg", 0.88);
  const pictures = steps.map((s, k) => {
    if (!s.view) return null;
    const shift = s.view.pull ? OUT * s.view.pull : 0, [vl, vh] = s.view.focus;
    pose(k);
    const [w, h] = aim([vl[0], vl[1] - shift, vl[2]], [vh[0], vh[1] - shift, vh[2]], s.view.from ? new THREE.Vector3(...s.view.from).normalize() : VIEW_FROM, 560000);
    renderer.render(stage, cam);
    return annotate(w, h, s.view.dims, shift);
  });
  renderer.setPixelRatio(ratio);
  resize();
  renderer.render(scene, camera); // in the same task, so the view never shows the pictures
  return { cover, steps: pictures };
}
// pull-outs and doors
const view = { pulls: 0, doors: 0, panes: false, toPulls: 0, toDoors: 0 };
function pose() {
  for (const q of pulls) q.g.position.y = -q.travel * 0.6 * view.pulls;
  for (const q of doors) q.g.rotation.z = q.dir * view.doors * (Math.PI * 100) / 180;
}
const still = matchMedia("(prefers-reduced-motion: reduce)");
function step(dt) {
  let moved = false;
  for (const [k, to] of [["pulls", view.toPulls], ["doors", view.toDoors]]) {
    if (view[k] === to) continue;
    const d = still.matches ? 1 : dt / 450;
    view[k] = to > view[k] ? Math.min(to, view[k] + d) : Math.max(to, view[k] - d);
    moved = true;
  }
  if (moved) pose();
}
const toggle = (id, on) => $(id).setAttribute("aria-pressed", String(on));
$("open-pulls").addEventListener("click", () => toggle("open-pulls", (view.toPulls = 1 - view.toPulls) === 1));
$("open-doors").addEventListener("click", () => toggle("open-doors", (view.toDoors = 1 - view.toDoors) === 1));
$("hide-panes").addEventListener("click", () => {
  view.panes = !view.panes;
  toggle("hide-panes", view.panes);
  for (const o of panes) o.visible = !view.panes;
});
const barHeight = () => document.querySelector(".views").offsetHeight + 20;
function resize() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement;
  if (!w || !h) return; // the view's tab is hidden
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.setViewOffset(w, h, 0, barHeight() / 2, w, h);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas.parentElement);
resize();
let last = performance.now();
renderer.setAnimationLoop((now) => {
  step(Math.min(50, now - last));
  last = now;
  if ($("pane-view").hidden) return;
  orbit.update();
  renderer.render(scene, camera);
});

// ---------- start ----------
const relabel = () => {
  applyDom(t);
  $("title").textContent = document.title = pick(spec.title);
  labels.forEach((f) => f());
};
relabel();
mountLangSwitch();
document.addEventListener("langchange", () => {
  relabel();
  const s = status;
  render();
  if (stepWorker) say(...s);
});
render();
