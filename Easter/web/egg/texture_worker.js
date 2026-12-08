// Texture worker for the Easter egg page (no geometry kernel): holds the smooth halves' OpenCascade remainders from
// worker.js (collar, bayonet, cavity, bore and pins: egg.js eggRemainder) and puts the texture skin on them
// (site/shared/texture, served as ./vendor/texture/; egg.js eggTexturedParts). One grid for both halves, so their seam
// rows are the same points. A texture change re-skins both halves in a fraction of a second, without OpenCascade. It
// keeps the last parts and writes their print files (STL and painted 3MF streamed into a ZIP, io.js). Pattern "facets":
// the same, with the facet net (facets.js; egg.js eggFacetedParts) in place of the texture skin. Text and motifs
// (stamp.js, text.js, motifs.js) go onto the skin of smooth and textured eggs. Textures: procedural.js and the vector
// patterns (patterns.js), grey-scale maps (maps.js, fetched when first used) and an uploaded image. Colours (paint.js,
// egg.js eggPaint): the halves are cut along their colour edges and painted per triangle; a colour change alone only
// paints again (skinKey: the page's key of everything else).
// Messages in: {type: "base", occKey, lower, lid: {kept: {pos, tri}, loop}}
//              {type: "image", image: {w, h, data: Uint8Array (grey, rows top down)} | null}   (texture "image")
//              {type: "texture", id, occKey, skinKey, inputs}   (pattern "texture" or "facets", or text and motifs on a
//               smooth egg)
//              {type: "files", id, texId, what: "zip" | "3mf", slicer, names: {lower, lid}, stl: {lower, lid}, threemf,
//               sheet}   (names: the parts' names in the files; stl, threemf: file names inside the ZIP)
// out: ready / textured {id, occKey, inputs, ms, amp, notes, changes (paint.js colourChanges, or null for one colour),
//      halves: {lower, lid: {view, volume, area, triangles}}} / file {id, blob} / error {id, message}
import * as skin from "./vendor/texture/skin.js";
import * as join from "./vendor/texture/join.js";
import { revolvedHeights, surfaceHeights, texturedRows } from "./vendor/texture/height.js";
import { facetNet, facetPiece } from "./vendor/texture/facets.js";
import { applyStamp, stampRasters, stampReach } from "./vendor/texture/stamp.js";
import { textShape } from "./vendor/texture/text.js";
import { MOTIFS, motifLayers } from "./vendor/texture/motifs.js";
import { polysBox, transformPolys } from "./vendor/texture/vector.js";
import { TEXTURES } from "./vendor/texture/procedural.js";
import { PATTERNS } from "./vendor/texture/patterns.js";
import { MAPS, mapTexture, imageTexture } from "./vendor/texture/maps.js";
import { previewBuffers, previewTransfer } from "./vendor/texture/preview.js";
import { paintRegions, filamentLayers, colourChanges } from "./vendor/texture/paint.js";
import { stlChunks, threemfFiles, zipChunks } from "./vendor/texture/io.js";
import * as fflate from "./vendor/fflate.js";
import { eggEnv, eggTexturedParts, eggFacetedParts, eggPaint, printLift, liftMesh, plateObjects } from "./src/egg.js";

const T = {
  ...skin, ...join, revolvedHeights, surfaceHeights, texturedRows, facetNet, facetPiece, applyStamp, stampRasters, stampReach, textShape,
  MOTIFS, motifLayers, polysBox, transformPolys, paintRegions, TEXTURES: { ...TEXTURES, ...PATTERNS },
};
// glyph outlines of the text stamps' fonts (vendor/texture/fonts/<id>.json), fetched when first used
const fonts = {};
async function fontFor(id) {
  if (!fonts[id]) {
    const res = await fetch(new URL(`./vendor/texture/fonts/${id}.json`, import.meta.url));
    if (!res.ok) throw new Error(`font ${id}: ${res.status}`);
    fonts[id] = await res.json();
  }
  return fonts[id];
}
// skin rows and columns at most this far apart (mm), in the preview and the print files alike (about 0.4 million
// triangles per egg at 100 mm, 1 million at 160 mm; finer than a 0.4 mm nozzle draws)
const L = 0.35;
const HALVES = ["lower", "lid"];
const post = (msg, transfer = []) => self.postMessage(msg, transfer);
const specReady = fetch(new URL("./egg_params.json", import.meta.url)).then((r) => r.json());
specReady.then(() => post({ type: "ready" }), (err) => post({ type: "error", id: null, message: String(err?.message ?? err) }));

