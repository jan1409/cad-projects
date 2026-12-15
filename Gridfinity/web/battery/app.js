// Gridfinity battery box generator - UI. Inputs from battery_params.json "parameters"; geometry runs in worker.js, the
// datasheet, footprint and problems come from pageEnv in src/battery.js (bin_params.json holds the box and Rugged Case
// numbers). Texts: src/strings.js ("battery." keys) and the {en, de} labels of the spec; the language switch re-renders.
import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { translator, applyDom, mountLangSwitch, num, pick } from "./vendor/i18n.js";
import { pageEnv, perCellMax, batteryBuildSheet } from "./src/battery.js";
import S from "./src/strings.js";

const $ = (id) => document.getElementById(id);
const t = translator(S);
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};
const json = (f) => fetch(new URL(`./${f}`, import.meta.url)).then((r) => r.json());
const [spec, binSpec] = await Promise.all([json("battery_params.json"), json("bin_params.json")]);
const P = spec.parameters, KEYS = Object.keys(P).filter((k) => !k.startsWith("_"));
const GROUP = { cell: "params-kind", layout: "params-kind", packing: "params-kind", x_count: "params-size", y_count: "params-size", z_count: "params-size",
  per_cell: "params-fit", clearance: "params-fit", web: "params-fit" };
const PROBLEM = { foot: "battery.problemFoot", lidOpening: "battery.problemLidOpening", window: "battery.problemWindow",
  low: "battery.problemLow", empty: "battery.problemEmpty", grip: "battery.problemGrip", stack: "battery.problemStack", pit: "battery.problemPit",
  overlap: "battery.problemOverlap", rows: "battery.problemRows" };
const STORE = "gridfinity-battery-inputs";
const fileBase = "Gridfinity_Battery_Box";

// ---------- state ----------
const inputs = Object.fromEntries(KEYS.map((k) => [k, P[k].default]));
const valid = (p, v) => (p.type === "choice" ? p.options.some(([o]) => o === v) : typeof v === "number" && v >= p.min && v <= p.max);
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || "{}");
  for (const k of KEYS) if (valid(P[k], saved[k])) inputs[k] = saved[k];
} catch { /* storage unavailable: defaults */ }
if (inputs.cell !== spec.lie.cell) inputs.layout = "stand";
let built = null; // { tag, inputs, env, parts: {Box: {stl, volume}} }
let building = false;

const fmt = (v, d = 1) => num(v, d);
const short = (v) => String(+v.toFixed(2)).replace(".", ""); // file names: 0.3 -> 03
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const lying = () => inputs.layout === "lie";
// the largest n x n block per cell for the chosen battery, clearance and web
const maxPer = () => perCellMax(spec, binSpec, { cell: inputs.cell, clearance: inputs.clearance, web: inputs.web, x_count: 1, y_count: 1 });
// what is built: lying trays are the AA seesaw tray, lie.z_count high
const effective = () => (lying() ? { ...inputs, cell: spec.lie.cell, z_count: spec.lie.z_count } : { ...inputs });
const envOf = () => pageEnv(spec, binSpec, effective());
const webCounts = (i) => i.layout !== "lie" && (i.packing === "dense" || i.per_cell > 1);
const tagOf = (i) => `${i.cell}_${i.x_count}x${i.y_count}x${i.z_count}` +
  (i.layout === "lie" ? "_lying" : i.packing === "dense" ? "_dense" : `_${i.per_cell}x${i.per_cell}`) +
  (i.clearance !== P.clearance.default ? `_c${short(i.clearance)}` : "") + (webCounts(i) && i.web !== P.web.default ? `_w${short(i.web)}` : "");
const cellName = (c) => pick(P.cell.options.find(([o]) => o === c)?.[1] ?? { en: c, de: c });
const active = (key) => (key === "z_count" || key === "packing" ? !lying() : key === "per_cell" ? !lying() && inputs.packing !== "dense"
  : key === "web" ? webCounts(inputs) : true);

