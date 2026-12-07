// Colours painted per triangle, for multi-material printers (tool changers such as Prusa's INDX and XL, or one nozzle
// with an AMS or MMU). Slicers paint whole triangles (CLAUDE.md "Painted 3MF"), so a colour edge has to run along
// triangle edges. isoSplit cuts a mesh along the level line of a field over its vertices (a texture's value, a stamp's
// ink), linear along each edge: the line is as smooth as the field's sampling, not the triangles' zigzag, and the cut
// points lie on the edges, so the shape does not change at all. paintRegions paints several such regions in order of
// priority. filamentLayers and colourChanges estimate how many colour changes a print needs.
// Meshes: {pos: Float64Array | number[] (xyz), tri: Uint32Array | number[]}; fields: one number per vertex.

// cut along c = tau. A vertex the line passes within `snap` of an edge's length counts as on the line (no sliver
// triangles), so every cut point lies at least `snap` from both ends of its edge. carry: more fields per vertex,
// interpolated at the cut points. Returns {pos, tri, origin (the input triangle of each output triangle, in input
// order), side (1: above the level, 0: below), c, carry}
export function isoSplit({ pos, tri }, c, tau, { carry = [], snap = 0.2 } = {}) {
  const nv = pos.length / 3, nt = tri.length / 3;
  const s = new Int8Array(nv); // +1 above, -1 below, 0 on the line
  for (let v = 0; v < nv; v++) s[v] = c[v] >= tau ? 1 : -1;
  const on = new Uint8Array(nv);
  for (let f = 0; f < 3 * nt; f += 3) for (let e = 0; e < 3; e++) {
    const a = tri[f + e], b = tri[f + ((e + 1) % 3)];
    if (s[a] === s[b]) continue;
    const l = (tau - c[a]) / (c[b] - c[a]);
    if (l < snap) on[a] = 1;
    if (l > 1 - snap) on[b] = 1;
  }
  for (let v = 0; v < nv; v++) if (on[v]) s[v] = 0;
  // the cut edges (both their ends off the line, on different sides) and the pieces per triangle
  const key = (a, b) => (a < b ? a * nv + b : b * nv + a), cut = new Map(), pieces = new Uint8Array(nt);
  let nn = nv, total = 0;
  for (let f = 0; f < nt; f++) {
    const a = tri[3 * f], b = tri[3 * f + 1], d = tri[3 * f + 2], sa = s[a], sb = s[b], sd = s[d];
    const up = sa > 0 || sb > 0 || sd > 0, down = sa < 0 || sb < 0 || sd < 0;
    if (!(up && down)) { pieces[f] = 1; total++; continue; }
    pieces[f] = sa && sb && sd ? 3 : 2;
    total += pieces[f];
    for (const [u, w] of [[a, b], [b, d], [d, a]]) if (s[u] * s[w] < 0 && !cut.has(key(u, w))) cut.set(key(u, w), nn++);
  }
  const P = new Float64Array(3 * nn), C = new Float32Array(nn), K = carry.map(() => new Float32Array(nn));
  for (let i = 0; i < 3 * nv; i++) P[i] = pos[i];
  for (let v = 0; v < nv; v++) C[v] = c[v];
  carry.forEach((f, j) => { for (let v = 0; v < nv; v++) K[j][v] = f[v]; });
  for (const [k, id] of cut) {
    const lo = Math.floor(k / nv), hi = k - lo * nv, l = (tau - c[lo]) / (c[hi] - c[lo]);
    for (let x = 0; x < 3; x++) P[3 * id + x] = pos[3 * lo + x] + l * (pos[3 * hi + x] - pos[3 * lo + x]);
    C[id] = tau;
    carry.forEach((f, j) => { K[j][id] = f[lo] + l * (f[hi] - f[lo]); });
  }
  const T = new Uint32Array(3 * total), origin = new Uint32Array(total), side = new Uint8Array(total);
  let o = 0;
  const put = (x, y, z, f, up) => { T[3 * o] = x; T[3 * o + 1] = y; T[3 * o + 2] = z; origin[o] = f; side[o] = up ? 1 : 0; o++; };
  const d2 = (u, w) => (P[3 * u] - P[3 * w]) ** 2 + (P[3 * u + 1] - P[3 * w + 1]) ** 2 + (P[3 * u + 2] - P[3 * w + 2]) ** 2;
  for (let f = 0; f < nt; f++) {
    const v = [tri[3 * f], tri[3 * f + 1], tri[3 * f + 2]];
    if (pieces[f] === 1) {
      const up = s[v[0]] > 0 || s[v[1]] > 0 || s[v[2]] > 0, down = s[v[0]] < 0 || s[v[1]] < 0 || s[v[2]] < 0;
      put(v[0], v[1], v[2], f, up || (!down && (C[v[0]] + C[v[1]] + C[v[2]]) / 3 >= tau)); // all on the line: by the mean
      continue;
    }
    if (pieces[f] === 2) { // one vertex on the line: cut from it to the opposite edge
      const k = s[v[0]] === 0 ? 0 : s[v[1]] === 0 ? 1 : 2, z = v[k], p = v[(k + 1) % 3], q = v[(k + 2) % 3], m = cut.get(key(p, q));
      put(z, p, m, f, s[p] > 0);
      put(z, m, q, f, s[q] > 0);
      continue;
    }
    // the vertex alone on its side first, then a triangle at it and the rest (a quad) cut along its shorter diagonal
    const k = s[v[0]] !== s[v[1]] && s[v[0]] !== s[v[2]] ? 0 : s[v[1]] !== s[v[0]] && s[v[1]] !== s[v[2]] ? 1 : 2;
    const x = v[k], y = v[(k + 1) % 3], w = v[(k + 2) % 3], m1 = cut.get(key(x, y)), m2 = cut.get(key(x, w));
    put(x, m1, m2, f, s[x] > 0);
    if (d2(m1, w) <= d2(y, m2)) { put(m1, y, w, f, s[y] > 0); put(m1, w, m2, f, s[y] > 0); }
    else { put(m1, y, m2, f, s[y] > 0); put(y, w, m2, f, s[y] > 0); }
  }
  return { pos: P, tri: T, origin, side, c: C, carry: K };
}

