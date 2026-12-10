// Surfaces of the Easter bunny (browser only): textures, text and faces on the smooth bunny of src/bunny.js, with the
// shared texture module (site/shared/texture, passed in as T: skin.js, height.js, join.js, stamp.js, text.js,
// motifs.js, paint.js) and mesh booleans by manifold-3d (passed in as MF: {Manifold, Mesh}, after setup()).
// A textured part is the OpenCascade remainder of its plain body (makeLower / makeLid with plain: collar, bayonet,
// cavity, bore, pins, boss blocks) with the texture skin over its outside (as the egg's, egg.js eggTexturedParts); what
// would break the skin's rings comes on afterwards as mesh booleans: the feet, the tail and the legs' hips are added
// (trimmed by the part's inside, so they cannot fill the cavity), the ear pockets and the hips' slots cut; the legs
// themselves are appended to the lower part (they print in place with it). The texture keeps off the places where those
// sit and where the ears touch the head (keep-outs). The texture's value, the stamps' ink and the skin's extent ride through
// the booleans as vertex properties, for the colours and the preview.
// Spec: Easter/spec/bunny_spec.md "Surfaces".
import { cosine, earSide, earMatrix, coneFlips } from "./bunny.js";
import { padFlags } from "./bunny_legs.js";
export { SURFACE_PARAMS, surfaceEnv } from "./bunny.js";

const DEG = Math.PI / 180;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// ---- the profile ----

// the smooth bunny's outer surface as meridian rows for the texture skin (site/shared/texture/skin.js), as egg.js
// eggProfile: foot ring to the top pole, at most L apart along the arc, with a row on the foot cone's top (tangent), the
// seam, the round head's neck and equator (the egg's equator: the seam) and the tip (r = 0). Displacement: radial (the
// exact 45-degree rule, the foot ring on the bed, the seam row in the split plane), on the head (above the round head's
// equator, above the egg's seam) turning to the normal between 30 and 60 degrees of slope, so the tip moves along the axis.
// Returns {rows: {r, z, s, nr, nz, dr, dz}, tangent, seam, neck, equator, tip}
export function bunnyProfile(env, L) {
  const { b, zs, a1, rf, rt, zt, tht, H } = env;
  const lc = Math.hypot(rt - rf, zt);
  const ell = (B, A, zc, th0, th1) => (t) => { // (B sin th, zc - A cos th) with its outward normal
    const th = th0 + (th1 - th0) * t, nr = A * Math.sin(th), nz = -B * Math.cos(th), l = Math.hypot(nr, nz);
    return [B * Math.sin(th), zc - A * Math.cos(th), nr / l, nz / l];
  };
  const cos = (r0, z0, r1, z1) => (t) => {
    const [r, z, dr, dz] = cosine(r0, z0, r1, z1, t), l = Math.hypot(dr, dz);
    return [r, z, dz / l, -dr / l];
  };
  const segs = [(t) => [rf + (rt - rf) * t, zt * t, zt / lc, -(rt - rf) / lc], ell(b, a1, zs, tht, Math.PI / 2)];
  if (env.style === "egg") segs.push(ell(b, env.a3, zs, Math.PI / 2, Math.PI));
  else {
    if (!(env.hs > 0 && env.hf > 0)) throw new Error("bunnyProfile: the round head has no shoulder");
    segs.push(cos(b, zs, env.rN, env.zN), cos(env.rN, env.zN, env.rH, env.zE), ell(env.rH, env.a3, env.zE, Math.PI / 2, Math.PI));
  }
  const K = 4096, out = [], marks = [];
  let s0 = 0;
  for (const seg of segs) {
    const cum = new Float64Array(K + 1);
    let [pr, pz] = seg(0);
    for (let q = 1; q <= K; q++) {
      const [r, z] = seg(q / K);
      cum[q] = cum[q - 1] + Math.hypot(r - pr, z - pz);
      pr = r;
      pz = z;
    }
    const len = cum[K], m = Math.max(1, Math.ceil(len / L));
    marks.push(out.length);
    for (let q = 0, c = 0; q < m; q++) {
      const want = (len * q) / m;
      while (c < K - 1 && cum[c + 1] < want) c++;
      const t = (c + (want - cum[c]) / Math.max(1e-300, cum[c + 1] - cum[c])) / K;
      out.push([...seg(t), s0 + want]);
    }
    s0 += len;
  }
  out.push([0, H, 0, 1, s0]); // the tip
  const M = out.length, rows = {};
  for (const k of ["r", "z", "nr", "nz", "s", "dr", "dz"]) rows[k] = new Float64Array(M);
  const seam = marks[2], round = env.style !== "egg", equator = round ? marks[4] : seam;
  out.forEach(([r, z, nr, nz, s], i) => {
    rows.r[i] = r; rows.z[i] = z; rows.nr[i] = nr; rows.nz[i] = nz; rows.s[i] = s;
    let w = 0;
    if (i > equator) { const e = Math.atan2(nz, nr) / DEG; w = Math.min(1, Math.max(0, (e - 30) / 30)); w = w * w * (3 - 2 * w); }
    const dr = 1 - w + w * nr, dz = w * nz, l = Math.hypot(dr, dz);
    rows.dr[i] = dr / l; rows.dz[i] = dz / l;
  });
  rows.z[0] = 0; // the foot ring on the bed
  rows.r[seam] = b; rows.z[seam] = zs; rows.nr[seam] = 1; rows.nz[seam] = 0; // exact seam row
  return { rows, tangent: marks[1], seam, neck: round ? marks[3] : seam, equator, tip: M - 1 };
}

