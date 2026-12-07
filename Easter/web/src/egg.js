// Parametric Easter egg: a port of the SolidCraft model (Easter/solidcraft/easter_egg.sc, built by
// Easter/solidcraft/egg_gen) with the same equations and names. Two half-ellipses meet at the widest point, the split
// plane z = zs; the lower half carries a collar with three L-grooves (entry slot, turn, detent bump, end stop), the lid
// three pins inside its bore: it locks clockwise seen from above. Pattern "fins": the shell becomes a core (b - d) with
// nf twisted fins out to the envelope (b); inside the cap radius rcap the fins merge into a smooth cap.
// Frame: egg axis = Z, foot on z = 0, the lid modelled closed (pin 1 at phi = 0). Print poses: the lower half as
// modelled (on its foot), the lid on its rim (translated by -zs).
// Spec: Easter/spec/egg_params.json, equations: Easter/spec/egg_spec.md. Runs in the page's worker and in Node
// (replicad passed in as R).
const deg = Math.PI / 180;

// most a facet vertex moves out beyond facet_depth to keep the faces' chord sag outside the smooth egg (mm): 4 times
// the sag of the seam polygon (N corners on radius b). Over the range the move measured up to 3.7 times that
// (egg_texture_check checks the bound); the texture worker reports the true size
export const facetClearBound = (b, N) => 4 * b * (1 - Math.cos(Math.PI / N)) + 0.03;

// derived sizes, without the geometry kernel (names as in the .sc). inputs: height, width (%), split (%), wall,
// pattern (smooth | fins | texture | facets), fins, twist (deg), fin_width, depth, texture, tex_size, tex_height,
// tex_slant, tex_invert, tex_map, tex_ramp (0: raise only), tex_zone (both | lid | lower | two), texture2, facet_size,
// facet_depth, facet_invert, text, text_font, text_size, motif, motif_size, motif_count, stamp_place (lid | lower),
// stamp_pos (%), stamp_height, tip, tip_size
export function eggEnv(spec, inputs) {
  const s = spec.shape;
  const H = inputs.height, k = inputs.width / 100, sp = inputs.split / 100, t = inputs.wall;
  const finned = inputs.pattern === "fins";
  const d = finned ? inputs.depth : 0;
  const ta = Math.tan(s.aov * deg);
  const b = (k * H) / 2, zs = sp * H, a1 = zs, a2 = H - zs, R0 = b - d;
  // foot: tangent cones at aov on the envelope (b) and on the core (R0)
  const tht = Math.atan(b / (a1 * ta)), rt = b * Math.sin(tht), zt = zs - a1 * Math.cos(tht), rf = rt - zt * ta;
  const thtc = Math.atan(R0 / (a1 * ta)), rtc = R0 * Math.sin(thtc), ztc = zs - a1 * Math.cos(thtc), rfc = rtc - ztc * ta;
  // bayonet
  const hb = s.hc + s.cz, A2 = a2 - t, B2 = R0 - t;
  const rb = B2 * Math.sqrt(1 - (hb / A2) ** 2), thb = Math.acos(-hb / A2);
  const ro = rb - s.cr, ri = ro - s.tc, rg = rb - s.hp - s.cg;
  const A1 = a1 - t, B1 = R0 - t;
  const thc = Math.atan(A1 / B1) + Math.asin((ri - s.hw) / Math.hypot(A1, B1));
  const thi = 2 * Math.atan(A2 / B2);
  const dp = s.wp / 2 / rb, de = (s.wp / 2 + s.cs) / ro, dst = s.cs / ro; // radians
  const zlb = zs + s.zp - s.hpz / 2 + s.cg - s.cz, hlb = s.hpz - 2 * s.cg + 2 * s.cz;
  const rdc = rb - s.hp + s.di - s.rd, phid = dp + (s.rd + s.dg) / rdc;
  // fins: at most cap_max of the core radius for the cap. Twist rate tau = tw / H: the fin side faces lean atan(r tau),
  // at most aov at the widest point (r = b); the leading edge of a fin on the lower half (its descending side face
  // meets the envelope, whose slope dr/dz is 1 on the foot cone) leans atan(sqrt(slope^2 + (r tau)^2)), at most acl:
  // steepest near the top of the foot cone, so sample the envelope from there (theta = tht) to the widest point
  const wf = inputs.fin_width, gf = s.gf;
  const nfMax = 3 * Math.floor((2 * Math.PI * s.cap_max * R0) / (wf + gf) / 3);
  const nf = Math.max(3, Math.min(inputs.fins, nfMax));
  const tc = Math.tan(s.acl * deg);
  let tau = ta / b;
  for (let i = 0; i <= 90; i++) {
    const th = tht + ((Math.PI / 2 - tht) * i) / 90, slope = (b * Math.cos(th)) / (a1 * Math.sin(th));
    tau = Math.min(tau, Math.sqrt(Math.max(0, tc * tc - slope * slope)) / (b * Math.sin(th)));
  }
  const twMax = (H * tau) / deg;
  const tw = Math.sign(inputs.twist) * Math.min(Math.abs(inputs.twist), Math.floor(twMax));
  const rcap = (nf * (wf + gf)) / (2 * Math.PI), xi = Math.sqrt(rcap ** 2 - wf ** 2 / 4), af = (2 * Math.PI) / nf;
  // texture (on the smooth egg, site/shared/texture): N cells around (a multiple of 3, so it lines up across the seam in
  // all three lock positions), about tex_size wide at the widest point; the egg grows by up to tex_height outwards
  // A vector pattern's tile is scale sizes wide (egg_params.json texture.scale, from patterns.js): N counts its tiles,
  // at least 9 sizes around
  const textured = inputs.pattern === "texture";
  const texScale = (id) => spec.parameters.texture.scale?.[id] ?? 1;
  const texN = (id) => {
    const sc = texScale(id);
    return 3 * Math.max(Math.ceil(3 / sc), Math.round((2 * Math.PI * b) / (sc * (inputs.tex_size ?? 6)) / 3));
  };
  const N = texN(inputs.texture);
  const tex = textured ? {
    texture: inputs.texture, N, cell: (2 * Math.PI * b) / N, amp: inputs.tex_height, slant: inputs.tex_slant,
    invert: Boolean(inputs.tex_invert), map: inputs.tex_map, ramp: inputs.tex_ramp > 0 ? inputs.tex_ramp : Infinity,
  } : null;
  // zones: the texture on the whole egg, on one half, or a second texture on the lower half (same size and height)
  const zone = textured ? inputs.tex_zone ?? "both" : null;
  const tex2 = zone === "two" ? {
    ...tex, texture: inputs.texture2, N: texN(inputs.texture2), cell: (2 * Math.PI * b) / texN(inputs.texture2),
  } : null;
  // stamps (site/shared/texture/stamp.js): a text, motifs around, a rosette on the lid's tip; on smooth and textured
  // eggs. They stand on the texture's ground (0, or its height when inverted)
  const text = textured || inputs.pattern === "smooth" ? String(inputs.text ?? "").trim() : "";
  const motif = textured || inputs.pattern === "smooth" ? (inputs.motif ?? "none") : "none";
  const tip = textured || inputs.pattern === "smooth" ? (inputs.tip ?? "none") : "none";
  const stamps = text || motif !== "none" || tip !== "none" ? {
    text, font: inputs.text_font, size: inputs.text_size, motif: motif === "none" ? null : motif, msize: inputs.motif_size,
    count: inputs.motif_count, place: inputs.stamp_place, pos: inputs.stamp_pos / 100, height: inputs.stamp_height,
    tip: tip === "none" ? null : tip, tsize: inputs.tip_size,
  } : null;
  // how far the surface stands out of the smooth egg: around (texture, stamps on its ground) and at the lid's tip
  const surfAmp = textured || stamps
    ? Math.max(tex?.amp ?? 0, stamps && (stamps.text || stamps.motif) ? (tex?.invert ? tex.amp : 0) + stamps.height : 0) : null;
  const tipAmp = stamps?.tip ? stamps.height : 0;
  // facets (site/shared/texture/facets.js): N corners on the seam ring (a multiple of 3), about facet_size apart; the
  // cells sink (rise) by up to facet_depth; every vertex moves out by the depth plus the faces' chord sag, so the egg
  // grows by up to amp (a bound here; eggFacetedParts measures it)
  const faceted = inputs.pattern === "facets";
  const NF = 3 * Math.max(4, Math.round((2 * Math.PI * b) / (inputs.facet_size ?? 8) / 3));
  const fac = faceted ? {
    N: NF, edge: (2 * Math.PI * b) / NF, depth: inputs.facet_depth, invert: Boolean(inputs.facet_invert),
    amp: inputs.facet_depth + facetClearBound(b, NF),
  } : null;
  // colours (site/shared/texture/paint.js): filaments 1-4 for the lid's ground, the texture's raised areas and the text
  // and motifs (0: their half's ground); edge: the share of the texture's height from which it takes its colour. The
  // lower half's ground is filament 1. filaments: every filament the egg uses
  const fil = (v, lo) => Math.max(lo, Math.min(4, Math.round(Number(v) || 0)));
  const paint = {
    lid: fil(inputs.lid_filament ?? 1, 1), relief: textured ? fil(inputs.relief_filament, 0) : 0,
    stamps: stamps ? fil(inputs.stamp_filament, 0) : 0, edge: (inputs.colour_edge ?? 50) / 100,
  };
  paint.filaments = [...new Set([1, paint.lid, paint.relief, paint.stamps].filter((f) => f > 0))].sort((x, y) => x - y);
  return {
    textured, tex, faceted, fac, zone, tex2, stamps, surfAmp, tipAmp, paint, skinned: textured || faceted || Boolean(stamps),
    ...inputs, shape: s, H, k, sp, t, finned, d, b, zs, a1, a2, R0, tht, rt, zt, rf, thtc, rtc, ztc, rfc, hb, A2, B2, rb, thb,
    ro, ri, rg, A1, B1, thc, thi, dp, de, dst, zlb, hlb, rdc, phid, wf, gf, nf, nfMax, twMax, tw, rcap, xi, af, zf: s.zf,
    rim: R0 - rb - s.ce, // lid rim beside the bore chamfer
  };
}

