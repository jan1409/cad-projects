// Facets for parts of revolution: a closed polyhedron of plane triangles in place of a texture skin; join.js
// assemblePiece joins it to the rest of the part's OpenCascade mesh like a skin. Vertex rings around the axis, about
// `w` apart along the meridian and along each ring, each ring turned half a step against its neighbour, so the faces come
// out near-equilateral. Every ring holds a multiple of 3 vertices (the net repeats every 120 degrees: the egg's lid fits
// in all three lock positions), fewer towards the ends. Each face (a cell) may sink to a point in its middle, or rise to
// one: the triangle relief.
//
// rows: the meridian, finely sampled (about 0.05 mm), end to end with z rising: {r, z, s, nr, nz, dr, dz} as for skin.js
//   (dr, dz: the direction a point moves outwards). rows[0] and rows[M - 1] are the ends: a pole (r = 0, one vertex) or a
//   flat end ring that the caller closes. seam: the row of the first ring (vertex 0 at angle 0); both halves of a part
//   that splits there share it.
// Print rules (the part prints upright, z up), limit 44 degrees by default:
//   - No face leans more than `limit` off vertical. Towards an end where the surface itself overhangs (the egg's
//     45-degree foot cone), a turned ring tilts the faces that stand on its lower ring's edges past the surface's own
//     lean. From the first ring where that exceeds `limit`, the rings to that end line up with their neighbour (same
//     count, same angles): plane trapezoids, split in two, whose faces lean less than their edges (chords of the surface).
//   - A cell's point sinks (or rises) at most `depth` mm: as deep as its three faces stay within `limit` and its three
//     spokes (the convex edges from the point to the corners) pass the corner-ridge rule (`ridge`, see ridgeOk), and a
//     sunk point stays `margin` outside the smooth surface (a scan, then bisection; below 0.01 mm the cell stays flat).
//   - Nothing lies inside the smooth surface: every vertex moves out by H along its row's direction. H is `clear`, plus
//     `depth` when the cells sink. `clear` is solved on the displaced net (secant steps on the smallest distance of the
//     faces' sample points from the surface, about 1 mm apart, until it is `margin`): near the poles the corners' pushes
//     partly cancel, so the chord sag alone is not enough.
const TAU = 2 * Math.PI, deg = Math.PI / 180;

const rowOf = (rows, i) => [rows.r[i], rows.z[i], rows.nr[i], rows.nz[i], rows.dr[i], rows.dz[i]];
// the meridian at arc length s, linear between rows: [r, z, nr, nz, dr, dz] (unit normal, unit direction)
export function rowAt(rows, s) {
  const S = rows.s, M = S.length;
  if (s <= S[0]) return rowOf(rows, 0);
  if (s >= S[M - 1]) return rowOf(rows, M - 1);
  let lo = 0, hi = M - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= s) lo = mid; else hi = mid; }
  const t = (s - S[lo]) / (S[hi] - S[lo]);
  if (t === 0) return rowOf(rows, lo);
  const at = (a) => a[lo] + (a[hi] - a[lo]) * t;
  const nr = at(rows.nr), nz = at(rows.nz), nl = Math.hypot(nr, nz), dr = at(rows.dr), dz = at(rows.dz), dl = Math.hypot(dr, dz);
  return [at(rows.r), at(rows.z), nr / nl, nz / nl, dr / dl, dz / dl];
}

// signed distance (mm, positive outside) of a point from the surface of revolution, searched from arc length s.
// Returns [distance, s, row]
export function surfaceDistance(rows, x, y, z, s) {
  const rho = Math.hypot(x, y), S = rows.s, s0 = S[0], s1 = S[S.length - 1];
  let c = rowAt(rows, s);
  for (let it = 0; it < 40; it++) { // along the tangent (-nz, nr) to the foot of the normal
    const ds = (rho - c[0]) * -c[3] + (z - c[1]) * c[2], next = Math.min(s1, Math.max(s0, s + ds));
    if (next === s) break;
    s = next;
    c = rowAt(rows, s);
    if (Math.abs(ds) < 1e-7) break;
  }
  return [(rho - c[0]) * c[2] + (z - c[1]) * c[3], s, c];
}