// how far (r, z) lies from the smooth outer profile of a part (mm, near it; Infinity off the part's heights)
function profileDist(g, part, r, z) {
  const tol = 0.01;
  const ell = (B, A, zc) => Math.abs(Math.hypot(r / B, (z - zc) / A) - 1) * Math.min(A, B);
  const cos = (r0, z0, r1, z1) => {
    const u = Math.min(1, Math.max(0, (z - z0) / (z1 - z0))), [rc, , dr, dz] = cosine(r0, z0, r1, z1, u);
    return Math.abs(r - rc) / Math.hypot(1, dr / dz);
  };
  let d = Infinity;
  if (part === "lower") {
    if (z < -tol || z > g.zs + tol) return d;
    if (z <= g.zt + tol) d = Math.abs(r - (g.rf + ((g.rt - g.rf) * z) / g.zt)) * (g.zt / Math.hypot(g.zt, g.rt - g.rf));
    if (z >= g.zt - tol) d = Math.min(d, ell(g.b, g.a1, g.zs));
    return d;
  }
  if (z < g.zs - tol) return d;
  if (g.style === "egg") return ell(g.b, g.a3, g.zs);
  if (z <= g.zN + tol) d = cos(g.b, g.zs, g.rN, g.zN);
  if (z >= g.zN - tol && z <= g.zE + tol) d = Math.min(d, cos(g.rN, g.zN, g.rH, g.zE));
  if (z >= g.zE - tol) d = Math.min(d, ell(g.rH, g.a3, g.zE));
  return d;
}

// which faces of a plain part's OCC mesh the skin replaces, from a face's points (rz: r, z pairs): "skin" (all on the
// outer profile), "foot" (the lower part's bottom disc), "seam" (the flat ring in the split plane out to b: the lower
// part's top, the lid's rim), else "keep" (collar, bayonet, cavity, bore, pins, boss blocks)
export function bunnySurface(env, part) {
  const tol = 0.005;
  return (rz) => {
    let skin = true, foot = true, seam = true, rmax = 0;
    for (let q = 0; q < rz.length; q += 2) {
      const r = rz[q], z = rz[q + 1];
      skin &&= profileDist(env, part, r, z) < tol;
      foot &&= Math.abs(z) < tol;
      seam &&= Math.abs(z - env.zs) < tol;
      rmax = Math.max(rmax, r);
    }
    if (skin) return "skin";
    if (part === "lower" && foot) return "foot";
    if (seam && rmax > env.b - tol) return "seam";
    return "keep";
  };
}

// the OCC remainder of a plain part (its mesh from solid.mesh(), with faceGroups): the "keep" faces welded and their
// one boundary loop in the split plane (as egg.js eggRemainder; points in the plane snapped to the exact zs), the 45°
// cones flipped first (bunny.js coneFlips: in place on mesh)
export function bunnyRemainder(T, env, mesh, part) {
  coneFlips(mesh);
  const kept = T.weldGroups(mesh, T.labelGroups(mesh, bunnySurface(env, part)), ["keep"]), loops = T.boundaryLoops(kept);
  if (loops.length !== 1) throw new Error(`${part}: ${loops.length} boundary loops where the skin joins`);
  for (let i = 2; i < kept.pos.length; i += 3) if (Math.abs(kept.pos[i] - env.zs) < 1e-5) kept.pos[i] = env.zs;
  return { kept, loop: loops[0] };
}

// ---- attachments ----

