// Overhang rule for textures on a ring-grid skin (skin.js): parts print upright (z up), and no surface may lean more
// than `limit` degrees from vertical (default 44: one degree of margin under the 45-degree rule).
//
// Heights move points along each row's displacement direction; where that direction is radial (the egg below its
// lid's shoulder), rho = r + h and the rule is exact and linear: between neighbouring rows, rho(above) - rho(below) <=
// tan(limit) * dz. The base surface may already lean more (the egg's 45-degree foot cone): there the texture may not
// add any lean (budget clamped at 0). Every triangle of the grid holds one edge within a row and one edge between rows,
// so the rule on each between-rows edge bounds the triangle (a lean across a row only tilts it sideways).
const deg = Math.PI / 180;

// per row pair i: the lean budget B[i] (mm the upper row may stand out further than the lower one)
export function budgets(g, limit = 44) {
  const { rows, M } = g, c = Math.tan(limit * deg), B = new Float64Array(M);
  for (let i = 0; i + 1 < M; i++) B[i] = Math.max(0, c * (rows.z[i + 1] - rows.z[i]) - (rows.r[i + 1] - rows.r[i]));
  return B;
}

// "raise underneath": sweep from the top down; a lower vertex rises to (upper vertex - budget), which fills a ramp under
// every raised feature. h is changed in place. edges: crossEdges(g, tri) of the whole skin (all parts together, so
// ramps run on across a seam)
export function raiseUnderneath(g, h, edges, B) {
  const { offset, pairs } = edges;
  for (let i = g.M - 2; i >= 0; i--) {
    const b = B[i];
    for (let p = offset[i]; p < offset[i + 1]; p++) {
      const lo = pairs[2 * p], up = pairs[2 * p + 1], need = h[up] - b;
      if (h[lo] < need) h[lo] = need;
    }
  }
  return h;
}

// largest amplitude per row so that a ramp under a feature of that height stays within rampMax mm of height: the
// smallest slope budget (B / dz) over the rows down to rampMax below, times rampMax. Infinity where the budget is
// unlimited. Multiply the texture by min(1, cap / amplitude) before raising.
export function rampCaps(g, B, rampMax) {
  const { rows, M } = g, k = new Float64Array(M), cap = new Float64Array(M);
  for (let i = 0; i + 1 < M; i++) {
    const dz = rows.z[i + 1] - rows.z[i];
    k[i] = dz > 1e-12 ? B[i] / dz : Infinity;
  }
  k[M - 1] = k[M - 2] ?? Infinity;
  for (let i = 0; i < M; i++) {
    let kmin = k[i];
    for (let j = i - 1; j >= 0 && rows.z[i] - rows.z[j] <= rampMax; j--) kmin = Math.min(kmin, k[j]);
    cap[i] = kmin * rampMax;
  }
  return cap;
}