// ---------- parameters (generated from the spec, in three groups) ----------
const labels = []; // functions that write the current language into the controls
for (const key of KEYS) {
  const p = P[key];
  const text = el("span"), help = el("small");
  const name = el(p.type === "int" || p.type === "choice" ? "div" : "label", { className: "param-name", htmlFor: key, id: `${key}-name` }, text, help);
  labels.push(() => { text.textContent = pick(p.label); help.textContent = pick(p.help); });
  let control;
  if (p.type === "int") {
    const minus = el("button", { type: "button", textContent: "−" });
    const plus = el("button", { type: "button", textContent: "+" });
    labels.push(() => {
      minus.ariaLabel = t("common.decrease", { name: pick(p.label) });
      plus.ariaLabel = t("common.increase", { name: pick(p.label) });
    });
    minus.addEventListener("click", () => setInput(key, inputs[key] - 1));
    plus.addEventListener("click", () => setInput(key, inputs[key] + 1));
    control = el("div", { className: "stepper" }, minus, el("output", { id: key }), plus);
  } else if (p.type === "choice") {
    const seg = control = el("div", { className: "seg", role: "group", id: key }, ...p.options.map(([value, label]) => {
      const b = el("button", { type: "button" });
      b.dataset.value = value;
      b.addEventListener("click", () => setInput(key, value));
      labels.push(() => { b.textContent = pick(label); });
      return b;
    }));
    labels.push(() => { seg.ariaLabel = pick(p.label); });
  } else {
    control = el("input", { type: "number", id: key, inputMode: "decimal", min: p.min, max: p.max, step: p.step ?? 0.05 });
    control.addEventListener("change", () => setInput(key, Number(control.value)));
  }
  $(GROUP[key]).append(name, control);
}
const labelParams = () => labels.forEach((f) => f());

function setInput(key, value) {
  const p = P[key];
  if (p.type === "choice") inputs[key] = value;
  else {
    if (!Number.isFinite(value)) value = p.default;
    value = Math.min(p.max, Math.max(p.min, value));
    inputs[key] = p.type === "int" ? Math.round(value) : Math.round(value * 100) / 100;
  }
  if (key === "cell") { // a new battery starts with its fullest block; lying is AA only
    inputs.per_cell = maxPer();
    if (value !== spec.lie.cell) inputs.layout = "stand";
  }
  try { localStorage.setItem(STORE, JSON.stringify(inputs)); } catch { /* ignore */ }
  render();
}

// smallest Rugged Case for the box, or why none takes it; called when shown, so it is in the current language
function caseFit(env) {
  const rc = binSpec.rugged_case;
  if (env.caseWide) return { ok: false, text: t("box.fitWide", { x: rc.x_max, y: rc.y_max }) };
  if (env.caseNeed === null) return { ok: false, text: t("battery.caseNone", { z: rc.z_max }) };
  return { ok: true, text: t("box.fitOk", { x: env.caseSize[0], y: env.caseSize[1], z: env.caseNeed }) };
}

