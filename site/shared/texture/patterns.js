// Vector patterns: seamless SVG tiles from Hero Patterns by Steve Schoger (heropatterns.com, CC BY 4.0), turned into
// reliefs (changed: the filled shapes are raised, with a bevelled edge). Each one is a texture like procedural.js's:
// h(u, v) in [0, 1] with period 1 in u and v, one tile per cell, aspect = the tile's height / width.
//   scale: the tile's width in units of the chosen texture size (a tile of polka dots holds two columns of dots, so
//          scale 2 keeps one dot per size; the others are scaled so that their thinnest strokes stay about 1 mm or
//          wider at the default size of 6 mm). The part that uses a pattern counts its repeats around from it.
//   bevel: the edge's width as a share of the tile's width (about 0.5 mm at the default size)
// The distance raster of a tile (vector.js) is made when the pattern is first used: ~0.2 MB, a few ms.
// Only printable patterns are here: shapes and strokes that stay printable at the egg's sizes. Pattern names are ours;
// "source" is the pattern's name in Hero Patterns.
import { parsePath, distanceRaster, sampleDistance, bevel } from "./vector.js";

export const PATTERN_CREDIT = "Hero Patterns by Steve Schoger (heropatterns.com), CC BY 4.0";
const frac = (x) => x - Math.floor(x);

