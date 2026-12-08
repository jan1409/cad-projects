// Parametric Easter bunny - UI for both variants (egg body, round head; the variant comes from model.json and sets the
// shape's defaults, the shape can be switched on the page). The geometry (src/bunny.js, a port of the SolidCraft master)
// runs in three copies of worker.js in parallel: the lower part, the lid, the ears (each with its fit-test parts). This
// page shows the bunny assembled (or opened), paints it in the chosen filaments without a build and writes the files
// (STL per part, the 3MF with all parts on one plate for the chosen slicer, build sheet, fit test) with src/paint3mf.js.
// Texts: src/strings.js and the {en, de} labels of the spec.
import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { zipSync } from "./vendor/fflate.js";
import { translator, applyDom, mountLangSwitch, pick } from "./vendor/i18n.js";
import { previewBuffers } from "./vendor/texture/preview.js";
import { filamentLayers, colourChanges } from "./vendor/texture/paint.js";
import {
  bunnyEnv, bunnyProblems, bunnyNotes, bunnySizes, bunnyPaint, bunnyTag, bunnyBuildSheet, earMatrix, placeMesh, liftMesh, printLift,
  partStates, plateObjects, partGrams, meshBox, sideOf, isEar, PARTS, FIT_PARTS, PART_KEYS,
} from "./src/bunny.js";
import { threemfEntries, stlBytes } from "./src/paint3mf.js";
import S from "./src/strings.js";

const $ = (id) => document.getElementById(id);
const t = translator(S);
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};
const model = await fetch(new URL("./model.json", import.meta.url)).then((r) => (r.ok ? r.json() : {}), () => ({}));
const variant = model.variant === "round" ? "round" : "egg";
const spec = await (await fetch(new URL("./bunny_params.json", import.meta.url))).json();
const P = spec.parameters;
const FILE_PARAMS = ["slicer"]; // it changes the files, not the bunny: it sits with the files
const COLOUR_PARAMS = ["lid_filament", "ear_filament", "inner_filament"]; // they paint the bunny again, without a build
const EAR_PARAMS = ["ear_length", "ear_width", "ear_tip", "ear_spacing", "ear_splay", "fold", "fold_at", "fold_angle", "inner_ear", "ear_fit"];
const EXTRA_PARAMS = ["feet", "tail"];
const BODY_PARAMS = Object.keys(P).filter((k) => ![...FILE_PARAMS, ...COLOUR_PARAMS, ...EAR_PARAMS, ...EXTRA_PARAMS].includes(k));
const SHAPE_PARAMS = [...BODY_PARAMS, ...EAR_PARAMS, ...EXTRA_PARAMS]; // what OpenCascade builds
const SLICERS = Object.fromEntries(P.slicer.options.map(([v, label]) => [v, label]));
const STORE = `easter-bunny-${variant}-inputs`;
const GROUPS = ["lower", "lid", "ears"]; // one worker each
const PROBLEM_KEYS = { rim: "bunny.problemRim", opening: "bunny.problemOpening", shoulder: "bunny.problemShoulder", pocket: "bunny.problemPocket",
  mouth: "bunny.problemMouth", boss: "bunny.problemBoss", tail: "bunny.problemTail" };

// ---------- state ----------
const inputs = { ...Object.fromEntries(Object.keys(P).map((k) => [k, P[k].default])), ...spec.variants[variant].defaults };
const colours = [...spec.colors];
const valid = (p, v) => (p.type === "choice" ? p.options.some(([o]) => o === v) : p.type === "bool" ? typeof v === "boolean"
  : typeof v === "number" && v >= p.min && v <= p.max);
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || "{}");
  for (const k of Object.keys(P)) if (valid(P[k], saved[k])) inputs[k] = saved[k];
  (saved.colours ?? []).forEach((c, i) => { if (i < colours.length && /^#[0-9a-f]{6}$/i.test(c)) colours[i] = c; });
} catch { /* storage unavailable: defaults */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ ...inputs, colours })); } catch { /* ignore */ } };
// built: the last build {occKey, env, parts: {lower, lid, ear_right, ear_left, fit_*: {pos, tri, inner, volume, area}}}
let built = null, building = false;
const envOf = () => bunnyEnv(spec, inputs);
const paintOf = () => bunnyPaint(envOf(), inputs);
const occKeyOf = (inp = inputs) => JSON.stringify(SHAPE_PARAMS.map((k) => inp[k]));
const occCurrent = () => Boolean(built && built.occKey === occKeyOf());

