// Preview buffers for three.js, typed and transferable from a worker. A textured part has about a million triangles, so
// its skin goes as one indexed, smoothly shaded piece (vertex normals averaged over the skin's triangles, the skin from
// join.js assembleRevolved's `skin` range); everything else (the OpenCascade remainder, the flat joints) goes as separate
// triangles whose normals are averaged only across edges under `crease` degrees: round surfaces read round, edges stay
// sharp, and the seam between the two pieces stays a crease.
// Painted meshes (paint.js; states: filament per triangle, 0 = filament 1): each buffer lists its triangles grouped by
// filament, with groups [{start, count, filament}] (in indices for the smooth piece, in vertices for the others), for
// three.js geometry groups with one material per filament.
// previewBuffers(mesh, crease, states) -> {smooth: {pos, nrm, idx, groups} | null, crease: {pos, nrm, groups}}
// (Float32Array / Uint32Array)

// the triangles of `list` in order of their filament, and the groups (in triangles)
function byFilament(list, states) {
  if (!states) return { list, groups: [{ start: 0, count: list.length, filament: 1 }] };
  const count = new Uint32Array(18);
  for (const f of list) count[Math.max(1, states[f])]++;
  const at = new Uint32Array(18), groups = [];
  for (let s = 1, o = 0; s < 18; s++) { at[s] = o; if (count[s]) groups.push({ start: o, count: count[s], filament: s }); o += count[s]; }
  const out = new Uint32Array(list.length);
  for (const f of list) out[at[Math.max(1, states[f])]++] = f;
  return { list: out, groups };
}