// triangles of the strip between ring A (below) and ring B (above), outward (counter-clockwise seen from outside); a
// ring is {n, phi, first} (n vertices at phi + 2 pi j / n, ids first..first + n - 1; n = 1: a pole). The rings are merged
// by angle, ties to A; angles are compared per third of the turn (j mod n/3), so all three thirds come out alike
function strip(A, B, put) {
  if (B.n === 1) { for (let j = 0; j < A.n; j++) put(A.first + j, A.first + ((j + 1) % A.n), B.first); return; }
  if (A.n === 1) { for (let j = 0; j < B.n; j++) put(A.first, B.first + ((j + 1) % B.n), B.first + j); return; }
  const tA = A.n / 3, tB = B.n / 3;
  const before = (i, o) => { // A's vertex i comes before (or with) B's vertex o
    const si = Math.floor(i / tA), so = Math.floor(o / tB);
    if (si !== so) return si < so;
    return A.phi + (TAU * (i % tA)) / A.n <= B.phi + (TAU * (o % tB)) / B.n;
  };
  let i = 0, o = 0, a = A.n - 1, b = B.n - 1;
  while (i < A.n || o < B.n) {
    if (o >= B.n || (i < A.n && before(i, o))) { put(A.first + a, A.first + i, B.first + b); a = i++; }
    else { put(A.first + a, B.first + o, B.first + b); b = o++; }
  }
}

