// Parametric Easter bunny - UI for both variants (egg body, round head; the variant comes from model.json and sets the
// shape's defaults, the shape can be switched on the page). The geometry (src/bunny.js, a port of the SolidCraft master)
// runs in three copies of worker.js in parallel: the lower part, the lid, the ears (each with its fit-test parts). This
// page shows the bunny assembled (or opened), paints it in the chosen filaments without a build and writes the files
// (STL per part, the 3MF with all parts on one plate for the chosen slicer, build sheet, fit test) with src/paint3mf.js.
// A surface (texture, text, face: env.skinned): the workers build the plain lower part and lid and hand their
// remainders and attachments to texture_worker.js, which puts the skin on them (src/bunny_skin.js) and writes the main
// files; surface and colour inputs apply live, without a build (between smooth and a surface it builds again).
// Texts: src/strings.js and the {en, de} labels of the spec.
import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { zipSync, unzlibSync } from "./vendor/fflate.js";
import { translator, applyDom, mountLangSwitch, pick } from "./vendor/i18n.js";
import { TEXTURES } from "./vendor/texture/procedural.js";
import { PATTERNS } from "./vendor/texture/patterns.js";
import { MAPS, UPLOAD, mapTexture, imageTexture } from "./vendor/texture/maps.js";
import { previewBuffers } from "./vendor/texture/preview.js";
import { filamentLayers, colourChanges } from "./vendor/texture/paint.js";
import { MOTIFS, motifLayers } from "./vendor/texture/motifs.js";
import { distanceRaster, sampleDistance, polysBox, transformPolys, bevel } from "./vendor/texture/vector.js";
import { FONTS } from "./vendor/texture/fonts/fonts.js";
import {
  bunnyEnv, bunnyProblems, bunnyNotes, bunnySizes, bunnyPaint, bunnyTag, bunnyBuildSheet, earMatrix, placeMesh, liftMesh, printLift,
  partStates, plateObjects, partGrams, meshBox, sideOf, isEar, PARTS, FIT_PARTS, PART_KEYS, COLOUR_PARAMS, SURFACE_PARAMS,
} from "./src/bunny.js";
import { bunnySheetSurface, PAINT_SPECK } from "./src/bunny_skin.js";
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
// COLOUR_PARAMS (bunny.js): they paint the bunny again, without a build
const EAR_PARAMS = ["ear_length", "ear_width", "ear_spacing", "ear_splay", "fold", "fold_at", "fold_angle", "inner_ear", "ear_fit"];
const EXTRA_PARAMS = ["feet", "leg_play", "tail", "tail_support"];
// the surface (SURFACE_PARAMS, bunny.js): the texture's inputs (shown for the texture only) and the stamps' (text and
// face); they re-skin the built bunny at once (the texture worker), without OpenCascade
const TEX_PARAMS = SURFACE_PARAMS.filter((k) => k === "texture" || k === "texture2" || k.startsWith("tex_"));
const STAMP_PARAMS = ["text", "text_font", "text_size", "text_pos", "face", "face_size", "stamp_height"];
const BODY_PARAMS = Object.keys(P).filter((k) => ![...FILE_PARAMS, ...COLOUR_PARAMS, ...EAR_PARAMS, ...EXTRA_PARAMS, ...SURFACE_PARAMS].includes(k));
const SHAPE_PARAMS = [...BODY_PARAMS, ...EAR_PARAMS, ...EXTRA_PARAMS]; // what OpenCascade builds
const SLICERS = Object.fromEntries(P.slicer.options.map(([v, label]) => [v, label]));
const STORE = `easter-bunny-${variant}-inputs`;
const GROUPS = ["lower", "lid", "ears"]; // one worker each
const BODY = ["lower", "lid"]; // the parts the texture worker skins
const PROBLEM_KEYS = { rim: "bunny.problemRim", opening: "bunny.problemOpening", shoulder: "bunny.problemShoulder", pocket: "bunny.problemPocket",
  mouth: "bunny.problemMouth", boss: "bunny.problemBoss", tail: "bunny.problemTail", legs: "bunny.problemLegs" };
const NOTE_KEYS = { textWraps: "bunny.textWraps", textMissing: "bunny.textMissing", stampMoved: "bunny.stampMoved", stampTall: "bunny.stampTall",
  stampShrunk: "bunny.stampShrunk" };

