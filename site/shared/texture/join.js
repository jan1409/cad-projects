// Joining a texture skin (skin.js) to the rest of a part's OpenCascade mesh: the OCC mesh (replicad's solid.mesh(),
// float32 vertices per face plus faceGroups) loses its decor faces and the flat faces that border them; what is left is
// welded exactly (shared edges carry the same float32 points) and must have one boundary loop per joint, which is then
// zipped to a ring of the skin in its plane.
const TAU = 2 * Math.PI;

// per face group: the generator's label for it, from its vertices as r-z pairs. classify(rz: Float64Array) -> string
export function labelGroups(m, classify) {
  const { vertices: V, triangles: T, faceGroups: G } = m;
  return G.map(({ start, count }) => {
    const seen = new Set();
    for (let k = start; k < start + count; k++) seen.add(T[k]);
    const rz = new Float64Array(2 * seen.size);
    let q = 0;
    for (const v of seen) { rz[q++] = Math.hypot(V[3 * v], V[3 * v + 1]); rz[q++] = V[3 * v + 2]; }
    return classify(rz);
  });
}

// the triangles of the groups whose label is in `keep`, welded exactly: {pos: Float64Array, tri: Uint32Array}
export function weldGroups(m, labels, keep) {
  const { vertices: V, triangles: T, faceGroups: G } = m;
  const bits = new Uint32Array(new Float32Array(V.map((x) => x + 0)).buffer); // +0: no negative zeros
  const nvIn = V.length / 3, cap = 1 << Math.ceil(Math.log2(2 * nvIn + 2)), table = new Int32Array(cap).fill(-1);
  const remap = new Int32Array(nvIn).fill(-1), first = []; // first: input vertex of each output vertex
  const idOf = (v) => {
    if (remap[v] >= 0) return remap[v];
    const x = bits[3 * v], y = bits[3 * v + 1], z = bits[3 * v + 2];
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (cap - 1);
    for (;;) {
      const e = table[h];
      if (e < 0) { table[h] = first.length; remap[v] = first.length; first.push(v); return remap[v]; }
      const w = first[e];
      if (bits[3 * w] === x && bits[3 * w + 1] === y && bits[3 * w + 2] === z) return (remap[v] = e);
      h = (h + 1) & (cap - 1);
    }
  };
  const tri = [];
  G.forEach(({ start, count }, gi) => {
    if (!keep.includes(labels[gi])) return;
    for (let k = start; k < start + count; k += 3) {
      const a = idOf(T[k]), b = idOf(T[k + 1]), c = idOf(T[k + 2]);
      if (a !== b && b !== c && a !== c) tri.push(a, b, c);
    }
  });
  const pos = new Float64Array(3 * first.length);
  first.forEach((v, i) => { pos[3 * i] = V[3 * v]; pos[3 * i + 1] = V[3 * v + 1]; pos[3 * i + 2] = V[3 * v + 2]; });
  return { pos, tri: Uint32Array.from(tri) };
}

// boundary loops of a mesh: directed edges (as the triangles walk them) without their reverse, chained. Returns arrays
// of vertex ids in the triangles' direction
export function boundaryLoops({ pos, tri }) {
  const nv = pos.length / 3, dir = new Map();
  for (let f = 0; f < tri.length; f += 3) for (let c = 0; c < 3; c++) {
    const a = tri[f + c], b = tri[f + ((c + 1) % 3)];
    dir.set(a * nv + b, (dir.get(a * nv + b) ?? 0) + 1);
  }
  const next = new Map();
  for (const [key, n] of dir) {
    const a = Math.floor(key / nv), b = key - a * nv;
    if (n === 1 && !dir.has(b * nv + a)) {
      if (next.has(a)) throw new Error("boundary is not a set of simple loops");
      next.set(a, b);
    }
  }
  const loops = [], done = new Set();
  for (const a0 of next.keys()) {
    if (done.has(a0)) continue;
    const loop = [];
    for (let a = a0; !done.has(a); a = next.get(a)) {
      if (a === undefined) throw new Error("open boundary chain");
      done.add(a);
      loop.push(a);
    }
    loops.push(loop);
  }
  return loops;
}

