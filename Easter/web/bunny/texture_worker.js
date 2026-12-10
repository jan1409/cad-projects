// Texture worker for the Easter bunny page (no geometry kernel): holds the plain parts' OpenCascade remainders from
// worker.js (collar, bayonet, cavity, pins, boss blocks: bunny_skin.js bunnyRemainder) with their attachments (feet,
// tail, ear pockets as meshes) and the ears, and puts the texture skin, the text and the face on the lower part and the
// lid (site/shared/texture, served as ./vendor/texture/; bunny_skin.js bunnyTexturedParts); the attachments come on by
// mesh booleans (manifold-3d, ./vendor/manifold.js). One grid for both parts, so their seam rows are the same points.
// A texture change re-skins both parts in a few seconds, without OpenCascade. It keeps the last parts and writes their
// print files (STL and painted 3MF streamed into a ZIP, io.js), the ears with them. Colours (paint.js, bunny_skin.js
// bunnyPaintParts): the parts are cut along their colour edges and painted per triangle; a colour change alone only
// paints again (skinKey: the page's key of everything else).
// Messages in: {type: "base", occKey, lower, lid: {kept: {pos, tri}, loop, att: {add, sub: [{pos, tri}], trim}, legs},
//               ears: {ear_right, ear_left: {pos, tri, inner}}}   (the ears as they print)
//              {type: "image", image: {w, h, data: Uint8Array (grey, rows top down)} | null}   (texture "image")
//              {type: "texture", id, occKey, skinKey, inputs}
//              {type: "files", id, texId, what: "zip" | "3mf", slicer, names: {part: name}, stl: {part: file name}, threemf,
//               sheet}
// out: ready / textured {id, occKey, inputs, ms, notes, changes (paint.js colourChanges, or null for one colour), bed,
//      parts: {lower, lid: {view, volume, area, triangles, size: [x, y, z] as printed}}} / file {id, blob} /
//      error {id, message}
import Module from "./vendor/manifold.js";
import * as skin from "./vendor/texture/skin.js";
import * as join from "./vendor/texture/join.js";
import { surfaceHeights, texturedRows } from "./vendor/texture/height.js";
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
import { bunnyEnv, bunnyPaint, partStates, printLift, liftMesh, plateObjects, meshBox } from "./src/bunny.js";
import { bunnyTexturedParts, bunnyPaintParts } from "./src/bunny_skin.js";