// ---------- parameters (generated from the spec) ----------
const labels = [];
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
  const chars = Math.max(...["en", "de"].map((l) => p.options.reduce((n, [, label]) => n + pick(label, l).length + 3, 0)));
  if (chars > 26) control.classList.add("wide");
  return control;
};
const paramName = (key, p) => {
  const text = el("span"), help = el("small");
  labels.push(() => { text.textContent = pick(p.label); help.textContent = pick(p.help); });
  return el(p.type === "bool" ? "label" : "div", { className: "param-name", htmlFor: key, id: `${key}-name` }, text, help);
};
for (const key of [...BODY_PARAMS, ...EAR_PARAMS, ...EXTRA_PARAMS, ...COLOUR_PARAMS]) {
  const p = P[key];
  let control;
  if (p.type === "int") {
    const minus = el("button", { type: "button", textContent: "−" }), plus = el("button", { type: "button", textContent: "+" });
    labels.push(() => {
      minus.ariaLabel = t("bunny.decrease", { name: pick(p.label) });
      plus.ariaLabel = t("bunny.increase", { name: pick(p.label) });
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
  const name = paramName(key, p);
  if (control.classList.contains("wide")) name.classList.add("wide");
  (COLOUR_PARAMS.includes(key) ? $("colour-params") : EAR_PARAMS.includes(key) ? $("ear-params") : EXTRA_PARAMS.includes(key) ? $("extra-params") : $("params"))
    .append(name, control);
}
// the slicer: in the files section (it changes the 3MF, not the bunny)
const slicerSeg = segment("slicer", P.slicer, (value) => { inputs.slicer = value; save(); render(); });
const slicerLabel = el("span", { className: "param-name" });
labels.push(() => { slicerLabel.textContent = pick(P.slicer.label); });
$("slicer-row").append(slicerLabel, slicerSeg);

// colours of the preview, per filament (shown for the filaments the bunny uses)
const picks = colours.map((c, i) => {
  const text = el("label", { htmlFor: `c-${i}` }), input = el("input", { type: "color", id: `c-${i}`, value: c });
  labels.push(() => { text.textContent = t("bunny.colourFilament", { n: i + 1 }); });
  input.addEventListener("input", () => { colours[i] = input.value; MATS[i].color.set(input.value); save(); });
  $("colours").append(text, input);
  return [text, input];
});
const labelParams = () => labels.forEach((f) => f());

function setInput(key, value) {
  const p = P[key];
  if (p.type === "bool") inputs[key] = Boolean(value);
  else if (p.type === "choice") inputs[key] = value;
  else {
    if (!Number.isFinite(value)) value = p.default;
    value = Math.min(p.max, Math.max(p.min, value));
    inputs[key] = Math.round((p.min + Math.round((value - p.min) / p.step) * p.step) * 1e6) / 1e6; // on the spec's grid
  }
  // another shape brings its own ear spacing, fold and feet (the variants' defaults)
  if (key === "style") Object.assign(inputs, spec.variants[value].defaults);
  save();
  if (COLOUR_PARAMS.includes(key)) showParts();
  render();
}

// ---------- page ----------
function render() {
  const shownIf = { fold_at: inputs.fold !== "none", fold_angle: inputs.fold !== "none", inner_filament: inputs.inner_ear > 0 };
  for (const key of [...BODY_PARAMS, ...EAR_PARAMS, ...EXTRA_PARAMS, ...COLOUR_PARAMS]) {
    const p = P[key], off = (p.style && p.style !== inputs.style) || shownIf[key] === false;
    $(`${key}-name`).hidden = off;
    (p.type === "int" ? $(key).parentElement : $(key)).hidden = off;
    if (p.type === "int") {
      $(key).textContent = inputs[key];
      const [minus, plus] = $(key).parentElement.querySelectorAll("button");
      minus.disabled = inputs[key] <= p.min;
      plus.disabled = inputs[key] >= p.max;
    } else if (p.type === "choice") {
      for (const b of $(key).querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.value === String(inputs[key])));
    } else $(key).checked = inputs[key];
  }
  for (const b of slicerSeg.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.value === inputs.slicer));
  const env = envOf(), problems = bunnyProblems(env), paint = bunnyPaint(env, inputs), sz = bunnySizes(env);
  // colours: a picker per filament the bunny uses, and the colour changes of the plate
  picks.forEach(([text, input], i) => { text.hidden = input.hidden = !paint.filaments.includes(i + 1); });
  const changes = occCurrent() ? changesOf() : null;
  $("colour-note").textContent = paint.filaments.length < 2 ? t("bunny.colourOne")
    : changes ? `${t("bunny.colourChanges", { n: changes.changes, m: changes.multi, k: changes.layers })} ${t("bunny.colourHint")}` : t("bunny.colourBuild");
  const rows = [
    [t("bunny.rowSize"), t("bunny.valSize", { h: env.H, w: 2 * env.b, e: sz.total })],
    [t("bunny.rowOpening"), t("bunny.valOpening", { o: 2 * env.ri, z: env.zs })],
    [t("bunny.rowEars"), t(env.fold === "none" ? "bunny.valEars" : "bunny.valEarsFold", { l: env.ear_L, at: env.ear_at, a: env.fold_ang })],
    [t("bunny.rowParts"), t("bunny.valParts", { a: sz.lower[2], b: sz.lid[2] })],
  ];
  if (occCurrent()) {
    const grams = PARTS.reduce((sum, k) => sum + partGrams(built.parts[k]), 0);
    rows.push([t("bunny.rowFilament"), t("bunny.valFilament", { g: Math.round(grams) })]);
  }
  $("sheet").replaceChildren(...rows.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })]));
  const parts = [sz.lower, sz.lid, sz.ear];
  const chips = Object.entries(spec.printers).map(([name, [x, y, z]]) => {
    const fits = parts.every(([a, b, c]) => Math.max(a, b) <= Math.max(x, y) && Math.min(a, b) <= Math.min(x, y) && c <= z);
    return chip(fits ? "ok" : "signal", t(fits ? "bunny.fits" : "bunny.tooBig", { name }));
  });
  for (const note of bunnyNotes(env)) {
    chips.push(chip("signal", note === "widened" ? t(env.style === "egg" ? "bunny.widenedEgg" : "bunny.widenedRound", { a: 100 * env[`${env.clamped}_wanted`], b: 100 * env[env.clamped] })
      : note === "earsMoved" ? t("bunny.earsMoved", { a: env.ear_at_wanted, b: env.ear_at }) : t("bunny.tailOnLid")));
  }
  for (const pr of problems) chips.push(chip("signal", t(PROBLEM_KEYS[pr])));
  chips.push(chip("ok", t("bunny.noSupports")), chip("ok", t("bunny.tested")));
  $("chips").replaceChildren(...chips);
  $("build").disabled = building || problems.length > 0;
  $("build").textContent = building ? t("bunny.building") : occCurrent() ? t("bunny.rebuild") : t("bunny.build");
  renderFiles(problems.length > 0);
}
const chip = (kind, text) => el("span", { className: `chip ${kind}`, textContent: text });