// ---------- state ----------
const inputs = { ...Object.fromEntries(Object.keys(P).map((k) => [k, P[k].default])), ...spec.variants[variant].defaults };
const colours = [...spec.colors];
const valid = (p, v) => (p.type === "choice" ? p.options.some(([o]) => o === v) : p.type === "bool" ? typeof v === "boolean"
  : p.type === "text" ? typeof v === "string" && v === cleanText(p, v) : typeof v === "number" && v >= p.min && v <= p.max);
// a text input as stored: at most maxLines lines and maxLength characters
function cleanText(p, v) {
  return String(v).replace(/\r/g, "").split("\n").slice(0, p.maxLines ?? 1).join("\n").slice(0, p.maxLength ?? 60);
}
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || "{}");
  for (const k of Object.keys(P)) if (valid(P[k], saved[k])) inputs[k] = saved[k];
  (saved.colours ?? []).forEach((c, i) => { if (i < colours.length && /^#[0-9a-f]{6}$/i.test(c)) colours[i] = c; });
} catch { /* storage unavailable: defaults */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ ...inputs, colours })); } catch { /* ignore */ } };
// built: the last OpenCascade build {occKey, env, skinned, parts: {lower, lid, ear_right, ear_left, fit_*: {pos, tri,
//   inner, volume, area}}} (skinned: lower and lid are the plain parts, the texture worker holds their remainders)
// textured: the last skin {id, occKey, texKey, env, parts: {lower, lid: {view, volume, area, triangles, size}}, notes,
//   changes, bed}
let built = null, textured = null, building = false;
const envOf = () => bunnyEnv(spec, inputs);
const paintOf = () => bunnyPaint(envOf(), inputs);
const skinnedOf = (inp = inputs) => bunnyEnv(spec, inp).skinned;
// what OpenCascade builds: the shape, and whether its lower part and lid get a skin (then without feet, tail, pockets)
const occKeyOf = (inp = inputs) => JSON.stringify([...SHAPE_PARAMS.map((k) => inp[k]), skinnedOf(inp)]);
const occCurrent = () => Boolean(built && built.occKey === occKeyOf());
const usesImage = (inp = inputs) => inp.pattern === "texture" && (inp.texture === "image" || (inp.tex_zone === "two" && inp.texture2 === "image"));
// the texture worker's skin, and the skin in its colours
const skinKeyOf = (inp = inputs) => JSON.stringify([inp.pattern, ...(inp.pattern === "texture" ? [...TEX_PARAMS, ...STAMP_PARAMS] : STAMP_PARAMS).map((k) => inp[k]),
  usesImage(inp) ? image.version : 0]);
const texKeyOf = (inp = inputs) => JSON.stringify([skinKeyOf(inp), ...COLOUR_PARAMS.map((k) => inp[k])]);
// where the lower part and the lid (and the main files) come from: the texture worker or OpenCascade
function source() {
  if (!built) return null;
  if (built.skinned) {
    if (!textured || textured.occKey !== built.occKey) return null;
    return { kind: "texture", env: textured.env, current: occCurrent() && textured.texKey === texKeyOf() };
  }
  return { kind: "occ", env: built.env, current: occCurrent() };
}