// triangles closing the flat ring between an inner loop and an outer ring in one plane z = const, both star-shaped about
// the Z axis: inner and outer are vertex ids into one position array, in any order; facing +1 (normal +Z) or -1.
// Merges both by angle, so no triangle overlaps another
export function zipRings(pos, inner, outer, facing) {
  const ang = (v) => { const a = Math.atan2(pos[3 * v + 1], pos[3 * v]); return a < 0 ? a + TAU : a; };
  const I = [...inner].sort((p, q) => ang(p) - ang(q)), O = [...outer].sort((p, q) => ang(p) - ang(q));
  const nI = I.length, nO = O.length, aI = I.map(ang), aO = O.map(ang);
  const at = (arr, a, k, n) => a[k % n] + TAU * Math.floor(k / n);
  const tri = [];
  const put = (p, q, r) => (facing > 0 ? tri.push(p, q, r) : tri.push(p, r, q));
  let i = 0, o = 0;
  while (i < nI || o < nO) {
    const nextO = o < nO ? at(O, aO, o + 1, nO) : Infinity, nextI = i < nI ? at(I, aI, i + 1, nI) : Infinity;
    if (nextO <= nextI) { put(I[i % nI], O[o % nO], O[(o + 1) % nO]); o++; } else { put(I[i % nI], O[o % nO], I[(i + 1) % nI]); i++; }
  }
  return tri;
}

// a fan from a new centre vertex to a ring (for a flat bottom): ring ids, centre id, facing as in zipRings
export function fan(pos, ring, centre, facing) {
  const ang = (v) => { const a = Math.atan2(pos[3 * v + 1], pos[3 * v]); return a < 0 ? a + TAU : a; };
  const R = [...ring].sort((p, q) => ang(p) - ang(q)), n = R.length, tri = [];
  for (let j = 0; j < n; j++) facing > 0 ? tri.push(centre, R[j], R[(j + 1) % n]) : tri.push(centre, R[(j + 1) % n], R[j]);
  return tri;
}

// one part of a revolved object: the welded OCC remainder (kept, from weldGroups) + a skin piece (pos, tri: its own
// vertices and outward triangles) + flat joints, each zipping a boundary loop of the remainder to a ring of the piece in
// its plane ({loop: vertex ids of kept, ring: vertex ids of the piece, facing}) + flat fans from a new centre on the axis
// to a ring of the piece ({ring, z, facing}). flat: the piece is faceted (a preview shades it flat, not smooth).
// Returns {pos: Float64Array, tri: Uint32Array, skin: {v0, v1, t0, t1, flat?}} (skin: the piece's vertex ids v0..v1-1
// and triangles t0..t1-1 in the result). Layout: the remainder's vertices and triangles first, then the piece's, then the
// joints' and the fans' triangles; the fans' centres are the last vertices
export function assemblePiece({ kept, pos: piecePos, tri: pieceTri, joints = [], fans = [], flat = false }) {
  const n0 = kept.pos.length / 3, ns = piecePos.length / 3;
  const pos = new Float64Array(3 * (n0 + ns + fans.length));
  pos.set(kept.pos);
  pos.set(piecePos, 3 * n0);
  const lift = (ring) => Array.from(ring, (v) => n0 + v);
  const extra = [];
  for (const { loop, ring, facing } of joints) extra.push(...zipRings(pos, loop, lift(ring), facing));
  fans.forEach(({ ring, z, facing }, k) => {
    const c = n0 + ns + k;
    pos[3 * c] = 0; pos[3 * c + 1] = 0; pos[3 * c + 2] = z;
    extra.push(...fan(pos, lift(ring), c, facing));
  });
  const nk = kept.tri.length, out = new Uint32Array(nk + pieceTri.length + extra.length);
  out.set(kept.tri);
  for (let k = 0; k < pieceTri.length; k++) {
    if (pieceTri[k] >= ns) throw new Error("a skin triangle uses a vertex outside its piece");
    out[nk + k] = n0 + pieceTri[k];
  }
  out.set(extra, nk + pieceTri.length);
  const skin = { v0: n0, v1: n0 + ns, t0: nk / 3, t1: (nk + pieceTri.length) / 3 };
  if (flat) skin.flat = true;
  return { pos, tri: out, skin };
}