// colour changes of the plate (vendor/texture/paint.js), or null for one colour
let counted = null;
function changesOf() {
  const paint = paintOf();
  if (paint.filaments.length < 2) return null;
  const key = `${built.occKey}|${paint.lid}|${paint.ears}|${paint.inner}`;
  if (counted?.key !== key) {
    const objects = PARTS.map((k) => ({ pos: built.parts[k].pos, tri: built.parts[k].tri, dz: 0, states: statesOf(k, paint) }));
    counted = { key, value: colourChanges(filamentLayers(objects)) };
  }
  return counted.value;
}
const statesOf = (key, paint = paintOf()) => partStates(key, built.parts[key].tri.length / 3, built.parts[key].inner, paint);

// ---------- files ----------
const slicerName = () => pick(SLICERS[inputs.slicer]);
const baseName = (env) => `easter_bunny_${bunnyTag(env)}`;
const partFile = (env, part) => `${baseName(env)}_${part}.stl`;
function files() {
  if (!built) return [];
  const base = baseName(built.env), slicer = slicerName(), nf = paintOf().filaments.length;
  return [
    { key: "zip", label: t("bunny.fileZip"), sub: t("bunny.zipSub", { slicer }), primary: true, file: `${base}_${inputs.slicer}.zip` },
    { key: "3mf", label: t("bunny.file3mf", { slicer }), sub: t(nf > 1 ? "bunny.file3mfPainted" : "bunny.file3mfOne", { n: nf }), file: `${base}_${inputs.slicer}.3mf` },
    { key: "md", label: t("bunny.fileSheet"), sub: t("bunny.sheetSub"), file: `${base}_BUILD_SHEET.md` },
    { key: "fit", label: t("bunny.fileFit"), sub: t("bunny.fitSub"), file: `${base}_fit_test.zip` },
  ];
}
function renderFiles(blocked) {
  $("files").replaceChildren(...files().map((f) => {
    const btn = el("button", { type: "button", textContent: t("bunny.download"), disabled: building });
    btn.addEventListener("click", () => download(f));
    return el("div", { className: `file${f.primary ? " primary" : ""}` }, el("strong", { textContent: f.label }), btn, el("small", { textContent: f.sub }));
  }));
  $("files-note").textContent = blocked ? t("bunny.blocked") : !built ? t("bunny.empty") : !occCurrent() ? t("bunny.stale") : "";
}
const partName = (key) => `${pick(spec.title)} ${t(PART_KEYS[key])}`;
// a 3MF with the parts on one plate; painted as the colours ask
function plate(keys) {
  const paint = paintOf();
  return plateObjects(keys.map((k) => ({ mesh: built.parts[k], states: statesOf(k, paint), name: partName(k) })));
}
const threemf = (pl) => zipSync(threemfEntries({ objects: pl.objects, flavour: inputs.slicer }), { level: 6 });
function download(f) {
  const env = built.env, enc = (s) => new TextEncoder().encode(s), base = baseName(env), paint = bunnyPaint(env, inputs);
  const stls = (keys) => Object.fromEntries(keys.map((k) => [partFile(env, k), stlBytes(built.parts[k], partName(k))]));
  const main = plate(PARTS);
  const sizes = Object.fromEntries([...PARTS, ...FIT_PARTS].map((k) => { const [lo, hi] = meshBox(built.parts[k]); return [k, [0, 1, 2].map((i) => hi[i] - lo[i])]; }));
  const sheet = () => bunnyBuildSheet(env, paint, pick(spec.title), spec.printers, slicerName(), Object.fromEntries(PARTS.map((k) => [k, sizes[k]])),
    main.bed, t, (p) => partFile(env, p));
  let data;
  if (f.key === "zip") {
    data = new Blob([zipSync({ ...stls(PARTS), [`${base}_${inputs.slicer}.3mf`]: [threemf(main), { level: 0 }], "BUILD_SHEET.md": enc(sheet()) }, { level: 6 })]);
  } else if (f.key === "3mf") data = new Blob([threemf(main)], { type: "model/3mf" });
  else if (f.key === "md") data = new Blob([sheet()]);
  else {
    data = new Blob([zipSync({
      ...stls(FIT_PARTS), [`${base}_fit_test_${inputs.slicer}.3mf`]: [threemf(plate(FIT_PARTS)), { level: 0 }], "BUILD_SHEET.md": enc(sheet()),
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
// a part in the frame of the body: the lower part as it prints, the lid back on its seam, the ears in their pockets
function placed(env, key, mesh) {
  if (isEar(key)) return placeMesh(mesh, earMatrix(env, sideOf(key)));
  return liftMesh(mesh, -printLift(env, key));
}
// the shown parts {key: {object, view, statesKey}}: preview buffers (vendor/texture/preview.js, normals smoothed across
// edges under 30°) grouped per filament, one material each
const shown = {};
function showPart(key, mesh, states) {
  const sk = states ? `${states.length}:${states[0]}:${states[states.length - 1]}:${states.reduce((s, x) => s + x, 0)}` : "1";
  if (shown[key]?.mesh === mesh && shown[key].statesKey === sk) return;
  if (shown[key]) { scene.remove(shown[key].object); shown[key].object.traverse((o) => o.geometry?.dispose()); }
  const view = previewBuffers(mesh, 30, states).crease, geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(view.pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(view.nrm, 3));
  for (const g of view.groups) geo.addGroup(g.start, g.count, g.filament - 1);
  const object = new THREE.Mesh(geo, MATS);
  shown[key] = { object, mesh, statesKey: sk };
  scene.add(object);
  explode();
}
// the four parts of the last build (or of the build under way), in the chosen colours
let views = {}; // key -> {env, mesh in the frame of the body}
function showParts() {
  const paint = paintOf();
  for (const [key, v] of Object.entries(views)) showPart(key, v.mesh, partStates(key, v.mesh.tri.length / 3, v.inner, paint));
}
// the lid and the ears lifted off by up to 60 % of the height; the camera follows
let previewH = 150, opened = 0;
function explode() {
  const e = Number($("explode").value) / 100;
  for (const key of ["lid", "ear_right", "ear_left"]) if (shown[key]) shown[key].object.position.z = e * 0.6 * previewH;
  const offset = camera.position.clone().sub(controls.target).multiplyScalar((1 + 0.6 * e) / (1 + 0.6 * opened));
  controls.target.z += 0.3 * previewH * (e - opened);
  camera.position.copy(controls.target).add(offset);
  opened = e;
  controls.update();
}
$("explode").addEventListener("input", explode);
function frame(env) {
  const top = bunnySizes(env).total;
  previewH = top;
  opened = 0;
  const dist = ((0.75 * top) / Math.sin((camera.fov * Math.PI) / 360)) * 1.1;
  controls.target.set(0, 0, top * 0.5);
  camera.position.copy(controls.target).addScaledVector(new THREE.Vector3(0.45, -1, 0.35).normalize(), dist);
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
const workerError = (msg) => () => (msg.code === "kernel" ? t("bunny.kernelError", { status: msg.status }) : msg.message);
// one worker per group; OpenCascade's WASM heap only grows, so every build gets fresh workers (the kernel comes from
// the browser cache)
let workers = {}, ready = new Set(), pending = null, done = new Set(), t0 = 0, firstBuild = true, queued = false;
function startWorkers() {
  ready = new Set();
  workers = Object.fromEntries(GROUPS.map((group) => {
    const w = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    w.onmessage = ({ data }) => onWorkerMessage(group, data);
    w.onerror = (e) => {
      setStatus("bunny.workerStopped", { error: () => e.message || t("bunny.unknownError") }, "err");
      if (ready.has(group)) stop();
      else { building = false; render(); }
    };
    return [group, w];
  }));
}
function stop() {
  building = false;
  for (const w of Object.values(workers)) w.terminate();
  startWorkers();
  render();
}
function onWorkerMessage(group, msg) {
  if (msg.type === "ready") {
    ready.add(group);
    if (ready.size === GROUPS.length && (queued || firstBuild)) { queued = firstBuild = false; build(); }
  } else if (msg.type === "error") {
    setStatus("bunny.failed", { error: workerError(msg) }, "err");
    if (building) stop();
  } else if (!building) {
    return; // a message of a stopped build
  } else if (msg.type === "part") {
    pending.parts[msg.key] = msg.mesh;
    if (PARTS.includes(msg.key)) {
      views[msg.key] = { mesh: placed(pending.env, msg.key, msg.mesh), inner: msg.mesh.inner };
      showParts();
    }
  } else if (msg.type === "done") {
    done.add(group);
    if (done.size < GROUPS.length) {
      setStatus("bunny.buildingRest", { n: done.size, m: GROUPS.length }, "busy");
      return;
    }
    built = pending;
    counted = null;
    setStatus("bunny.built", { s: (performance.now() - t0) / 1000 });
    stop();
  }
}
function build() {
  if (building || bunnyProblems(envOf()).length) return;
  if (ready.size < GROUPS.length) { queued = true; setStatus("bunny.kernel", {}, "busy"); return; }
  building = true;
  t0 = performance.now();
  const env = envOf();
  pending = { occKey: occKeyOf(), env, parts: {} };
  done = new Set();
  for (const key of Object.keys(shown)) { scene.remove(shown[key].object); shown[key].object.traverse((o) => o.geometry?.dispose()); delete shown[key]; }
  views = {};
  frame(env);
  setStatus("bunny.buildingParts", {}, "busy");
  render();
  for (const group of GROUPS) workers[group].postMessage({ type: "build", inputs: { ...inputs }, group });
}
$("build").addEventListener("click", build);

const relabel = () => {
  applyDom(t);
  $("title").textContent = document.title = pick(spec.variants[variant].title);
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
setStatus("bunny.kernelFirst", {}, "busy");
startWorkers();
