// Parametric Easter egg - UI. The geometry (src/egg.js, a port of the SolidCraft model) runs in two copies of
// worker.js, one per half, in parallel; this page shows the halves (closed or opened) and writes the files (STL per
// half, the 3MF for the chosen slicer, build sheet, fit test) with src/paint3mf.js. Pattern "texture": the workers build
// the smooth egg and hand its remainder (everything but the outer surface) to texture_worker.js, which covers both
// halves with the texture skin (site/shared/texture) and writes their files; texture inputs apply live, without a build.
// Pattern "facets" goes the same way, with the facet net (facets.js) in place of the skin.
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
const FILE_PARAMS = ["slicer"]; // it changes the files, not the egg: it sits with the files
// filaments (vendor/texture/paint.js): in the colours section; they paint the egg again, without a build
const COLOUR_PARAMS = ["lid_filament", "relief_filament", "colour_edge", "stamp_filament"];
const PARAMS = Object.keys(P).filter((k) => !FILE_PARAMS.includes(k) && !COLOUR_PARAMS.includes(k));
const FIN_PARAMS = ["fins", "twist", "fin_width", "depth"]; // shown for the fins only
// the texture's and the facets' inputs: in the surface section, shown for their pattern only; they re-skin the built
// egg at once (the texture worker), without OpenCascade
const TEX_PARAMS = PARAMS.filter((k) => k === "texture" || k === "texture2" || k.startsWith("tex_"));
const FACET_PARAMS = PARAMS.filter((k) => k.startsWith("facet_"));
// text, motifs and the tip's rosette: their own section, on smooth and textured eggs (the texture worker as well)
const STAMP_PARAMS = ["text", "text_font", "text_size", "motif", "motif_size", "motif_count", "stamp_place", "stamp_pos", "stamp_height", "tip", "tip_size"];
const SURFACE_PARAMS = [...TEX_PARAMS, ...FACET_PARAMS, ...STAMP_PARAMS];
const STAMPABLE = ["smooth", "texture"];
// the texture worker puts the surface on the smooth halves: textures, facets, text and motifs
const skinnedOf = (inp) => eggEnv(spec, inp).skinned;
const SLICERS = Object.fromEntries(P.slicer.options.map(([v, label]) => [v, label]));
const STORE = "easter-egg-inputs";
const HALVES = ["lower", "lid"];

// ---------- state ----------
const inputs = Object.fromEntries(Object.keys(P).map((k) => [k, P[k].default]));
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
  if (saved.two_colours === true && saved.lid_filament === undefined) inputs.lid_filament = 2; // the old "lid in filament 2"
  (saved.colours ?? []).forEach((c, i) => { if (i < colours.length && /^#[0-9a-f]{6}$/i.test(c)) colours[i] = c; });
} catch { /* storage unavailable: defaults */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ ...inputs, colours })); } catch { /* ignore */ } };
// built: the last OpenCascade build {occKey, env, parts: {lower, lid, fit_lower, fit_lid: {pos, tri, volume, area}},
//   views: preview buffers per half, bases: true once the texture worker holds its remainders}
// textured: the last texture skin {id, occKey, texKey, env, halves: {lower, lid: {view, volume, area, triangles}}}
let built = null, textured = null, building = false;
const envOf = () => eggEnv(spec, inputs);
// what OpenCascade builds: smooth, textured and faceted eggs share the smooth halves
const occKeyOf = (inp = inputs) => JSON.stringify(PARAMS.filter((k) => !SURFACE_PARAMS.includes(k) && k !== "pattern" && (inp.pattern === "fins" || !FIN_PARAMS.includes(k)))
  .map((k) => inp[k]).concat(inp.pattern === "fins"));
const usesImage = (inp = inputs) => inp.pattern === "texture" && (inp.texture === "image" || (inp.tex_zone === "two" && inp.texture2 === "image"));
// the texture worker's skin, and the skin in its colours
const skinKeyOf = (inp = inputs) => JSON.stringify([inp.pattern, ...(inp.pattern === "facets" ? FACET_PARAMS
  : inp.pattern === "texture" ? [...TEX_PARAMS, ...STAMP_PARAMS] : STAMP_PARAMS).map((k) => inp[k]), usesImage(inp) ? image.version : 0]);