// convex ridges that overhang as a corner, on any mesh as it prints. Layer by layer, a convex edge between two
// down-facing faces is a corner of the section; one layer up the corner moves by m = (edge's horizontal run per unit of
// height). It sticks out of the layer below by |m| when m lies in the cone of the two faces' outward horizontal normals
// (a corner leading outwards, as a twisted fin's leading edge on a foot cone), else only by the faces' own lean
// (a ridge across the layers, or along them, prints like its faces). Counts such leading ridges leaning more than
// `limit` degrees off vertical; ridges under 20 degrees of fold and edges shorter than minLen are left out, and so
// are edges that end at or below zBed, or at or below layer1 (if given: the first layer's height, printed on the bed).
// Returns {count, worst (deg)}
export function ridgeCheck(pos, tri, limit = 45, { zBed = 0, minLen = 0.05, layer1 = 0 } = {}) {
  const nt = tri.length / 3, N = new Float64Array(3 * nt);
  for (let f = 0; f < nt; f++) {
    const p = 3 * tri[3 * f], q = 3 * tri[3 * f + 1], r = 3 * tri[3 * f + 2];
    const ux = pos[q] - pos[p], uy = pos[q + 1] - pos[p + 1], uz = pos[q + 2] - pos[p + 2];
    const vx = pos[r] - pos[p], vy = pos[r + 1] - pos[p + 1], vz = pos[r + 2] - pos[p + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    N[3 * f] = nx / l; N[3 * f + 1] = ny / l; N[3 * f + 2] = nz / l;
  }
  const other = new Map(), fold = Math.cos(20 * deg), tl = Math.tan(limit * deg);
  let count = 0, worst = 0;
  for (let f = 0; f < nt; f++) for (let c = 0; c < 3; c++) {
    const u = tri[3 * f + c], v = tri[3 * f + ((c + 1) % 3)], w = tri[3 * f + ((c + 2) % 3)];
    const key = u < v ? u * nt * 3 + v : v * nt * 3 + u, seen = other.get(key);
    if (seen === undefined) { other.set(key, f); continue; }
    const g = seen;
    if (N[3 * f + 2] > -1e-3 || N[3 * g + 2] > -1e-3) continue; // both faces down-facing
    if (N[3 * f] * N[3 * g] + N[3 * f + 1] * N[3 * g + 1] + N[3 * f + 2] * N[3 * g + 2] > fold) continue;
    const dx = pos[3 * w] - pos[3 * u], dy = pos[3 * w + 1] - pos[3 * u + 1], dz = pos[3 * w + 2] - pos[3 * u + 2];
    if (N[3 * g] * dx + N[3 * g + 1] * dy + N[3 * g + 2] * dz > -1e-9) continue; // concave
    let ex = pos[3 * v] - pos[3 * u], ey = pos[3 * v + 1] - pos[3 * u + 1], ez = pos[3 * v + 2] - pos[3 * u + 2];
    const el = Math.hypot(ex, ey, ez);
    if (el < minLen || Math.max(pos[3 * u + 2], pos[3 * v + 2]) < Math.max(zBed, layer1) + 1e-6) continue;
    if (ez < 0) { ex = -ex; ey = -ey; ez = -ez; }
    if (ez < 1e-9 * el) continue; // along a layer
    const mx = ex / ez, my = ey / ez, run = Math.hypot(mx, my);
    if (run <= tl) continue;
    // m = a n1 + b n2 with a, b >= 0 (n1, n2: the faces' horizontal normals)?
    const ax = N[3 * f], ay = N[3 * f + 1], bx = N[3 * g], by = N[3 * g + 1], det = ax * by - ay * bx;
    if (Math.abs(det) < 1e-12) continue;
    const a = (mx * by - my * bx) / det, b = (ax * my - ay * mx) / det;
    if (a < 0 || b < 0) continue;
    count++;
    worst = Math.max(worst, Math.atan(run) / deg);
  }
  return { count, worst };
}

// check on any mesh as it prints: the triangles whose outward normal points down more than `limit` degrees below the
// horizontal, off the bed (z = zBed). Returns {count, worst (deg), area}
export function leanCheck(pos, tri, limit = 45, zBed = 0) {
  const smin = -Math.sin(limit * deg);
  let count = 0, worst = 0, area = 0;
  for (let f = 0; f < tri.length; f += 3) {
    const p = 3 * tri[f], q = 3 * tri[f + 1], r = 3 * tri[f + 2];
    if (Math.max(pos[p + 2], pos[q + 2], pos[r + 2]) < zBed + 1e-6) continue;
    const ux = pos[q] - pos[p], uy = pos[q + 1] - pos[p + 1], uz = pos[q + 2] - pos[p + 2];
    const vx = pos[r] - pos[p], vy = pos[r + 1] - pos[p + 1], vz = pos[r + 2] - pos[p + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
    if (len < 1e-14) continue;
    if (nz / len < smin) { count++; area += len / 2; worst = Math.max(worst, Math.asin(-nz / len) / deg); }
  }
  return { count, worst, area };
}