const TILES = {
  polka: {
    name: { en: "Polka dots", de: "Tupfen" }, source: "Polka Dots", scale: 2, w: 20, h: 20,
    d: "M6 3A3 3 0 1 1 0 3A3 3 0 1 1 6 3ZM16 13A3 3 0 1 1 10 13A3 3 0 1 1 16 13Z",
  },
  starlets: {
    name: { en: "Little stars", de: "Sternchen" }, source: "4 Point Stars", scale: 2, w: 24, h: 24,
    d: "M8 4l4 2-4 2-2 4-2-4-4-2 4-2 2-4 2 4z",
  },
  blossoms: {
    name: { en: "Circle blossoms", de: "Kreisblüten" }, source: "Intersecting Circles", scale: 2, w: 30, h: 30,
    d: "M15 0C6.716 0 0 6.716 0 15c8.284 0 15-6.716 15-15zM0 15c0 8.284 6.716 15 15 15 0-8.284-6.716-15-15-15zm30 0c0-8.284-6.716-15-15-15 0 8.284 6.716 15 15 15zm0 0c0 8.284-6.716 15-15 15 0-8.284 6.716-15 15-15z",
  },
  houndstooth: {
    name: { en: "Houndstooth", de: "Hahnentritt" }, source: "Houndstooth", scale: 2, w: 24, h: 24,
    d: "M0 18h6l6-6v6h6l-6 6H0zM24 18v6h-6zM24 0l-6 6h-6l6-6zM12 0v6L0 18v-6l6-6H0V0z",
  },
  arches: {
    name: { en: "Arches", de: "Bögen" }, source: "Groovy", scale: 2, w: 24, h: 40,
    d: "M0 40c5.523 0 10-4.477 10-10V0C4.477 0 0 4.477 0 10v30zm22 0c-5.523 0-10-4.477-10-10V0c5.523 0 10 4.477 10 10v30z",
  },
  checkers: {
    name: { en: "Circle checks", de: "Kreiskaros" }, source: "Circles and Squares", scale: 2.5, w: 40, h: 40,
    d: "M0 0h20v20H0V0zm10 17c3.866 0 7-3.134 7-7s-3.134-7-7-7-7 3.134-7 7 3.134 7 7 7zm20 0c3.866 0 7-3.134 7-7s-3.134-7-7-7-7 3.134-7 7 3.134 7 7 7zM10 37c3.866 0 7-3.134 7-7s-3.134-7-7-7-7 3.134-7 7 3.134 7 7 7zm10-17h20v20H20V20zm10 17c3.866 0 7-3.134 7-7s-3.134-7-7-7-7 3.134-7 7 3.134 7 7 7z",
  },
  crosses: {
    name: { en: "Crosses", de: "Kreuze" }, source: "Cutout", scale: 2, w: 48, h: 48, rule: "nonzero",
    d: "M12 0h18v6h6v6h6v18h-6v6h-6v6H12v-6H6v-6H0V12h6V6h6V0zm12 6h-6v6h-6v6H6v6h6v6h6v6h6v-6h6v-6h6v-6h-6v-6h-6V6zm-6 12h6v6h-6v-6zm24 24h6v6h-6v-6z",
  },
  stepwaves: {
    name: { en: "Step waves", de: "Stufenwellen" }, source: "Melt", scale: 1.5, w: 24, h: 20,
    d: "M20 18c0-1.105.887-2 1.998-2 1.104 0 2-.895 2.002-1.994V14v6h-4v-2zM0 13.998C0 12.895.888 12 2 12c1.105 0 2 .888 2 2 0 1.105.888 2 2 2 1.105 0 2 .888 2 2v2H0v-6.002zm16 4.004C16 19.105 15.112 20 14 20c-1.105 0-2-.887-2-1.998v-4.004C12 12.895 11.112 12 10 12c-1.105 0-2-.888-2-2 0-1.105-.888-2-2-2-1.105 0-2-.887-2-1.998V1.998C4 .895 3.112 0 2 0 .895 0 0 .895 0 2V0h8v2c0 1.105.888 2 2 2 1.105 0 2 .888 2 2 0 1.105.888 2 2 2 1.105 0 2-.888 2-2 0-1.105.888-2 2-2 1.105 0 2-.888 2-2V0h4v6.002C24 7.105 23.112 8 22 8c-1.105 0-2 .888-2 2 0 1.105-.888 2-2 2-1.105 0-2 .887-2 1.998v4.004z",
  },
  moroccan: {
    name: { en: "Moroccan", de: "Marokko" }, source: "Moroccan", scale: 3, w: 80, h: 88,
    d: "M22 21.91V26h-2.001C10.06 26 2 34.059 2 44c0 9.943 8.058 18 17.999 18H22v4.09c8.012.722 14.785 5.738 18 12.73 3.212-6.991 9.983-12.008 18-12.73V62h2.001C69.94 62 78 53.941 78 44c0-9.943-8.058-18-17.999-18H58v-4.09c-8.012-.722-14.785-5.738-18-12.73-3.212 6.991-9.983 12.008-18 12.73zM54 58v4.696c-5.574 1.316-10.455 4.428-14 8.69-3.545-4.262-8.426-7.374-14-8.69V58h-5.993C12.271 58 6 51.734 6 44c0-7.732 6.275-14 14.007-14H26v-4.696c5.574-1.316 10.455-4.428 14-8.69 3.545 4.262 8.426 7.374 14 8.69V30h5.993C67.729 30 74 36.266 74 44c0 7.732-6.275 14-14.007 14H54zM42 88c0-9.941 8.061-18 17.999-18H62v-4.09c8.016-.722 14.787-5.738 18-12.73v7.434c-3.545 4.262-8.426 7.374-14 8.69V74h-5.993C52.275 74 46 80.268 46 88h-4zm-4 0c0-9.943-8.058-18-17.999-18H18v-4.09c-8.012-.722-14.785-5.738-18-12.73v7.434c3.545 4.262 8.426 7.374 14 8.69V74h5.993C27.729 74 34 80.266 34 88h4zm4-88c0 9.943 8.058 18 17.999 18H62v4.09c8.012.722 14.785 5.738 18 12.73v-7.434c-3.545-4.262-8.426-7.374-14-8.69V14h-5.993C52.271 14 46 7.734 46 0h-4zM0 34.82c3.213-6.992 9.984-12.008 18-12.73V18h2.001C29.94 18 38 9.941 38 0h-4c0 7.732-6.275 14-14.007 14H14v4.696c-5.574 1.316-10.455 4.428-14 8.69v7.433z",
  },
  tictactoe: {
    name: { en: "Tic-tac-toe", de: "Tic-Tac-Toe" }, source: "Tic Tac Toe", scale: 5, w: 64, h: 64,
    d: "M8 16c4.418 0 8-3.582 8-8s-3.582-8-8-8-8 3.582-8 8 3.582 8 8 8zm0-2c3.314 0 6-2.686 6-6s-2.686-6-6-6-6 2.686-6 6 2.686 6 6 6zm33.414-6l5.95-5.95L45.95.636 40 6.586 34.05.636 32.636 2.05 38.586 8l-5.95 5.95 1.414 1.414L40 9.414l5.95 5.95 1.414-1.414L41.414 8zM40 48c4.418 0 8-3.582 8-8s-3.582-8-8-8-8 3.582-8 8 3.582 8 8 8zm0-2c3.314 0 6-2.686 6-6s-2.686-6-6-6-6 2.686-6 6 2.686 6 6 6zM9.414 40l5.95-5.95-1.414-1.414L8 38.586l-5.95-5.95L.636 34.05 6.586 40l-5.95 5.95 1.414 1.414L8 41.414l5.95 5.95 1.414-1.414L9.414 40z",
  },
  clouds: {
    name: { en: "Clouds", de: "Wolken" }, source: "Cork Screw", scale: 3, w: 20, h: 16,
    d: "M0 .04C2.6.22 4.99 1.1 7 2.5A13.94 13.94 0 0 1 15 0h4c.34 0 .67.01 1 .04v2A12 12 0 0 0 7.17 12h5.12A7 7 0 0 1 20 7.07V14a5 5 0 0 0-3-4.58A5 5 0 0 0 14 14H0V7.07c.86.12 1.67.4 2.4.81.75-1.52 1.76-2.9 2.98-4.05C3.79 2.83 1.96 2.2 0 2.04v-2z",
  },
};

// the tile's distance raster (tile units, periodic), made once
function tileRaster(p) {
  if (!p.raster) {
    const res = p.w / 400;
    p.raster = distanceRaster(parsePath(p.d, res / 4), { res, band: 2 * p.bevelUnits + 2 * res, rule: p.rule ?? "evenodd", period: [p.w, p.h] });
  }
  return p.raster;
}

export const PATTERNS = Object.fromEntries(Object.entries(TILES).map(([id, p]) => {
  const tile = { ...p, bevelUnits: p.w / (12 * p.scale) };
  return [id, {
    name: p.name, source: p.source, credit: PATTERN_CREDIT, scale: p.scale, aspect: p.h / p.w, vector: true,
    // the SVG's y runs down the tile; v runs up the part: flip it so the tile stands as drawn
    h(u, v) { return bevel(sampleDistance(tileRaster(tile), frac(u) * tile.w, (1 - frac(v)) * tile.h), tile.bevelUnits); },
    tile,
  }];
}));
export const PATTERN_IDS = Object.keys(PATTERNS);