// [] when the egg can be built, else reasons: "wall" (the lid rim beside the bore would be thinner than min_wall)
export function eggProblems(env) {
  return env.rim < env.shape.min_wall ? ["wall"] : [];
}

// inputs the egg had to lower: "fins" (the count to nfMax at this size), "twist" (to the overhang limits, twMax)
export function eggNotes(env) {
  if (!env.finned) return [];
  const out = [];
  if (env.nf < env.fins) out.push("fins");
  if (Math.abs(env.tw) < Math.abs(env.twist)) out.push("twist");
  return out;
}

// ---- geometry ----

// raw OpenCascade booleans, without replicad's UnifySameDomain clean-up: on the twisted fins the clean-up costs as much
// as the boolean itself (Node, default egg: 7 s instead of 16 s per half); the faces stay split, which the mesh ignores.
// The arguments are kept (clone nothing).
function bop(R, cls, a, b) {
  const oc = R.getOC(), op = new oc[cls](), la = new oc.NCollection_List_TopoDS_Shape(), lb = new oc.NCollection_List_TopoDS_Shape();
  const range = new oc.Message_ProgressRange();
  la.Append(a.wrapped);
  lb.Append(b.wrapped);
  op.SetArguments(la);
  op.SetTools(lb);
  op.SetUseOBB(true);
  op.Build(range);
  const failed = op.HasErrors() || !op.IsDone();
  const shape = failed ? null : R.cast(op.Shape());
  for (const o of [op, la, lb, range]) o.delete();
  if (!shape) throw new Error(`${cls.slice(11)} failed`);
  return shape;
}
const fuse = (R, a, b) => bop(R, "BRepAlgoAPI_Fuse", a, b);
const cut = (R, a, b) => bop(R, "BRepAlgoAPI_Cut", a, b);
const common = (R, a, b) => bop(R, "BRepAlgoAPI_Common", a, b);
// disjoint tools in one boolean
const group = (R, shapes) => R.makeCompound(shapes);

