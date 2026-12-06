// Parametric Easter egg - UI. The geometry (src/egg.js, a port of the SolidCraft model) runs in two copies of
// worker.js, one per half, in parallel; this page shows the halves (closed or opened) and writes the files (STL per
// half, the 3MF for the chosen slicer, build sheet, fit test) with src/paint3mf.js. Texts: src/strings.js and the
// {en, de} labels of the spec.
import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { zipSync } from "./vendor/fflate.js";
import { translator, applyDom, mountLangSwitch, pick } from "./vendor/i18n.js";
import {
  eggEnv, eggProblems, eggNotes, printSizes, printFit, printLift, liftMesh, plateObjects, partGrams, eggTag, eggBuildSheet,
  PART_KEYS,
} from "./src/egg.js";
import { threemfEntries, stlBytes } from "./src/paint3mf.js";
import S from "./src/strings.js";

const $ = (id) => document.getElementById(id);
const t = translator(S);
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};
const spec = await (await fetch(new URL("./egg_params.json", import.meta.url))).json();
const P = spec.parameters;
const FILE_PARAMS = ["slicer", "two_colours"]; // they change the files, not the egg: they sit with the files
const PARAMS = Object.keys(P).filter((k) => !FILE_PARAMS.includes(k));
const FIN_PARAMS = ["fins", "twist", "fin_width", "depth"]; // greyed out for a smooth egg
const SLICERS = Object.fromEntries(P.slicer.options.map(([v, label]) => [v, label]));
const STORE = "easter-egg-inputs";
const HALVES = ["lower", "lid"];

// ---------- state ----------
const inputs = Object.fromEntries(Object.keys(P).map((k) => [k, P[k].default]));
const colours = [...spec.colors];
const valid = (p, v) => (p.type === "choice" ? p.options.some(([o]) => o === v) : p.type === "bool" ? typeof v === "boolean"
  : typeof v === "number" && v >= p.min && v <= p.max);
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || "{}");
  for (const k of Object.keys(P)) if (valid(P[k], saved[k])) inputs[k] = saved[k];
  (saved.colours ?? []).forEach((c, i) => { if (i < colours.length && /^#[0-9a-f]{6}$/i.test(c)) colours[i] = c; });
} catch { /* storage unavailable: defaults */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ ...inputs, colours })); } catch { /* ignore */ } };
let built = null, building = false; // built: { key, env, inputs, parts: {lower, lid, fit_lower, fit_lid: {pos, tri, volume, area}} }
const envOf = () => eggEnv(spec, inputs);
const keyOf = () => JSON.stringify(PARAMS.map((k) => inputs[k]));

// ---------- parameters (generated from the spec) ----------
const params = $("params"), labels = [];
const segment = (key, p, onPick) => {
  const control = el("div", { className: "seg", role: "group", id: key });
  for (const [value, label] of p.options) {
    const b = el("button", { type: "button" });
    b.dataset.value = String(value);
    labels.push(() => { b.textContent = pick(label); });
    b.addEventListener("click", () => onPick(value));
    control.append(b);
  }
  labels.push(() => { control.ariaLabel = pick(p.label); });
  return control;
};
const paramName = (key, p) => {
  const text = el("span"), help = el("small");
  labels.push(() => { text.textContent = pick(p.label); help.textContent = pick(p.help); });
  return el(p.type === "bool" ? "label" : "div", { className: "param-name", htmlFor: key, id: `${key}-name` }, text, help);
};
for (const key of PARAMS) {
  const p = P[key];
  let control;
  if (p.type === "int") {
    const minus = el("button", { type: "button", textContent: "−" }), plus = el("button", { type: "button", textContent: "+" });
    labels.push(() => {
      minus.ariaLabel = t("egg.decrease", { name: pick(p.label) });
      plus.ariaLabel = t("egg.increase", { name: pick(p.label) });
    });
    minus.addEventListener("click", () => setInput(key, inputs[key] - p.step));
    plus.addEventListener("click", () => setInput(key, inputs[key] + p.step));
    control = el("div", { className: "stepper" }, minus, el("output", { id: key }), plus);
  } else if (p.type === "choice") {
    control = segment(key, p, (value) => setInput(key, value));
  } else {
    control = el("input", { type: "checkbox", id: key });
    control.addEventListener("change", () => setInput(key, control.checked));
  }
  params.append(paramName(key, P[key]), control);
}
// slicer and the lid's filament: in the files section (they change the 3MF, not the egg)
const slicerSeg = segment("slicer", P.slicer, (value) => { inputs.slicer = value; save(); render(); });
const slicerLabel = el("span", { className: "param-name" });
labels.push(() => { slicerLabel.textContent = pick(P.slicer.label); });
$("slicer-row").append(slicerLabel, slicerSeg);
const lid2 = el("input", { type: "checkbox", id: "two_colours" });
lid2.addEventListener("change", () => { inputs.two_colours = lid2.checked; save(); render(); });
$("lid2-row").append(paramName("two_colours", P.two_colours), lid2);