// regions painted in order of priority: layers [{c (field per vertex), tau, state, speck (mm², optional)}]; a triangle
// above a layer's level takes its state unless an earlier layer took it. ground: the state of the rest (a number, or one
// per triangle). A layer with `speck` loses its islands smaller than that, and fills the holes of the ground it alone
// encloses (dropSpecks). Returns {pos, tri, states (Uint8Array per triangle), taken (the layer that painted each
// triangle, plus 1; 0: the ground), origin (the input triangle of each), fields (every layer's field on the output
// vertices), specks (the triangles dropSpecks repainted, or null)}
export function paintRegions({ pos, tri }, ground, layers, { snap = 0.2 } = {}) {
  const nt0 = tri.length / 3;
  let mesh = { pos, tri }, fields = layers.map((l) => l.c);
  let states = typeof ground === "number" ? new Uint8Array(nt0).fill(ground) : Uint8Array.from(ground);
  let taken = new Uint8Array(nt0), origin = new Uint32Array(nt0).map((_, i) => i);
  for (let k = 0; k < layers.length; k++) {
    const r = isoSplit(mesh, fields[k], layers[k].tau, { carry: [...fields.slice(0, k), ...fields.slice(k + 1)], snap });
    const n = r.tri.length / 3, st = new Uint8Array(n), tk = new Uint8Array(n), og = new Uint32Array(n);
    for (let f = 0; f < n; f++) {
      const o = r.origin[f];
      og[f] = origin[o]; st[f] = states[o]; tk[f] = taken[o];
      if (r.side[f] && !tk[f]) { st[f] = layers[k].state; tk[f] = k + 1; }
    }
    mesh = { pos: r.pos, tri: r.tri };
    states = st; taken = tk; origin = og;
    fields = [...r.carry.slice(0, k), r.c, ...r.carry.slice(k)];
  }
  const specks = dropSpecks(mesh, states, taken, layers);
  return { pos: mesh.pos, tri: mesh.tri, states, taken, origin, fields, specks };
}