const texKeyOf = (inp = inputs) => JSON.stringify([skinKeyOf(inp), ...COLOUR_PARAMS.map((k) => inp[k])]);
const occCurrent = () => Boolean(built && built.occKey === occKeyOf());
// where the halves and their files come from: the texture worker (texture skin, facets, stamps) or OpenCascade's halves
function source() {
  if (!built) return null;
  if (skinnedOf(inputs)) {
    if (!textured || textured.occKey !== built.occKey) return null;
    return { kind: "texture", env: textured.env, halves: textured.halves, current: occCurrent() && textured.texKey === texKeyOf() };
  }
  // OpenCascade's halves: their colours (the lid's filament) apply without a build
  return { kind: "occ", env: { ...built.env, paint: envOf().paint }, halves: built.parts, current: occCurrent() };
}
// colour changes of the plate (vendor/texture/paint.js), or null for one colour: the texture worker counts them on its
// halves; OpenCascade's halves here (only the lid can have a colour of its own)
let occCount = null;
function changesOf(src) {
  if (!src || src.env.paint.filaments.length < 2) return null;
  if (src.kind === "texture") return textured.changes ?? null;
  const key = `${built.occKey}|${src.env.paint.lid}`;
  if (occCount?.key !== key) {
    const lid = src.env.paint.lid, objects = HALVES.map((h) => ({ ...built.parts[h], dz: printLift(built.env, h),
      states: h === "lid" ? new Uint8Array(built.parts[h].tri.length / 3).fill(lid) : null }));
    occCount = { key, value: colourChanges(filamentLayers(objects)) };
  }
  return occCount.value;
}

// ---------- an uploaded picture (texture "image") ----------
// image: {version, data: {w, h, data: Uint8Array grey}} - turned grey on a white ground (transparent parts count as
// white), at most UPLOAD.size pixels on the longer side; kept in localStorage as a grey PNG, sent to the texture worker
const IMAGE_STORE = "easter-egg-image";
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
  if (file.size > UPLOAD.maxBytes) { setStatus("egg.imageTooBig", { mb: file.size / 1e6, max: UPLOAD.maxBytes / 1e6 }, "err"); render(); return; }
  try {
    const { grey, url } = await greyOf(file);
    setImage(grey);
    try { localStorage.setItem(IMAGE_STORE, url); } catch { /* too large for the storage: kept for this visit */ }
    setInput(imageFor, "image");
  } catch (err) {
    setStatus("egg.imageFailed", { error: String(err?.message ?? err) }, "err");
    render();
  }
});
document.body.append(imageInput);
function pickTexture(key, value) {
  if (value === "image" && (!image.data || inputs[key] === "image")) { imageFor = key; imageInput.click(); return; }
  setInput(key, value);
}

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
  // many or long choices take a row of their own under their name (else the names get squeezed)
  const chars = Math.max(...["en", "de"].map((l) => p.options.reduce((n, [, label]) => n + pick(label, l).length + 3, 0)));
  if (chars > 26) control.classList.add("wide");
  return control;
};
// a gallery of choices with a picture each (textures: their relief, shaded)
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
for (const key of [...PARAMS, ...COLOUR_PARAMS]) {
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
  const name = paramName(key, P[key]);
  if (control.classList.contains("wide")) name.classList.add("wide");
  (COLOUR_PARAMS.includes(key) ? $("colour-params") : STAMP_PARAMS.includes(key) ? $("stamp-params") : SURFACE_PARAMS.includes(key) ? $("tex-params") : params)
    .append(name, control);
}
// the slicer: in the files section (it changes the 3MF, not the egg)
const slicerSeg = segment("slicer", P.slicer, (value) => { inputs.slicer = value; save(); render(); });
const slicerLabel = el("span", { className: "param-name" });
labels.push(() => { slicerLabel.textContent = pick(P.slicer.label); });
$("slicer-row").append(slicerLabel, slicerSeg);

// colours of the preview, per filament (shown for the filaments the egg uses)
const picks = colours.map((c, i) => {
  const text = el("label", { htmlFor: `c-${i}` }), input = el("input", { type: "color", id: `c-${i}`, value: c });
  labels.push(() => { text.textContent = t("egg.colourFilament", { n: i + 1 }); });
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
    inputs[key] = Math.round(p.min + Math.round((value - p.min) / p.step) * p.step); // on the spec's grid
  }
  save();
  if (key === "pattern" || SURFACE_PARAMS.includes(key) || COLOUR_PARAMS.includes(key)) { requestTexture(); showSource(); }
  render();
}