// an OCC mesh (solid.mesh(): float32 points per face) welded by its float32 bits: {pos: Float64Array, tri: Uint32Array}
export function weldMesh(m) {
  const key = new Map(), V = m.vertices, map = new Int32Array(V.length / 3), out = [];
  const f = new Float32Array(3), u = new Uint32Array(f.buffer);
  for (let v = 0; v < map.length; v++) {
    f[0] = V[3 * v] + 0; f[1] = V[3 * v + 1] + 0; f[2] = V[3 * v + 2] + 0;
    const k = `${u[0]},${u[1]},${u[2]}`;
    let i = key.get(k);
    if (i === undefined) { i = out.length / 3; key.set(k, i); out.push(f[0], f[1], f[2]); }
    map[v] = i;
  }
  const tri = [];
  for (let k = 0; k < m.triangles.length; k += 3) {
    const a = map[m.triangles[k]], b = map[m.triangles[k + 1]], c = map[m.triangles[k + 2]];
    if (a !== b && b !== c && a !== c) tri.push(a, b, c);
  }
  return { pos: Float64Array.from(out), tri: Uint32Array.from(tri) };
}

// a solid of revolution about Z as a mesh: pts [r, z] from a point on the axis round the outside to a point on the axis
// (r = 0 at both ends only), n columns; triangles face out (as skin.js gridTriangles)
export function revolveMesh(pts, n = 180) {
  const M = pts.length, start = [0];
  for (let i = 0; i < M; i++) start.push(start[i] + (i === 0 || i === M - 1 ? 1 : n));
  const pos = new Float64Array(3 * start[M]), tri = [];
  pts.forEach(([r, z], i) => {
    const k = i === 0 || i === M - 1 ? 1 : n;
    for (let j = 0; j < k; j++) {
      const v = start[i] + j, a = (2 * Math.PI * j) / n;
      pos[3 * v] = k === 1 ? 0 : r * Math.cos(a); pos[3 * v + 1] = k === 1 ? 0 : r * Math.sin(a); pos[3 * v + 2] = z;
    }
  });
  for (let i = 0; i + 1 < M; i++) {
    const sa = start[i], sb = start[i + 1];
    for (let j = 0; j < n; j++) {
      const j1 = (j + 1) % n;
      if (i === 0) tri.push(sa, sb + j1, sb + j);
      else if (i + 1 === M - 1) tri.push(sa + j, sa + j1, sb);
      else tri.push(sa + j, sa + j1, sb + j1, sa + j, sb + j1, sb + j);
    }
  }
  return { pos, tri: Uint32Array.from(tri) };
}

// the part's inside deeper than t - TRIM_GAP under its smooth outside (a revolved mesh): the feet and the tail lose
// what lies in it, so they never fill the cavity (TRIM_GAP < t: the cut faces lie inside the wall, not on its inner
// face, so no faces of the two meshes coincide)
export const TRIM_GAP = 0.4;
export function trimMesh(env, part, n = 180) {
  const prof = bunnyProfile(env, 1), { rows, seam, tip } = prof, d = env.t - TRIM_GAP, pts = [];
  const [i0, i1] = part === "lower" ? [0, seam] : [seam, tip];
  for (let i = i0; i <= i1; i++) {
    const p = [rows.r[i] - d * rows.nr[i], rows.z[i] - d * rows.nz[i]];
    if (pts.length && p[1] <= pts[pts.length - 1][1] + 1e-9) continue; // z rising
    if (p[0] > 1e-6) pts.push(p);
  }
  if (part === "lower") return revolveMesh([[0, pts[0][1]], ...pts.filter((p) => p[1] < env.zs), [env.b - d, env.zs], [0, env.zs]], n);
  return revolveMesh([[0, env.zs], [env.b - d, env.zs], ...pts.filter((p) => p[1] > env.zs + 1e-6), [0, env.H - d]], n);
}

// ---- keep-outs ----

// flat within KEEP.gap mm of what sits on the surface, the texture's full height KEEP.ramp mm further out
export const KEEP = { gap: 0.6, ramp: 2.5 };