// an r-z profile revolved about Z: start point, then segments [r, z] (line) or [[r, z], B, A] (arc of the ellipse with
// semi-axes B (radial) and A (axial) centred on the split plane, counter-clockwise in the r-z plane, under 180°)
const ARC_SWEEP = true;
function profile(R, start, segs) {
  let pen = R.draw(start);
  for (const sg of segs) pen = typeof sg[0] === "number" ? pen.lineTo(sg) : pen.ellipseTo(sg[0], sg[1], sg[2], 0, false, ARC_SWEEP);
  return pen.close().sketchOnPlane("XZ");
}
const revolve = (R, start, segs) => profile(R, start, segs).revolve([0, 0, 1]);
// the profile revolved from angle a0 to a1 (radians, a1 - a0 < 180°) about Z
function sector(R, start, segs, a0, a1) {
  const A = (a1 - a0) / deg;
  const solid = profile(R, start, segs).revolve([0, 0, 1], { angle: A });
  const bb = solid.boundingBox.bounds;
  const ccw = bb[1][1] > -bb[0][1]; // which way the revolve turned
  return solid.rotate((ccw ? a0 : a1) / deg, [0, 0, 0], [0, 0, 1]);
}
const turned = (shape, a) => (a === 0 ? shape : shape.clone().rotate(a / deg, [0, 0, 0], [0, 0, 1]));
const pt = (r, a) => [r * Math.cos(a), r * Math.sin(a)];

// lower core: ellipse (R0, a1) with its foot cone; the collar on top
function lowerCore(R, env) {
  const { zs, a1, R0, rfc, rtc, ztc, ri, ro, shape: s } = env, hc = s.hc;
  const body = revolve(R, [0, zs], [[0, 0], [rfc, 0], [rtc, ztc], [[R0, zs], R0, a1]]);
  return fuse(R, body, revolve(R, [ri, zs - 0.5], [[ro, zs - 0.5], [ro, zs + hc - s.cc], [ro - s.cc, zs + hc], [ri, zs + hc]]));
}
// lid core: ellipse (R0, a2)
const lidCore = (R, env) => revolve(R, [0, env.H], [[0, env.zs], [env.R0, env.zs], [[0, env.H], env.R0, env.a2]]);
// envelope halves (b, with the envelope's foot cone below)
const lowerEnvelope = (R, env) => revolve(R, [0, env.zs], [[0, 0], [env.rf, 0], [env.rt, env.zt], [[env.b, env.zs], env.b, env.a1]]);
const upperEnvelope = (R, env) => revolve(R, [0, env.H], [[0, env.zs], [env.b, env.zs], [[0, env.H], env.b, env.a2]]);

// the fin profile: the cap circle rcap with nf fins of width wf out to b + 1 (one closed outline), swept from z = zf
// up to H - zf with the twist tw over H (fin 1 along +X at z = zf, as in the .sc)
export function makeFinStar(R, env) {
  const { nf, wf, xi, rcap, af, b, zf, H, tw } = env;
  const turn = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  let pen = R.draw([xi, -wf / 2]);
  for (let i = 0; i < nf; i++) {
    const a = i * af;
    pen = pen.lineTo(turn([b + 1, -wf / 2], a)).lineTo(turn([b + 1, wf / 2], a)).lineTo(turn([xi, wf / 2], a));
    const end = turn([xi, -wf / 2], a + af);
    pen = i === nf - 1 ? pen.threePointsArcTo([xi, -wf / 2], pt(rcap, a + af / 2)) : pen.threePointsArcTo(end, pt(rcap, a + af / 2));
  }
  const L = H - 2 * zf;
  const sk = pen.done().sketchOnPlane("XY", zf);
  return tw === 0 ? sk.extrude(L) : sk.extrude(L, { twistAngle: (tw * L) / H });
}

// the lower half (frame of the egg, standing on its foot). star: the fin solid (makeFinStar) for pattern "fins".
// Order (the result is the same set as the .sc's): core and collar, bayonet, fins, cavity last (it also clears the
// fins' cap column inside the core); the bayonet lies above the split, the fins below it
export function makeLower(R, env, star = null) {
  const s = env.shape, zs = env.zs, hc = s.hc;
  let body = lowerCore(R, env);
  // bayonet: leg (the pin's profile grown by the clearances, out to ro + 1) from the end stop to beyond the entry slot,
  // entry slot from the groove floor up through the collar top, detent bump on the groove floor; np of each
  const { rg, rb, ro, dp, dst, de, zlb, hlb, rdc, phid } = env;
  const lock = s.lock * deg, zp = zs + s.zp, K = ro + 1 - rb + s.hp;
  const leg = sector(R, [rg, zp - s.hpz / 2 + s.cg - s.cz], [[rg, zp + s.hpz / 2 - s.cg + s.cz], [ro + 1, zp + s.hpz / 2 + K + s.cz],
    [ro + 1, zp - s.hpz / 2 - K - s.cz]], -(dp + dst), lock + de);
  const slot = R.draw(pt(rg, lock - de)).lineTo(pt(ro + 1, lock - de)).threePointsArcTo(pt(ro + 1, lock + de), pt(ro + 1, lock))
    .lineTo(pt(rg, lock + de)).threePointsArcTo(pt(rg, lock - de), pt(rg, lock)).close().sketchOnPlane("XY", zlb).extrude(zs + hc + 1 - zlb);
  const bump = R.makeCylinder(s.rd, hlb, [rdc * Math.cos(phid), rdc * Math.sin(phid), zlb], [0, 0, 1]);
  const turns = Array.from({ length: s.np }, (_, i) => (i * 2 * Math.PI) / s.np);
  body = cut(R, body, group(R, turns.map((a) => turned(leg, a))));
  body = cut(R, body, group(R, turns.map((a) => turned(slot, a))));
  body = fuse(R, body, group(R, turns.map((a) => turned(bump, a))));
  if (env.finned) body = fuse(R, body, common(R, lowerEnvelope(R, env), star));
  // cavity: ellipse (B1, A1) from the bottom pole to thc, then 45° to the collar's inner wall, open at the top
  const { B1, A1, thc, ri } = env;
  return cut(R, body, revolve(R, [B1 * Math.sin(thc), zs - A1 * Math.cos(thc)],
    [[ri, zs - s.hw], [ri, zs + hc + 1], [0, zs + hc + 1], [0, zs - A1], [[B1 * Math.sin(thc), zs - A1 * Math.cos(thc)], B1, A1]]));
}