function render() {
  const lie = lying(), max = maxPer(), eff = effective();
  for (const key of KEYS) {
    const p = P[key], on = active(key);
    if (p.type === "int") {
      $(key).textContent = eff[key];
      const [minus, plus] = $(key).parentElement.querySelectorAll("button");
      minus.disabled = !on || inputs[key] <= p.min;
      plus.disabled = !on || inputs[key] >= (key === "per_cell" ? Math.min(p.max, max) : p.max);
    } else if (p.type === "choice") {
      for (const b of $(key).querySelectorAll("button")) {
        b.setAttribute("aria-pressed", String(b.dataset.value === inputs[key]));
        b.disabled = key === "layout" && b.dataset.value === "lie" && inputs.cell !== spec.lie.cell;
      }
    } else {
      $(key).value = inputs[key].toFixed(2);
      $(key).disabled = !on;
    }
    $(`${key}-name`).classList.toggle("off", !on);
    $(key).classList.toggle("off", !on);
  }
  const env = envOf();
  drawFootprint(env);
  const fv = { n: env.count, cell: cellName(env.cell), k: env.per_cell, x: env.x_count, y: env.y_count, z: env.z_count };
  $("footprint-text").textContent = env.kind === "lie" ? t("battery.footprintLie", fv)
    : env.packing === "dense" ? t("battery.footprintDense", fv) : t("battery.footprintStand", fv);
  const mm = (a, b) => (b - a > 0.05 ? t("battery.valMmRange", { a, b }) : t("battery.valMm", { v: a }));
  const rows = [[t("box.rowOutside"), `${fmt(env.W)} × ${fmt(env.D)} × ${fmt(env.top)} mm`]];
  if (env.kind === "stand") {
    const c = env.cellSize, clr = env.clearance[0];
    rows.push([t("battery.rowCount"), env.packing === "dense" ? t("battery.valDense", { n: env.count, cell: cellName(env.cell) })
      : t("battery.valStand", { n: env.count, cell: cellName(env.cell), k: env.per_cell })]);
    rows.push([t("battery.rowPocket"), c.d ? t("battery.valPocketRound", { d: c.d + 2 * clr })
      : t("battery.valPocketRect", { w: c.w + 2 * clr, t: c.t + 2 * clr })]);
    rows.push([t("battery.rowDepth"), mm(env.F - env.floorMax, env.F - env.floorZ)]);
    rows.push([t("battery.rowOut"), mm(env.protrude, env.cellTop - env.F)]);
    rows.push([t("battery.rowTop"), t("battery.valMm", { v: env.cellTop })]);
  } else {
    rows.push([t("battery.rowCount"), t("battery.valLie", { n: env.count, cell: cellName(env.cell), rows: env.rows?.k ?? 0 })]);
    rows.push([t("battery.rowTrough"), t("battery.valTrough", { d: 2 * env.R, l: env.Lt })]);
    rows.push([t("battery.rowSeesaw"), t("battery.valMm", { v: env.rise })]);
    rows.push([t("battery.rowStack"), t("battery.valStack", { z: env.caseStack })]);
  }
  rows.push([t("common.magnets"), t("battery.valNoMagnets")]);
  rows.push([t("box.rowRugged"), env.caseNeed === null ? "–" : t("box.valRugged", { n: env.caseNeed })]);
  $("sheet").replaceChildren(...rows.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })]));
  $("problems").replaceChildren(...env.problems.map((p) => el("li", { textContent: t(PROBLEM[p.code], p.vars) })));
  const bed = spec.bed ?? binSpec.bed, onBed = env.W <= bed[0] && env.D <= bed[1], fit = caseFit(env);
  $("chips").replaceChildren(
    chip(onBed ? "ok" : "signal", t(onBed ? "common.bedFits" : "common.bedTooBig", { x: bed[0], y: bed[1] })),
    chip(fit.ok ? "ok" : "signal", fit.text));
  const current = built && built.tag === tagOf(eff);
  $("build").textContent = building ? t("common.building") : current ? t("battery.rebuild") : t("battery.build");
  $("build").disabled = building || !env.ok;
  renderFiles();
}
const chip = (kind, text) => el("span", { className: `chip ${kind}`, textContent: text });