// distance (mm, about) from p to the attachments of the textured parts: the feet, the tail and the legs' hips (rest:
// the box of the hip's knuckle and slot, |w| <= Rk up to hip_top over the axis, in front of the bunny's axis), the ears'
// blades from their root edge in the head (v = -ear_sink: the slab must not run on through the body, where it came out
// at the front of a small bunny's lower part) up to their fold (ears: earFrames)
function keepDistance(env, p, ears, rest) {
  const [x, y, z] = p;
  let d = Infinity;
  if (rest && env.feet) {
    const f = env.foot;
    for (const side of [1, -1]) {
      const qx = (x - side * f.x) / f.ax, qy = (y + f.y) / f.ay, qz = z / f.az, k2 = qx * qx + qy * qy + qz * qz;
      d = Math.min(d, (k2 - 1) / (2 * Math.hypot(qx / f.ax, qy / f.ay, qz / f.az)));
    }
  }
  if (rest && env.legs) {
    const L = env.leg;
    for (const side of [1, -1]) d = Math.min(d, Math.hypot(Math.max(0, Math.abs(x - side * L.xs) - L.Rk), Math.max(0, z - L.a - L.hip_top), Math.max(0, y)));
  }
  if (rest && env.tail && env.tail_part) {
    const [, cy, cz] = env.tail_c, r = env.tail_rr, rho = Math.hypot(x, y - cy), up = z - (cz - r * Math.SQRT2);
    d = Math.min(d, Math.hypot(x, y - cy, z - cz) - r);
    if (up >= 0 && up <= r / Math.SQRT2) d = Math.min(d, (rho - up) / Math.SQRT2);
  }
  for (const { side, Rt, o, vmax } of ears) {
    const q = [x - o[0], y - o[1], z - o[2]];
    const px = Rt[0][0] * q[0] + Rt[0][1] * q[1] + Rt[0][2] * q[2], py = Rt[1][0] * q[0] + Rt[1][1] * q[1] + Rt[1][2] * q[2];
    const pz = Rt[2][0] * q[0] + Rt[2][1] * q[1] + Rt[2][2] * q[2];
    // the ear's own frame (a outward; the print frame has the ear moved by ear_shift along -a)
    const a = side * px + env.ear_shift, v = py, w = pz - env.ear_t / 2, vv = Math.min(v, vmax);
    const out = Math.max(0, a - earSide(env, 1, vv), earSide(env, -1, vv) - a);
    d = Math.min(d, Math.hypot(out, Math.max(0, Math.abs(w) - env.ear_t / 2), Math.max(0, v - vmax), Math.max(0, -env.ear_sink - v)));
  }
  return d;
}
// the ears' print frames inverted (earMatrix: body = M p), and how far up each blade stays flat (to its fold)
function earFrames(env) {
  return [1, -1].map((side) => {
    const M = earMatrix(env, side), Rt = [0, 1, 2].map((i) => [M[0][i], M[1][i], M[2][i]]);
    const vmax = env.folded[side] ? Math.max(0, env.fold_v - (env.ear_W / 2) * Math.abs(Math.tan(env.fold_tilt * DEG)) - env.fold_r) : env.ear_L;
    return { side, Rt, o: [M[0][3], M[1][3], M[2][3]], vmax };
  });
}
// keepDistance per grid vertex (gpos0: the smooth grid's points); ears / rest: which attachments count
export function keepDistances(env, g, gpos0, { ears = true, rest = true } = {}) {
  const fr = ears ? earFrames(env) : [], out = new Float32Array(g.nv), p = [0, 0, 0];
  for (let v = 0; v < g.nv; v++) {
    p[0] = gpos0[3 * v]; p[1] = gpos0[3 * v + 1]; p[2] = gpos0[3 * v + 2];
    out[v] = keepDistance(env, p, fr, rest);
  }
  return out;
}
// the textures' share per grid vertex (height.js mask): 0 within KEEP.gap of an attachment, 1 from KEEP.gap + ramp
export function keepOutMask(env, g, gpos0) {
  const d = keepDistances(env, g, gpos0), mask = new Float32Array(g.nv);
  for (let v = 0; v < g.nv; v++) mask[v] = smooth((d[v] - KEEP.gap) / KEEP.ramp);
  return mask;
}

// ---- zones and stamps ----

// zones of the texture (height.js surfaceHeights): on both parts it runs on across the seam (the keyed bayonet closes
// in one position only); on one part, or two textures, each fades out over ZONE_FADE mm towards the seam
export const ZONE_FADE = 2.5;
function bunnyZones(env, prof) {
  if (!env.textured) return [];
  const sSeam = prof.rows.s[prof.seam], z = env.zone ?? "both", main = { ...env.tex };
  if (z === "lid") return [{ ...main, s0: sSeam, fade0: ZONE_FADE }];
  if (z === "lower") return [{ ...main, s1: sSeam, fade1: ZONE_FADE }];
  if (z === "two") return [{ ...main, s0: sSeam, fade0: ZONE_FADE }, { ...env.tex2, s1: sSeam, fade1: ZONE_FADE }];
  return [main];
}

// stamps (site/shared/texture/stamp.js): bevel and margin (mm), the gap they keep from the seam (mm), the ramp cap when
// the bunny has no texture; the front (-Y) is the angle -90°. A face is face mm across its eyes per mm of the head's
// radius (at face_size 100 %), its nose faceAt of the head's arc above the equator (round) or the seam (egg)
export const STAMP = { bevel: 0.5, margin: 1, fade: 0.6, gap: 1.5, ramp: 4, front: -Math.PI / 2, face: { round: 0.95, egg: 0.7 }, faceAt: { round: 0.18, egg: 0.42 } };
const FACE_UNITS = 53; // the faces' width in motif units (motifs.js: the eyes' outer edges)

