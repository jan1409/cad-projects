// Grey-scale height maps that ship with the module (maps/<id>.png, 8-bit grey, seamless): displacement maps from
// ambientCG (CC0 1.0: free to use without credit; we name the source anyway), halved to 512 px by 2 x 2 means (which
// keeps them seamless) and stretched to the full grey range. The wood is turned by 90 degrees, so its grain runs
// along the part, as on a turned egg. A page's worker fetches a map when it is first used (vendor/texture/maps/) and
// makes it a texture with mapTexture (raster.js greyTexture).
//   scale: the map's width in texture sizes (its weave, ridges or quilting about one size apart at the default);
//   blur: a box blur in map pixels against noise the mesh cannot carry
import { readPNG, greyTexture } from "./raster.js";

export const MAPS = {
  bark: { name: { en: "Bark", de: "Rinde" }, source: "Bark001", scale: 4, blur: 1 },
  wicker: { name: { en: "Wicker", de: "Weidenkorb" }, source: "Wicker009A", scale: 8, blur: 1 },
  quilted: { name: { en: "Quilted", de: "Steppleder" }, source: "Leather034C", scale: 7, blur: 1 },
  stone: { name: { en: "Stone", de: "Stein" }, source: "Rock030", scale: 5, blur: 1 },
  wood: { name: { en: "Wood grain", de: "Holz" }, source: "Wood049", scale: 7, blur: 1 },
};
export const MAP_IDS = Object.keys(MAPS);
export const MAP_CREDIT = "ambientCG (ambientcg.com), CC0 1.0";

// a map's PNG bytes -> its texture (unzlib: fflate's unzlibSync)
export const mapTexture = (id, bytes, unzlib) => {
  const m = MAPS[id];
  return greyTexture(readPNG(bytes, unzlib), { scale: m.scale, blur: m.blur, name: m.name, source: m.source });
};

// an uploaded image (the page turns it grey, at most UPLOAD.size pixels on its longer side): mirrored, so it tiles
// without a seam
export const UPLOAD = { size: 512, scale: 6, blur: 1, maxBytes: 20e6 };
export const imageTexture = (img) => greyTexture(img, { scale: UPLOAD.scale, blur: UPLOAD.blur, mirror: true, name: { en: "Your image", de: "Eigenes Bild" } });