// ---------- an uploaded picture (texture "image") ----------
// image: {version, data: {w, h, data: Uint8Array grey}} - turned grey on a white ground (transparent parts count as
// white), at most UPLOAD.size pixels on the longer side; kept in localStorage as a grey PNG, sent to the texture worker
const IMAGE_STORE = "easter-bunny-image";
const image = { version: 0, data: null };
async function greyOf(blob) {
  const bmp = await createImageBitmap(blob), s = Math.min(1, UPLOAD.size / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
  const canvas = el("canvas", { width: w, height: h }), ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h), data = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const v = Math.round(0.2126 * px.data[4 * i] + 0.7152 * px.data[4 * i + 1] + 0.0722 * px.data[4 * i + 2]);
    data[i] = v;
    px.data[4 * i] = px.data[4 * i + 1] = px.data[4 * i + 2] = v;
  }
  ctx.putImageData(px, 0, 0);
  return { grey: { w, h, data }, url: canvas.toDataURL("image/png") };
}
function setImage(grey) {
  image.data = grey;
  image.version++;
  texWorker.postMessage({ type: "image", image: grey });
  for (const c of imagePictures) imagePicture(c);
}
// the tile "Your image": choose a picture (again, when it is already chosen)
const imageInput = el("input", { type: "file", accept: "image/*", hidden: true });
let imageFor = "texture";
imageInput.addEventListener("change", async () => {
  const file = imageInput.files?.[0];
  imageInput.value = "";
  if (!file) return;
  if (file.size > UPLOAD.maxBytes) { setStatus("bunny.imageTooBig", { mb: file.size / 1e6, max: UPLOAD.maxBytes / 1e6 }, "err"); render(); return; }
  try {
    const { grey, url } = await greyOf(file);
    setImage(grey);
    try { localStorage.setItem(IMAGE_STORE, url); } catch { /* too large for the storage: kept for this visit */ }
    setInput(imageFor, "image");
  } catch (err) {
    setStatus("bunny.imageFailed", { error: String(err?.message ?? err) }, "err");
    render();
  }
});
document.body.append(imageInput);
function pickTexture(key, value) {
  if (value === "image" && (!image.data || inputs[key] === "image")) { imageFor = key; imageInput.click(); return; }
  setInput(key, value);
}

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
// a gallery of choices with a picture each (textures: their relief, shaded; faces: their stamp)
const gallery = (key, p, onPick) => {
  const control = el("div", { className: "gallery", role: "group", id: key });
  for (const [value, label] of p.options) {
    const canvas = el("canvas", { width: 96, height: 96 }), name = el("span");
    if (TEXTURES[value] || PATTERNS[value]) reliefPicture(canvas, TEXTURES[value] ?? PATTERNS[value]);
    else if (MOTIFS[value]) motifPicture(canvas, value);
    else if (MAPS[value]) { blankPicture(canvas); mapPicture(canvas, value); }
    else if (value === "image") { imagePictures.push(canvas); imagePicture(canvas); }
    else blankPicture(canvas);
    const b = el("button", { type: "button" }, canvas, name);
    b.dataset.value = String(value);
    labels.push(() => { name.textContent = pick(label); });
    b.addEventListener("click", () => onPick(value));
    control.append(b);
  }
  labels.push(() => { control.ariaLabel = pick(p.label); });
  return control;
};
// two cells across in true proportions, lit from the top left
function reliefPicture(canvas, tex) {
  const S = canvas.width, ctx = canvas.getContext("2d"), img = ctx.createImageData(S, S);
  const vs = 2 / tex.aspect, h = (x, y) => tex.h((2 * x) / S, vs * (1 - y / S));
  const A = S / 10, l = [-0.5, -0.6, 0.62], ll = Math.hypot(...l);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const gx = A * (h(x + 0.5, y) - h(x - 0.5, y)), gy = A * (h(x, y + 0.5) - h(x, y - 0.5)), z = h(x, y);
    const n = Math.hypot(gx, gy, 1), lit = Math.max(0, (-gx * l[0] - gy * l[1] + l[2]) / (n * ll));
    const v = 0.18 + 0.62 * lit + 0.2 * z, o = 4 * (y * S + x);
    img.data[o] = 40 + 200 * v; img.data[o + 1] = 52 + 196 * v; img.data[o + 2] = 66 + 186 * v; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
// a motif as relief, lit like the textures (vendor/texture/vector.js distance rasters of its layers)
function motifPicture(canvas, id) {
  const S = canvas.width, ctx = canvas.getContext("2d"), img = ctx.createImageData(S, S), layers = motifLayers(id);
  const [x0, y0, x1, y1] = polysBox(layers.flatMap((l) => l.polys)), size = 0.8 * S, sc = size / Math.max(x1 - x0, y1 - y0);
  const mm = layers.map((l) => ({ level: l.level, R: distanceRaster(transformPolys(l.polys, [sc, 0, 0, -sc, (S - sc * (x0 + x1)) / 2, (S + sc * (y0 + y1)) / 2]), { res: 0.5, band: 3 }) }));
  const h = (x, y) => Math.max(0, ...mm.map(({ level, R }) => level * bevel(sampleDistance(R, x, y), 2.5)));
  const l = [-0.5, -0.6, 0.62], ll = Math.hypot(...l), A = 2.2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const gx = A * (h(x + 1, y + 0.5) - h(x, y + 0.5)), gy = A * (h(x + 0.5, y + 1) - h(x + 0.5, y)), z = h(x + 0.5, y + 0.5);
    const n = Math.hypot(gx, gy, 1), lit = Math.max(0, (-gx * l[0] - gy * l[1] + l[2]) / (n * ll));
    const v = 0.18 + 0.62 * lit + 0.2 * z, o = 4 * (y * S + x);
    img.data[o] = 40 + 200 * v; img.data[o + 1] = 52 + 196 * v; img.data[o + 2] = 66 + 186 * v; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
// a map's relief, once its PNG is loaded (vendor/texture/maps/, raster.js)
const mapCache = {};
async function mapPicture(canvas, id) {
  try {
    mapCache[id] ??= fetch(new URL(`./vendor/texture/maps/${id}.png`, import.meta.url)).then(async (r) => mapTexture(id, new Uint8Array(await r.arrayBuffer()), unzlibSync));
    reliefPicture(canvas, await mapCache[id]);
  } catch { /* the plain tile stays */ }
}
// the uploaded picture's relief, or a plus on a plain tile
const imagePictures = [];
function imagePicture(canvas) {
  if (image.data) return reliefPicture(canvas, imageTexture(image.data));
  blankPicture(canvas);
  const ctx = canvas.getContext("2d"), S = canvas.width;
  ctx.strokeStyle = "rgba(40, 52, 66, 0.55)"; ctx.lineWidth = S / 16; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(S / 2, S * 0.3); ctx.lineTo(S / 2, S * 0.7); ctx.moveTo(S * 0.3, S / 2); ctx.lineTo(S * 0.7, S / 2); ctx.stroke();
}
function blankPicture(canvas) {
  const ctx = canvas.getContext("2d"), v = 0.18 + 0.62 * 0.8;
  ctx.fillStyle = `rgb(${40 + 200 * v}, ${52 + 196 * v}, ${66 + 186 * v})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}
const paramName = (key, p) => {
  const text = el("span"), help = el("small");
  labels.push(() => { text.textContent = pick(p.label); help.textContent = pick(p.help); });
  return el(p.type === "bool" ? "label" : "div", { className: "param-name", htmlFor: key, id: `${key}-name` }, text, help);
};
const UI_PARAMS = [...BODY_PARAMS, ...EAR_PARAMS, ...EXTRA_PARAMS, ...SURFACE_PARAMS, ...COLOUR_PARAMS];
const home = (key) => (COLOUR_PARAMS.includes(key) ? "colour-params" : EAR_PARAMS.includes(key) ? "ear-params" : EXTRA_PARAMS.includes(key) ? "extra-params"
  : key === "pattern" ? "pattern-params" : STAMP_PARAMS.includes(key) ? "stamp-params" : TEX_PARAMS.includes(key) ? "tex-params" : "params");
for (const key of UI_PARAMS) {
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
  } else if (p.type === "choice" && p.ui === "gallery" && key === "texture") {
    $("gallery-row").append(gallery(key, p, (value) => pickTexture(key, value)));
    continue;
  } else if (p.type === "choice" && p.ui === "gallery") {
    control = gallery(key, p, (value) => (key === "texture2" ? pickTexture(key, value) : setInput(key, value)));
    control.classList.add("wide");
  } else if (p.type === "choice") {
    control = segment(key, p, (value) => setInput(key, value));
  } else if (p.type === "text") {
    control = el("textarea", { id: key, rows: p.maxLines ?? 1, maxLength: p.maxLength ?? 60, spellcheck: false, className: "wide" });
    control.addEventListener("input", () => setInput(key, control.value));
  } else {
    control = el("input", { type: "checkbox", id: key });
    control.addEventListener("change", () => setInput(key, control.checked));
  }
  const name = paramName(key, p);
  if (control.classList.contains("wide")) name.classList.add("wide");
  $(home(key)).append(name, control);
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
  else if (p.type === "text") inputs[key] = cleanText(p, value);
  else {
    if (!Number.isFinite(value)) value = p.default;
    value = Math.min(p.max, Math.max(p.min, value));
    inputs[key] = Math.round((p.min + Math.round((value - p.min) / p.step) * p.step) * 1e6) / 1e6; // on the spec's grid
  }
  // another shape brings its own ear spacing, fold, feet and surface (the variants' defaults)
  if (key === "style") Object.assign(inputs, spec.variants[value].defaults);
  save();
  if (SURFACE_PARAMS.includes(key) || COLOUR_PARAMS.includes(key) || key === "style") { requestTexture(); showParts(); }
  render();
}

// ---------- page ----------
function render() {
  const texture = inputs.pattern === "texture", hasText = Boolean(inputs.text.trim()), hasFace = inputs.face !== "none";
  const shownIf = {
    fold_at: inputs.fold !== "none", fold_angle: inputs.fold !== "none", inner_filament: inputs.inner_ear > 0, tail_support: inputs.tail,
    pad_filament: inputs.feet === "legs", leg_play: inputs.feet === "legs",
    texture2: texture && inputs.tex_zone === "two", text_font: hasText, text_size: hasText, text_pos: hasText, face_size: hasFace,
    stamp_height: hasText || hasFace, relief_filament: texture, colour_edge: texture && inputs.relief_filament > 0, stamp_filament: hasText || hasFace,
  };
  for (const key of UI_PARAMS) {
    const p = P[key], off = (p.style && p.style !== inputs.style) || shownIf[key] === false || (TEX_PARAMS.includes(key) && !texture);
    if (key !== "texture") {
      $(`${key}-name`).hidden = off;
      (p.type === "int" ? $(key).parentElement : $(key)).hidden = off;
    }
    if (p.type === "text") {
      if (document.activeElement !== $(key) && $(key).value !== inputs[key]) $(key).value = inputs[key];
    } else if (p.type === "int") {
      $(key).textContent = inputs[key];
      const [minus, plus] = $(key).parentElement.querySelectorAll("button");
      minus.disabled = inputs[key] <= p.min;
      plus.disabled = inputs[key] >= p.max;
    } else if (p.type === "choice") {
      for (const b of $(key).querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.value === String(inputs[key])));
    } else $(key).checked = inputs[key];
  }
  $("gallery-row").hidden = !texture;
  $("surface-note").textContent = t(occCurrent() ? "bunny.surfaceLive" : "bunny.surfaceBuild");
  $("stamps-note").textContent = t("bunny.stampsNote");
  // the vector patterns' credit (CC BY 4.0) and the maps' (CC0), while one is chosen
  const shownTex = texture ? [inputs.texture, ...(inputs.tex_zone === "two" ? [inputs.texture2] : [])] : [];
  const credits = [shownTex.some((id) => PATTERNS[id]) ? t("bunny.patternCredit") : "", shownTex.some((id) => MAPS[id]) ? t("bunny.mapCredit") : "",
    shownTex.includes("image") ? t(image.data ? "bunny.imageHelp" : "bunny.imageNone") : ""].filter(Boolean);
  $("tex-credit").hidden = !credits.length;
  $("tex-credit").textContent = credits.join(" ");
  for (const b of slicerSeg.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.value === inputs.slicer));
  const env = envOf(), problems = bunnyProblems(env), paint = bunnyPaint(env, inputs), sz = bunnySizes(env), src = source();
  // colours: a picker per filament the bunny uses, and the colour changes of the plate
  picks.forEach(([text, input], i) => { text.hidden = input.hidden = !paint.filaments.includes(i + 1); });
  const changes = src?.current ? changesOf(src) : null;
  $("colour-note").textContent = paint.filaments.length < 2 ? t("bunny.colourOne")
    : changes ? `${t("bunny.colourChanges", { n: changes.changes, m: changes.multi, k: changes.layers })} ${t(paint.relief || paint.stamps ? "bunny.colourHintSurface" : "bunny.colourHint")}`
      : t(occCurrent() && !building ? "bunny.colourCounting" : "bunny.colourBuild");
  const texValue = env.tex ? t("bunny.valTexture", { name: optionName("texture", env.tex.texture), n: env.tex.N, c: env.tex.cell, a: env.tex.amp }) : "";
  const surface = !env.tex ? t("bunny.valSmooth") : env.zone === "lid" ? t("bunny.valZoneLid", { pattern: texValue })
    : env.zone === "lower" ? t("bunny.valZoneLower", { pattern: texValue })
      : env.zone === "two" ? t("bunny.valZoneTwo", { pattern: texValue, name: optionName("texture", env.tex2.texture) }) : texValue;
  const rows = [
    [t("bunny.rowSize"), t("bunny.valSize", { h: env.H, w: 2 * env.b, e: sz.total })],
    [t("bunny.rowBase"), t("bunny.valBase", { d: 2 * env.rf, p: Math.round((100 * env.rf) / env.b) })],
    [t("bunny.rowOpening"), t("bunny.valOpening", { o: 2 * env.ri, z: env.zs })],
    [t("bunny.rowEars"), t(env.fold === "none" ? "bunny.valEars" : "bunny.valEarsFold", { l: env.ear_L, at: env.ear_at, a: env.fold_ang })],
    [t("bunny.rowSurface"), surface],
    ...(env.stamps ? [[t("bunny.rowStamps"), [
      env.stamps.text ? t("bunny.valText", { text: env.stamps.text.replace(/\n/g, " / ") }) : null,
      env.stamps.face ? optionName("face", env.stamps.face) : null,
    ].filter(Boolean).join(", ")]] : []),
    ...(env.legs ? [[t("bunny.rowLegs"), t("bunny.valLegs", { h: env.leg.paw_h, l: env.leg.length + env.leg.pad_h - env.b })]] : []),
    [t("bunny.rowParts"), t("bunny.valParts", { a: sz.lower[2], b: sz.lid[2] })],
  ];
  if (src?.current) {
    const grams = PARTS.reduce((sum, k) => sum + partGrams(partOf(src, k)), 0);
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
      : note === "earsMoved" ? t("bunny.earsMoved", { a: env.ear_at_wanted, b: env.ear_at })
        : note === "baseWider" ? t("bunny.baseWider", { a: Math.round(100 * env.base), b: Math.round((100 * env.rf) / env.b) }) : t("bunny.tailOnLid")));
  }
  for (const pr of problems) chips.push(chip("signal", t(PROBLEM_KEYS[pr])));
  if (src?.current && src.kind === "texture") for (const note of textured.notes) if (NOTE_KEYS[note]) chips.push(chip("signal", t(NOTE_KEYS[note])));
  chips.push(chip("ok", t("bunny.noSupports")), chip("ok", t(env.legs ? "bunny.testedLegs" : "bunny.tested")));
  $("chips").replaceChildren(...chips);
  $("build").disabled = building || problems.length > 0;
  $("build").textContent = building ? t("bunny.building") : occCurrent() ? t("bunny.rebuild") : t("bunny.build");
  renderFiles(problems.length > 0);
}
const chip = (kind, text) => el("span", { className: `chip ${kind}`, textContent: text });
const optionName = (key, id) => pick(P[key].options.find(([v]) => v === id)?.[1] ?? id);
// names for the build sheet's surface lines
const sheetNames = {
  font: (id) => optionName("text_font", id),
  credit: (id) => FONTS[id]?.credit ?? id,
  face: (id) => optionName("face", id),
  kind: (id) => (PATTERNS[id] ? "pattern" : MAPS[id] ? "map" : id === "image" ? "image" : "procedural"),
  source: (id) => MAPS[id]?.source ?? id,
};
// a part's {volume, area} (and mesh, for OpenCascade's parts): the skinned lower part and lid from the texture worker
const partOf = (src, key) => (src.kind === "texture" && BODY.includes(key) ? textured.parts[key] : built.parts[key]);

// colour changes of the plate (vendor/texture/paint.js), or null for one colour: the texture worker counts them on its
// parts; OpenCascade's parts here
let counted = null;
function changesOf(src) {
  const paint = paintOf();
  if (!src || paint.filaments.length < 2) return null;
  if (src.kind === "texture") return textured.changes ?? null;
  const key = `${built.occKey}|${paint.lid}|${paint.ears}|${paint.inner}|${paint.pads}`;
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
let writing = false; // the texture worker writes a file
function files() {
  const src = source();
  if (!src) return [];
  const base = baseName(src.env), slicer = slicerName(), nf = paintOf().filaments.length;
  return [
    { key: "zip", label: t("bunny.fileZip"), sub: t("bunny.zipSub", { slicer }), primary: true, file: `${base}_${inputs.slicer}.zip` },
    { key: "3mf", label: t("bunny.file3mf", { slicer }), sub: t(nf > 1 ? "bunny.file3mfPainted" : "bunny.file3mfOne", { n: nf }), file: `${base}_${inputs.slicer}.3mf` },
    { key: "md", label: t("bunny.fileSheet"), sub: t("bunny.sheetSub"), file: `${base}_BUILD_SHEET.md` },
    { key: "fit", label: t("bunny.fileFit"), sub: t("bunny.fitSub"), file: `${base}_fit_test.zip` },
  ];
}
function renderFiles(blocked) {
  const src = source(), busy = building || writing || Boolean(texInFlight);
  $("files").replaceChildren(...files().map((f) => {
    const btn = el("button", { type: "button", textContent: t("bunny.download"), disabled: busy });
    btn.addEventListener("click", () => download(f));
    return el("div", { className: `file${f.primary ? " primary" : ""}` }, el("strong", { textContent: f.label }), btn, el("small", { textContent: f.sub }));
  }));
  $("files-note").textContent = blocked ? t("bunny.blocked") : !src ? t("bunny.empty") : !src.current ? t("bunny.stale") : "";
}
const partName = (key) => `${pick(spec.title)} ${t(PART_KEYS[key])}`;
// a 3MF with OpenCascade's parts on one plate; painted as the colours ask
function plate(keys) {
  const paint = paintOf();
  return plateObjects(keys.map((k) => ({ mesh: built.parts[k], states: statesOf(k, paint), name: partName(k) })));
}
const threemf = (pl) => zipSync(threemfEntries({ objects: pl.objects, flavour: inputs.slicer }), { level: 6 });
async function download(f) {
  const src = source(), env = src.env, enc = (s) => new TextEncoder().encode(s), base = baseName(env), paint = bunnyPaint(env, inputs);
  const stls = (keys) => Object.fromEntries(keys.map((k) => [partFile(env, k), stlBytes(built.parts[k], partName(k))]));
  const sizes = Object.fromEntries([...PARTS, ...FIT_PARTS].map((k) => {
    if (src.kind === "texture" && BODY.includes(k)) return [k, textured.parts[k].size];
    const [lo, hi] = meshBox(built.parts[k]);
    return [k, [0, 1, 2].map((i) => hi[i] - lo[i])];
  }));
  const main = src.kind === "texture" ? null : plate(PARTS);
  const sheet = () => bunnyBuildSheet(env, paint, pick(spec.title), spec.printers, slicerName(), Object.fromEntries(PARTS.map((k) => [k, sizes[k]])),
    main?.bed ?? textured.bed, t, (p) => partFile(env, p), { ...bunnySheetSurface(env, t, (id) => optionName("texture", id), sheetNames), changes: changesOf(src), speck: PAINT_SPECK });
  let data;
  if (src.kind === "texture" && (f.key === "zip" || f.key === "3mf")) { // over half a million triangles: written in the texture worker
    writing = true;
    setStatus("bunny.writing", { file: f.file }, "busy");
    render();
    try {
      data = await textureFile({
        what: f.key, slicer: inputs.slicer, sheet: sheet(), threemf: `${base}_${inputs.slicer}.3mf`,
        names: Object.fromEntries(PARTS.map((k) => [k, partName(k)])), stl: Object.fromEntries(PARTS.map((k) => [k, partFile(env, k)])),
      });
      setStatus("bunny.written", { file: f.file });
    } catch (err) {
      setStatus("bunny.failed", { error: String(err?.message ?? err) }, "err");
      return;
    } finally {
      writing = false;
      render();
    }
  } else if (f.key === "zip") {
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
// preview buffers (vendor/texture/preview.js) as a THREE.Group: a smooth indexed skin plus separate triangles with
// normals smoothed across edges under 30° (the texture's relief reads round, the bayonet's edges stay sharp); their
// triangles in groups per filament, one material each (MATS[filament - 1])
function objectOf(view) {
  const group = new THREE.Group();
  const add = (geo, groups) => {
    for (const g of groups) geo.addGroup(g.start, g.count, g.filament - 1);
    group.add(new THREE.Mesh(geo, MATS));
  };
  if (view.smooth) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(view.smooth.pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(view.smooth.nrm, 3));
    geo.setIndex(new THREE.BufferAttribute(view.smooth.idx, 1));
    add(geo, view.smooth.groups);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(view.crease.pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(view.crease.nrm, 3));
  add(geo, view.crease.groups);
  return group;
}
// the shown parts {key: {object, view}}
const shown = {};
function showView(key, view) {
  if (shown[key]?.view === view) return;
  if (shown[key]) { scene.remove(shown[key].object); shown[key].object.traverse((o) => o.geometry?.dispose()); }
  shown[key] = { object: objectOf(view), view };
  scene.add(shown[key].object);
  explode();
}
// OpenCascade's parts of the last build (or of the build under way), in the chosen colours; the skinned lower part and
// lid from the texture worker when it has them (else the plain parts while the skin is on its way)
let views = {}; // key -> {mesh in the frame of the body, inner, cached: {key, view}}
function showParts() {
  const paint = paintOf(), src = building ? null : source(); // during a build: its own parts
  for (const [key, v] of Object.entries(views)) {
    if (src?.kind === "texture" && BODY.includes(key)) { showView(key, textured.parts[key].view); continue; }
    const states = partStates(key, v.mesh.tri.length / 3, v.inner, paint);
    const sk = states ? `${states.length}:${states[0]}:${states[states.length - 1]}:${states.reduce((s, x) => s + x, 0)}` : "1";
    if (v.cached?.key !== sk) v.cached = { key: sk, view: previewBuffers(v.mesh, 30, states) };
    showView(key, v.cached.view);
  }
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
  } else if (msg.type === "base") {
    pending.bases[msg.part] = { kept: msg.kept, loop: msg.loop, att: msg.att, legs: msg.legs ?? null };
  } else if (msg.type === "done") {
    done.add(group);
    if (done.size < GROUPS.length) {
      setStatus("bunny.buildingRest", { n: done.size, m: GROUPS.length }, "busy");
      return;
    }
    const { bases, ...rest } = pending;
    built = rest;
    counted = null;
    textured = null; // the texture worker gets the new remainders: an older skin no longer matches
    if (built.skinned) {
      if (!bases.lower || !bases.lid) { setStatus("bunny.failed", { error: "no remainder for the surface" }, "err"); stop(); return; }
      const ears = Object.fromEntries(["ear_right", "ear_left"].map((k) => [k, { pos: built.parts[k].pos, tri: built.parts[k].tri, inner: built.parts[k].inner }]));
      const transfer = BODY.flatMap((h) => { const b = bases[h]; return [b.kept.pos.buffer, b.kept.tri.buffer, b.loop.buffer,
        ...[...b.att.add, ...b.att.sub, b.att.trim, ...(b.legs ? [b.legs] : [])].flatMap((m) => [m.pos.buffer, m.tri.buffer])]; });
      texWorker.postMessage({ type: "base", occKey: built.occKey, lower: bases.lower, lid: bases.lid, ears }, transfer);
    }
    setStatus("bunny.built", { s: (performance.now() - t0) / 1000 });
    stop();
    requestTexture();
  }
}
function build() {
  if (building || bunnyProblems(envOf()).length) return;
  if (ready.size < GROUPS.length) { queued = true; setStatus("bunny.kernel", {}, "busy"); return; }
  building = true;
  t0 = performance.now();
  const env = envOf();
  pending = { occKey: occKeyOf(), env, skinned: env.skinned, parts: {}, bases: {} };
  done = new Set();
  for (const key of Object.keys(shown)) { scene.remove(shown[key].object); shown[key].object.traverse((o) => o.geometry?.dispose()); delete shown[key]; }
  views = {};
  frame(env);
  setStatus("bunny.buildingParts", {}, "busy");
  render();
  for (const group of GROUPS) workers[group].postMessage({ type: "build", inputs: { ...inputs }, group });
}
$("build").addEventListener("click", build);

// ---------- surface ----------
// one long-lived worker: it keeps the remainders of the last build and re-skins them for every surface input; requests
// do not pile up (while one runs, only the newest inputs wait)
const texWorker = new Worker(new URL("./texture_worker.js", import.meta.url), { type: "module" });
let texSeq = 0, texInFlight = null, texAgain = false;
// the picture of the last visit (a grey PNG in localStorage)
(async () => {
  const url = (() => { try { return localStorage.getItem(IMAGE_STORE); } catch { return null; } })();
  if (!url?.startsWith("data:image/png;base64,")) return;
  try {
    setImage((await greyOf(await (await fetch(url)).blob())).grey);
    requestTexture();
    render();
  } catch { /* unreadable: choose it again */ }
})();
const fileWaits = new Map();
function requestTexture() {
  if (!occCurrent() || !built.skinned || building || (usesImage() && !image.data)) return;
  if (textured && textured.occKey === built.occKey && textured.texKey === texKeyOf()) return;
  if (texInFlight) { texAgain = true; return; }
  texInFlight = { id: ++texSeq };
  setStatus("bunny.texturing", {}, "busy");
  texWorker.postMessage({ type: "texture", id: texInFlight.id, occKey: built.occKey, skinKey: skinKeyOf(), inputs: { ...inputs } });
  render();
}
function textureFile(request) {
  return new Promise((resolve, reject) => {
    const id = ++texSeq;
    fileWaits.set(id, { resolve, reject });
    texWorker.postMessage({ type: "files", id, texId: textured.id, ...request });
  });
}
texWorker.onmessage = ({ data: msg }) => {
  if (msg.type === "textured") {
    texInFlight = null;
    if (built && msg.occKey === built.occKey) {
      textured = { id: msg.id, occKey: msg.occKey, texKey: texKeyOf(msg.inputs), env: bunnyEnv(spec, msg.inputs), parts: msg.parts, notes: msg.notes ?? [],
        changes: msg.changes ?? null, bed: msg.bed };
      setStatus("bunny.texturedIn", { s: msg.ms / 1000 });
      showParts();
    }
    if (texAgain) { texAgain = false; requestTexture(); }
    render();
  } else if (msg.type === "file") {
    fileWaits.get(msg.id)?.resolve(msg.blob);
    fileWaits.delete(msg.id);
  } else if (msg.type === "error") {
    if (fileWaits.has(msg.id)) {
      fileWaits.get(msg.id).reject(new Error(msg.message));
      fileWaits.delete(msg.id);
      return;
    }
    if (texInFlight && msg.id === texInFlight.id) { texInFlight = null; texAgain = false; }
    setStatus("bunny.failed", { error: msg.message }, "err");
    render();
  }
};
texWorker.onerror = (e) => {
  texInFlight = null;
  setStatus("bunny.workerStopped", { error: () => e.message || t("bunny.unknownError") }, "err");
  render();
};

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