// the stamps' heights and margins on the grid: {field: {hs, cover, ink}, notes (textWraps, textMissing, stampMoved,
// stampShrunk, stampTall), placed: [{what, s0, rows}]}. The text on the belly's front between the feet (the legs' hips,
// or the foot cone) and the seam, text_pos down from the seam; the face on the head's front, above the round head's chin
function bunnyStamps(T, env, prof, g, cache, fonts) {
  const st = env.stamps, rows = prof.rows, M = rows.s.length, sSeam = rows.s[prof.seam], sTip = rows.s[M - 1];
  const field = { hs: new Float32Array(g.nv), cover: new Float32Array(g.nv), ink: new Float32Array(g.nv) }, notes = new Set(), placed = [];
  cache.stamps ??= new Map();
  const rasters = (key, make) => {
    if (!cache.stamps.has(key)) {
      if (cache.stamps.size > 12) cache.stamps.clear();
      cache.stamps.set(key, T.stampRasters(make(), STAMP));
    }
    return cache.stamps.get(key);
  };
  const sAt = (z) => { for (let i = 0; i < M; i++) if (rows.z[i] >= z) return rows.s[i]; return sTip; };
  if (st.text) {
    const font = fonts?.[st.font];
    if (!font) throw new Error(`font "${st.font}" not loaded`);
    const lo = Math.max(rows.s[prof.tangent], env.feet ? sAt(env.foot.az + 2) : env.legs ? sAt(env.leg.a + env.leg.hip_top + 2) : 0), hi = sSeam - STAMP.gap;
    const shapeAt = (size) => T.textShape(font, st.text, { size }), shape = shapeAt(st.size);
    if (shape.missing.length) notes.add("textMissing");
    let size = st.size, R = null;
    if (shape.polys.length) {
      for (let k = 0; k < 4; k++) { // too tall for the belly: smaller, down to 3 mm, else left out
        R = rasters(JSON.stringify(["text", st.font, st.text, size]), () => [{ level: 1, polys: shapeAt(size).polys }]);
        const [below, above] = T.stampReach(R), grow = R.margin + R.fade + 0.2;
        if (above + below <= hi - lo) break;
        size = Math.floor(10 * size * Math.min(0.97, (hi - lo - 2 * grow) / (above + below - 2 * grow))) / 10;
        R = null;
        if (!(size >= 3)) break;
        notes.add("stampShrunk");
      }
      if (!R) notes.add("stampTall");
    }
    if (R) {
      const [below, above] = T.stampReach(R);
      let s0 = sSeam - STAMP.gap - above - st.pos * (hi - lo - above - below);
      if (s0 - below < lo) { s0 = lo + below; notes.add("stampMoved"); }
      const at = T.applyStamp(g, { rasters: R, height: st.height, place: "side", s0, turn: STAMP.front }, field.hs, field.cover, field.ink);
      placed.push({ what: "text", s0, rows: at });
      let r0 = 0;
      for (let i = 1; i < M; i++) if (rows.s[i] >= s0) { r0 = rows.r[i]; break; }
      if ((shape.width * size) / st.size + 2 * STAMP.margin > Math.PI * r0) notes.add("textWraps");
    }
  }
  if (st.face) {
    const rHead = env.style === "round" ? env.rH : env.b, unit = (STAMP.face[env.style] * st.fsize * rHead) / FACE_UNITS;
    const R = rasters(JSON.stringify(["face", st.face, unit]), () => T.motifLayers(st.face).map((l) => ({
      level: l.level, polys: T.transformPolys(l.polys, [unit, 0, 0, unit, 0, 0]) })));
    const [below] = T.stampReach(R), sEq = rows.s[prof.equator];
    const s0 = Math.max(sEq + STAMP.faceAt[env.style] * (sTip - sEq), sEq + below + (env.style === "egg" ? STAMP.gap : 0.5));
    placed.push({ what: st.face, s0, rows: T.applyStamp(g, { rasters: R, height: st.height, place: "side", s0, turn: STAMP.front }, field.hs, field.cover, field.ink) });
  }
  return { field, notes: [...notes], placed };
}

// ---- build sheet ----