// colours of the preview: lower half and lid
["egg.colourLower", "egg.colourLid"].forEach((key, i) => {
  const text = el("label", { htmlFor: `c-${i}` }), input = el("input", { type: "color", id: `c-${i}`, value: colours[i] });
  labels.push(() => { text.textContent = t(key); });
  input.addEventListener("input", () => { colours[i] = input.value; MATS[i].color.set(input.value); save(); });
  $("colours").append(text, input);
});
const labelParams = () => labels.forEach((f) => f());

function setInput(key, value) {
  const p = P[key];
  if (p.type === "bool") inputs[key] = Boolean(value);
  else if (p.type === "choice") inputs[key] = value;
  else {
    if (!Number.isFinite(value)) value = p.default;
    value = Math.min(p.max, Math.max(p.min, value));
    inputs[key] = Math.round(p.min + Math.round((value - p.min) / p.step) * p.step); // on the spec's grid
  }
  save();
  render();
}

// ---------- page ----------
function render() {
  const finned = inputs.pattern === "fins";
  for (const key of PARAMS) {
    const p = P[key], off = FIN_PARAMS.includes(key) && !finned;
    $(`${key}-name`).classList.toggle("off", off);
    if (p.type === "int") {
      $(key).textContent = inputs[key];
      const [minus, plus] = $(key).parentElement.querySelectorAll("button");
      minus.disabled = off || inputs[key] <= p.min;
      plus.disabled = off || inputs[key] >= p.max;
    } else if (p.type === "choice") {
      for (const b of $(key).querySelectorAll("button")) {
        b.setAttribute("aria-pressed", String(b.dataset.value === String(inputs[key])));
        b.disabled = off;
      }
    } else $(key).checked = inputs[key];
  }
  for (const b of slicerSeg.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.value === inputs.slicer));
  lid2.checked = inputs.two_colours;
  const env = envOf(), problems = eggProblems(env), current = built && built.key === keyOf();
  const sz = printSizes(env), fit = printFit(env, spec.printers);
  const rows = [
    [t("egg.rowSize"), t("egg.valSize", { h: env.H, w: 2 * env.b })],
    [t("egg.rowOpening"), t("egg.valOpening", { o: 2 * env.ri, z: env.zs })],
    [t("egg.rowPattern"), env.finned ? t("egg.valFins", { n: env.nf, tw: env.tw, d: env.d }) : t("egg.valSmooth")],
    [t("egg.rowParts"), t("egg.valParts", { a: sz.lower[2], b: sz.lid[2] })],
  ];
  if (current) {
    const grams = HALVES.reduce((sum, h) => sum + partGrams(built.parts[h]), 0);
    rows.push([t("egg.rowFilament"), t("egg.valFilament", { g: Math.round(grams) })]);
  }
  $("sheet").replaceChildren(...rows.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })]));
  const chips = Object.keys(spec.printers).map((name) => chip(fit[name] ? "ok" : "signal", t(fit[name] ? "egg.fits" : "egg.tooBig", { name })));
  for (const note of eggNotes(env)) {
    chips.push(chip("signal", note === "fins" ? t("egg.finsLowered", { n: env.nf }) : t("egg.twistLowered", { tw: env.tw })));
  }
  if (problems.includes("wall")) chips.push(chip("signal", t("egg.wallThin")));
  chips.push(chip("ok", t("egg.noSupports")), chip("ok", t("egg.tested")));
  $("chips").replaceChildren(...chips);
  $("build").disabled = building || problems.length > 0;
  $("build").textContent = building ? t("egg.building") : current ? t("egg.rebuild") : t("egg.build");
  renderFiles(problems.length > 0);
}
const chip = (kind, text) => el("span", { className: `chip ${kind}`, textContent: text });