// the skin's triangles t0..t1 as one indexed piece (its vertices: the ones they use)
export function smoothBuffers({ pos, tri }, { t0, t1 }, states = null) {
  const nv = pos.length / 3, map = new Int32Array(nv).fill(-1);
  let n = 0;
  for (let k = 3 * t0; k < 3 * t1; k++) if (map[tri[k]] < 0) map[tri[k]] = n++;
  const P = new Float32Array(3 * n), N = new Float32Array(3 * n), I = new Uint32Array(3 * (t1 - t0));
  for (let v = 0; v < nv; v++) if (map[v] >= 0) for (let x = 0; x < 3; x++) P[3 * map[v] + x] = pos[3 * v + x];
  const order = byFilament(Uint32Array.from({ length: t1 - t0 }, (_, i) => t0 + i), states);
  for (let i = 0, k = 0; i < order.list.length; i++, k += 3) {
    const f = order.list[i], a = map[tri[3 * f]], b = map[tri[3 * f + 1]], c = map[tri[3 * f + 2]];
    I[k] = a; I[k + 1] = b; I[k + 2] = c;
    const ux = P[3 * b] - P[3 * a], uy = P[3 * b + 1] - P[3 * a + 1], uz = P[3 * b + 2] - P[3 * a + 2];
    const vx = P[3 * c] - P[3 * a], vy = P[3 * c + 1] - P[3 * a + 1], vz = P[3 * c + 2] - P[3 * a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; // area-weighted
    for (const v of [a, b, c]) { N[3 * v] += nx; N[3 * v + 1] += ny; N[3 * v + 2] += nz; }
  }
  for (let v = 0; v < n; v++) {
    const l = Math.hypot(N[3 * v], N[3 * v + 1], N[3 * v + 2]) || 1;
    N[3 * v] /= l; N[3 * v + 1] /= l; N[3 * v + 2] /= l;
  }
  return { pos: P, nrm: N, idx: I, groups: order.groups.map((g) => ({ start: 3 * g.start, count: 3 * g.count, filament: g.filament })) };
}

// the triangles outside `skip` ({t0, t1}, or null: all) as separate triangles with crease-limited normals; inside: only
// the triangles in that range instead
export function creaseBuffers({ pos, tri }, skip = null, crease = 30, inside = false, states = null) {
  const nt = tri.length / 3, nv = pos.length / 3, cosC = Math.cos((crease * Math.PI) / 180);
  const s0 = skip ? skip.t0 : nt, s1 = skip ? skip.t1 : nt, m = inside ? s1 - s0 : nt - (s1 - s0);
  const all = new Uint32Array(m);
  for (let f = 0, k = 0; f < nt; f++) if ((f >= s0 && f < s1) === inside) all[k++] = f;
  const { list, groups } = byFilament(all, states);
  const fa = new Float32Array(3 * m), fu = new Float32Array(3 * m); // face normals: area-weighted, unit
  for (let k = 0; k < m; k++) {
    const f = list[k], p = 3 * tri[3 * f], q = 3 * tri[3 * f + 1], r = 3 * tri[3 * f + 2];
    const ux = pos[q] - pos[p], uy = pos[q + 1] - pos[p + 1], uz = pos[q + 2] - pos[p + 2];
    const vx = pos[r] - pos[p], vy = pos[r + 1] - pos[p + 1], vz = pos[r + 2] - pos[p + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    fa[3 * k] = nx; fa[3 * k + 1] = ny; fa[3 * k + 2] = nz;
    if (l > 0) { fu[3 * k] = nx / l; fu[3 * k + 1] = ny / l; fu[3 * k + 2] = nz / l; }
  }
  // the listed faces around each vertex (compressed rows)
  const start = new Uint32Array(nv + 1);
  for (let k = 0; k < m; k++) for (let c = 0; c < 3; c++) start[tri[3 * list[k] + c] + 1]++;
  for (let v = 0; v < nv; v++) start[v + 1] += start[v];
  const next = start.slice(0, nv), around = new Uint32Array(3 * m);
  for (let k = 0; k < m; k++) for (let c = 0; c < 3; c++) around[next[tri[3 * list[k] + c]]++] = k;
  const xyz = new Float32Array(9 * m), nrm = new Float32Array(9 * m);
  for (let k = 0; k < m; k++) for (let c = 0; c < 3; c++) {
    const v = tri[3 * list[k] + c], o = 9 * k + 3 * c;
    xyz[o] = pos[3 * v]; xyz[o + 1] = pos[3 * v + 1]; xyz[o + 2] = pos[3 * v + 2];
    let sx = 0, sy = 0, sz = 0;
    for (let j = start[v]; j < start[v + 1]; j++) {
      const g = around[j];
      if (fu[3 * k] * fu[3 * g] + fu[3 * k + 1] * fu[3 * g + 1] + fu[3 * k + 2] * fu[3 * g + 2] >= cosC) {
        sx += fa[3 * g]; sy += fa[3 * g + 1]; sz += fa[3 * g + 2];
      }
    }
    const l = Math.hypot(sx, sy, sz);
    if (l > 0) { nrm[o] = sx / l; nrm[o + 1] = sy / l; nrm[o + 2] = sz / l; } else nrm[o + 2] = 1;
  }
  return { pos: xyz, nrm, groups: groups.map((g) => ({ start: 3 * g.start, count: 3 * g.count, filament: g.filament })) };
}

// a faceted skin (skin.flat, join.js assemblePiece) goes as separate triangles shaded flat (`flat`: normals averaged only
// across edges under half a degree, so plane faces split in two stay one face)
export function previewBuffers(mesh, crease = 30, states = null) {
  const sk = mesh.skin ?? null;
  if (sk?.flat) return { smooth: null, flat: creaseBuffers(mesh, sk, 0.5, true, states), crease: creaseBuffers(mesh, sk, crease, false, states) };
  return { smooth: sk ? smoothBuffers(mesh, sk, states) : null, crease: creaseBuffers(mesh, sk, crease, false, states) };
}

// the buffers to transfer with postMessage
export const previewTransfer = (view) => [view.crease.pos.buffer, view.crease.nrm.buffer,
  ...(view.smooth ? [view.smooth.pos.buffer, view.smooth.nrm.buffer, view.smooth.idx.buffer] : []),
  ...(view.flat ? [view.flat.pos.buffer, view.flat.nrm.buffer] : [])];