// the lid (frame of the egg, closed). star: as for makeLower
export function makeLid(R, env, star = null) {
  const s = env.shape, { zs, A2, B2, thi, rb, hb } = env;
  let body = lidCore(R, env);
  if (env.finned) body = fuse(R, body, common(R, upperEnvelope(R, env), star));
  // hollow: bore with the entry chamfer, cavity ellipse (B2, A2) from the bore top to thi, 45° cone to the apex
  const q = [B2 * Math.sin(thi), zs - A2 * Math.cos(thi)];
  body = cut(R, body, revolve(R, q, [[0, zs + A2], [0, zs - 1], [rb + s.ce + 1, zs - 1], [rb, zs + s.ce], [rb, zs + hb], [q, B2, A2]]));
  // pins: a trapezoid with 45° flanks, rooted pr inside the wall, over 2·dp about phi = 0; np of them
  const zp = zs + s.zp, { dp } = env;
  const pin = sector(R, [rb + s.pr, zp - s.hpz / 2 - s.hp - s.pr], [[rb - s.hp, zp - s.hpz / 2], [rb - s.hp, zp + s.hpz / 2],
    [rb + s.pr, zp + s.hpz / 2 + s.hp + s.pr]], -dp, dp);
  return fuse(R, body, group(R, Array.from({ length: s.np }, (_, i) => turned(pin, (i * 2 * Math.PI) / s.np))));
}

// one half ("lower" | "lid") in the frame of the egg, with its own fin solid (the page builds the halves in two workers)
export function makeHalf(R, env, part) {
  const star = env.finned ? makeFinStar(R, env) : null;
  const solid = part === "lower" ? makeLower(R, env, star) : makeLid(R, env, star);
  star?.delete();
  return solid;
}

// the fit test at the egg's own size (as Jan's test rings): the lower half's collar with FIT_BAND mm of shell below the
// split, the lid's rim up to FIT_TOP mm above the bore; in the frame of the egg. solid: the half (kept)
export const FIT_BAND = 5, FIT_TOP = 3;
export function fitRing(R, env, part, solid) {
  const big = env.b + 10;
  const box = part === "lower" ? R.makeBox([-big, -big, env.zs - FIT_BAND], [big, big, env.H + 1])
    : R.makeBox([-big, -big, env.zs - 1], [big, big, env.zs + env.hb + FIT_TOP]);
  const ring = common(R, solid, box);
  box.delete();
  return ring;
}

// ---- texture skin ----

// the smooth egg's outer surface (envelope b with its foot cone) as meridian rows for the texture skin
// (site/shared/texture/skin.js): foot ring to the lid's tip, at most L apart along the arc, with a row on the cone's
// top (tangent), on the seam and on the tip (r = 0). Returns {rows: {r, z, s, nr, nz, dr, dz}, tangent, seam, tip}.
// Displacement: radial (exact 45-degree rule, the foot ring stays on the bed, the seam row stays in the split plane), on
// the lid turning to the normal between 30 and 60 degrees of slope, so the tip moves along the axis
export function eggProfile(env, L) {
  const { b, zs, a1, a2, rf, rt, zt, tht } = env;
  const lc = Math.hypot(rt - rf, zt);
  const segs = [
    (t) => [rf + (rt - rf) * t, zt * t, zt / lc, -(rt - rf) / lc], // foot cone
    (t) => { // lower ellipse, from the cone's tangent point to the seam
      const th = tht + (Math.PI / 2 - tht) * t, nr = a1 * Math.sin(th), nz = -b * Math.cos(th), l = Math.hypot(nr, nz);
      return [b * Math.sin(th), zs - a1 * Math.cos(th), nr / l, nz / l];
    },
    (t) => { // lid ellipse, from the seam to the tip
      const ph = (Math.PI / 2) * t, nr = a2 * Math.cos(ph), nz = b * Math.sin(ph), l = Math.hypot(nr, nz);
      return [b * Math.cos(ph), zs + a2 * Math.sin(ph), nr / l, nz / l];
    },
  ];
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
  out.push([0, env.H, 0, 1, s0]); // the tip
  const M = out.length, rows = {};
  for (const k of ["r", "z", "nr", "nz", "s", "dr", "dz"]) rows[k] = new Float64Array(M);
  const seam = marks[2];
  out.forEach(([r, z, nr, nz, s], i) => {
    rows.r[i] = r; rows.z[i] = z; rows.nr[i] = nr; rows.nz[i] = nz; rows.s[i] = s;
    let w = 0;
    if (i > seam) { const e = Math.atan2(nz, nr) / deg; w = Math.min(1, Math.max(0, (e - 30) / 30)); w = w * w * (3 - 2 * w); }
    const dr = 1 - w + w * nr, dz = w * nz, l = Math.hypot(dr, dz);
    rows.dr[i] = dr / l; rows.dz[i] = dz / l;
  });
  rows.z[0] = 0; // the foot ring on the bed
  rows.r[seam] = b; rows.z[seam] = zs; rows.nr[seam] = 1; rows.nz[seam] = 0; // exact seam row
  return { rows, tangent: marks[1], seam, tip: M - 1 };
}

// which faces of a smooth half's OCC mesh the skin replaces, from a face's points (rz: r, z pairs): "skin" (all on the
// envelope: foot cone or lower ellipse, or the lid ellipse), "foot" (the bottom disc), "seam" (the flat ring in the
// split plane out to b: the lower half's top, the lid's rim), else "keep" (collar, bayonet, cavity, bore, pins)
export function eggSurface(env, part) {
  const { b, zs, a1, a2, rf, rt, zt } = env, tol = 0.005;
  const onEllipse = (r, z, A) => Math.abs(Math.hypot(r / b, (z - zs) / A) - 1) * Math.min(A, b) < tol;
  const onSkin = part === "lower"
    ? (r, z) => (z <= zt + tol && Math.abs(r - (rf + ((rt - rf) * z) / zt)) < tol) || (z >= zt - tol && z <= zs + tol && onEllipse(r, z, a1))
    : (r, z) => z >= zs - tol && onEllipse(r, z, a2);
  return (rz) => {
    let skin = true, foot = true, seam = true, rmax = 0;
    for (let q = 0; q < rz.length; q += 2) {
      const r = rz[q], z = rz[q + 1];
      skin &&= onSkin(r, z);
      foot &&= Math.abs(z) < tol;
      seam &&= Math.abs(z - zs) < tol;
      rmax = Math.max(rmax, r);
    }
    if (skin) return "skin";
    if (part === "lower" && foot) return "foot";
    if (seam && rmax > b - tol) return "seam";
    return "keep";
  };
}