// ---------- files ----------
const slicerName = () => pick(SLICERS[inputs.slicer]);
const baseName = (env) => `easter_egg_${eggTag(env)}`;
const partFile = (env, part) => `${baseName(env)}_${part}.stl`;
function files() {
  if (!built) return [];
  const base = baseName(built.env), slicer = slicerName();
  return [
    { key: "zip", label: t("egg.fileZip"), sub: t("egg.zipSub", { slicer }), primary: true, file: `${base}_${inputs.slicer}.zip` },
    { key: "3mf", label: t("egg.file3mf", { slicer }), sub: t(inputs.two_colours ? "egg.file3mfTwo" : "egg.file3mfOne"), file: `${base}_${inputs.slicer}.3mf` },
    { key: "md", label: t("egg.fileSheet"), sub: t("egg.sheetSub"), file: `${base}_BUILD_SHEET.md` },
    { key: "fit", label: t("egg.fileFit"), sub: t("egg.fitSub"), file: `${base}_fit_test.zip` },
  ];
}
function renderFiles(blocked) {
  $("files").replaceChildren(...files().map((f) => {
    const btn = el("button", { type: "button", textContent: t("egg.download"), disabled: building });
    btn.addEventListener("click", () => download(f));
    return el("div", { className: `file${f.primary ? " primary" : ""}` }, el("strong", { textContent: f.label }), btn, el("small", { textContent: f.sub }));
  }));
  $("files-note").textContent = blocked ? t("egg.blocked") : !built ? t("egg.empty") : built.key !== keyOf() ? t("egg.stale") : "";
}
// a part as it prints (the lower half on its foot, the lid and the rings on their rims), from the worker's egg-frame mesh
const printed = (key) => liftMesh(built.parts[key], printLift(built.env, key));
const partName = (key) => `${pick(spec.title)} ${t(PART_KEYS[key])}`;
// a 3MF with the parts side by side; the lid (and its ring) painted with filament 2 when asked for
const threemf = (keys) => zipSync(threemfEntries({
  objects: plateObjects(keys.map((k) => ({ mesh: printed(k), slot: inputs.two_colours && k.endsWith("lid") ? 2 : 1, name: partName(k) }))),
  flavour: inputs.slicer,
}), { level: 6 });
function download(f) {
  const env = built.env, enc = (s) => new TextEncoder().encode(s), base = baseName(env);
  const stls = (keys) => Object.fromEntries(keys.map((k) => [partFile(env, k), stlBytes(printed(k), partName(k))]));
  const sheet = () => eggBuildSheet(env, pick(spec.title), spec.printers, slicerName(), inputs.two_colours, t, (p) => partFile(env, p));
  let data;
  if (f.key === "zip") {
    data = new Blob([zipSync({ ...stls(HALVES), [`${base}_${inputs.slicer}.3mf`]: [threemf(HALVES), { level: 0 }], "BUILD_SHEET.md": enc(sheet()) }, { level: 6 })]);
  } else if (f.key === "3mf") data = new Blob([threemf(HALVES)], { type: "model/3mf" });
  else if (f.key === "md") data = new Blob([sheet()]);
  else {
    const rings = ["fit_lower", "fit_lid"];
    data = new Blob([zipSync({
      ...stls(rings), [`${base}_fit_test_${inputs.slicer}.3mf`]: [threemf(rings), { level: 0 }], "BUILD_SHEET.md": enc(sheet()),
    }, { level: 6 })]);
  }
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
const camera = new THREE.PerspectiveCamera(30, 1, 1, 5000);
camera.up.set(0, 0, 1);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x8090a0, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.position.set(-300, -500, 700);
scene.add(sun);
const MATS = colours.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0, side: THREE.DoubleSide }));
const shown = { lower: null, lid: null }; // THREE.Mesh per half
// non-indexed geometry with normals smoothed across edges under 30° (the shell reads round, the fins' sides stay sharp)
const CREASE = Math.cos((30 * Math.PI) / 180);
function geometryOf({ pos, tri }) {
  const nt = tri.length / 3, nv = pos.length / 3;
  const fa = new Float32Array(tri.length), fu = new Float32Array(tri.length); // face normals: area-weighted, unit
  for (let f = 0; f < nt; f++) {
    const [p, q, r] = [3 * tri[3 * f], 3 * tri[3 * f + 1], 3 * tri[3 * f + 2]];
    const ux = pos[q] - pos[p], uy = pos[q + 1] - pos[p + 1], uz = pos[q + 2] - pos[p + 2];
    const vx = pos[r] - pos[p], vy = pos[r + 1] - pos[p + 1], vz = pos[r + 2] - pos[p + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
    fa.set([nx, ny, nz], 3 * f);
    if (len > 0) fu.set([nx / len, ny / len, nz / len], 3 * f);
  }
  // faces around each vertex (compressed rows)
  const start = new Uint32Array(nv + 1);
  for (let i = 0; i < tri.length; i++) start[tri[i] + 1]++;
  for (let v = 0; v < nv; v++) start[v + 1] += start[v];
  const next = start.slice(0, nv), around = new Uint32Array(tri.length);
  for (let i = 0; i < tri.length; i++) around[next[tri[i]]++] = (i / 3) | 0;
  const xyz = new Float32Array(tri.length * 3), nrm = new Float32Array(tri.length * 3);
  for (let i = 0; i < tri.length; i++) {
    const v = tri[i], f = (i / 3) | 0;
    xyz.set([pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]], 3 * i);
    let sx = 0, sy = 0, sz = 0;
    for (let j = start[v]; j < start[v + 1]; j++) {
      const g = around[j];
      if (fu[3 * f] * fu[3 * g] + fu[3 * f + 1] * fu[3 * g + 1] + fu[3 * f + 2] * fu[3 * g + 2] >= CREASE) {
        sx += fa[3 * g]; sy += fa[3 * g + 1]; sz += fa[3 * g + 2];
      }
    }
    const len = Math.hypot(sx, sy, sz);
    nrm.set(len > 0 ? [sx / len, sy / len, sz / len] : [0, 0, 1], 3 * i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(xyz, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  return geo;
}
function showHalf(key, mesh) {
  if (shown[key]) { scene.remove(shown[key]); shown[key].geometry.dispose(); }
  shown[key] = new THREE.Mesh(geometryOf(mesh), MATS[key === "lid" ? 1 : 0]);
  scene.add(shown[key]);
  explode();
}
// the lid lifted off by up to 60 % of the height; the camera follows (keeping the user's view direction and zoom):
// the target rises with the middle of what is shown, the distance grows with its height (H → 1.6 H)
let previewH = 100, opened = 0; // opened: the lift fraction the camera is set for
function explode() {
  const e = Number($("explode").value) / 100;
  if (shown.lid) shown.lid.position.z = e * 0.6 * previewH;
  const offset = camera.position.clone().sub(controls.target).multiplyScalar((1 + 0.6 * e) / (1 + 0.6 * opened));
  controls.target.z += 0.3 * previewH * (e - opened);
  camera.position.copy(controls.target).add(offset);
  opened = e;
  controls.update();
}
$("explode").addEventListener("input", explode);
function frame(env) {
  previewH = env.H;
  opened = 0;
  const dist = ((0.8 * env.H) / Math.sin((camera.fov * Math.PI) / 360)) * 1.1;
  controls.target.set(0, 0, env.H * 0.55);
  camera.position.copy(controls.target).addScaledVector(new THREE.Vector3(0.55, -1, 0.45).normalize(), dist);
  controls.update();
  explode();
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
let status = null; // [key, vars, kind], shown again after a language switch
const setStatus = (key, vars = {}, kind = "") => { status = [key, vars, kind]; showStatus(); };
function showStatus() {
  const [key, vars, kind] = status, s = $("status");
  s.textContent = t(key, Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, typeof v === "function" ? v() : v])));
  s.className = `status ${kind}`;
}
const workerError = (msg) => () => (msg.code === "kernel" ? t("egg.kernelError", { status: msg.status }) : msg.message);
// one worker per half; OpenCascade's WASM heap only grows, so every build gets fresh workers (the kernel comes from
// the browser cache)
let workers = {}, ready = new Set(), pending = null, done = new Set(), t0 = 0, firstBuild = true, queued = false;
function startWorkers() {
  ready = new Set();
  workers = Object.fromEntries(HALVES.map((half) => {
    const w = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    w.onmessage = ({ data }) => onWorkerMessage(half, data);
    w.onerror = (e) => {
      setStatus("egg.workerStopped", { error: () => e.message || t("egg.unknownError") }, "err");
      if (ready.has(half)) stop(); // a crash during a build: fresh workers for the next one
      else { building = false; render(); } // the worker did not even start: no endless restarts
    };
    return [half, w];
  }));
}
function stop() {
  building = false;
  for (const w of Object.values(workers)) w.terminate();
  startWorkers();
  render();
}
function onWorkerMessage(half, msg) {
  if (msg.type === "ready") {
    ready.add(half);
    if (ready.size === HALVES.length && (queued || firstBuild)) { queued = firstBuild = false; build(); }
  } else if (msg.type === "error") {
    setStatus("egg.failed", { error: workerError(msg) }, "err");
    if (building) stop(); // fresh workers for the next build (a kernel that does not load fails before any build)
  } else if (!building) {
    return; // a message of a stopped build
  } else if (msg.type === "part") {
    pending.parts[msg.key] = msg.mesh;
    if (HALVES.includes(msg.key)) showHalf(msg.key, msg.mesh);
  } else if (msg.type === "done") {
    done.add(half);
    if (done.size < HALVES.length) {
      setStatus("egg.buildingRest", { part: () => t(PART_KEYS[half]) }, "busy");
      return;
    }
    built = pending;
    setStatus("egg.built", { s: (performance.now() - t0) / 1000 });
    stop();
  }
}
function build() {
  if (building || eggProblems(envOf()).length) return;
  if (ready.size < HALVES.length) { queued = true; setStatus("egg.kernel", {}, "busy"); return; }
  building = true;
  t0 = performance.now();
  const env = envOf();
  pending = { key: keyOf(), env, inputs: { ...inputs }, parts: {} };
  done = new Set();
  frame(env);
  setStatus("egg.buildingHalves", {}, "busy");
  render();
  for (const half of HALVES) workers[half].postMessage({ type: "build", inputs: { ...inputs }, half });
}
$("build").addEventListener("click", build);
const relabel = () => {
  applyDom(t);
  $("title").textContent = document.title = pick(spec.title);
  labelParams();
};
relabel();
mountLangSwitch();
document.addEventListener("langchange", () => {
  relabel();
  render();
  showStatus();
});
render();
setStatus("egg.kernelFirst", {}, "busy");
startWorkers();