// the build sheet's lines on the surface (bunny.js bunnyBuildSheet's extra.surface) and its ramp cap (extra.ramp):
// texture and zones, keep-outs, credits, text and face. texName(id): a texture's name in the sheet's language; names:
// {font, credit, face, kind (procedural | pattern | map | image), source (a map's name at its source)}: (id) => text
export function bunnySheetSurface(env, t, texName = (id) => id, names = {}) {
  const nm = (f, id) => (names[f] ? names[f](id) : id), st = env.stamps, tex = env.tex;
  const out = ["", tex ? t("bunny.sheetTexture", { name: texName(tex.texture), n: tex.N, c: tex.cell, a: tex.amp, s: tex.slant }) : t("bunny.sheetSmooth")];
  if (tex) {
    const zone = { lid: t("bunny.sheetZoneLid"), lower: t("bunny.sheetZoneLower"), both: t("bunny.sheetZoneBoth"),
      two: env.tex2 ? t("bunny.sheetZoneTwo", { name: texName(env.tex2.texture), n: env.tex2.N }) : "" }[env.zone];
    const keep = t(env.legs ? (env.tail ? "bunny.sheetKeepOutLegsTail" : "bunny.sheetKeepOutLegs") : env.feet && env.tail ? "bunny.sheetKeepOutAll"
      : env.feet ? "bunny.sheetKeepOutFeet" : env.tail ? "bunny.sheetKeepOutTail" : "bunny.sheetKeepOutEars");
    out.push("", [zone, keep].filter(Boolean).join(" "));
    const used = [...new Set([tex.texture, ...(env.tex2 ? [env.tex2.texture] : [])])], of = (k) => used.filter((id) => nm("kind", id) === k);
    if (of("pattern").length) out.push("", t("bunny.sheetPatternCredit", { names: of("pattern").map(texName).join(", ") }));
    if (of("map").length) out.push("", t("bunny.sheetMapCredit", { names: of("map").map(texName).join(", "), sources: of("map").map((id) => nm("source", id)).join(", ") }));
    if (of("image").length) out.push("", t("bunny.sheetImage"));
  }
  if (st) {
    out.push("");
    if (st.text) out.push(`- ${t("bunny.sheetText", { text: st.text.replace(/\n/g, " / "), font: nm("font", st.font), size: st.size })}`);
    if (st.face) out.push(`- ${t("bunny.sheetFace", { name: nm("face", st.face), w: STAMP.face[env.style] * st.fsize * (env.style === "round" ? env.rH : env.b) })}`);
    out.push(`- ${t("bunny.sheetRelief", { a: st.height })}`);
    if (st.text) out.push(`- ${t("bunny.sheetFontCredit", { credit: nm("credit", st.font) })}`);
  }
  return { surface: out, ramp: env.skinned ? tex?.ramp ?? STAMP.ramp : undefined };
}

// ---- the textured parts ----

// a mesh with per-vertex fields as a manifold (MF: manifold-3d's {Manifold, Mesh}); props: Float32Arrays per vertex
function toManifold(MF, { pos, tri }, props) {
  const nv = pos.length / 3, np = 3 + props.length, vp = new Float32Array(nv * np);
  for (let v = 0; v < nv; v++) {
    vp[v * np] = pos[3 * v]; vp[v * np + 1] = pos[3 * v + 1]; vp[v * np + 2] = pos[3 * v + 2];
    for (let k = 0; k < props.length; k++) vp[v * np + 3 + k] = props[k][v];
  }
  const mesh = new MF.Mesh({ numProp: np, vertProperties: vp, triVerts: tri instanceof Uint32Array ? tri : Uint32Array.from(tri) });
  mesh.merge();
  return new MF.Manifold(mesh);
}
// a manifold's mesh with its vertices merged again (manifold splits them where the properties differ): {pos, tri,
// skin: {t0, t1}, t, ink}: the skin's triangles (property 5 at 1 on all three corners) last, the fields per vertex
// (their largest value over the split copies: the skin's)
function fromManifold(man) {
  const m = man.getMesh(), np = m.numProp, nvRaw = m.vertProperties.length / np, VP = m.vertProperties;
  const to = new Int32Array(nvRaw).map((_, i) => i);
  for (let i = 0; i < m.mergeFromVert.length; i++) to[m.mergeFromVert[i]] = m.mergeToVert[i];
  for (let v = 0; v < nvRaw; v++) { let w = to[v]; while (to[w] !== w) w = to[w]; to[v] = w; }
  const id = new Int32Array(nvRaw).fill(-1);
  let nv = 0;
  for (let v = 0; v < nvRaw; v++) if (to[v] === v) id[v] = nv++;
  const pos = new Float64Array(3 * nv), t = new Float32Array(nv), ink = new Float32Array(nv);
  for (let v = 0; v < nvRaw; v++) {
    const k = id[to[v]];
    if (to[v] === v) for (let c = 0; c < 3; c++) pos[3 * k + c] = VP[v * np + c];
    t[k] = Math.max(t[k], VP[v * np + 3]);
    ink[k] = Math.max(ink[k], VP[v * np + 4]);
  }
  const ntri = m.triVerts.length / 3, isSkin = new Uint8Array(ntri);
  let nSkin = 0;
  for (let f = 0; f < ntri; f++) {
    const [a, b, c] = [m.triVerts[3 * f], m.triVerts[3 * f + 1], m.triVerts[3 * f + 2]];
    if (VP[a * np + 5] > 0.5 && VP[b * np + 5] > 0.5 && VP[c * np + 5] > 0.5) { isSkin[f] = 1; nSkin++; }
  }
  const tri = new Uint32Array(3 * ntri);
  let o = 0, os = ntri - nSkin;
  for (let f = 0; f < ntri; f++) {
    const at = isSkin[f] ? os++ : o++;
    for (let c = 0; c < 3; c++) tri[3 * at + c] = id[to[m.triVerts[3 * f + c]]];
  }
  return { pos, tri, skin: { t0: ntri - nSkin, t1: ntri }, t, ink };
}