// the OCC remainder of a smooth half (its mesh from solid.mesh(), with faceGroups): the "keep" faces welded, and their
// one boundary loop in the split plane. T: the texture library (site/shared/texture join.js), passed in as R is.
// OCC's mesh points are float32: the points in the split plane go back to the exact zs (else the lid, printed on its
// rim, would sit a few µm below the bed at zs = 67.2)
export function eggRemainder(T, env, mesh, half) {
  const kept = T.weldGroups(mesh, T.labelGroups(mesh, eggSurface(env, half)), ["keep"]), loops = T.boundaryLoops(kept);
  if (loops.length !== 1) throw new Error(`${half}: ${loops.length} boundary loops where the skin joins`);
  for (let i = 2; i < kept.pos.length; i += 3) if (Math.abs(kept.pos[i] - env.zs) < 1e-5) kept.pos[i] = env.zs;
  return { kept, loop: loops[0] };
}

// both halves with the texture skin (env.tex in its zones, env.stamps on top): base = {lower, lid: eggRemainder(...)};
// T: the texture library (skin.js, height.js, join.js, stamp.js, text.js, motifs.js, vector.js); cache: an object kept
// between calls (the grid of one egg shape, the stamps' rasters); fonts: {id: glyph data (fonts/<id>.json)} for a text.
// One grid for both halves, so their seam rows are the same points. Returns {lower, lid: {pos, tri}, h, t, g, prof,
// ink, notes, placed} (t: the texture's value and ink: the stamps' shapes per grid vertex, for colours)
export function eggTexturedParts(T, env, base, L = 0.35, cache = {}, fonts = null) {
  const key = JSON.stringify([env.H, env.k, env.sp, env.shape.aov, L]);
  if (cache.key !== key) {
    const prof = eggProfile(env, L), g = T.ringGrid(prof.rows, L);
    Object.assign(cache, {
      key, prof, g, edges: T.crossEdges(g, T.gridTriangles(g)),
      lowerTri: T.gridTriangles(g, 0, prof.seam), lidTri: T.gridTriangles(g, prof.seam, prof.tip),
    });
  }
  const { prof, g, edges } = cache, { seam, tip } = prof;
  const stamps = env.stamps ? eggStamps(T, env, prof, g, cache, fonts) : null;
  const { h, t } = T.surfaceHeights(g, { zones: eggZones(env, prof), stamps: stamps?.field, ramp: env.tex?.ramp ?? STAMP.ramp }, seam, edges,
    { textures: T.TEXTURES });
  const gpos = T.gridPositions(g, h);
  const lower = T.assembleRevolved({ kept: base.lower.kept, g, gpos, tri: cache.lowerTri, i0: 0, i1: seam,
    joints: [{ loop: base.lower.loop, row: seam, facing: 1 }], fans: [{ row: 0, z: 0, facing: -1 }] });
  const lid = T.assembleRevolved({ kept: base.lid.kept, g, gpos, tri: cache.lidTri, i0: seam, i1: tip,
    joints: [{ loop: base.lid.loop, row: seam, facing: -1 }] });
  return { lower, lid, h, t, ink: stamps?.field.ink ?? null, g, prof, notes: stamps?.notes ?? [], placed: stamps?.placed ?? [] };
}

// zones of the texture (height.js surfaceHeights): different halves fade out over ZONE_FADE mm towards the seam, so
// the seam row stays plain and both halves meet in every locked position
export const ZONE_FADE = 2.5;
function eggZones(env, prof) {
  if (!env.textured) return [];
  const sSeam = prof.rows.s[prof.seam], z = env.zone ?? "both", main = { ...env.tex };
  if (z === "lid") return [{ ...main, s0: sSeam, fade0: ZONE_FADE }];
  if (z === "lower") return [{ ...main, s1: sSeam, fade1: ZONE_FADE }];
  if (z === "two" && env.tex2.texture !== env.tex.texture) return [{ ...main, s0: sSeam, fade0: ZONE_FADE }, { ...env.tex2, s1: sSeam, fade1: ZONE_FADE }];
  return [main];
}