// top view of the box: cells, and the pockets or troughs in the battery colour (+Y up)
function drawFootprint(env) {
  const cv = $("footprint"), g = cv.getContext("2d");
  const W = cv.width, H = cv.height, pad = 8;
  const s = (Math.min(W, H) - 2 * pad) / (Math.max(env.x_count, env.y_count, 2) * 42);
  const X = (x) => W / 2 + x * s, Y = (y) => H / 2 - y * s;
  g.clearRect(0, 0, W, H);
  g.fillStyle = css("--grid-cell");
  for (let i = 0; i < env.x_count; i++)
    for (let j = 0; j < env.y_count; j++) {
      const cx = 42 * (i - (env.x_count - 1) / 2), cy = 42 * (j - (env.y_count - 1) / 2);
      g.beginPath();
      g.roundRect(X(cx - 20.5), Y(cy + 20.5), 41 * s, 41 * s, 3 * s);
      g.fill();
    }
  g.fillStyle = css("--cells");
  g.beginPath();
  if (env.kind === "stand")
    for (const p of env.pockets) {
      if (p.d) { g.moveTo(X(p.x + p.d / 2), Y(p.y)); g.arc(X(p.x), Y(p.y), (p.d / 2) * s, 0, 2 * Math.PI); }
      else g.roundRect(X(p.x - p.hx), Y(p.y + p.hy), 2 * p.hx * s, 2 * p.hy * s, p.r * s);
    }
  else for (const tr of env.troughs) g.rect(X(tr.x - env.R), Y(tr.y1), 2 * env.R * s, (tr.y1 - tr.y0) * s);
  g.fill();
  g.strokeStyle = css("--accent");
  g.lineWidth = 2;
  g.beginPath();
  g.roundRect(X(-env.W / 2), Y(env.D / 2), env.W * s, env.D * s, 4 * s);
  g.stroke();
}

// ---------- files ----------
function files() {
  if (!built) return [];
  const name = `${fileBase}_${built.tag}`;
  return [
    { key: "Box", label: t("battery.fileBox"), sub: t("battery.fileBoxSub", { v: built.parts.Box.volume }), primary: true, file: `${name}.stl` },
    { key: "md", label: t("common.buildSheet"), sub: t("battery.mdSub"), file: `${name}_BUILD_SHEET.md` },
  ];
}
function renderFiles() {
  $("files-for").textContent = built ? `· ${cellName(built.env.cell)} ${built.env.x_count} × ${built.env.y_count} × ${built.env.z_count}` : "";
  $("files").replaceChildren(...files().map((f) => {
    const btn = el("button", { type: "button", textContent: t("common.download"), disabled: building });
    btn.addEventListener("click", () => download(f));
    return el("div", { className: `file${f.primary ? " primary" : ""}` }, el("strong", { textContent: f.label }), btn, el("small", { textContent: f.sub }));
  }));
  const stale = built && built.tag !== tagOf(effective());
  $("files-note").textContent = !built ? t("battery.empty") : stale ? t("common.stale") : "";
}

// the build sheet is written at download time, in the page's current language
const sheet = () => batteryBuildSheet({ ...built.env, cell: cellName(built.env.cell) }, built.tag, t("battery.title"), caseFit(built.env).text, t);
function download(f) {
  const data = new Blob([f.key === "md" ? sheet() : built.parts[f.key].stl]);
  const a = el("a", { href: URL.createObjectURL(data), download: f.file });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

// ---------- 3-D preview ----------
const canvas = $("view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 1, 6000);
camera.up.set(0, 0, 1);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x8090a0, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(300, -400, 700);
scene.add(sun);
const MATS = {
  Box: new THREE.MeshStandardMaterial({ color: 0x5f86c9, roughness: 0.55, metalness: 0.05 }),
  Cells: new THREE.MeshStandardMaterial({ color: 0xe6a23c, roughness: 0.45, metalness: 0.1 }),
};
const groups = Object.fromEntries(Object.keys(MATS).map((k) => [k, new THREE.Group()]));
Object.values(groups).forEach((g) => scene.add(g));
let grid = null;

function setPart(part, msg) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(msg.positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(msg.normals, 3));
  geo.setIndex(new THREE.BufferAttribute(msg.indices, 1));
  const g = groups[part];
  g.children.forEach((c) => c.geometry.dispose());
  g.clear();
  g.add(new THREE.Mesh(geo, MATS[part]));
}
function clearParts() {
  for (const g of Object.values(groups)) { g.children.forEach((c) => c.geometry.dispose()); g.clear(); }
}
function frame(env) {
  if (grid) { scene.remove(grid); grid.geometry.dispose(); }
  grid = new THREE.GridHelper(42 * 12, 12, new THREE.Color(css("--line")), new THREE.Color(css("--line")));
  grid.rotation.x = Math.PI / 2;
  grid.position.set((env.x_count % 2) * 21, (env.y_count % 2) * 21, -0.01); // grid lines on the cell boundaries
  scene.add(grid);
  const top = Math.max(env.top, env.cellTop ?? 0);
  const r = Math.hypot(env.W, env.D, top) / 2;
  const dist = r / Math.sin((camera.fov * Math.PI) / 360) * 1.1;
  const dir = new THREE.Vector3(0.55, -0.8, 0.75).normalize();
  controls.target.set(0, 0, top / 2);
  camera.position.copy(controls.target).addScaledVector(dir, dist);
  controls.update();
}
for (const [id, show] of [["view-cells", true], ["view-box", false]]) {
  $(id).addEventListener("click", () => {
    groups.Cells.visible = show;
    $("view-cells").setAttribute("aria-pressed", String(show));
    $("view-box").setAttribute("aria-pressed", String(!show));
  });
}
function resize() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas.parentElement);
resize();
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

