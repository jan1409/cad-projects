// Glyph outlines for text stamps, from the OFL fonts in fonts.js: writes <id>.json next to this script with the outlines
// of the characters stamps may use (font units, y up), their advances and the pair kerning (GPOS pair adjustment,
// formats 1 and 2, read from opentype.js's parsed tables: its own getKerningValue misses most pairs). The page and the
// checks then need no font parser and no font file.
//   node site/shared/texture/fonts/build_fonts.mjs <dir>
// <dir>: the unpacked npm packages (npm pack @fontsource/fredoka @fontsource/pacifico @fontsource/zilla-slab, each
// tarball unpacked into a folder named like it without ".tgz"). opentype.js comes with replicad.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { FONTS, CHARSET } from "./fonts.js";

const opentype = createRequire(import.meta.url)("opentype.js");
const here = path.dirname(fileURLToPath(import.meta.url)), dir = process.argv[2];
if (!dir) throw new Error("usage: node build_fonts.mjs <dir with the unpacked @fontsource packages>");
const num = (v) => String(Math.round(v * 10) / 10);

// coverage index of a glyph (-1: not covered)
function coverage(cov, gid) {
  if (cov.format === 1) return cov.glyphs.indexOf(gid);
  for (const r of cov.ranges) if (gid >= r.start && gid <= r.end) return r.index + gid - r.start;
  return -1;
}
function classOf(def, gid) {
  if (!def) return 0;
  if (def.format === 1) { const k = gid - def.startGlyph; return k >= 0 && k < def.classes.length ? def.classes[k] : 0; }
  for (const r of def.ranges) if (gid >= r.start && gid <= r.end) return r.classId;
  return 0;
}
// x advance adjustment of the pair (a, b) by one lookup: its first subtable that applies
function pairAdjust(lookup, a, b) {
  for (const s of lookup.subtables) {
    const ci = s.coverage ? coverage(s.coverage, a) : -1;
    if (ci < 0) continue;
    if (s.posFormat === 1) {
      const rec = (s.pairSets[ci] ?? []).find((p) => p.secondGlyph === b);
      if (rec) return rec.value1?.xAdvance ?? 0;
    } else if (s.posFormat === 2) return s.classRecords[classOf(s.classDef1, a)]?.[classOf(s.classDef2, b)]?.value1?.xAdvance ?? 0;
  }
  return 0;
}

for (const [id, f] of Object.entries(FONTS)) {
  const file = path.join(dir, f.source.package, "package", "files", f.source.file);
  const font = opentype.parse(fs.readFileSync(file).buffer.slice(0));
  const glyphs = {}, ids = {};
  for (const ch of CHARSET) {
    const g = font.charToGlyph(ch);
    if (!g || g.index === 0) continue; // .notdef: the font lacks it
    let d = "";
    for (const c of g.path.commands) {
      if (c.type === "M" || c.type === "L") d += c.type + num(c.x) + " " + num(c.y);
      else if (c.type === "Q") d += "Q" + [c.x1, c.y1, c.x, c.y].map(num).join(" ");
      else if (c.type === "C") d += "C" + [c.x1, c.y1, c.x2, c.y2, c.x, c.y].map(num).join(" ");
      else if (c.type === "Z") d += "Z";
    }
    glyphs[ch] = [g.advanceWidth, d];
    ids[ch] = g.index;
  }
  const gpos = font.tables.gpos, kernLookups = [];
  for (const feat of gpos?.features ?? []) if (feat.tag === "kern") {
    for (const li of feat.feature.lookupListIndexes) {
      const l = gpos.lookups[li];
      if (l.lookupType === 2 && !kernLookups.includes(l)) kernLookups.push(l);
    }
  }
  const kern = {}, chars = Object.keys(glyphs);
  for (const a of chars) for (const b of chars) {
    let k = 0;
    for (const l of kernLookups) k += pairAdjust(l, ids[a], ids[b]);
    if (k) kern[a + b] = k;
  }
  const H = font.charToGlyph("H").getBoundingBox();
  const out = {
    family: font.names.fullName.en, license: "OFL-1.1", copyright: font.names.copyright?.en ?? "",
    unitsPerEm: font.unitsPerEm, capHeight: font.tables.os2?.sCapHeight || H.y2, ascender: font.ascender, descender: font.descender,
    glyphs, kern,
  };
  const target = path.join(here, `${id}.json`);
  fs.writeFileSync(target, JSON.stringify(out));
  console.log(`${id}: ${out.family}, ${chars.length} glyphs, ${Object.keys(kern).length} kerning pairs, ${(fs.statSync(target).size / 1024).toFixed(0)} KB`);
}