// colour islands: triangles joined by edges with the same `taken`. Returns {id (the island of each triangle), area
// (mm²), layer (its taken), first (a triangle of it), border (flat [f, g, length]: the edges between islands)}
export function colourIslands({ pos, tri }, taken) {
  const nt = tri.length / 3, nv = pos.length / 3, parent = new Int32Array(nt).map((_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const len = (a, b) => Math.hypot(pos[3 * a] - pos[3 * b], pos[3 * a + 1] - pos[3 * b + 1], pos[3 * a + 2] - pos[3 * b + 2]);
  const open = new Map(), border = [];
  for (let f = 0; f < nt; f++) for (let e = 0; e < 3; e++) {
    const a = tri[3 * f + e], b = tri[3 * f + ((e + 1) % 3)], k = a < b ? a * nv + b : b * nv + a, g = open.get(k);
    if (g === undefined) { open.set(k, f); continue; }
    open.delete(k);
    if (taken[g] === taken[f]) { const x = find(f), y = find(g); if (x !== y) parent[x] = y; }
    else border.push(f, g, len(a, b));
  }
  const id = new Int32Array(nt).fill(-1), area = [], layer = [], first = [];
  for (let f = 0; f < nt; f++) {
    const r = find(f);
    if (id[r] < 0) { id[r] = area.length; area.push(0); layer.push(taken[f]); first.push(f); }
    id[f] = id[r];
    const a = tri[3 * f], b = tri[3 * f + 1], c = tri[3 * f + 2];
    const u = [pos[3 * b] - pos[3 * a], pos[3 * b + 1] - pos[3 * a + 1], pos[3 * b + 2] - pos[3 * a + 2]];
    const w = [pos[3 * c] - pos[3 * a], pos[3 * c + 1] - pos[3 * a + 1], pos[3 * c + 2] - pos[3 * a + 2]];
    area[id[f]] += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
  }
  return { id, area, layer, first, border };
}

// colour specks: a nozzle cannot print a colour island much smaller than its line, and the slicer still changes the
// filament for it. Islands (colourIslands) of a layer with `speck` (mm²) smaller than that go to the neighbour they
// share the longest edge with, and so do holes of the ground smaller than the speck of every layer around them.
// Smallest first, so an island in a hole goes with the hole. Islands of the other layers (a stamp's dot) stay. The
// states of one island of the ground must be one state. Changes states and taken in place; returns the triangles it
// repainted (Uint8Array, 1 each), or null when no layer has a speck
export function dropSpecks(mesh, states, taken, layers) {
  const min = [0, ...layers.map((l) => l.speck ?? 0)];
  if (!min.some((a) => a > 0)) return null;
  const { id, area, layer, first, border } = colourIslands(mesh, taken), n = area.length;
  const adj = Array.from({ length: n }, () => new Map());
  const add = (x, y, l) => { adj[x].set(y, (adj[x].get(y) ?? 0) + l); adj[y].set(x, (adj[y].get(x) ?? 0) + l); };
  for (let i = 0; i < border.length; i += 3) add(id[border[i]], id[border[i + 1]], border[i + 2]);
  const into = new Int32Array(n).map((_, i) => i);
  const order = [...area.keys()].filter((i) => min[layer[i]] > 0 || layer[i] === 0).sort((x, y) => area[x] - area[y]);
  for (const x of order) {
    let limit = layer[x] ? min[layer[x]] : Infinity;
    if (!layer[x]) for (const y of adj[x].keys()) limit = Math.min(limit, min[layer[y]]);
    if (!(area[x] < limit) || !adj[x].size) continue;
    let best = -1, most = -1;
    for (const [y, l] of adj[x]) if (l > most) { most = l; best = y; }
    into[x] = best; area[best] += area[x];
    for (const [y, l] of adj[x]) { adj[y].delete(x); if (y !== best) add(best, y, l); }
    adj[x].clear();
  }
  const root = (x) => { while (into[x] !== x) x = into[x]; return x; };
  const nt = taken.length, changed = new Uint8Array(nt);
  for (let f = 0; f < nt; f++) {
    const r = root(id[f]);
    if (r === id[f]) continue;
    states[f] = states[first[r]]; taken[f] = taken[first[r]]; changed[f] = 1;
  }
  return changed;
}

// the filaments each layer of a plate prints: objects [{pos, tri, states (filament per triangle, 0 = filament 1) | null,
// dz (added to z: the print pose, z up from the bed)}]; each layer is sliced at its middle (the first one `first` mm,
// the rest `layer`). Returns a bit mask per layer (bit n - 1: filament n)
export function filamentLayers(objects, { layer = 0.2, first = 0.2 } = {}) {
  let top = 0;
  for (const { pos, dz = 0 } of objects) for (let i = 2; i < pos.length; i += 3) top = Math.max(top, pos[i] + dz);
  const nl = top <= first ? 1 : 1 + Math.ceil((top - first) / layer), masks = new Uint32Array(nl);
  for (const { pos, tri, states, dz = 0 } of objects) for (let f = 0; f < tri.length / 3; f++) {
    const za = pos[3 * tri[3 * f] + 2] + dz, zb = pos[3 * tri[3 * f + 1] + 2] + dz, zc = pos[3 * tri[3 * f + 2] + 2] + dz;
    const z0 = Math.min(za, zb, zc), z1 = Math.max(za, zb, zc), bit = 1 << (((states && states[f]) || 1) - 1);
    // layers whose middle (first / 2, then first + (l - 0.5) layer) lies in [z0, z1]
    const l0 = z0 <= first / 2 ? 0 : Math.max(1, Math.ceil((z0 - first) / layer + 0.5 - 1e-9));
    const l1 = z1 < first / 2 ? -1 : Math.min(nl - 1, z1 < first + layer / 2 ? 0 : Math.floor((z1 - first) / layer + 0.5 + 1e-9));
    for (let l = l0; l <= l1; l++) masks[l] |= bit;
  }
  return masks;
}

const bits = (m) => { let n = 0; for (; m; m &= m - 1) n++; return n; };
const lowest = (m) => m & -m;
// colour changes for layer masks (filamentLayers): each layer starts with the filament the last one ended with, if it
// prints it, and ends with one the next layer prints. Returns {layers (that print), multi (with several filaments),
// changes, used (bit mask of every filament)}
export function colourChanges(masks) {
  let cur = 0, changes = 0, multi = 0, layers = 0, used = 0;
  for (let l = 0; l < masks.length; l++) {
    const m = masks[l];
    if (!m) continue;
    layers++;
    used |= m;
    const n = bits(m);
    if (n > 1) multi++;
    const start = cur & m ? cur : lowest(m);
    if (cur && start !== cur) changes++;
    changes += n - 1;
    const rest = n > 1 ? m & ~start : m;
    cur = lowest(rest & (masks[l + 1] ?? 0)) || lowest(rest);
  }
  return { layers, multi, changes, used };
}
