// Text for stamps: lines laid out from a font's glyph outlines (fonts/<id>.json, made by fonts/build_fonts.mjs), with
// the font's pair kerning, each line centred, the block centred on 0,0 (between the first line's capital tops and the
// last line's baseline). Polylines in mm, y up, filled by the non-zero rule (glyphs of script fonts overlap: no seams,
// see vector.js distanceRaster). size: the height of the capitals in mm; lineGap: the space between lines, in capital
// heights. Returns {polys, width, height, lines, missing (characters the font lacks, left out)}
import { parsePath, transformPolys } from "./vector.js";

const cache = new WeakMap(); // font -> char -> polylines in font units
function glyphPolys(font, ch) {
  if (!cache.has(font)) cache.set(font, new Map());
  const m = cache.get(font);
  if (!m.has(ch)) m.set(ch, parsePath(font.glyphs[ch][1], font.unitsPerEm / 2000));
  return m.get(ch);
}

export function textShape(font, text, { size, lineGap = 0.5 } = {}) {
  const s = size / font.capHeight, missing = new Set(), polys = [];
  const lines = String(text).replace(/\r/g, "").split("\n").map((l) => l.trim());
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines.at(-1)) lines.pop();
  const step = size * (1 + lineGap), widths = [];
  lines.forEach((line, k) => {
    let x = 0, prev = null;
    const placed = [];
    for (const ch of line) {
      const g = font.glyphs[ch];
      if (!g) { missing.add(ch); continue; }
      if (prev) x += font.kern[prev + ch] ?? 0;
      placed.push([ch, x]);
      x += g[0];
      prev = ch;
    }
    const w = x * s;
    widths.push(w);
    for (const [ch, gx] of placed) {
      const gp = glyphPolys(font, ch);
      if (gp.length) polys.push(...transformPolys(gp, [s, 0, 0, s, gx * s - w / 2, -k * step]));
    }
  });
  const height = lines.length ? size + (lines.length - 1) * step : 0, dy = height / 2 - size;
  const out = dy ? transformPolys(polys, [1, 0, 0, 1, 0, dy]) : polys;
  return { polys: out, width: Math.max(0, ...widths), height, lines: lines.length, missing: [...missing] };
}