// ---------- build ----------
// status line as [key, vars, kind], so a language switch can show it again; function vars are evaluated when shown
let shown = null;
const status = (key, vars = {}, kind = "") => { shown = [key, vars, kind]; showStatus(); };
function showStatus() {
  const [key, vars, kind] = shown, s = $("status");
  s.textContent = t(key, Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, typeof v === "function" ? v() : v])));
  s.className = `status ${kind}`;
}
const workerError = (msg) => () => (msg.code === "kernel" ? t("common.kernelError", { status: msg.status }) : msg.message);
let worker = null, pending = null, t0 = 0, kernelReady = false, firstBuild = true, queued = false;

// OpenCascade's WASM heap only grows, so every build gets a fresh worker (the kernel comes from the browser cache)
function startWorker() {
  kernelReady = false;
  worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  worker.onmessage = onWorkerMessage;
  worker.onerror = (e) => {
    building = false;
    status("common.workerStopped", { error: () => e.message || t("common.unknownError") }, "err");
    render();
  };
}
function recycleWorker() {
  worker.terminate();
  startWorker();
}

function onWorkerMessage({ data: msg }) {
  if (msg.type === "ready") {
    kernelReady = true;
    if (queued || firstBuild) {
      queued = firstBuild = false;
      build();
    }
  } else if (msg.type === "progress") {
    status(msg.part === "Cells" ? "battery.buildingCells" : "battery.buildingBox", {}, "busy");
  } else if (msg.type === "part") {
    if (msg.stl) pending.parts[msg.part] = { stl: msg.stl, volume: msg.volume };
    setPart(msg.part, msg);
  } else if (msg.type === "done") {
    built = { ...pending, env: pageEnv(spec, binSpec, pending.inputs) };
    building = false;
    const e = built.env;
    status("common.built", { size: `${e.x_count} × ${e.y_count} × ${e.z_count}`, s: (performance.now() - t0) / 1000 });
    render();
    recycleWorker();
  } else if (msg.type === "error") {
    building = false;
    status("common.failed", { error: workerError(msg) }, "err");
    render();
    recycleWorker();
  }
}

function build() {
  if (building) return;
  const env = envOf();
  if (!env.ok) return render();
  if (!kernelReady) {
    queued = true;
    status("common.kernel", {}, "busy");
    return;
  }
  building = true;
  t0 = performance.now();
  const eff = effective();
  pending = { tag: tagOf(eff), inputs: eff, parts: {} };
  clearParts();
  frame(env);
  status("common.starting", {}, "busy");
  render();
  worker.postMessage({ type: "build", inputs: eff });
}
$("build").addEventListener("click", build);
const relabel = () => { applyDom(t); document.title = $("title").textContent = t("battery.title"); labelParams(); };
relabel();
mountLangSwitch();
document.addEventListener("langchange", () => {
  relabel();
  render();
  if (shown) showStatus();
});
render();
status("common.kernelFirst", {}, "busy");
startWorker();
