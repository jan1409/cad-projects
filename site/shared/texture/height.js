// Heights of a surface on a ring-grid skin (skin.js): textures in zones, stamps on top, then the print rules, once.
// A texture's cells lie around the part (u = turns * N, N a multiple of 3 for parts that close in three positions) and
// along its meridian:
//   map "uniform": every row of cells equally tall (cells narrow towards the ends); "conformal": cells stay square and
//   shrink towards the ends (v grows with N ds / (2 pi r)). v = 0 on the anchor row (the egg's seam), u = 0 at theta = 0.
//   slant: the cells lean by this angle (deg) on the anchor row; a shear along u, so seamless for any angle.
//   Fade: where a cell would be narrower than wmin (mm; default 1.5 per size a vector pattern's tile spans) the texture
//   fades out (towards a pole).
//   Ramps: the texture is lowered where a ramp under a raised feature would grow longer than ramp (mm), then raised
//   underneath (overhang.js). ramp = Infinity: raise only.
// Zones: each texture covers the rows from arc length s0 to s1 (default: all), fading in and out over fade0 / fade1 mm
// (0: a hard edge, as where both halves of the egg carry the same texture). Stamps (stamp.js) are added after the
// textures: inside a stamp's margin the texture gives way to its ground (0, or its full height when inverted) and the
// stamp stands on that. Then the ramp caps and, once on the sum, "raise underneath".
import { TEXTURES } from "./procedural.js";
import { budgets, rampCaps, raiseUnderneath } from "./overhang.js";

const TAU = 2 * Math.PI;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// v of the texture per row (map, anchor) and its amplitude per row (fade where cells get too narrow, cap where ramps
// would get too long)
function zoneRows(g, z, anchor, B, textures) {
  const tex = textures[z.texture];
  if (!tex) throw new Error(`unknown texture "${z.texture}"`);
  const { rows, M } = g, N = z.N, r0 = rows.r[anchor], tall = ((TAU * r0) / N) * tex.aspect;
  const v = new Float64Array(M);
  if (z.map === "conformal") {
    for (let i = anchor + 1; i < M; i++) v[i] = v[i - 1] + ((rows.s[i] - rows.s[i - 1]) * N) / (TAU * Math.max(1e-6, (rows.r[i] + rows.r[i - 1]) / 2)) / tex.aspect;
    for (let i = anchor - 1; i >= 0; i--) v[i] = v[i + 1] - ((rows.s[i + 1] - rows.s[i]) * N) / (TAU * Math.max(1e-6, (rows.r[i] + rows.r[i + 1]) / 2)) / tex.aspect;
  } else for (let i = 0; i < M; i++) v[i] = (rows.s[i] - rows.s[anchor]) / tall;
  const wmin = z.wmin ?? 1.5 * (tex.scale ?? 1), amp = z.amp, caps = Number.isFinite(z.ramp) ? rampCaps(g, B, z.ramp) : null;
  const s0 = z.s0 ?? -Infinity, s1 = z.s1 ?? Infinity, f0 = z.fade0 ?? 0, f1 = z.fade1 ?? 0;
  const a = new Float64Array(M);
  for (let i = 0; i < M; i++) {
    const s = rows.s[i];
    if (s < s0 || s > s1) continue;
    let f = smooth(((TAU * rows.r[i]) / N - wmin) / wmin);
    if (f0 > 0) f *= smooth((s - s0) / f0);
    if (f1 > 0) f *= smooth((s1 - s) / f1);
    if (caps && amp > 0) f = Math.min(f, caps[i] / amp);
    a[i] = amp * f;
  }
  return { tex, v, a, shear: tex.aspect * Math.tan(((z.slant ?? 0) * Math.PI) / 180) };
}

// the rows that carry some texture of the zones (Uint8Array, 1 = textured): inside a zone's s0..s1 where its cells are
// wider than wmin (zoneRows' fade, before the ramp caps), for skin.js ringGrid's keep. rows: the grid's meridian rows
export function texturedRows(rows, zones, textures = TEXTURES) {
  const M = rows.r.length, out = new Uint8Array(M);
  for (const z of zones ?? []) {
    const tex = textures[z.texture];
    if (!tex) throw new Error(`unknown texture "${z.texture}"`);
    if (!(z.amp > 0)) continue;
    const wmin = z.wmin ?? 1.5 * (tex.scale ?? 1), s0 = z.s0 ?? -Infinity, s1 = z.s1 ?? Infinity;
    for (let i = 0; i < M; i++) if (rows.s[i] >= s0 && rows.s[i] <= s1 && (TAU * rows.r[i]) / z.N > wmin) out[i] = 1;
  }
  return out;
}

// surf: {zones: [{texture, N, slant, amp, invert, map, ramp, wmin, s0, s1, fade0, fade1}], mask (optional, per vertex
// 0..1: the textures' share, 0 in a keep-out), stamps: {hs, cover} (per vertex: stamp height in mm and margin 0..1, from
// stamp.js applyStamp; optional), ramp (cap for the stamps, mm)};
// anchor: row index; edges: crossEdges(g, tri) of the whole skin; textures: the texture table (default procedural.js,
// pass more for vector or image textures). Returns {h (mm, after the print rules), t (texture value 0..1 before them,
// for colours), B}
export function surfaceHeights(g, surf, anchor, edges, { limit = 44, textures = TEXTURES } = {}) {
  const { M, row, theta, nv } = g, B = budgets(g, limit);
  const h = new Float64Array(nv), t = new Float32Array(nv), ground = surf.stamps ? new Float64Array(nv) : null;
  for (const z of surf.zones ?? []) {
    const { tex, v, a, shear } = zoneRows(g, z, anchor, B, textures);
    for (let p = 0; p < nv; p++) {
      const i = row[p], ai = a[i];
      if (ai <= 0) continue;
      const vv = v[i], x = tex.h((theta[p] * z.N) / TAU + shear * vv, vv), y = z.invert ? 1 - x : x;
      h[p] += ai * y;
      t[p] = Math.max(t[p], y * (ai / Math.max(1e-9, z.amp)));
      if (ground && z.invert) ground[p] += ai;
    }
  }
  if (surf.mask) { // keep-outs: the texture fades to nothing where something sits on the surface (a bunny's feet, ears)
    const m = surf.mask;
    for (let p = 0; p < nv; p++) if (m[p] < 1) { h[p] *= m[p]; t[p] *= m[p]; if (ground) ground[p] *= m[p]; }
  }
  if (surf.stamps) {
    const { hs, cover } = surf.stamps, caps = Number.isFinite(surf.ramp) ? rampCaps(g, B, surf.ramp) : null;
    for (let p = 0; p < nv; p++) {
      const c = cover[p];
      if (!(c > 0) && !(hs[p] > 0)) continue;
      const cap = caps ? Math.min(1, caps[row[p]] / Math.max(1e-9, hs[p])) : 1;
      h[p] = (1 - c) * h[p] + c * ground[p] + hs[p] * cap;
      t[p] = (1 - c) * t[p];
    }
  }
  raiseUnderneath(g, h, edges, B);
  return { h, t, B };
}

// one texture over the whole skin (the T2 interface): layer {texture, N, slant, amp, invert, map, ramp, wmin}
export function revolvedHeights(g, layer, anchor, edges, opts = {}) {
  return surfaceHeights(g, { zones: [layer] }, anchor, edges, opts);
}
