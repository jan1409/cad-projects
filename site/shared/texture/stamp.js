// Stamps on a ring-grid skin (skin.js): a shape (text.js, motifs.js) raised on a surface of revolution with a bevelled
// edge; around it the texture gives way to a flat margin (cover). Shapes are layers of polylines in mm, y up, centred on
// 0,0 ([{polys, level}], level 0..1 of the stamp's height, the highest layer wins).
//   place "side": the shape's y runs up the meridian from the arc length s0, its x around the part on the circle through
//     s0 (x = r(s0) * angle): upright strokes follow the meridians, so they stand upright seen from the side; x grows
//     with the angle (left to right seen from outside)
//   place "tip": centred on the end of the meridian (a pole), x and y on the plane seen from above (azimuthal: the
//     distance from the pole is the arc length), for rosettes on the egg's tip
//   copies: the shape repeated around (turn: the first one's angle, rad)
import { distanceRaster, sampleDistance, polysBox, bevel as bevelOf } from "./vector.js";

const TAU = 2 * Math.PI;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const wrap = (a) => a - TAU * Math.round(a / TAU);

// the shape's rasters for a size in mm (cached by the caller): per layer the fine distance raster, plus a coarse one of
// the whole shape for the margin
export function stampRasters(layers, { bevel = 0.5, margin = 1, fade = 0.6 } = {}) {
  const all = layers.flatMap((l) => l.polys), box = polysBox(all);
  return {
    box, bevel, margin, fade,
    layers: layers.map((l) => ({ level: l.level, R: distanceRaster(l.polys, { res: Math.min(0.05, bevel / 8), band: bevel / 2 + 0.05 }) })),
    cover: distanceRaster(all, { res: 0.15, band: margin + fade + 0.3 }),
  };
}

// stamp: {rasters (stampRasters), height (mm), place, s0 (side), turn (rad), copies}; adds to hs (stamp height 0..1 times
// the height, max) and cover (0..1, max), both per grid vertex; ink (optional): the shape's profile 0..1 whatever its
// layers' levels (max), for its colour (paint.js). Returns the rows it touches [i0, i1]
export function applyStamp(g, stamp, hs, cover, ink = null) {
  const { rows, M, n, start } = g, { rasters: S, height, place, copies = 1, turn = 0 } = stamp;
  const [bx0, by0, bx1, by1] = S.box, grow = S.margin + S.fade + 0.2;
  const x0 = bx0 - grow, x1 = bx1 + grow, y0 = by0 - grow, y1 = by1 + grow;
  let i0 = M, i1 = -1;
  const put = (p, x, y) => {
    let h = 0, k = 0;
    for (const { level, R } of S.layers) {
      const b = bevelOf(sampleDistance(R, x, y), S.bevel), v = level * b;
      if (v > h) h = v;
      if (b > k) k = b;
    }
    if (h * height > hs[p]) hs[p] = h * height;
    if (ink && k > ink[p]) ink[p] = k;
    const d = sampleDistance(S.cover, x, y), c = d <= S.margin ? 1 : 1 - smooth((d - S.margin) / S.fade);
    if (c > cover[p]) cover[p] = c;
  };
  if (place === "tip") {
    const sEnd = rows.s[M - 1], reach = Math.max(Math.hypot(x0, y0), Math.hypot(x1, y0), Math.hypot(x0, y1), Math.hypot(x1, y1));
    for (let i = M - 1; i >= 0 && sEnd - rows.s[i] <= reach; i--) {
      const rho = sEnd - rows.s[i];
      i0 = Math.min(i0, i); i1 = Math.max(i1, i);
      for (let j = 0; j < n[i]; j++) {
        const th = (TAU * j) / n[i];
        for (let k = 0; k < copies; k++) {
          const a = th - turn - (TAU * k) / copies;
          put(start[i] + j, rho * Math.cos(a), rho * Math.sin(a));
        }
      }
    }
    return [i0, i1];
  }
  // side: the circle through s0
  let r0 = rows.r[0];
  for (let i = 0; i < M; i++) if (rows.s[i] >= stamp.s0) {
    const t = i ? (stamp.s0 - rows.s[i - 1]) / (rows.s[i] - rows.s[i - 1]) : 0;
    r0 = i ? rows.r[i - 1] + t * (rows.r[i] - rows.r[i - 1]) : rows.r[0];
    break;
  }
  if (!(r0 > 1e-6)) return [i0, i1];
  const half = Math.min(Math.PI, Math.max(Math.abs(x0), Math.abs(x1)) / r0);
  for (let i = 0; i < M; i++) {
    const y = rows.s[i] - stamp.s0;
    if (y < y0 || y > y1 || n[i] < 3) continue;
    i0 = Math.min(i0, i); i1 = Math.max(i1, i);
    for (let k = 0; k < copies; k++) {
      const c = turn + (TAU * k) / copies, j0 = Math.floor(((c - half) / TAU) * n[i]), j1 = Math.ceil(((c + half) / TAU) * n[i]);
      for (let jj = j0; jj <= j1; jj++) {
        const j = ((jj % n[i]) + n[i]) % n[i], x = r0 * wrap((TAU * j) / n[i] - c);
        if (x >= x0 && x <= x1) put(start[i] + j, x, y);
      }
    }
  }
  return [i0, i1];
}

// the arc-length extent a side stamp needs around s0: [below, above] (mm, positive), margin included
export function stampReach(rasters) {
  const grow = rasters.margin + rasters.fade + 0.2;
  return [-(rasters.box[1] - grow), rasters.box[3] + grow];
}