// stamps (site/shared/texture/stamp.js): bevel and margin (mm), the gap they keep from the seam (mm), the ramp cap when
// the egg has no texture, the share of the lid's arc a side stamp may reach (above it the circles get too small)
export const STAMP = { bevel: 0.5, margin: 1, fade: 0.6, gap: 1.5, ramp: 4, lidReach: 0.82, front: -Math.PI / 3 };
// (front: the text's angle, facing the page's first view; the lid fits in three positions, so any angle will do)
// a motif's layers scaled to `size` mm (its height; across for a rosette) and centred
function motifMm(T, id, size) {
  const layers = T.motifLayers(id), [x0, y0, x1, y1] = T.polysBox(layers.flatMap((l) => l.polys));
  const s = size / (T.MOTIFS[id].tip ? Math.max(x1 - x0, y1 - y0) : y1 - y0);
  return layers.map((l) => ({ level: l.level, polys: T.transformPolys(l.polys, [s, 0, 0, s, -s * (x0 + x1) / 2, -s * (y0 + y1) / 2]) }));
}
// the stamps' heights and margins on the grid: {field: {hs, cover, ink}, notes (keys: textWraps, textMissing, stampMoved,
// stampShrunk, stampTall), placed: [{what, s0, rows}]}. The text faces the front (angle 0), the motifs share the rest of the turn;
// all of them at stamp_pos up the chosen half, moved as far as needed to keep STAMP.gap off the seam
function eggStamps(T, env, prof, g, cache, fonts) {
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
  // the arc length range a side stamp's centre may take, and where stamp_pos puts it
  const lid = st.place !== "lower";
  const [lo, hi] = lid ? [sSeam + STAMP.gap, sSeam + STAMP.lidReach * (sTip - sSeam)] : [rows.s[prof.tangent], sSeam - STAMP.gap];
  const centre = lid ? sSeam + st.pos * (sTip - sSeam) : sSeam - st.pos * (sSeam - rows.s[prof.tangent]);
  // a side stamp at its size (mm; make(size) gives its layers): one too tall for the range gets smaller until it fits
  // (stampShrunk), down to 3 mm, else it is left out (stampTall). Returns {R, size} or null
  const fit = (key, make, size) => {
    let R = rasters(JSON.stringify([...key, size]), () => make(size));
    for (let k = 0; k < 3; k++) {
      const [below, above] = T.stampReach(R), grow = R.margin + R.fade + 0.2;
      if (above + below <= hi - lo) return { R, size };
      size = Math.floor(10 * size * Math.min(0.97, (hi - lo - 2 * grow) / (above + below - 2 * grow))) / 10;
      if (!(size >= 3)) break;
      notes.add("stampShrunk");
      R = rasters(JSON.stringify([...key, size]), () => make(size));
    }
    notes.add("stampTall");
    return null;
  };
  const side = (what, R, turn) => {
    const [below, above] = T.stampReach(R);
    let s0 = centre;
    if (s0 - below < lo) { s0 = lo + below; notes.add("stampMoved"); } else if (s0 + above > hi) { s0 = hi - above; notes.add("stampMoved"); }
    const at = T.applyStamp(g, { rasters: R, height: st.height, place: "side", s0, turn }, field.hs, field.cover, field.ink);
    placed.push({ what, s0, rows: at });
    return s0;
  };
  let turns = [];
  if (st.text) {
    const font = fonts?.[st.font];
    if (!font) throw new Error(`font "${st.font}" not loaded`);
    const shapeAt = (size) => T.textShape(font, st.text, { size }), shape = shapeAt(st.size);
    if (shape.missing.length) notes.add("textMissing");
    const got = shape.polys.length ? fit(["text", st.font, st.text], (size) => [{ level: 1, polys: shapeAt(size).polys }], st.size) : null;
    if (got) {
      const s0 = side("text", got.R, STAMP.front);
      let r0 = 0;
      for (let i = 1; i < M; i++) if (rows.s[i] >= s0) { r0 = rows.r[i]; break; }
      if ((shape.width * got.size) / st.size + 2 * STAMP.margin > 2 * Math.PI * r0) notes.add("textWraps");
    }
    turns = Array.from({ length: st.count }, (_, k) => STAMP.front + (2 * Math.PI * (k + 1)) / (st.count + 1));
  } else turns = Array.from({ length: st.count }, (_, k) => STAMP.front + (2 * Math.PI * k) / st.count);
  if (st.motif) {
    const got = fit(["motif", st.motif], (size) => motifMm(T, st.motif, size), st.msize);
    if (got) for (const turn of turns) side(st.motif, got.R, turn);
  }
  if (st.tip) {
    const R = rasters(JSON.stringify(["tip", st.tip, st.tsize]), () => motifMm(T, st.tip, st.tsize));
    placed.push({ what: st.tip, s0: sTip, rows: T.applyStamp(g, { rasters: R, height: st.height, place: "tip", turn: STAMP.front }, field.hs, field.cover, field.ink) });
  }
  return { field, notes: [...notes], placed };
}

// the meridian rows facets are cut from (fine, so the rings sit on the true surface)
export const FACET_ROWS = 0.05;
// both halves with facets (env.fac): base as for eggTexturedParts; T: the texture library (facets.js, join.js). One net
// for the whole egg, split at its seam ring, so both halves share that ring. Returns {lower, lid: {pos, tri, skin},
// net, prof, amp} (amp: how far the facets stand out of the smooth egg, sideways or at the tip, mm)
export function eggFacetedParts(T, env, base, cache = {}) {
  const key = JSON.stringify([env.H, env.k, env.sp, env.shape.aov]);
  if (cache.facetKey !== key) Object.assign(cache, { facetKey: key, facetProf: eggProfile(env, FACET_ROWS) });
  const prof = cache.facetProf, f = env.fac;
  const net = T.facetNet(prof.rows, prof.seam, f.N, { depth: f.depth, invert: f.invert });
  let amp = 0;
  for (let v = 0; v < net.pos.length; v += 3) amp = Math.max(amp, Math.hypot(net.pos[v], net.pos[v + 1]) - env.b, net.pos[v + 2] - env.H);
  const k = net.seam, K = net.rings.length - 1, lo = T.facetPiece(net, 0, k), up = T.facetPiece(net, k, K);
  const lower = T.assemblePiece({ kept: base.lower.kept, pos: lo.pos, tri: lo.tri, flat: true,
    joints: [{ loop: base.lower.loop, ring: lo.last, facing: 1 }], fans: [{ ring: lo.first, z: 0, facing: -1 }] });
  const lid = T.assemblePiece({ kept: base.lid.kept, pos: up.pos, tri: up.tri, flat: true,
    joints: [{ loop: base.lid.loop, ring: up.first, facing: -1 }] });
  lower.ring = { seam: Array.from(lo.last, (v) => lower.skin.v0 + v) };
  lid.ring = { seam: Array.from(up.first, (v) => lid.skin.v0 + v) };
  return { lower, lid, net, prof, amp };
}

// the halves in their colours (env.paint; T: the texture library with paint.js). The skin is cut along the edges of the
// text and motifs (their ink at 0.5) and of the relief (the texture's value before the print rules at paint.edge), so
// every colour edge runs along triangle edges; the cuts lie on the triangles, so the shape stays exactly the same.
// parts: from eggTexturedParts, or any {lower, lid} (then only the grounds: lower filament 1, lid paint.lid). Returns
// {lower, lid: {mesh, states, layers}}: states per triangle, 0 = filament 1 (null: all filament 1); a cut mesh's skin
// range is {t0, t1} (its new vertices come last); for checks: layers, the colour edges [{c (field per vertex), tau,
// state}], and taken, the layer that painted each triangle (plus 1; 0: the ground). The relief loses its colour specks
// below PAINT_SPECK mm² (a 0.8 mm dot, about two lines: wood and stone maps leave hundreds of 0.05 mm²); text and motifs
// keep theirs (the dot on an i)
export const PAINT_SPECK = 0.5;
export function eggPaint(T, env, parts) {
  const P = env.paint, out = {};
  for (const half of ["lower", "lid"]) {
    const m = parts[half], ground = half === "lid" ? P.lid : 1, sk = m.skin, layers = [];
    if (sk && !sk.flat && parts.g) {
      const nv = m.pos.length / 3, first = half === "lid" ? parts.g.start[parts.prof.seam] : 0;
      const field = (grid) => {
        const c = new Float32Array(nv);
        for (let v = sk.v0; v < sk.v1; v++) c[v] = grid[first + v - sk.v0];
        return c;
      };
      const ink = P.stamps || ground, relief = P.relief || ground;
      if (ink !== ground && parts.ink) layers.push({ c: field(parts.ink), tau: 0.5, state: ink });
      if (relief !== ground && parts.t) layers.push({ c: field(parts.t), tau: P.edge, state: relief, speck: PAINT_SPECK });
    }
    if (!layers.length) {
      out[half] = { mesh: m, states: ground > 1 ? new Uint8Array(m.tri.length / 3).fill(ground) : null };
      continue;
    }
    const r = T.paintRegions(m, ground, layers), n = r.states.length;
    let t0 = 0;
    while (t0 < n && r.origin[t0] < sk.t0) t0++;
    let t1 = t0;
    while (t1 < n && r.origin[t1] < sk.t1) t1++;
    for (let f = 0; f < n; f++) if (r.states[f] === 1) r.states[f] = 0;
    out[half] = { mesh: { pos: r.pos, tri: r.tri, skin: { t0, t1 } }, states: r.states, taken: r.taken, specks: r.specks,
      layers: layers.map((l, i) => ({ ...l, c: r.fields[i] })) };
  }
  return out;
}