// does face (p, q, r) of positions P lean at most `limit` (sin) off vertical? (outward normal not pointing further down)
const leanOk = (P, p, q, r, smax) => {
  const ux = P[q] - P[p], uy = P[q + 1] - P[p + 1], uz = P[q + 2] - P[p + 2];
  const vx = P[r] - P[p], vy = P[r + 1] - P[p + 1], vz = P[r + 2] - P[p + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  return -nz <= smax * Math.hypot(nx, ny, nz);
};
const unitNormal = (P, p, q, r) => {
  const ux = P[q] - P[p], uy = P[q + 1] - P[p + 1], uz = P[q + 2] - P[p + 2];
  const vx = P[r] - P[p], vy = P[r + 1] - P[p + 1], vz = P[r + 2] - P[p + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
};
// the edge p-q between faces (p, q, r) and (q, p, s) (offsets into P): not a corner that leads outwards across the
// layers by more than tan(limit) (overhang.js ridgeCheck, the same test)
const FOLD = Math.cos(20 * deg);
function ridgeOk(P, p, q, r, s, tl) {
  const a = unitNormal(P, p, q, r), b = unitNormal(P, q, p, s);
  if (a[2] > -1e-3 || b[2] > -1e-3) return true; // a face looks up: no overhanging corner
  if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > FOLD) return true;
  if (b[0] * (P[r] - P[p]) + b[1] * (P[r + 1] - P[p + 1]) + b[2] * (P[r + 2] - P[p + 2]) > -1e-9) return true; // concave
  let ex = P[q] - P[p], ey = P[q + 1] - P[p + 1], ez = P[q + 2] - P[p + 2];
  if (ez < 0) { ex = -ex; ey = -ey; ez = -ez; }
  if (ez < 1e-9 * Math.hypot(ex, ey)) return true; // along a layer
  const mx = ex / ez, my = ey / ez;
  if (Math.hypot(mx, my) <= tl) return true;
  const det = a[0] * b[1] - a[1] * b[0];
  if (Math.abs(det) < 1e-12) return true;
  return (mx * b[1] - my * b[0]) / det < 0 || (a[0] * my - a[1] * mx) / det < 0;
}

// sample points of a face for the chord sag: a barycentric grid about `spacing` mm fine (corners left out: they lie on
// the surface)
const SPACING = 1;
function samples(P, p, q, r) {
  const e = Math.max(Math.hypot(P[q] - P[p], P[q + 1] - P[p + 1], P[q + 2] - P[p + 2]), Math.hypot(P[r] - P[q], P[r + 1] - P[q + 1], P[r + 2] - P[q + 2]),
    Math.hypot(P[p] - P[r], P[p + 1] - P[r + 1], P[p + 2] - P[r + 2]));
  const m = Math.max(3, Math.ceil(e / SPACING)), out = [];
  for (let a = 0; a <= m; a++) for (let b = 0; a + b <= m; b++) if (a !== m && b !== m && a + b !== 0) out.push([a / m, b / m, (m - a - b) / m]);
  return out;
}

// the facet polyhedron. n0: vertices on the seam ring (a multiple of 3); depth (mm, 0: plain facets); invert: the cells
// rise to a point instead of sinking. Returns {pos, tri, strip (per triangle: the ring below it), rings: [{s, n, phi,
// aligned, first}], seam (ring index), H, clear, cells: {count, kis, dmin, dmax}}. Rings run from rows[0] to rows[M - 1]
export function facetNet(rows, seam, n0, { depth = 1, invert = false, limit = 44, ridge = limit, margin = 0.02 } = {}) {
  if (n0 % 3 || n0 < 6) throw new Error(`the seam ring needs a multiple of 3 vertices (got ${n0})`);
  const M = rows.r.length, s0 = rows.s[0], s1 = rows.s[M - 1], sSeam = rows.s[seam];
  const w = (TAU * rows.r[seam]) / n0, step = (Math.sqrt(3) / 2) * w, smax = Math.sin(limit * deg), tl = Math.tan(ridge * deg);
  // rings evenly from the seam to each end
  const below = Math.max(1, Math.round((sSeam - s0) / step)), above = Math.max(1, Math.round((s1 - sSeam) / step));
  const K = below + above, rings = [];
  for (let k = 0; k <= K; k++) {
    const s = k === 0 ? s0 : k === below ? sSeam : k === K ? s1
      : k < below ? sSeam - ((below - k) * (sSeam - s0)) / below : sSeam + ((k - below) * (s1 - sSeam)) / above;
    const row = k === below ? rowOf(rows, seam) : rowAt(rows, s);
    const nom = row[0] === 0 ? 1 : 3 * Math.max(1, Math.round((TAU * row[0]) / (3 * w)));
    rings.push({ s, row, nom, n: nom, phi: 0, aligned: false, first: 0 });
  }
  if (rings[below].n !== n0) throw new Error("seam ring count");
  const ringPos = (R, H, out, o) => {
    const [r, z, , , dr, dz] = R.row, rr = r + H * dr, zz = z + H * dz;
    for (let j = 0; j < R.n; j++) {
      const a = R.phi + (TAU * j) / R.n;
      out[o + 3 * j] = rr * Math.cos(a); out[o + 3 * j + 1] = rr * Math.sin(a); out[o + 3 * j + 2] = zz;
    }
  };
  // the strip between rings lo and lo + 1 on its own: do all its faces keep the lean limit at H?
  const stripOk = (lo, H) => {
    const A = rings[lo], B = rings[lo + 1], P = new Float64Array(3 * (A.n + B.n));
    ringPos(A, H, P, 0);
    ringPos(B, H, P, 3 * A.n);
    let ok = true;
    strip({ n: A.n, phi: A.phi, first: 0 }, { n: B.n, phi: B.phi, first: A.n }, (p, q, r) => { ok &&= leanOk(P, 3 * p, 3 * q, 3 * r, smax); });
    return ok;
  };
  // ring k next to ring f (one step closer to the seam): turned half a step, or lined up with it (see the top)
  const place = (k, f, H) => {
    const R = rings[k], F = rings[f];
    R.n = R.nom; R.aligned = false;
    if (R.n === 1) { R.phi = 0; return; }
    if (!F.aligned) {
      R.phi = (F.phi + Math.PI / F.n) % (TAU / R.n);
      if (stripOk(Math.min(k, f), H)) return;
    }
    R.n = F.n; R.phi = F.phi; R.aligned = true;
  };
  const align = (H) => {
    for (let k = below - 1; k >= 0; k--) place(k, k + 1, H);
    for (let k = below + 1; k <= K; k++) place(k, k - 1, H);
  };
  const layout = () => { let n = 0; for (const R of rings) { R.first = n; n += R.n; } return n; };
  const eachFace = (fn) => { for (let k = 0; k < K; k++) strip(rings[k], rings[k + 1], (p, q, r) => fn(p, q, r, k)); };
  const vertexData = (H) => {
    const nv = layout(), P = new Float64Array(3 * nv), S = new Float64Array(nv), D = new Float64Array(2 * nv);
    for (const R of rings) {
      ringPos(R, H, P, 3 * R.first);
      for (let j = 0; j < R.n; j++) { S[R.first + j] = R.s; D[2 * (R.first + j)] = R.row[4]; D[2 * (R.first + j) + 1] = R.row[5]; }
    }
    return { nv, P, S, D };
  };
  // the plain net with its vertices moved out by c: how close does a face come to the smooth surface (mm, negative
  // inside)? Measured on the moved net: near a pole the rings have few corners, and halfway between two of them their
  // outward moves partly cancel
  const minDistance = (c) => {
    const { P, S } = vertexData(c);
    let m = Infinity;
    eachFace((p, q, r) => {
      for (const [a, b, e] of samples(P, 3 * p, 3 * q, 3 * r)) {
        const x = a * P[3 * p] + b * P[3 * q] + e * P[3 * r], y = a * P[3 * p + 1] + b * P[3 * q + 1] + e * P[3 * r + 1];
        const z = a * P[3 * p + 2] + b * P[3 * q + 2] + e * P[3 * r + 2];
        m = Math.min(m, surfaceDistance(rows, x, y, z, a * S[p] + b * S[q] + e * S[r])[0]);
      }
    });
    return m;
  };
  // the least move that keeps every face `margin` outside (secant steps on minDistance, which grows with c)
  const clearance = () => {
    let c0 = 0, f0 = minDistance(0);
    if (f0 >= margin) return 0;
    let c1 = (margin - f0) / 0.9, f1 = minDistance(c1);
    for (let it = 0; f1 < margin; it++) {
      if (it === 12) throw new Error("facets: no offset keeps the faces outside the surface");
      const rate = Math.max(0.2, (f1 - f0) / (c1 - c0));
      c0 = c1; f0 = f1;
      c1 = c0 + (margin - f0) / rate + 1e-6;
      f1 = minDistance(c1);
    }
    return c1;
  };
  // H only grows, so this ends: align at H, then H covers the sag of the faces that alignment gave
  let H = invert ? 0 : depth, clear = 0;
  for (let it = 0; ; it++) {
    align(H);
    clear = clearance();
    const need = clear + (invert ? 0 : depth);
    if (need <= H + 1e-9) break;
    if (it === 6) throw new Error("facets: the offset does not settle");
    H = need;
  }
  // the cells: each face of a turned strip sinks (rises) to a point in its middle
  const { nv, P, S, D } = vertexData(H), pos = Array.from(P), tri = [], stripOf = [];
  const aligned = (k) => (k < below ? rings[k].aligned : rings[k + 1].aligned);
  const sign = invert ? 1 : -1;
  let count = 0, kis = 0, dmin = Infinity, dmax = 0;
  const C = new Float64Array(3);
  eachFace((p, q, r, k) => {
    count++;
    if (depth <= 0 || aligned(k)) { tri.push(p, q, r); stripOf.push(k); return; }
    const gx = (P[3 * p] + P[3 * q] + P[3 * r]) / 3, gy = (P[3 * p + 1] + P[3 * q + 1] + P[3 * r + 1]) / 3;
    const gz = (P[3 * p + 2] + P[3 * q + 2] + P[3 * r + 2]) / 3, sc = (S[p] + S[q] + S[r]) / 3;
    let ur = D[2 * p] + D[2 * q] + D[2 * r], uz = D[2 * p + 1] + D[2 * q + 1] + D[2 * r + 1];
    const ul = Math.hypot(ur, uz), th = Math.atan2(gy, gx);
    ur /= ul; uz /= ul;
    const ux = ur * Math.cos(th), uy = ur * Math.sin(th);
    const Q = new Float64Array(12); // p, q, r, centre
    for (let c = 0; c < 3; c++) Q[c] = P[3 * p + c], Q[3 + c] = P[3 * q + c], Q[6 + c] = P[3 * r + c];
    const ok = (d) => {
      Q[9] = gx + sign * d * ux; Q[10] = gy + sign * d * uy; Q[11] = gz + sign * d * uz;
      if (!leanOk(Q, 0, 3, 9, smax) || !leanOk(Q, 3, 6, 9, smax) || !leanOk(Q, 6, 0, 9, smax)) return false;
      if (!ridgeOk(Q, 0, 9, 6, 3, tl) || !ridgeOk(Q, 3, 9, 0, 6, tl) || !ridgeOk(Q, 6, 9, 3, 0, tl)) return false; // the spokes
      return invert || surfaceDistance(rows, Q[9], Q[10], Q[11], sc)[0] >= margin;
    };
    const STEPS = 32;
    let good = 0;
    while (good < STEPS && ok((depth * (good + 1)) / STEPS)) good++;
    let d = (depth * good) / STEPS;
    if (good < STEPS) { // refine between the last good step and the first bad one
      let lo = d, hi = (depth * (good + 1)) / STEPS;
      for (let it = 0; it < 10; it++) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; }
      d = lo;
    }
    dmin = Math.min(dmin, d);
    dmax = Math.max(dmax, d);
    if (d < 0.01) { tri.push(p, q, r); stripOf.push(k); return; }
    ok(d);
    C.set(Q.subarray(9, 12));
    const c = pos.length / 3;
    pos.push(C[0], C[1], C[2]);
    tri.push(p, q, c, q, r, c, r, p, c);
    stripOf.push(k, k, k);
    kis++;
  });
  return {
    pos: Float64Array.from(pos), tri: Uint32Array.from(tri), strip: Uint32Array.from(stripOf), nv,
    rings: rings.map(({ s, n, phi, aligned: al, first, row }) => ({ s, n, phi, aligned: al, first, r: row[0], z: row[1] })),
    seam: below, H, clear, w, cells: { count, kis, dmin: kis ? dmin : 0, dmax },
  };
}

// the part of a facet net between rings k0 and k1 (k0 < k1), on its own: {pos, tri, first, last} (first, last: the ids
// of rings k0 and k1 in it, to join or close them)
export function facetPiece(net, k0, k1) {
  const { pos, tri, strip: st, rings } = net, map = new Int32Array(pos.length / 3).fill(-1), faces = [];
  for (let f = 0; f < st.length; f++) if (st[f] >= k0 && st[f] < k1) faces.push(f);
  let nv = 0;
  const t = new Uint32Array(3 * faces.length);
  faces.forEach((f, i) => {
    for (let c = 0; c < 3; c++) {
      const v = tri[3 * f + c];
      if (map[v] < 0) map[v] = nv++;
      t[3 * i + c] = map[v];
    }
  });
  const p = new Float64Array(3 * nv);
  for (let v = 0; v < map.length; v++) if (map[v] >= 0) { p[3 * map[v]] = pos[3 * v]; p[3 * map[v] + 1] = pos[3 * v + 1]; p[3 * map[v] + 2] = pos[3 * v + 2]; }
  const ids = (k) => Uint32Array.from({ length: rings[k].n }, (_, j) => map[rings[k].first + j]);
  return { pos: p, tri: t, first: ids(k0), last: ids(k1) };
}