// ---------- page ----------
function render() {
  const finned = inputs.pattern === "fins", texture = inputs.pattern === "texture", facets = inputs.pattern === "facets";
  const stampable = STAMPABLE.includes(inputs.pattern), hasText = Boolean(inputs.text.trim()), hasMotif = inputs.motif !== "none";
  const shownStamp = {
    text: true, text_font: hasText, text_size: hasText, motif: true, motif_size: hasMotif, motif_count: hasMotif,
    stamp_place: hasText || hasMotif, stamp_pos: hasText || hasMotif, stamp_height: hasText || hasMotif || inputs.tip !== "none",
    tip: true, tip_size: inputs.tip !== "none",
  };
  const stamped = stampable && (hasText || hasMotif || inputs.tip !== "none");
  const shownColour = { lid_filament: null, relief_filament: texture, colour_edge: texture && inputs.relief_filament > 0, stamp_filament: stamped };
  for (const key of [...PARAMS, ...COLOUR_PARAMS]) {
    const p = P[key], group = FIN_PARAMS.includes(key) ? finned : key === "texture2" ? texture && inputs.tex_zone === "two"
      : TEX_PARAMS.includes(key) ? texture : FACET_PARAMS.includes(key) ? facets : STAMP_PARAMS.includes(key) ? stampable && shownStamp[key]
        : COLOUR_PARAMS.includes(key) ? shownColour[key] : null;
    const off = group === false;
    if (group !== null && key !== "texture") {
      $(`${key}-name`).hidden = off;
      (p.type === "int" ? $(key).parentElement : $(key)).hidden = off;
    }
    if (p.type === "text") {
      if (document.activeElement !== $(key) && $(key).value !== inputs[key]) $(key).value = inputs[key];
      continue;
    }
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
  $("surface").hidden = !texture && !facets;
  $("gallery-row").hidden = !texture;
  $("surface-note").textContent = t(occCurrent() ? "egg.surfaceLive" : "egg.surfaceBuild");
  // the vector patterns' credit (CC BY 4.0), while one is chosen
  const shown = [inputs.texture, ...(inputs.tex_zone === "two" ? [inputs.texture2] : [])];
  const credits = [shown.some((id) => PATTERNS[id]) ? t("egg.patternCredit") : "", shown.some((id) => MAPS[id]) ? t("egg.mapCredit") : "",
    shown.includes("image") ? t(image.data ? "egg.imageHelp" : "egg.imageNone") : ""].filter(Boolean);
  $("tex-credit").hidden = !texture || !credits.length;
  $("tex-credit").textContent = credits.join(" ");
  $("stamps-note").textContent = !stampable ? t("egg.stampsOff") : t(occCurrent() ? "egg.surfaceLive" : "egg.surfaceBuild");
  for (const b of slicerSeg.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.value === inputs.slicer));
  const env = envOf(), problems = eggProblems(env), src = source();
  // colours: a picker per filament the egg uses, and the colour changes the print needs
  picks.forEach(([text, input], i) => { text.hidden = input.hidden = !env.paint.filaments.includes(i + 1); });
  const changes = src?.current ? changesOf(src) : null;
  $("colour-note").textContent = env.paint.filaments.length < 2 ? t("egg.colourOne")
    : changes ? `${t("egg.colourChanges", { n: changes.changes, m: changes.multi, k: changes.layers })} ${t(env.paint.relief || env.paint.stamps ? "egg.colourHint" : "egg.colourHintLid")}`
    : t("egg.colourCounting");
  if (env.faceted && src?.current) env.fac.amp = src.env.fac.amp; // measured, not the bound
  const sz = printSizes(env), fit = printFit(env, spec.printers);
  const texValue = env.textured ? t("egg.valTexture", { name: textureName(env.tex.texture), n: env.tex.N, c: env.tex.cell, a: env.tex.amp }) : "";
  const pattern = env.finned ? t("egg.valFins", { n: env.nf, tw: env.tw, d: env.d })
    : env.textured ? (env.zone === "lid" ? t("egg.valZoneLid", { pattern: texValue }) : env.zone === "lower" ? t("egg.valZoneLower", { pattern: texValue })
      : env.zone === "two" ? t("egg.valZoneTwo", { pattern: texValue, name: textureName(env.tex2.texture) }) : texValue)
      : env.faceted ? t(!env.fac.depth ? "egg.valFacetsFlat" : env.fac.invert ? "egg.valFacetsRaised" : "egg.valFacets", { n: env.fac.N, c: env.fac.edge, d: env.fac.depth })
        : t("egg.valSmooth");
  const rows = [
    [t("egg.rowSize"), t("egg.valSize", { h: env.H, w: 2 * env.b })],
    [t("egg.rowOpening"), t("egg.valOpening", { o: 2 * env.ri, z: env.zs })],
    [t("egg.rowPattern"), pattern],
    ...(env.stamps ? [[t("egg.rowStamps"), [
      env.stamps.text ? t("egg.valText", { text: env.stamps.text.replace(/\n/g, " / ") }) : null,
      env.stamps.motif ? t("egg.valMotif", { n: env.stamps.count, name: optionName("motif", env.stamps.motif) }) : null,
      env.stamps.tip ? t("egg.valTip", { name: optionName("tip", env.stamps.tip) }) : null,
    ].filter(Boolean).join(", ")]] : []),
    [t("egg.rowParts"), t("egg.valParts", { a: sz.lower[2], b: sz.lid[2] })],
  ];
  if (src?.current) {
    const grams = HALVES.reduce((sum, h) => sum + partGrams(src.halves[h]), 0);
    rows.push([t("egg.rowFilament"), t("egg.valFilament", { g: Math.round(grams) })]);
  }
  $("sheet").replaceChildren(...rows.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })]));
  const chips = Object.keys(spec.printers).map((name) => chip(fit[name] ? "ok" : "signal", t(fit[name] ? "egg.fits" : "egg.tooBig", { name })));
  for (const note of eggNotes(env)) {
    chips.push(chip("signal", note === "fins" ? t("egg.finsLowered", { n: env.nf }) : t("egg.twistLowered", { tw: env.tw })));
  }
  if (problems.includes("wall")) chips.push(chip("signal", t("egg.wallThin")));
  if (src?.current && src.kind === "texture") {
    for (const note of textured.notes ?? []) {
      chips.push(chip("signal", t(note === "textWraps" ? "egg.textWraps" : note === "textMissing" ? "egg.textMissing" : note === "stampTall" ? "egg.stampTall" : note === "stampShrunk" ? "egg.stampShrunk" : "egg.stampMoved")));
    }
  }
  chips.push(chip("ok", t("egg.noSupports")), chip("ok", t("egg.tested")));
  $("chips").replaceChildren(...chips);
  $("build").disabled = building || problems.length > 0;
  $("build").textContent = building ? t("egg.building") : occCurrent() ? t("egg.rebuild") : t("egg.build");
  renderFiles(problems.length > 0);
}
const chip = (kind, text) => el("span", { className: `chip ${kind}`, textContent: text });
const textureName = (id) => pick(P.texture.options.find(([v]) => v === id)?.[1] ?? id);
const optionName = (key, id) => pick(P[key].options.find(([v]) => v === id)?.[1] ?? id);
// names for the build sheet's stamp lines
const sheetNames = {
  motif: (id) => optionName(P.motif.options.some(([v]) => v === id) ? "motif" : "tip", id),
  font: (id) => optionName("text_font", id),
  credit: (id) => FONTS[id]?.credit ?? id,
  kind: (id) => (PATTERNS[id] ? "pattern" : MAPS[id] ? "map" : id === "image" ? "image" : "procedural"),
  source: (id) => MAPS[id]?.source ?? id,
};