// a mesh {pos, tri, skin, t, ink} with another {pos, tri} appended (fields 0 there; the skin's range stays)
function appendMesh(m, extra) {
  const nv = m.pos.length / 3, pos = new Float64Array(m.pos.length + extra.pos.length), tri = new Uint32Array(m.tri.length + extra.tri.length);
  pos.set(m.pos);
  pos.set(extra.pos, m.pos.length);
  tri.set(m.tri);
  for (let i = 0; i < extra.tri.length; i++) tri[m.tri.length + i] = extra.tri[i] + nv;
  const grow = (f) => { const out = new Float32Array(pos.length / 3); out.set(f); return out; };
  return { ...m, pos, tri, t: grow(m.t), ink: grow(m.ink) };
}

// a skinned part with its attachments (att: {add: [mesh], sub: [mesh], trim: mesh}, meshes {pos, tri}):
// (part ∪ (add − trim)) − sub, in manifold. fields: {t, ink} per vertex of the part (the skin's, 0 elsewhere)
function attach(MF, part, fields, att) {
  const nv = part.pos.length / 3, skin = new Float32Array(nv);
  for (let v = part.skin.v0; v < part.skin.v1; v++) skin[v] = 1;
  if (!att.add.length && !att.sub.length) return { pos: part.pos, tri: part.tri, skin: { t0: part.skin.t0, t1: part.skin.t1 }, t: fields.t, ink: fields.ink };
  const zero = (m) => { const z = new Float32Array(m.pos.length / 3); return [z, z, z]; };
  const live = [];
  const keep = (x) => (live.push(x), x);
  try {
    let res = keep(toManifold(MF, part, [fields.t, fields.ink, skin]));
    if (att.add.length) {
      let extra = keep(toManifold(MF, att.add[0], zero(att.add[0])));
      for (const a of att.add.slice(1)) extra = keep(extra.add(keep(toManifold(MF, a, zero(a)))));
      if (att.trim) extra = keep(extra.subtract(keep(toManifold(MF, att.trim, zero(att.trim)))));
      res = keep(res.add(extra));
    }
    for (const s of att.sub) res = keep(res.subtract(keep(toManifold(MF, s, zero(s)))));
    if (res.status() !== "NoError" && res.status() !== 0) throw new Error(`mesh boolean: ${res.status()}`);
    return fromManifold(res);
  } finally {
    for (const x of live) x.delete();
  }
}