// ---- printing and files ----

// z offset from the frame of the egg to the print pose: the lower half stands on its foot, the lid lies on its rim,
// the lower fit ring on its cut face
export const printLift = (env, part) => ({ lower: 0, lid: -env.zs, fit_lower: -(env.zs - FIT_BAND), fit_lid: -env.zs })[part];
export const liftMesh = (mesh, dz) => {
  const pos = Float64Array.from(mesh.pos);
  for (let i = 2; i < pos.length; i += 3) pos[i] += dz;
  return { ...mesh, pos };
};

// size of the parts as they print: [width, depth, height] (both halves are b wide; a texture or a stamp stands out by
// up to surfAmp, a rosette on the lid's tip by its height, facets by up to their amp, at the lid's tip too)
export function printSizes(env) {
  const w = 2 * (env.b + (env.surfAmp ?? env.fac?.amp ?? 0));
  return { lower: [w, w, env.zs + env.shape.hc], lid: [w, w, env.H - env.zs + (env.fac?.amp ?? env.tipAmp ?? 0)] };
}
// which printers take both halves ({name: [x, y, z]})
export function printFit(env, printers) {
  const sz = printSizes(env), w = sz.lower[0], h = Math.max(sz.lower[2], sz.lid[2]);
  return Object.fromEntries(Object.entries(printers).map(([name, [x, y, z]]) => [name, w <= Math.min(x, y) && h <= z]));
}