// assemblePiece for the rows i0..i1 of a ring grid g at positions gpos (skin.js); joints and fans name grid rows
// ({loop, row, facing}, {row, z, facing}). Also returns ring: {row: ids in the result} (where each row landed)
export function assembleRevolved({ kept, g, gpos, tri: skinTri, i0, i1, joints = [], fans = [] }) {
  const n0 = kept.pos.length / 3, first = g.start[i0], last = g.start[i1 + 1];
  const local = (row) => Array.from({ length: g.n[row] }, (_, j) => g.start[row] + j - first);
  const tri = new Uint32Array(skinTri.length);
  for (let k = 0; k < skinTri.length; k++) {
    const v = skinTri[k];
    if (v < first || v >= last) throw new Error("skin triangle outside rows i0..i1");
    tri[k] = v - first;
  }
  const out = assemblePiece({
    kept, pos: gpos.subarray(3 * first, 3 * last), tri,
    joints: joints.map(({ loop, row, facing }) => ({ loop, ring: local(row), facing })),
    fans: fans.map(({ row, z, facing }) => ({ ring: local(row), z, facing })),
  });
  out.ring = {};
  for (let i = i0; i <= i1; i++) out.ring[i] = local(i).map((v) => n0 + v);
  return out;
}

// volume and surface area of a closed mesh (mm³, mm²)
export function meshStats({ pos, tri }) {
  let volume = 0, area = 0;
  const p = pos;
  for (let f = 0; f < tri.length; f += 3) {
    const a = 3 * tri[f], b = 3 * tri[f + 1], c = 3 * tri[f + 2];
    volume += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return { volume, area };
}

// typed checks for big meshes: every directed edge once with its reverse once (closed, consistently oriented, manifold);
// signed volume; min/max z
export function meshCheck({ pos, tri }) {
  const nv = pos.length / 3, ne = tri.length, cap = 1 << Math.ceil(Math.log2(2 * ne + 2));
  const ka = new Int32Array(cap).fill(-1), kb = new Int32Array(cap), cnt = new Int32Array(cap);
  const slot = (a, b) => {
    let h = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77)) & (cap - 1);
    while (ka[h] >= 0 && (ka[h] !== a || kb[h] !== b)) h = (h + 1) & (cap - 1);
    return h;
  };
  for (let f = 0; f < ne; f += 3) for (let c = 0; c < 3; c++) {
    const a = tri[f + c], b = tri[f + ((c + 1) % 3)], h = slot(a, b);
    if (ka[h] < 0) { ka[h] = a; kb[h] = b; }
    cnt[h]++;
  }
  let open = 0;
  for (let h = 0; h < cap; h++) {
    if (ka[h] < 0) continue;
    const r = slot(kb[h], ka[h]);
    if (cnt[h] !== 1 || ka[r] < 0 || cnt[r] !== 1) open++;
  }
  let vol = 0, zmin = Infinity, zmax = -Infinity;
  for (let f = 0; f < ne; f += 3) {
    const a = 3 * tri[f], b = 3 * tri[f + 1], c = 3 * tri[f + 2], p = pos;
    vol += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
  }
  for (let v = 0; v < nv; v++) { zmin = Math.min(zmin, pos[3 * v + 2]); zmax = Math.max(zmax, pos[3 * v + 2]); }
  return { triangles: ne / 3, vertices: nv, open, volume: vol, zmin, zmax };
}