// both parts with the skin (env.tex in its zones, env.stamps on top) and their attachments. base: {lower, lid:
// {kept, loop (bunnyRemainder), att: {add, sub, trim}, legs (lower: the legs as they print, appended; or null)}}; T: the
// texture library; MF: manifold-3d; cache: an object kept
// between calls (the grid of one bunny shape, its keep-outs, the stamps' rasters); fonts: {id: glyph data} for a text.
// One grid for both parts, so their seam rows are the same points. Returns {lower, lid: {pos, tri, skin: {t0, t1}, t,
// ink}, h, g, prof, notes, placed}
export function bunnyTexturedParts(T, MF, env, base, L = 0.35, cache = {}, fonts = null) {
  const profKey = JSON.stringify([env.style, env.H, env.b, env.zs, env.a1, env.tht, env.rN, env.zN, env.rH, env.zE, env.a3, L]);
  if (cache.profKey !== profKey) Object.assign(cache, { profKey, prof: bunnyProfile(env, L), key: null });
  // the grid keeps all its columns where a texture lies (skin.js ringGrid keep), so it depends on the zones as well
  const zones = bunnyZones(env, cache.prof), keep = T.texturedRows(cache.prof.rows, zones, T.TEXTURES);
  const key = profKey + T.keepKey(keep);
  if (cache.key !== key) {
    const { prof } = cache, g = T.ringGrid(prof.rows, L, { keep });
    Object.assign(cache, {
      key, g, edges: T.crossEdges(g, T.gridTriangles(g)), gpos0: T.gridPositions(g),
      lowerTri: T.gridTriangles(g, 0, prof.seam), lidTri: T.gridTriangles(g, prof.seam, prof.tip), maskKey: null,
    });
  }
  const { prof, g, edges } = cache, { seam, tip } = prof;
  const maskKey = JSON.stringify([env.feet, env.legs && [env.leg.xs, env.leg.Rk, env.leg.a, env.leg.hip_top], env.tail, env.tail_part, env.tail_c, env.ear_at, env.ear_splay, env.ear_L,
    env.ear_W, env.ear_wb, env.ear_shift, env.ear_sink, env.fold, env.fold_at]);
  if (cache.maskKey !== maskKey) Object.assign(cache, { maskKey, mask: keepOutMask(env, g, cache.gpos0) });
  const stamps = env.stamps ? bunnyStamps(T, env, prof, g, cache, fonts) : null;
  const { h, t } = T.surfaceHeights(g, { zones, mask: cache.mask, stamps: stamps?.field, ramp: env.tex?.ramp ?? STAMP.ramp },
    seam, edges, { textures: T.TEXTURES });
  const gpos = T.gridPositions(g, h), ink = stamps?.field.ink ?? null;
  const pieces = {
    lower: T.assembleRevolved({ kept: base.lower.kept, g, gpos, tri: cache.lowerTri, i0: 0, i1: seam,
      joints: [{ loop: base.lower.loop, row: seam, facing: 1 }], fans: [{ row: 0, z: 0, facing: -1 }] }),
    lid: T.assembleRevolved({ kept: base.lid.kept, g, gpos, tri: cache.lidTri, i0: seam, i1: tip,
      joints: [{ loop: base.lid.loop, row: seam, facing: -1 }] }),
  };
  const out = { h, g, prof, notes: stamps?.notes ?? [], placed: stamps?.placed ?? [] };
  for (const part of ["lower", "lid"]) {
    const m = pieces[part], nv = m.pos.length / 3, first = part === "lid" ? g.start[seam] : 0;
    const fields = { t: new Float32Array(nv), ink: new Float32Array(nv) };
    for (let v = m.skin.v0; v < m.skin.v1; v++) {
      fields.t[v] = t[first + v - m.skin.v0];
      if (ink) fields.ink[v] = ink[first + v - m.skin.v0];
    }
    const res = attach(MF, m, fields, base[part].att), P = res.pos;
    // manifold keeps float32 points: the bed and the split plane back to their exact heights (the lid prints on its rim)
    for (let i = 2; i < P.length; i += 3) if (Math.abs(P[i] - env.zs) < 2e-5) P[i] = env.zs; else if (Math.abs(P[i]) < 2e-5) P[i] = 0;
    if (part === "lower" && base.lower.legs) { // the legs (float32 points: their bed back on z = 0)
      const legs = { pos: Float64Array.from(base.lower.legs.pos, (v, i) => (i % 3 === 2 && Math.abs(v) < 2e-5 ? 0 : v)), tri: base.lower.legs.tri };
      out[part] = appendMesh(res, legs);
    } else out[part] = res;
  }
  return out;
}

// the textured parts in their colours (P: bunnyPaint; T with paint.js): the skin cut along the edges of the text and
// the face (their ink at 0.5) and of the relief (the texture's value at P.edge), as egg.js eggPaint; the legs' pads (the
// triangles beyond the soles, P.sole) in P.pads. Returns {lower, lid: {mesh: {pos, tri, skin}, states, taken, layers}}
// (states per triangle, 0 = filament 1; null: all filament 1)
export const PAINT_SPECK = 0.5;
export function bunnyPaintParts(T, P, parts) {
  const out = {};
  for (const part of ["lower", "lid"]) {
    const m = parts[part], ground = part === "lid" ? P.lid : 1, layers = [];
    const ink = P.stamps || ground, relief = P.relief || ground;
    if (ink !== ground && m.ink) layers.push({ c: m.ink, tau: 0.5, state: ink });
    if (relief !== ground && m.t) layers.push({ c: m.t, tau: P.edge, state: relief, speck: PAINT_SPECK });
    if (!layers.length) out[part] = { mesh: m, states: ground > 1 ? new Uint8Array(m.tri.length / 3).fill(ground) : null };
    else {
      const r = T.paintRegions(m, ground, layers), n = r.states.length, sk = m.skin;
      let t0 = 0;
      while (t0 < n && r.origin[t0] < sk.t0) t0++;
      let t1 = t0;
      while (t1 < n && r.origin[t1] < sk.t1) t1++;
      for (let f = 0; f < n; f++) if (r.states[f] === 1) r.states[f] = 0;
      out[part] = { mesh: { pos: r.pos, tri: r.tri, skin: { t0, t1 } }, states: r.states, taken: r.taken, specks: r.specks,
        layers: layers.map((l, i) => ({ ...l, c: r.fields[i] })) };
    }
    if (part === "lower" && P.pads > 1 && P.sole !== null) {
      const o = out[part], flags = padFlags(P.sole, o.mesh.pos, o.mesh.tri);
      if (flags.some((x) => x)) {
        o.states ??= new Uint8Array(flags.length);
        for (let f = 0; f < flags.length; f++) if (flags[f]) o.states[f] = P.pads;
      }
    }
  }
  return out;
}