const T = {
  ...skin, ...join, surfaceHeights, texturedRows, applyStamp, stampRasters, stampReach, textShape, MOTIFS, motifLayers, polysBox, transformPolys, paintRegions,
  TEXTURES: { ...TEXTURES, ...PATTERNS },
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
// skin rows and columns at most this far apart (mm), in the preview and the print files alike (as the egg's)
const L = 0.35;
const BODY = ["lower", "lid"], EARS = ["ear_right", "ear_left"];
const post = (msg, transfer = []) => self.postMessage(msg, transfer);
// manifold-3d: the wasm passed in (a module worker is neither of Emscripten's web nor worker environments, so the
// module could not fetch it itself)
async function loadManifold() {
  const res = await fetch(new URL("./vendor/manifold.wasm", import.meta.url));
  if (!res.ok) throw new Error(`could not load the mesh booleans (${res.status})`);
  const mod = await Module({ wasmBinary: await res.arrayBuffer() });
  mod.setup();
  return { Manifold: mod.Manifold, Mesh: mod.Mesh };
}
const ready = Promise.all([fetch(new URL("./bunny_params.json", import.meta.url)).then((r) => r.json()), loadManifold()]);
ready.then(() => post({ type: "ready" }), (err) => post({ type: "error", id: null, message: String(err?.message ?? err) }));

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
const cache = {}; // the grid of the last bunny shape, its keep-outs and stamps (bunnyTexturedParts)
// the ears on the plate, in their colours
const earItems = (P, names = {}) => EARS.map((k) => {
  const e = base.ears[k];
  return { key: k, mesh: e, states: partStates(k, e.tri.length / 3, e.inner, P), name: names[k] ?? k };
});

self.onmessage = async ({ data }) => {
  try {
    const [spec, MF] = await ready;
    if (data.type === "image") {
      if (data.image) T.TEXTURES.image = imageTexture({ w: data.image.w, h: data.image.h, data: Float32Array.from(data.image.data, (v) => v / 255) });
      else delete T.TEXTURES.image;
    } else if (data.type === "base") {
      base = { occKey: data.occKey, lower: data.lower, lid: data.lid, ears: data.ears };
      last = null;
    } else if (data.type === "texture") {
      if (!base || base.occKey !== data.occKey) throw new Error("the plain bunny for these settings is missing: build it again");
      const t0 = performance.now(), env = bunnyEnv(spec, data.inputs), P = bunnyPaint(env, data.inputs);
      let parts;
      if (last && last.occKey === data.occKey && last.skinKey === data.skinKey && data.skinKey) parts = last.parts; // colours only
      else {
        if (env.stamps?.text) await fontFor(env.stamps.font);
        for (const z of [env.tex, env.tex2]) if (z) await textureFor(z.texture);
        parts = bunnyTexturedParts(T, MF, env, base, L, cache, fonts);
      }
      const painted = bunnyPaintParts(T, P, parts);
      const changes = P.filaments.length > 1 ? colourChanges(filamentLayers([
        ...BODY.map((h) => ({ ...painted[h].mesh, states: painted[h].states, dz: printLift(env, h) })),
        ...earItems(P).map((e) => ({ ...e.mesh, states: e.states, dz: 0 })),
      ])) : null;
      // the plate's bed (the 3MF's: plateObjects packs it from the parts' boxes)
      const printed = Object.fromEntries(BODY.map((h) => [h, liftMesh(parts[h], printLift(env, h))]));
      const { bed } = plateObjects([...BODY.map((h) => ({ mesh: printed[h] })), ...earItems(P)]);
      last = { id: data.id, occKey: data.occKey, skinKey: data.skinKey, env, P, parts, painted };
      const out = {}, transfer = [];
      for (const h of BODY) {
        const { mesh, states } = painted[h], view = previewBuffers(mesh, 30, states), [lo, hi] = meshBox(printed[h]);
        view.painted = true;
        out[h] = { view, ...T.meshStats(parts[h]), triangles: mesh.tri.length / 3, size: [0, 1, 2].map((i) => hi[i] - lo[i]) };
        transfer.push(...previewTransfer(view));
      }
      post({ type: "textured", id: data.id, occKey: data.occKey, inputs: data.inputs, ms: performance.now() - t0, notes: parts.notes ?? [], changes, bed, parts: out }, transfer);
    } else if (data.type === "files") {
      if (!last || last.id !== data.texId) throw new Error("the texture changed meanwhile: download again");
      const { env, P, parts, painted } = last, { names } = data;
      // the STL files without the colour cuts, the 3MF painted, the ears with them
      const ears = earItems(P, names);
      const plate = plateObjects([...BODY.map((h) => ({ mesh: liftMesh(painted[h].mesh, printLift(env, h)), states: painted[h].states, name: names[h] })), ...ears]);
      const threemf = zipChunks(fflate, threemfFiles(plate.objects, data.slicer));
      const chunks = data.what === "3mf" ? threemf : zipChunks(fflate, [
        ...BODY.map((h) => ({ path: data.stl[h], chunks: stlChunks(liftMesh(parts[h], printLift(env, h)), names[h]) })),
        ...ears.map((e) => ({ path: data.stl[e.key], chunks: stlChunks(e.mesh, names[e.key]) })),
        { path: data.threemf, chunks: threemf, store: true },
        { path: "BUILD_SHEET.md", chunks: [new TextEncoder().encode(data.sheet)] },
      ]);
      post({ type: "file", id: data.id, blob: new Blob(chunks, data.what === "3mf" ? { type: "model/3mf" } : {}) });
    }
  } catch (err) {
    post({ type: "error", id: data.id ?? null, request: data.type, message: String(err?.message ?? err) });
  }
};