// ---------- files ----------
const slicerName = () => pick(SLICERS[inputs.slicer]);
const baseName = (env) => `easter_egg_${eggTag(env)}`;
const partFile = (env, part) => `${baseName(env)}_${part}.stl`;
let writing = false; // the texture worker writes a file
function files() {
  const src = source();
  if (!src) return [];
  const base = baseName(src.env), slicer = slicerName(), nf = src.env.paint.filaments.length;
  return [
    { key: "zip", label: t("egg.fileZip"), sub: t("egg.zipSub", { slicer }), primary: true, file: `${base}_${inputs.slicer}.zip` },
    { key: "3mf", label: t("egg.file3mf", { slicer }), sub: t(nf > 1 ? "egg.file3mfPainted" : "egg.file3mfOne", { n: nf }), file: `${base}_${inputs.slicer}.3mf` },
    { key: "md", label: t("egg.fileSheet"), sub: t("egg.sheetSub"), file: `${base}_BUILD_SHEET.md` },
    { key: "fit", label: t("egg.fileFit"), sub: t("egg.fitSub"), file: `${base}_fit_test.zip` },
  ];
}
function renderFiles(blocked) {
  const src = source(), busy = building || writing || Boolean(texInFlight);
  $("files").replaceChildren(...files().map((f) => {
    const btn = el("button", { type: "button", textContent: t("egg.download"), disabled: busy });
    btn.addEventListener("click", () => download(f));
    return el("div", { className: `file${f.primary ? " primary" : ""}` }, el("strong", { textContent: f.label }), btn, el("small", { textContent: f.sub }));
  }));
  $("files-note").textContent = blocked ? t("egg.blocked") : !src ? t("egg.empty") : !src.current ? t("egg.stale") : "";
}
// a part as it prints (the lower half on its foot, the lid and the rings on their rims), from the worker's egg-frame mesh
const printed = (key) => liftMesh(built.parts[key], printLift(built.env, key));
const partName = (key) => `${pick(spec.title)} ${t(PART_KEYS[key])}`;
// a 3MF with the parts side by side; the lid (and its ring) painted with the lid's filament
const threemf = (keys, env) => zipSync(threemfEntries({
  objects: plateObjects(keys.map((k) => ({ mesh: printed(k), slot: k.endsWith("lid") ? env.paint.lid : 1, name: partName(k) }))),
  flavour: inputs.slicer,
}), { level: 6 });
async function download(f) {
  const src = source(), env = src.env, enc = (s) => new TextEncoder().encode(s), base = baseName(env);
  const stls = (keys) => Object.fromEntries(keys.map((k) => [partFile(env, k), stlBytes(printed(k), partName(k))]));
  const sheet = () => eggBuildSheet(env, pick(spec.title), spec.printers, slicerName(), changesOf(src), t, (p) => partFile(env, p), textureName, sheetNames);
  let data;
  if (src.kind === "texture" && (f.key === "zip" || f.key === "3mf")) { // a million triangles: written in the texture worker
    writing = true;
    setStatus("egg.writing", { file: f.file }, "busy");
    render();
    try {
      data = await textureFile({
        what: f.key, slicer: inputs.slicer, sheet: sheet(), threemf: `${base}_${inputs.slicer}.3mf`,
        names: Object.fromEntries(HALVES.map((h) => [h, partName(h)])), stl: Object.fromEntries(HALVES.map((h) => [h, partFile(env, h)])),
      });
      setStatus("egg.written", { file: f.file });
    } catch (err) {
      setStatus("egg.failed", { error: String(err?.message ?? err) }, "err");
      return;
    } finally {
      writing = false;
      render();
    }
  } else if (f.key === "zip") {
    data = new Blob([zipSync({ ...stls(HALVES), [`${base}_${inputs.slicer}.3mf`]: [threemf(HALVES, env), { level: 0 }], "BUILD_SHEET.md": enc(sheet()) }, { level: 6 })]);
  } else if (f.key === "3mf") data = new Blob([threemf(HALVES, env)], { type: "model/3mf" });
  else if (f.key === "md") data = new Blob([sheet()]);
  else {
    const rings = ["fit_lower", "fit_lid"];
    data = new Blob([zipSync({
      ...stls(rings), [`${base}_fit_test_${inputs.slicer}.3mf`]: [threemf(rings, env), { level: 0 }], "BUILD_SHEET.md": enc(sheet()),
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
// THREE.Group per half, its buffers and its ground's filament
const shown = { lower: null, lid: null }, shownView = { lower: null, lid: null }, shownGround = { lower: 1, lid: 1 };
// preview buffers (vendor/texture/preview.js): a smooth indexed skin plus separate triangles with normals smoothed
// across edges under 30° (the shell reads round, the fins' sides and the bayonet's edges stay sharp); their triangles
// in groups per filament, one material each (MATS[filament - 1]); a view that is not painted takes its half's ground
function objectOf(view, ground) {
  const group = new THREE.Group();
  const add = (geo, groups) => {
    for (const g of groups ?? [{ start: 0, count: Infinity, filament: 1 }]) geo.addGroup(g.start, g.count, (view.painted ? g.filament : ground) - 1);
    group.add(new THREE.Mesh(geo, MATS));
  };
  if (view.smooth) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(view.smooth.pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(view.smooth.nrm, 3));
    geo.setIndex(new THREE.BufferAttribute(view.smooth.idx, 1));
    add(geo, view.smooth.groups);
  }
  for (const part of [view.flat, view.crease]) { // flat: a faceted skin
    if (!part) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(part.pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(part.nrm, 3));
    add(geo, part.groups);
  }
  return group;
}
function showHalf(key, view) {
  const ground = key === "lid" ? envOf().paint.lid : 1;
  if (shownView[key] === view && shownGround[key] === ground) return;
  if (shown[key]) { scene.remove(shown[key]); shown[key].traverse((o) => o.geometry?.dispose()); }
  shown[key] = objectOf(view, ground);
  shownView[key] = view;
  shownGround[key] = ground;
  scene.add(shown[key]);
  explode();
}
// the halves of source(), or OpenCascade's smooth halves while the texture is on its way
function showSource() {
  if (!built) return;
  const src = source();
  for (const h of HALVES) {
    if (src?.kind === "texture") showHalf(h, src.halves[h].view);
    else if (built.views[h]) showHalf(h, built.views[h]);
  }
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
    if (HALVES.includes(msg.key)) {
      pending.views[msg.key] = previewBuffers(msg.mesh);
      if (!skinnedOf(pending.inputs) || !source()?.current) showHalf(msg.key, pending.views[msg.key]);
    }
  } else if (msg.type === "base") {
    pending.bases[msg.half] = { kept: msg.kept, loop: msg.loop };
  } else if (msg.type === "done") {
    done.add(half);
    if (done.size < HALVES.length) {
      setStatus("egg.buildingRest", { part: () => t(PART_KEYS[half]) }, "busy");
      return;
    }
    const { bases, ...rest } = pending;
    built = { ...rest, bases: false };
    textured = null; // the texture worker gets the new remainders: an older skin no longer matches
    if (bases.lower && bases.lid) {
      const transfer = HALVES.flatMap((h) => [bases[h].kept.pos.buffer, bases[h].kept.tri.buffer, bases[h].loop.buffer]);
      texWorker.postMessage({ type: "base", occKey: built.occKey, lower: bases.lower, lid: bases.lid }, transfer);
      built.bases = true;
    }
    setStatus("egg.built", { s: (performance.now() - t0) / 1000 });
    stop();
    showSource();
    requestTexture();
  }
}
function build() {
  if (building || eggProblems(envOf()).length) return;
  if (ready.size < HALVES.length) { queued = true; setStatus("egg.kernel", {}, "busy"); return; }
  building = true;
  t0 = performance.now();
  const env = envOf();
  pending = { occKey: occKeyOf(), env, inputs: { ...inputs }, parts: {}, views: {}, bases: {} };
  done = new Set();
  frame(env);
  setStatus("egg.buildingHalves", {}, "busy");
  render();
  for (const half of HALVES) workers[half].postMessage({ type: "build", inputs: { ...inputs }, half });
}
$("build").addEventListener("click", build);

// ---------- texture ----------
// one long-lived worker: it keeps the remainders of the last build and re-skins them for every texture input; requests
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
  if (!skinnedOf(inputs) || !occCurrent() || !built.bases || (usesImage() && !image.data)) return;
  if (textured && textured.occKey === built.occKey && textured.texKey === texKeyOf()) return;
  if (texInFlight) { texAgain = true; return; }
  texInFlight = { id: ++texSeq };
  setStatus(inputs.pattern === "facets" ? "egg.faceting" : inputs.pattern === "texture" ? "egg.texturing" : "egg.stamping", {}, "busy");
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
      const env = eggEnv(spec, msg.inputs);
      if (env.faceted && msg.amp !== null) env.fac.amp = msg.amp; // the true size, for the datasheet and the build sheet
      textured = { id: msg.id, occKey: msg.occKey, texKey: texKeyOf(msg.inputs), env, halves: msg.halves, notes: msg.notes ?? [], changes: msg.changes ?? null };
      setStatus(env.faceted ? "egg.facetedIn" : env.textured ? "egg.texturedIn" : "egg.stampedIn", { s: msg.ms / 1000 });
      showSource();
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
    setStatus("egg.failed", { error: msg.message }, "err");
    render();
  }
};
texWorker.onerror = (e) => {
  texInFlight = null;
  setStatus("egg.workerStopped", { error: () => e.message || t("egg.unknownError") }, "err");
  render();
};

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
