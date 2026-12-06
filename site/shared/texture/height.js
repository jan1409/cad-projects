// Heights of a texture on a ring-grid skin (skin.js): the texture's cells laid around the part (u = turns * N, N a
// multiple of 3 for parts that close in three positions) and along its meridian, then the print rules.
//   map "uniform": every row of cells equally tall (cells narrow towards the ends); "conformal": cells stay square and
//   shrink towards the ends (v grows with N ds / (2 pi r)). v = 0 on the anchor row (the egg's seam), u = 0 at theta = 0.
//   slant: the cells lean by this angle (deg) on the anchor row; a shear along u, so seamless for any angle.
//   Fade: where a cell would be narrower than wmin (mm) the texture fades out (towards a pole).
//   Ramps: the texture is lowered where a ramp under a raised feature would grow longer than ramp (mm), then raised
//   underneath (overhang.js). ramp = Infinity: raise only.
import { TEXTURES } from "./procedural.js";
import { budgets, rampCaps, raiseUnderneath } from "./overhang.js";

const TAU = 2 * Math.PI;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// layer: {texture (id), N, slant, amp, invert, map, ramp, wmin}; anchor: row index; edges: crossEdges(g, tri) of the
// whole skin. Returns {h (mm, after the print rules), t (texture value 0..1 before them, for colours), B}
export function revolvedHeights(g, layer, anchor, edges, { limit = 44 } = {}) {
  const tex = TEXTURES[layer.texture];
  if (!tex) throw new Error(`unknown texture "${layer.texture}"`);
  const { rows, M, row, theta, nv } = g, N = layer.N, r0 = rows.r[anchor];
  const cell = (TAU * r0) / N, tall = cell * tex.aspect, shear = (tex.aspect * Math.tan(((layer.slant ?? 0) * Math.PI) / 180));
  // v per row
  const v = new Float64Array(M);
  if (layer.map === "conformal") {
    for (let i = anchor + 1; i < M; i++) v[i] = v[i - 1] + ((rows.s[i] - rows.s[i - 1]) * N) / (TAU * Math.max(1e-6, (rows.r[i] + rows.r[i - 1]) / 2)) / tex.aspect;
    for (let i = anchor - 1; i >= 0; i--) v[i] = v[i + 1] - ((rows.s[i + 1] - rows.s[i]) * N) / (TAU * Math.max(1e-6, (rows.r[i] + rows.r[i + 1]) / 2)) / tex.aspect;
  } else for (let i = 0; i < M; i++) v[i] = (rows.s[i] - rows.s[anchor]) / tall;
  // amplitude per row: fade where cells get too narrow, cap where ramps would get too long
  const B = budgets(g, limit), wmin = layer.wmin ?? 1.5, amp = layer.amp;
  const caps = Number.isFinite(layer.ramp) ? rampCaps(g, B, layer.ramp) : null;
  const a = new Float64Array(M);
  for (let i = 0; i < M; i++) {
    const width = (TAU * rows.r[i]) / N;
    let f = smooth((width - wmin) / wmin);
    if (caps && amp > 0) f = Math.min(f, caps[i] / amp);
    a[i] = amp * f;
  }
  const h = new Float64Array(nv), t = new Float32Array(nv);
  for (let p = 0; p < nv; p++) {
    const i = row[p], vv = v[i], u = (theta[p] * N) / TAU + shear * vv;
    const x = tex.h(u, vv), y = layer.invert ? 1 - x : x;
    t[p] = y;
    h[p] = a[i] * y;
  }
  raiseUnderneath(g, h, edges, B);
  return { h, t, B };
}