// bounding box [[x, y, z], [x, y, z]] of a mesh {pos}
export function meshBox(mesh) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], p = mesh.pos;
  for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); }
  return [lo, hi];
}
// surface area (mm²) of a mesh {pos, tri}
export function meshArea({ pos, tri }) {
  let a = 0;
  for (let i = 0; i < tri.length; i += 3) {
    const [p, q, r] = [3 * tri[i], 3 * tri[i + 1], 3 * tri[i + 2]];
    const ux = pos[q] - pos[p], uy = pos[q + 1] - pos[p + 1], uz = pos[q + 2] - pos[p + 2];
    const vx = pos[r] - pos[p], vy = pos[r + 1] - pos[p + 1], vz = pos[r + 2] - pos[p + 2];
    a += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return a;
}
// filament (g): a shell of about 1.2 mm under the surface solid, `infill` inside; PLA 1.24 g/cm³
export const partGrams = ({ volume, area }, infill = 0.15) => (1.24 * (Math.min(volume, area * 1.2) + Math.max(0, volume - area * 1.2) * infill)) / 1000;

// the objects of a 3MF (src/paint3mf.js threemfEntries): items [{mesh (as it prints), slot, name}] on a 256 mm bed (the
// smallest printer): side by side about (128, 128), or two halves too wide for that on the diagonal (their footprints
// are round); a part in slot n > 1 is painted all over with filament n, or per triangle with `states` (eggPaint)
export const BED = 256;
export function plateObjects(items, gap = 10) {
  const boxes = items.map(({ mesh }) => meshBox(mesh)), widths = boxes.map(([lo, hi]) => hi[0] - lo[0]);
  const width = widths.reduce((sum, w) => sum + w, 0) + gap * (items.length - 1);
  let centres;
  if (items.length === 2 && width > BED - 2 * gap) {
    const s = (widths[0] / 2 + widths[1] / 2 + gap) / (2 * Math.SQRT2);
    centres = [[BED / 2 - s, BED / 2 - s], [BED / 2 + s, BED / 2 + s]];
  } else {
    let x = BED / 2 - width / 2;
    centres = widths.map((w) => { const c = [x + w / 2, BED / 2]; x += w + gap; return c; });
  }
  return items.map(({ mesh, slot, name, states }, i) => {
    const [lo, hi] = boxes[i], [cx, cy] = centres[i];
    return {
      mesh, name, offset: [cx - (lo[0] + hi[0]) / 2, cy - (lo[1] + hi[1]) / 2, 0],
      states: states ?? (slot > 1 ? new Uint8Array(mesh.tri.length / 3).fill(slot) : null),
    };
  });
}

export const eggTag = (env) => {
  const st = env.stamps, zone = env.textured && env.zone !== "both" ? (env.zone === "two" ? `_${env.tex2.texture}` : `_${env.zone}`) : "";
  const stamps = st ? `${st.text ? "_text" : ""}${st.motif ? `_${st.motif}${st.count}` : ""}${st.tip ? `_${st.tip}` : ""}` : "";
  return `${env.H}mm${env.finned ? `_fins${env.nf}_tw${env.tw}` : env.textured ? `_${env.tex.texture}${env.tex.N}${zone}`
    : env.faceted ? `_facets${env.fac.N}${env.fac.depth ? `_${env.fac.invert ? "r" : "d"}${env.fac.depth}` : ""}` : "_smooth"}${stamps}`;
};
export const PART_KEYS = { lower: "egg.partLower", lid: "egg.partLid", fit_lower: "egg.partFitLower", fit_lid: "egg.partFitLid" };

// build sheet lines on the texture's zones, its credit and the stamps (names: {motif(id), font(id): name, credit(id):
// font credit, kind(id), source(id): of a texture})
function eggSheetSurface(env, t, texName, names) {
  const out = [], st = env.stamps, nm = (f, id) => (names[f] ? names[f](id) : id);
  if (env.textured && env.zone === "lid") out.push("", t("egg.sheetZoneLid"));
  else if (env.textured && env.zone === "lower") out.push("", t("egg.sheetZoneLower"));
  else if (env.textured && env.zone === "two") out.push("", t("egg.sheetZoneTwo", { name: texName(env.tex2.texture) }));
  // credits: vector patterns (CC BY), maps (CC0, named anyway), an uploaded picture (names.kind(id): procedural |
  // pattern | map | image; names.source(id): a map's name at its source)
  const used = env.textured ? [...new Set([env.tex.texture, ...(env.zone === "two" ? [env.tex2.texture] : [])])] : [];
  const kind = (id) => (names.kind ? names.kind(id) : "procedural"), of = (k) => used.filter((id) => kind(id) === k);
  if (of("pattern").length) out.push("", t("egg.sheetPatternCredit", { names: of("pattern").map(texName).join(", ") }));
  if (of("map").length) out.push("", t("egg.sheetMapCredit", { names: of("map").map(texName).join(", "), sources: of("map").map((id) => nm("source", id)).join(", ") }));
  if (of("image").length) out.push("", t("egg.sheetImage"));
  if (!st) return out;
  out.push("");
  const place = t(st.place === "lower" ? "egg.sheetOnLower" : "egg.sheetOnLid");
  if (st.text) out.push(`- ${t("egg.sheetText", { text: st.text.replace(/\n/g, " / "), font: nm("font", st.font), size: st.size, place })}`);
  if (st.motif) out.push(`- ${t(st.count > 1 ? "egg.sheetMotifs" : "egg.sheetMotif", { name: nm("motif", st.motif), n: st.count, size: st.msize, place })}`);
  if (st.tip) out.push(`- ${t("egg.sheetTip", { name: nm("motif", st.tip), size: st.tsize })}`);
  out.push(`- ${t("egg.sheetRelief", { a: st.height })}`);
  if (st.text) out.push(`- ${t("egg.sheetFontCredit", { credit: nm("credit", st.font) })}`);
  return out;
}

// build sheet lines on the colours (env.paint): which filament prints what, the colour changes (changes: paint.js
// colourChanges of the plate, or null) and what they cost
function eggSheetColours(env, t, changes) {
  const P = env.paint;
  if (P.filaments.length < 2) return [];
  const out = ["", `## ${t("egg.sheetColours")}`, "", `- ${P.lid > 1 ? t("egg.sheetColourGround", { lid: P.lid }) : t("egg.sheetColourGroundOne")}`];
  if (P.relief) out.push(`- ${t("egg.sheetColourRelief", { n: P.relief, e: 100 * P.edge, s: PAINT_SPECK })}`);
  if (P.stamps) out.push(`- ${t("egg.sheetColourStamps", { n: P.stamps })}`);
  if (changes) out.push(`- ${t("egg.sheetColourChanges", { n: changes.changes, m: changes.multi, k: changes.layers })}`);
  out.push(`- ${t("egg.sheetColourTools")}`);
  out.push(`- ${t("egg.sheetColourSlicer")}`);
  return out;
}

// Markdown build sheet; title in the sheet's language; t: translator of src/strings.js; file(part): its STL name;
// slicer: label of the slicer the 3MF is for; changes: the colour changes of the plate (paint.js colourChanges) or
// null; texName(id): a texture's name in the sheet's language
export function eggBuildSheet(env, title, printers, slicer, changes, t, file, texName = (id) => id, names = {}) {
  const sz = printSizes(env), fit = printFit(env, printers), nf = env.paint.filaments.length;
  const lines = [
    `# ${title} ${eggTag(env)}`,
    "",
    t("egg.sheetSize", { h: env.H, w: 2 * env.b, z: env.zs, o: 2 * env.ri }),
    "",
    env.finned ? t("egg.sheetFins", { n: env.nf, tw: env.tw, d: env.d, wf: env.wf })
      : env.textured ? t("egg.sheetTexture", { name: texName(env.tex.texture), n: env.tex.N, c: env.tex.cell, a: env.tex.amp, s: env.tex.slant })
        : env.faceted ? t(!env.fac.depth ? "egg.sheetFacetsFlat" : env.fac.invert ? "egg.sheetFacetsRaised" : "egg.sheetFacets", { n: env.fac.N, c: env.fac.edge, d: env.fac.depth })
          : t("egg.sheetSmooth"),
    ...eggSheetSurface(env, t, texName, names),
    "",
    `## ${t("egg.sheetParts")}`,
    "",
    `- ${t("egg.sheetPartRow", { part: t(PART_KEYS.lower), file: file("lower"), x: sz.lower[0], z: sz.lower[2] })}`,
    `- ${t("egg.sheetPartRow", { part: t(PART_KEYS.lid), file: file("lid"), x: sz.lid[0], z: sz.lid[2] })}`,
    `- ${t(nf > 1 ? "egg.sheet3mfPainted" : "egg.sheet3mfOne", { slicer, n: nf })}`,
    ...eggSheetColours(env, t, changes),
    "",
    `## ${t("egg.sheetPrinting")}`,
    "",
    `- ${t("egg.sheetFitFirst")}`,
    `- ${t("egg.sheetNoSupports", { a: env.shape.aov })}`,
    ...(env.textured || env.stamps ? [`- ${Number.isFinite(env.tex?.ramp ?? STAMP.ramp) ? t("egg.sheetTexRamps", { r: env.tex?.ramp ?? STAMP.ramp }) : t("egg.sheetTexRampsFree")}`] : []),
    ...(env.faceted ? [`- ${t(env.fac.depth ? "egg.sheetFacetRule" : "egg.sheetFacetRuleFlat")}`] : []),
    `- ${t("egg.sheetWall", { t: env.t })}`,
  ];
  for (const name of Object.keys(printers)) if (!fit[name]) lines.push(`- ${t("egg.sheetTooBig", { printer: name })}`);
  lines.push("", `## ${t("egg.sheetClosing")}`, "", `- ${t("egg.sheetClose1")}`, `- ${t("egg.sheetClose2", { lock: env.shape.lock })}`,
    `- ${t("egg.sheetClose3")}`);
  return lines.join("\n") + "\n";
}