// a grey-scale map (vendor/texture/maps/<id>.png), fetched and decoded when first used; the uploaded image comes as a
// message
async function textureFor(id) {
  if (T.TEXTURES[id]) return;
  if (id === "image") throw new Error("no image chosen yet");
  if (!MAPS[id]) throw new Error(`unknown texture "${id}"`);
  const res = await fetch(new URL(`./vendor/texture/maps/${id}.png`, import.meta.url));
  if (!res.ok) throw new Error(`map ${id}: ${res.status}`);
  T.TEXTURES[id] = mapTexture(id, new Uint8Array(await res.arrayBuffer()), fflate.unzlibSync);
}

let base = null, last = null;
const cache = {}; // the grid of the last egg shape (eggTexturedParts)

self.onmessage = async ({ data }) => {
  try {
    const spec = await specReady;
    if (data.type === "image") {
      if (data.image) T.TEXTURES.image = imageTexture({ w: data.image.w, h: data.image.h, data: Float32Array.from(data.image.data, (v) => v / 255) });
      else delete T.TEXTURES.image;
    } else if (data.type === "base") {
      base = { occKey: data.occKey, lower: data.lower, lid: data.lid };
      last = null;
    } else if (data.type === "texture") {
      if (!base || base.occKey !== data.occKey) throw new Error("the smooth egg for these settings is missing: build it again");
      const t0 = performance.now(), env = eggEnv(spec, data.inputs);
      let parts;
      if (last && last.occKey === data.occKey && last.skinKey === data.skinKey && data.skinKey) parts = last.parts; // colours only
      else {
        if (env.stamps?.text) await fontFor(env.stamps.font);
        for (const z of [env.tex, env.tex2]) if (z) await textureFor(z.texture);
        parts = env.faceted ? eggFacetedParts(T, env, base, cache) : eggTexturedParts(T, env, base, L, cache, fonts);
      }
      const painted = eggPaint(T, env, parts);
      const changes = env.paint.filaments.length > 1
        ? colourChanges(filamentLayers(HALVES.map((h) => ({ ...painted[h].mesh, states: painted[h].states, dz: printLift(env, h) })))) : null;
      last = { id: data.id, occKey: data.occKey, skinKey: data.skinKey, env, parts, painted };
      const halves = {}, transfer = [];
      for (const half of HALVES) {
        const { mesh, states } = painted[half], view = previewBuffers(mesh, 30, states);
        view.painted = Boolean(states);
        halves[half] = { view, ...T.meshStats(parts[half]), triangles: mesh.tri.length / 3 };
        transfer.push(...previewTransfer(view));
      }
      post({ type: "textured", id: data.id, occKey: data.occKey, inputs: data.inputs, ms: performance.now() - t0, amp: parts.amp ?? null, notes: parts.notes ?? [], changes, halves }, transfer);
    } else if (data.type === "files") {
      if (!last || last.id !== data.texId) throw new Error("the texture changed meanwhile: download again");
      const { env, parts, painted } = last, { names } = data;
      // the STL files without the colour cuts, the 3MF painted
      const printed = Object.fromEntries(HALVES.map((h) => [h, liftMesh(parts[h], printLift(env, h))]));
      const objects = plateObjects(HALVES.map((h) => ({ mesh: liftMesh(painted[h].mesh, printLift(env, h)), states: painted[h].states, name: names[h] })));
      const threemf = zipChunks(fflate, threemfFiles(objects, data.slicer));
      const chunks = data.what === "3mf" ? threemf : zipChunks(fflate, [
        { path: data.stl.lower, chunks: stlChunks(printed.lower, names.lower) },
        { path: data.stl.lid, chunks: stlChunks(printed.lid, names.lid) },
        { path: data.threemf, chunks: threemf, store: true },
        { path: "BUILD_SHEET.md", chunks: [new TextEncoder().encode(data.sheet)] },
      ]);
      post({ type: "file", id: data.id, blob: new Blob(chunks, data.what === "3mf" ? { type: "model/3mf" } : {}) });
    }
  } catch (err) {
    post({ type: "error", id: data.id ?? null, request: data.type, message: String(err?.message ?? err) });
  }
};
