// Ring-grid skin of a surface of revolution about Z: the textured outer surface of a generator's part, built directly
// in (theta, s) instead of refining an OpenCascade mesh, so it is watertight by construction (no welding) and two parts
// that share a row (the egg's seam) share it bit for bit.
//
// rows: the meridian sampled by the generator, foot to top, z rising: {r, z, s, nr, nz, dr, dz} (Float64Arrays): radius,
//   height, arc length, outward normal, displacement direction (unit, in the r-z plane). r = 0 marks a pole (one vertex),
//   allowed as the first or last row only.
// Columns: nEq = 3 * m * 2^q at the widest row (spacing about L), halved where the spacing would drop under 0.7 L,
//   at most one halving between neighbouring rows (2:1 transition strips); every row count is a multiple of 3, column 0
//   at theta = 0, so a grid is symmetric under turns by 120 degrees (the egg's three lock positions).
//   keep (Uint8Array per row, optional; height.js texturedRows): rows that keep all nEq columns. A texture has N cells
//   around at every row, so its cells narrow with the radius: halved columns sample each cell with half the points, and
//   the ribs came out offset along the ring where the count changed (13 -> 6.5 points per rib, 2026-12-08). Under a
//   texture the grid halves only where it has faded out.
// Triangles face outwards (counter-clockwise seen from outside).
const TAU = 2 * Math.PI;

export function ringGrid(rows, L, { halvings = 6, minSpacing = 0.7, keep = null } = {}) {
  const M = rows.r.length;
  let rmax = 0;
  for (let i = 0; i < M; i++) rmax = Math.max(rmax, rows.r[i]);
  const unit = 3 * 2 ** halvings, nEq = unit * Math.max(1, Math.round((TAU * rmax) / L / unit));
  const k = new Int32Array(M);
  for (let i = 0; i < M; i++) {
    let kk = 0;
    while (!(keep && keep[i]) && kk < halvings && (TAU * rows.r[i]) / (nEq >> kk) < minSpacing * L) kk++;
    k[i] = kk;
  }
  for (let pass = 0; pass < 2; pass++) { // at most one halving per row step (finer where needed)
    for (let i = 1; i < M; i++) k[i] = Math.min(k[i], k[i - 1] + 1);
    for (let i = M - 2; i >= 0; i--) k[i] = Math.min(k[i], k[i + 1] + 1);
  }
  const n = new Int32Array(M), start = new Int32Array(M + 1);
  for (let i = 0; i < M; i++) {
    if (rows.r[i] === 0 && i > 0 && i < M - 1) throw new Error("a pole row must be the first or the last row");
    n[i] = rows.r[i] === 0 ? 1 : nEq >> k[i];
    start[i + 1] = start[i] + n[i];
  }
  const nv = start[M], row = new Int32Array(nv), theta = new Float64Array(nv);
  for (let i = 0; i < M; i++) for (let j = 0; j < n[i]; j++) { row[start[i] + j] = i; theta[start[i] + j] = (TAU * j) / n[i]; }
  return { rows, L, M, nEq, n, start, nv, row, theta };
}

// a short key of ringGrid's keep rows (where they change), for a caller's grid cache
export function keepKey(keep) {
  if (!keep) return "";
  let s = `|${keep[0]}`;
  for (let i = 1; i < keep.length; i++) if (keep[i] !== keep[i - 1]) s += `,${i}`;
  return s;
}

// triangles between rows i0 and i1 (i0 < i1, inclusive), indices into the grid's vertices
export function gridTriangles(g, i0 = 0, i1 = g.M - 1) {
  const { n, start } = g;
  let count = 0;
  for (let i = i0; i < i1; i++) {
    const a = n[i], b = n[i + 1];
    count += a === 1 || b === 1 ? Math.max(a, b) : a === b ? 2 * a : 3 * Math.min(a, b);
  }
  const tri = new Uint32Array(3 * count);
  let t = 0;
  const put = (p, q, r) => { tri[t++] = p; tri[t++] = q; tri[t++] = r; };
  for (let i = i0; i < i1; i++) {
    const na = n[i], nb = n[i + 1], sa = start[i], sb = start[i + 1];
    if (nb === 1) for (let j = 0; j < na; j++) put(sa + j, sa + ((j + 1) % na), sb); // fan up to a pole
    else if (na === 1) for (let j = 0; j < nb; j++) put(sa, sb + ((j + 1) % nb), sb + j); // fan from a pole
    else if (na === nb) {
      for (let j = 0; j < na; j++) {
        const a = sa + j, b = sa + ((j + 1) % na), c = sb + j, d = sb + ((j + 1) % na);
        put(a, b, d);
        put(a, d, c);
      }
    } else if (na === 2 * nb) { // fine row below
      for (let j = 0; j < nb; j++) {
        const f0 = sa + 2 * j, f1 = sa + 2 * j + 1, f2 = sa + ((2 * j + 2) % na), c0 = sb + j, c1 = sb + ((j + 1) % nb);
        put(f0, f1, c0);
        put(f1, f2, c1);
        put(f1, c1, c0);
      }
    } else if (nb === 2 * na) { // fine row above
      for (let j = 0; j < na; j++) {
        const c0 = sa + j, c1 = sa + ((j + 1) % na), f0 = sb + 2 * j, f1 = sb + 2 * j + 1, f2 = sb + ((2 * j + 2) % nb);
        put(c0, f1, f0);
        put(c0, c1, f1);
        put(c1, f2, f1);
      }
    } else throw new Error(`rows ${i} and ${i + 1}: ${na} and ${nb} columns do not fit`);
  }
  return tri;
}

// the edges between neighbouring rows, from a triangle list: per row pair i (rows i and i + 1) the pairs (lower vertex,
// upper vertex), for the overhang sweep. Returns {offset: Int32Array(M), pairs: Int32Array}
export function crossEdges(g, tri) {
  const { row, M } = g, cnt = new Int32Array(M + 1);
  const each = (fn) => {
    for (let f = 0; f < tri.length; f += 3) for (let c = 0; c < 3; c++) {
      const u = tri[f + c], v = tri[f + ((c + 1) % 3)];
      if (row[u] === row[v]) continue;
      if (row[u] < row[v]) fn(u, v); // count each edge once: from the triangle that walks it upwards
    }
  };
  each((u) => cnt[row[u] + 1]++);
  for (let i = 0; i < M; i++) cnt[i + 1] += cnt[i];
  const pairs = new Int32Array(2 * cnt[M]), fill = cnt.slice();
  each((u, v) => { const p = fill[row[u]]++; pairs[2 * p] = u; pairs[2 * p + 1] = v; });
  return { offset: cnt, pairs };
}

// vertex positions for heights h (mm, per vertex, along each row's displacement direction); h = null: the base
export function gridPositions(g, h = null, out = new Float64Array(3 * g.nv)) {
  const { rows, n, start, M } = g;
  for (let i = 0; i < M; i++) {
    const r0 = rows.r[i], z0 = rows.z[i], dr = rows.dr[i], dz = rows.dz[i], ni = n[i];
    for (let j = 0; j < ni; j++) {
      const v = start[i] + j, a = (TAU * j) / ni, hv = h ? h[v] : 0, rr = r0 + hv * dr;
      out[3 * v] = rr * Math.cos(a);
      out[3 * v + 1] = rr * Math.sin(a);
      out[3 * v + 2] = z0 + hv * dz;
    }
  }
  return out;
}
