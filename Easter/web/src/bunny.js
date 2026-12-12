// Parametric Easter bunny: a port of the SolidCraft master (Easter/solidcraft/easter_bunny.sc, built by
// Easter/solidcraft/bunny_gen/gen.py) with its numbers from bunny_gen/geom.py (the same equations, searches and names).
// Two body styles, both solids of revolution about Z split at the belly z = zs and opened by the Easter egg's bayonet
// with keyed pins (src/bayonet.js): "egg" (the egg's profile) and "round" (lower ellipse, cosine shoulder in to the neck,
// cosine flare out to the head's equator, quarter ellipse to the pole). Ears are separate parts, printed flat and
// plugged into pockets in the head with a barbed tongue; one ear or both can be folded. Instead of the feet the bunny can
// have movable legs that print in place with the lower part (src/bunny_legs.js).
// Frame: body axis = Z, foot on z = 0, front = -Y (face, feet), ears at +-X (side +1: the ear on +X, the right one seen
// from the front), tail at +Y; the lid modelled closed and locked. An ear is built in its print frame (laid on its
// back: x = side * across, y = along from the root, z = out of the back face) and turned into place by earToBody.
// Spec: Easter/spec/bunny_params.json, equations and rules: Easter/spec/bunny_spec.md. Runs in the page's workers and in
// Node (replicad passed in as R).
import { fuse, cut, common, group, outline, revolve, hermite } from "./occ.js";
import { bayonetSizes, collar, grooves, boreProfile, pins, pinAngles } from "./bayonet.js";
import { legSizes, hipAdd, hipSub, padFlags } from "./bunny_legs.js";

const DEG = Math.PI / 180, RAD = 180 / Math.PI; // as Python's math.radians / math.degrees
const N_ARC = 2000; // geom.py's samples per profile piece (surface distances, the lid cavity's radius)

// ---- derived sizes (geom.py) ----

// page inputs -> geom.py's names (bunny_params.json: parameters and shape)
export function bunnyParams(spec, inputs) {
  const s = spec.shape;
  const B = ["hc", "tc", "cr", "cz", "cg", "cs", "hp", "hpz", "wp", "zp", "lock", "di", "rd", "dg", "hw", "ce", "cc", "pr"];
  return {
    ...Object.fromEntries(B.map((k) => [k, s[k]])),
    style: inputs.style, H: inputs.height, t: inputs.wall, aov: s.aov, min_wall: s.min_wall, min_open: s.min_open,
    max_shoulder: s.max_shoulder, pins: s.pins,
    k: inputs.width / 100, s: inputs.split / 100,
    kb: inputs.belly / 100, sr: inputs.belly_at / 100, kn: inputs.neck / 100, kh: inputs.head / 100, eh: inputs.head_top / 100,
    aon: inputs.chin, base: inputs.base / 100, foot_h: s.foot_h,
    ear_len: inputs.ear_length / 100, ear_w: inputs.ear_width / 100, ear_wmin: s.ear_wmin, ear_c: s.ear_c, ear_base: s.ear_base,
    ear_neck: s.ear_neck, ear_curve: s.ear_curve, ear_asym: s.ear_asym, ear_t: s.ear_t, ear_er: s.ear_er, ear_ec: s.ear_ec, ear_root_plain: s.ear_root_plain,
    ear_dish: inputs.inner_ear, ...Object.fromEntries(Object.entries(s.dish).filter(([k]) => k[0] !== "_").map(([k, v]) => [`dish_${k}`, v])),
    ear_at: inputs.ear_spacing, ear_splay: inputs.ear_splay, ear_lean: s.ear_lean, ear_turn: s.ear_turn,
    fold: inputs.fold, fold_at: inputs.fold_at / 100, fold_ang: inputs.fold_angle, fold_tilt: s.fold_tilt, fold_r: s.fold_r,
    tk: s.tk, wt: s.wt, sw: s.sw, bd: s.bd, bl: s.bl, lp: s.lp, ear_fit: inputs.ear_fit, pocket_play: s.pocket_play,
    pocket_wall: s.pocket_wall, boss_gap: s.boss_gap,
    feet: inputs.feet, leg_play: inputs.leg_play, foot_ax: s.foot.ax, foot_ay: s.foot.ay, foot_az: s.foot.az, foot_x: s.foot.x, foot_y: s.foot.y,
    tail: inputs.tail, tail_r: s.tail_r, tail_z: s.tail_z, tail_support: inputs.tail_support, tail_support_sink: s.tail_support_sink,
  };
}

// cosine blend from (r0, z0) to (r1, z1), vertical tangent at both ends: [r, z, dr/du, dz/du] at u in [0, 1]
export function cosine(r0, z0, r1, z1, u) {
  const d = r0 - r1, h = z1 - z0;
  return [r1 + (d * (1 + Math.cos(Math.PI * u))) / 2, z0 + h * u, ((-d * Math.PI) / 2) * Math.sin(Math.PI * u), h];
}

// body profile and the lid's bore radius rb for one value of the clamped parameter (egg: k, round: kn)
function bodyOf(q, v) {
  const H = q.H, t = q.t, ta = Math.tan(q.aov * DEG), g = {};
  let b, zs, rN, zN, hs;
  if (q.style === "egg") {
    b = (v * H) / 2;
    zs = q.s * H;
    Object.assign(g, { k: v, rH: b, a3: H - zs, zE: zs });
  } else {
    b = (q.kb * H) / 2;
    zs = q.sr * H;
    rN = v * b;
    const rH = Math.max(q.kh * b, rN + 0.1 * b), a3 = q.eh * rH, zE = H - a3; // the head is >= 10 % wider than the neck
    const hf = ((rH - rN) * Math.PI) / (2 * Math.tan(q.aon * DEG)); // flare height: its steepest lean is exactly aon
    zN = zE - hf;
    hs = zN - zs;
    Object.assign(g, { kn: v, rN, rH, a3, zE, hf, zN, hs });
    g.shoulder_lean = hs > 0 ? Math.atan(((b - rN) * Math.PI) / (2 * hs)) * RAD : 90;
  }
  // base (geom.py body): the lower half-ellipse passes base·b at the bed; the foot is its tangent from tht down, where
  // it leans aov or foot_h high, whichever is higher (one line and one arc in every case)
  const a1 = zs / Math.sqrt(1 - q.base ** 2);
  g.b = b; g.zs = zs; g.a1 = a1;
  g.tht = Math.max(Math.atan(b / (a1 * ta)), Math.acos((zs - q.foot_h) / a1));
  g.rt = b * Math.sin(g.tht);
  g.zt = zs - a1 * Math.cos(g.tht);
  g.foot_slope = (b * Math.cos(g.tht)) / (a1 * Math.sin(g.tht));
  g.rf = g.rt - g.zt * g.foot_slope;
  g.base_lean = Math.atan(((b / zs) * (1 - q.base ** 2)) / q.base) * RAD; // the ellipse at the bed
  g.A1 = a1 - t; g.B1 = b - t; // lower cavity, above a flat floor t high
  g.thf = Math.acos((zs - t) / g.A1);
  g.hb = q.hc + q.cz;
  g.zb = zs + g.hb;
  if (q.style === "egg") {
    g.A2 = H - zs - t; g.B2 = b - t;
    g.rb = g.B2 * Math.sqrt(1 - (g.hb / g.A2) ** 2); // the bore top on the cavity ellipse
    return g;
  }
  if (hs <= g.hb + 1) { // no shoulder left: the clamp widens the neck
    g.rb = 0; g.u2 = null; g.tr = t;
    return g;
  }
  // shoulder and flare offset radially by tr (a function of z, so no loops where the shoulder is steep)
  g.tr = t / Math.cos(Math.min(45, Math.max(g.shoulder_lean, q.aon)) * DEG);
  let rb = cosine(b, zs, rN, zN, g.hb / hs)[0] - g.tr;
  // a shoulder steeper than 45°: below the point u2 where its slope comes back to 45° the cavity follows the 45° line
  const d = b - rN;
  g.u2 = null;
  if ((Math.PI * d) / (2 * hs) > 1) {
    const u2 = 1 - Math.asin((2 * hs) / (Math.PI * d)) / Math.PI, [r2, z2] = cosine(b, zs, rN, zN, u2);
    g.u2 = u2;
    g.p2 = [r2 - g.tr, z2];
    rb = Math.min(rb, r2 - g.tr + z2 - g.zb);
  }
  g.rb = rb;
  return g;
}

// outer radius at height z (0 above the top)
function rOut(g, z) {
  if (z <= 0) return g.rf;
  if (z >= g.H) return 0;
  if (z < g.zt) return g.rf + z * g.foot_slope;
  if (z <= g.zs) { const u = (z - g.zs) / g.a1; return g.b * Math.sqrt(Math.max(0, 1 - u * u)); }
  if (g.style === "egg" || z >= g.zE) { const u = (z - g.zE) / g.a3; return g.rH * Math.sqrt(Math.max(0, 1 - u * u)); }
  if (z <= g.zN) return cosine(g.b, g.zs, g.rN, g.zN, (z - g.zs) / g.hs)[0];
  return cosine(g.rN, g.zN, g.rH, g.zE, (z - g.zN) / g.hf)[0];
}
const inside = (g, [x, y, z]) => z > 0 && z < g.H && Math.hypot(x, y) < rOut(g, z);

// (r, z) = (B sin th, zc - A cos th), th from th0 to th1 (radians, 0 at the bottom pole), n + 1 points
function ellipsePts(B, A, zc, th0, th1, n = N_ARC) {
  const out = [];
  for (let i = 0; i <= n; i++) { const th = th0 + ((th1 - th0) * i) / n; out.push([B * Math.sin(th), zc - A * Math.cos(th)]); }
  return out;
}
function cosPts(r0, z0, r1, z1, u0 = 0, u1 = 1, n = N_ARC) {
  const out = [];
  for (let i = 0; i <= n; i++) { const [r, z] = cosine(r0, z0, r1, z1, u0 + ((u1 - u0) * i) / n); out.push([r, z]); }
  return out;
}
// the outer profile from the foot (rf, 0) to the top pole, and the split's index
function outlinePts(g) {
  const pts = [[g.rf, 0], ...ellipsePts(g.b, g.a1, g.zs, g.tht, Math.PI / 2)], seam = pts.length - 1;
  if (g.style === "egg") pts.push(...ellipsePts(g.b, g.a3, g.zs, Math.PI / 2, Math.PI).slice(1));
  else {
    pts.push(...cosPts(g.b, g.zs, g.rN, g.zN).slice(1), ...cosPts(g.rN, g.zN, g.rH, g.zE).slice(1));
    pts.push(...ellipsePts(g.rH, g.a3, g.zE, Math.PI / 2, Math.PI).slice(1));
  }
  return [pts, seam];
}
// the lid cavity before the ceiling cone: bore entry chamfer, bore, then the inner wall up to the top
function lidCavityPts(g) {
  const { zs, t, rb } = g, pts = [[0, zs - 1], [rb + g.ce + 1, zs - 1], [rb, zs + g.ce], [rb, g.zb]];
  if (g.style === "egg") pts.push(...ellipsePts(g.B2, g.A2, zs, Math.acos(-g.hb / g.A2), Math.PI).slice(1));
  else {
    const tr = g.tr;
    pts.push(...cosPts(g.b, zs, g.rN, g.zN, g.hb / g.hs, 1).slice(1).map(([r, z]) => [r - tr, z]));
    pts.push(...cosPts(g.rN, g.zN, g.rH, g.zE).slice(1).map(([r, z]) => [r - tr, z]));
    pts.push(...ellipsePts(g.rH - tr, g.a3 - t, g.zE, Math.PI / 2, Math.PI).slice(1));
  }
  return pts;
}
// a cavity wall printed growing up may narrow at most 45°: r(z) <= r(z') + (z' - z) for every z' above z
function shadow45(pts) {
  const out = [];
  let m = Infinity;
  for (let i = pts.length - 1; i >= 0; i--) {
    let [r, z] = pts[i];
    r = Math.min(r, m - z);
    m = Math.min(m, r + z);
    out.push([r, z]);
  }
  return out.reverse();
}
// radius of the lid's cavity as printed (45° shadow, ceiling cone to (0, z_ap)) at height z; 0 where there is none
function lidRCav(g, z) {
  if (!g._cav) {
    const c = lidCavityPts(g);
    g._cav = [c[1], c[2], ...shadow45(c.slice(3)), [0, g.H]]; // the right boundary, z rising
  }
  const ch = g._cav;
  if (z < ch[0][1] || z > g.H || z > g.z_ap) return 0;
  let lo = 0, hi = ch.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ch[mid][1] <= z) lo = mid; else hi = mid; }
  const [r0, z0] = ch[lo], [r1, z1] = ch[hi], r = z1 > z0 ? r0 + ((r1 - r0) * (z - z0)) / (z1 - z0) : Math.max(r0, r1);
  return Math.max(0, Math.min(r, g.z_ap - z));
}

// ---- ears ----

// ear B (bunny_spec.md "Ears"), in the ear's own frame (a outward for both ears, v along from the root): side s (+1
// outer, -1 inner) at a = cx(v) + s k_s h(v), cx = ear_curve v² / L, k_s = 1 + s ear_asym
// h: the half-width before the curve and the asymmetry, the lower part (sin^neck from wb/2 at the root to W/2 at vc)
// and the upper half-ellipse (W/2 at vc to 0 at L) spliced at vc, where both are flat; below 0: wb/2 (geom.ear_h)
export function earH(g, v) {
  const L = g.ear_L, W = g.ear_W, wb = g.ear_wb, vc = g.ear_c * L;
  if (v <= 0) return wb / 2;
  const u = Math.min(v, vc), w = Math.max(v, vc), q = (w - vc) / (L - vc);
  return wb / 2 + ((W - wb) / 2) * Math.sin(((Math.PI / 2) * u) / vc) ** g.ear_neck + (W / 2) * Math.sqrt(Math.max(0, 1 - q * q)) - W / 2;
}
function earDH(g, v) {
  const L = g.ear_L, W = g.ear_W, wb = g.ear_wb, vc = g.ear_c * L, A = (1 - g.ear_c) * L;
  if (v <= 0) return 0;
  const u = Math.min(v, vc), w = Math.max(v, vc), x = ((Math.PI / 2) * u) / vc, sx = Math.sin(x);
  const dlow = ((W - wb) / 2) * g.ear_neck * (sx > 0 ? sx ** (g.ear_neck - 1) : 0) * Math.cos(x) * (Math.PI / (2 * vc));
  const q = (w - vc) / A;
  return dlow + (q === 0 ? 0 : (-W / 2) * q / (A * Math.sqrt(1 - q * q)));
}
const earK = (g, s) => 1 + s * g.ear_asym;
export const earSide = (g, s, v) => (g.ear_curve * Math.max(0, v) ** 2) / g.ear_L + s * earK(g, s) * earH(g, v);
const earSideD = (g, s, v) => (2 * g.ear_curve * Math.max(0, v)) / g.ear_L + s * earK(g, s) * earDH(g, v);
// the point of side s at v moved d inward (toward the ear's middle), along the side's normal: [a, v]
function earOff(g, s, v, d) {
  const tx = earSideD(g, s, v), n = Math.hypot(tx, 1);
  return [earSide(g, s, v) - (s * d) / n, v + (s * d * tx) / n];
}
// the upper part of side s by tau (pi/2 at vc, 0 at the tip): [a, v]
function earUp(g, s, tau) {
  const L = g.ear_L, vc = g.ear_c * L, v = vc + (1 - g.ear_c) * L * Math.cos(tau);
  return [(g.ear_curve * v * v) / L + s * earK(g, s) * (g.ear_W / 2) * Math.sin(tau), v];
}
// how far the outline moves in at w (ear mid-plane w = 0): the back chamfer up to ec from the back face, the front
// round within er of the front face
function earInset(g, w) {
  const te = g.ear_t, ec = g.ear_ec, er = g.ear_er;
  w = Math.max(-te / 2, Math.min(te / 2, w));
  const z = w + te / 2;
  if (z < ec) return ec - z;
  const y = w - (te / 2 - er);
  return y > 0 ? er - Math.sqrt(Math.max(0, er * er - y * y)) : 0;
}
// f crosses zero once in [lo, hi]: bisection (geom._root)
function root(f, lo, hi, n = 80) {
  let flo = f(lo);
  for (let i = 0; i < n; i++) {
    const m = (lo + hi) / 2, fm = f(m);
    if (fm > 0 === flo > 0) { lo = m; flo = fm; } else hi = m;
  }
  return (lo + hi) / 2;
}
// ear plane <-> fold frame: x' along the fold line (rising outward at fold_tilt through (0, fold_v)), y' beyond it
function toFold(g, a, v) {
  const bt = g.fold_tilt * DEG;
  return [a * Math.cos(bt) + (v - g.fold_v) * Math.sin(bt), -a * Math.sin(bt) + (v - g.fold_v) * Math.cos(bt)];
}
function fromFold(g, x, y) {
  const bt = g.fold_tilt * DEG;
  return [x * Math.cos(bt) - y * Math.sin(bt), g.fold_v + x * Math.sin(bt) + y * Math.cos(bt)];
}
// cubic from q0 leaving along the unit t0 to q1, arriving against the unit t1 (control length 2/3 of the chord)
// control length 2/3 of the chord; short (the top cap): 2/3 of the chord / (1 + max(0, cos(phi/2) - cos(CAP_PHI/2))),
// phi the cap's turn (geom.bezier_cap)
const CAP_PHI = 145;
function bezierCap(q0, t0, q1, t1, short = false) {
  const c2 = short ? Math.sqrt(Math.max(0, (1 - (t0[0] * t1[0] + t0[1] * t1[1])) / 2)) : 0;
  const k = ((2 / 3) * Math.hypot(q1[0] - q0[0], q1[1] - q0[1])) / (1 + Math.max(0, c2 - Math.cos((CAP_PHI / 2) * DEG)));
  return [q0, [q0[0] + k * t0[0], q0[1] + k * t0[1]], [q1[0] + k * t1[0], q1[1] + k * t1[1]], q1];
}
const bezier = (c, x) => [0, 1].map((i) => (1 - x) ** 3 * c[0][i] + 3 * (1 - x) ** 2 * x * c[1][i] + 3 * (1 - x) * x * x * c[2][i] + x ** 3 * c[3][i]);
const bezierD = (c, x) => [0, 1].map((i) => 3 * ((1 - x) ** 2 * (c[1][i] - c[0][i]) + 2 * (1 - x) * x * (c[2][i] - c[1][i]) + x * x * (c[3][i] - c[2][i])));
// ear B's derived sizes (geom.ear_shape): edge round and chamfer, the fold's chord, the dish (kappa, ends vb / vt, the
// folded ear's corners) and the dish each ear gets (dish_kind: "straight", "corner" or null)
function earShape(g) {
  const L = g.ear_L, W = g.ear_W, te = g.ear_t, vc = g.ear_c * L, A = (1 - g.ear_c) * L;
  const rho = (g.ear_rho = ((1 - g.ear_asym) * W / 2) ** 2 / A);
  g.ear_er = Math.min(g.ear_er, te / 2, 0.6 * rho);
  g.ear_ec = Math.min(g.ear_ec, 0.6 * rho);
  const fy = (s) => (v) => toFold(g, earSide(g, s, v), v)[1];
  const v1 = root(fy(1), 0, 0.98 * L), v0 = root(fy(-1), 0, 0.98 * L);
  g.fold_l1 = toFold(g, earSide(g, 1, v1), v1)[0];
  g.fold_l0 = toFold(g, earSide(g, -1, v0), v0)[0];
  const rim = g.dish_rim, kap = Math.min(1, (W - 2 * rim - 2) / (2 * g.dish_rc));
  const d = { kappa: kap, rim, rc: g.dish_rc * kap, dd: g.ear_dish * kap, rf: g.dish_rf * kap, rr: g.dish_rr * kap, rcf: g.dish_rcf * kap, rimf: g.dish_rimf };
  d.ins = d.dd / Math.tan(g.dish_al * DEG);
  g.dish = d;
  g.dish_kind = { 1: null, [-1]: null };
  if (g.ear_dish <= 0 || kap < 0.4) { g.dish_why = g.ear_dish <= 0 ? "flat" : "narrow"; return; }
  g.dish_why = null;
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const width = (v) => dist(earOff(g, 1, v, rim), earOff(g, -1, v, rim)) - 2 * d.rc;
  const vLo = g.dish_v0 * L;
  d.vb = width(vLo) >= 0 ? vLo : root(width, vLo, vc);
  d.vt = width(0.98 * L) >= 0 ? 0.98 * L : root(width, vc, 0.98 * L);
  const unit = (t) => [t[0] / Math.hypot(...t), t[1] / Math.hypot(...t)], tan = (s, v) => unit([earSideD(g, s, v), 1]), neg = (t) => [-t[0], -t[1]];
  d.bottom = bezierCap(earOff(g, -1, d.vb, rim), neg(tan(-1, d.vb)), earOff(g, 1, d.vb, rim), neg(tan(1, d.vb)));
  d.top = bezierCap(earOff(g, 1, d.vt, rim), tan(1, d.vt), earOff(g, -1, d.vt, rim), tan(-1, d.vt), true);
  // a folded ear's dish ends rimf short of the fold line: two arcs (radius rcf) into a straight run parallel to it,
  // each arc's centre on its side's offset by rim + rcf, rim + rcf short of the line; unless the straight top keeps
  // rimf from the line anyway
  let clear = -Infinity;
  for (let i = 0; i <= 200; i++) clear = Math.max(clear, toFold(g, ...bezier(d.top, i / 200))[1]);
  let corner = null;
  if (clear > -d.rimf) {
    const { rcf, rimf } = d, cen = {};
    for (const s of [1, -1]) {
      const f = (v) => toFold(g, ...earOff(g, s, v, rim + rcf))[1] + rimf + rcf;
      cen[s] = f(d.vb + 0.5) >= 0 ? null : root(f, d.vb, 0.97 * L);
    }
    if (cen[1] !== null && cen[-1] !== null) {
      const CR = earOff(g, 1, cen[1], rim + rcf), CL = earOff(g, -1, cen[-1], rim + rcf), run = toFold(g, ...CR)[0] - toFold(g, ...CL)[0];
      corner = {
        vr: cen[1], vl: cen[-1], cr: CR, cl: CL, run, er: fromFold(g, toFold(g, ...CR)[0], -rimf), el: fromFold(g, toFold(g, ...CL)[0], -rimf),
        sr: earOff(g, 1, cen[1], rim), sl: earOff(g, -1, cen[-1], rim),
      };
      if (run < 0.5) corner = null;
    }
    d.corner = corner;
    d.corner_needed = true;
  } else {
    d.corner = null;
    d.corner_needed = false;
  }
  for (const s of [1, -1]) {
    const folded = g.fold === "both" || g.fold === (s < 0 ? "left" : "right");
    if (!folded || !d.corner_needed) g.dish_kind[s] = "straight";
    else if (corner !== null) g.dish_kind[s] = "corner";
  }
}
// root point on the head and the unit axes (ea across/outward, ev along, ew out of the front face) of one ear
export function earFrame(g, side) {
  const gam = g.ear_at * DEG, r0 = g.rH * Math.sin(gam), z0 = g.zE + g.a3 * Math.cos(gam);
  const ps = g.ear_splay * DEG, ln = g.ear_lean * DEG, tu = g.ear_turn * DEG;
  const rot = ([x, y, z]) => {
    [x, y] = [x * Math.cos(tu) - y * Math.sin(tu), x * Math.sin(tu) + y * Math.cos(tu)]; // turn about z (own axis)
    [y, z] = [y * Math.cos(ln) + z * Math.sin(ln), -y * Math.sin(ln) + z * Math.cos(ln)]; // lean: top to +y (back)
    [x, z] = [x * Math.cos(ps) + z * Math.sin(ps), -x * Math.sin(ps) + z * Math.cos(ps)]; // splay: top outward
    return [x, y, z];
  };
  let ea = rot([1, 0, 0]), ev = rot([0, 0, 1]), ew = rot([0, -1, 0]);
  if (side < 0) [ea, ev, ew] = [ea, ev, ew].map(([x, y, z]) => [-x, y, z]); // mirror in X
  return { o: [side * r0, 0, z0], ea, ev, ew };
}
const toBody = ({ o, ea, ev, ew }, a, v, w) => [0, 1, 2].map((i) => o[i] + a * ea[i] + v * ev[i] + w * ew[i]);

// distance along the in-plane direction (da, dv) from (a0, v0, w) until the point is inside the head
function entryDepth(g, fr, a0, v0, w, da, dv, reach = 60) {
  if (inside(g, toBody(fr, a0, v0, w))) return 0;
  let lo = 0, hi = null;
  for (let i = 1; i <= 600; i++) {
    const lam = (reach * i) / 600;
    if (inside(g, toBody(fr, a0 + da * lam, v0 + dv * lam, w))) { hi = lam; break; }
    lo = lam;
  }
  if (hi === null) return reach;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (inside(g, toBody(fr, a0 + da * mid, v0 + dv * mid, w))) hi = mid; else lo = mid;
  }
  return hi;
}
// distance from p to the outer surface in its r-z half-plane (positive inside)
function surfaceDist(g, p) {
  if (!g._prof) g._prof = [...outlinePts(g)[0].filter((_, i) => i % 4 === 0), [0, g.H]];
  const r = Math.hypot(p[0], p[1]), z = p[2], pts = g._prof;
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [r0, z0] = pts[i], [r1, z1] = pts[i + 1], dr = r1 - r0, dz = z1 - z0, L2 = dr * dr + dz * dz;
    const s = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((r - r0) * dr + (z - z0) * dz) / L2));
    best = Math.min(best, Math.hypot(r - r0 - s * dr, z - z0 - s * dz));
  }
  return inside(g, p) ? best : -best;
}
// points on the pocket's side edges from depth uFrom to its end: the channel (half-width wf) down to the catch, then
// the chamber (wf + bd) behind the 45° shoulder
function pocketSamples(g, fr, [da, dv], [ca, cv], shift, uFrom, n = 10) {
  const { wf, bd } = g, fit = g.pocket_play, [w0, w1] = g.pocket_w, uEnd = g.uend + fit, out = [];
  for (let i = 0; i <= n; i++) {
    const u = uFrom + ((uEnd - uFrom) * i) / n, hw = wf + Math.max(0, Math.min(bd, u - g.ucat - fit));
    for (const sgn of [-1, 1]) {
      const cc = -shift + sgn * hw;
      for (const w of [w0, w1]) out.push(toBody(fr, cc * ca + u * da, cc * cv + u * dv, w));
    }
  }
  return out;
}
// u at which the line (cc, w) along the tongue axis leaves the head going up (from the tongue's end, inside)
function exitU(g, fr, [da, dv], [ca, cv], cc, w) {
  const ins = (u) => inside(g, toBody(fr, cc * ca + u * da, cc * cv + u * dv, w));
  let lo = g.uend, hi = lo - 0.25;
  while (ins(hi) && hi > -80) { lo = hi; hi -= 0.25; }
  for (let k = 0; k < 30; k++) {
    const mid = (lo + hi) / 2;
    if (ins(mid)) lo = mid; else hi = mid;
  }
  return hi;
}
// sizes of the ears, their root sink, the tongue's shift and depths, the pocket walls (geom.ears)
function ears(g) {
  const H = g.H, fit = g.pocket_play, te = g.ear_t;
  const L = (g.ear_L = g.ear_len * H), W = (g.ear_W = Math.max(g.ear_w * L, g.ear_wmin));
  const wf = (g.wf = g.wt / 2 + fit);
  // the root: ear_base of the width, at least the pocket's mouth + 3 mm + the back chamfer at both sides (it widens
  // further below where the mouth needs it), at most the width (wider, sin^neck bends the lower part inward at v = 0
  // without bound, and no round fits there)
  const ec = Math.min(g.ear_ec, (0.6 * ((1 - g.ear_asym) * W / 2) ** 2) / ((1 - g.ear_c) * L));
  const wb = (g.ear_wb0 = Math.min(W, Math.max(g.ear_base * W, 2 * wf + 3 + 2 * ec)));
  g.ear_wb = wb;
  g.fold_v = g.fold_at * L;
  earShape(g);
  const w0 = -te / 2 - fit, w1 = -te / 2 + g.tk + fit; // the tongue lies flush with the back face
  g.pocket_w = [w0, w1];
  g.pocket = {};
  const frames = {};
  for (const side of [1, -1]) {
    const fr = earFrame(g, side);
    let da = -fr.ea[2], dv = -fr.ev[2]; // body -Z projected into the ear plane
    const m = Math.hypot(da, dv);
    da /= m; dv /= m;
    frames[side] = [fr, [da, dv], [-dv, da]]; // across: +c outward
  }
  // the tongue shifts inward until the wall beside its prongs is >= pocket_wall; it stays inside the root width
  const maxShift = Math.max(0, wb / 2 - wf - 0.5);
  let best = null;
  for (let k = 0; k <= Math.floor(maxShift * 10); k++) {
    const shift = k / 10;
    let u0 = 0;
    for (const side of [1, -1]) {
      const [fr, d, c] = frames[side];
      for (const sg of [-1, 1]) for (const w of [w0, w1]) {
        const cc = -shift + sg * wf;
        u0 = Math.max(u0, entryDepth(g, fr, cc * c[0], cc * c[1], w, d[0], d[1]) + 1.5);
      }
    }
    g.u0 = u0; g.ucat = u0 + g.lp;
    g.uend = g.ucat + g.bd + g.bl + g.bd * Math.sqrt(3);
    // the mouth (covered by the ear's root) has no wall, as every pocket: measured from 1.5 mm below the prongs' start
    let wall = Infinity;
    for (const side of [1, -1]) for (const p of pocketSamples(g, ...frames[side], shift, u0 + 1.5)) wall = Math.min(wall, surfaceDist(g, p));
    if (best === null || wall > best[1]) best = [shift, wall, u0];
    if (wall >= g.pocket_wall) { best = [shift, wall, u0]; break; }
  }
  const [shift, wall, u0] = best;
  g.tongue_shift = shift; g.pocket_side_wall = wall; g.u0 = u0;
  g.ucat = u0 + g.lp;
  g.uend = g.ucat + g.bd + g.bl + g.bd * Math.sqrt(3);
  for (const side of [1, -1]) g.pocket[side] = frames[side];
  // the two pockets stay pocket_wall apart (round heads with ears close to the pole)
  const pl = pocketSamples(g, ...frames[1], shift, 0, 6), pr = pocketSamples(g, ...frames[-1], shift, 0, 6);
  let gap = Infinity;
  for (const a of pl) for (const b of pr) gap = Math.min(gap, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
  g.pocket_gap = gap;
  // where the pocket's corners and the tongue's corners leave the head (the tongue meets a steep flank at a grazing
  // angle, so its inner corner leaves the head much higher up than its outer one)
  const wtop = g.wt / 2 + g.pocket_play - 0.1; // the widest tongue: ear_fit 0.10
  const [fr, d, c] = frames[1]; // both sides are mirror images
  const mouth = [];
  for (const sg of [-1, 1]) for (const w of [w0, w1]) mouth.push([sg, exitU(g, fr, d, c, -shift + sg * wf, w)]);
  const tops = {};
  for (const sg of [-1, 1]) tops[sg] = Math.min(...[-te / 2, -te / 2 + g.tk].map((w) => exitU(g, fr, d, c, -shift + sg * wtop, w))) - 1;
  g.u_top = Math.min(...mouth.map(([, u]) => u)) - 1; // the pocket's flat top, above the head everywhere
  g.u_tin = tops[-1]; g.u_tout = tops[1]; // the tongue's top edge, 1 mm above the surface at each side
  // the ear's root must cover the pocket's mouth, and the tongue's top must lie inside the ear (0.5 mm in), both within
  // the outline as the back chamfer and the front round move it in at their w. The ear moves by ear_shift along -a, so
  // its root has the same room at both sides; where the root is too narrow for that, it widens in 0.05 mm steps up to
  // 0.65 W (beyond, ear_at clamps)
  const pts = [];
  mouth.forEach(([sg, u], i) => pts.push([-shift + sg * wf, u, [w0, w1, w0, w1][i]]));
  for (const sg of [-1, 1]) for (const w of [-te / 2, -te / 2 + g.tk]) pts.push([-shift + sg * wtop, tops[sg], w]);
  const pv = pts.map(([cc, u, w]) => [cc * c[0] + u * d[0], cc * c[1] + u * d[1], earInset(g, w)]);
  const wb0 = g.ear_wb0, cap = Math.max(wb0, 0.65 * W);
  let outer, inner;
  for (let k = 0; k < 10000; k++) {
    g.ear_wb = Math.min(cap, wb0 + 0.05 * k);
    outer = pv.map(([a, v, e]) => earSide(g, 1, v) - a - e);
    inner = pv.map(([a, v, e]) => a - earSide(g, -1, v) - e);
    if ((Math.min(...outer) + Math.min(...inner)) / 2 >= 0.5 || g.ear_wb >= cap) break;
  }
  if (g.ear_wb !== wb0) earShape(g);
  const es = (g.ear_shift = (Math.min(...outer) - Math.min(...inner)) / 2);
  // sink: the root edge reaches down to v = -sink, so every point of it lies inside the head
  const sinks = [];
  for (const side of [1, -1]) {
    const fr = frames[side][0];
    let deep = 0;
    for (const sg of [-1, 1]) for (const w of [-te / 2, te / 2]) deep = Math.max(deep, entryDepth(g, fr, earSide(g, sg, 0) - es, 0, w, 0, -1));
    sinks.push(deep + 1);
  }
  g.ear_sink = Math.max(...sinks);
  g.mouth_room = Math.min(...pv.map(([, v]) => v)) >= -g.ear_sink ? Math.min(...outer) - es : -1;
}
// the boss block round each pocket (geom.bosses): from the pocket out into the lid wall, its underside a 45° plane
// rising from the wall towards the axis; boss_clear: its least gap to the collar top over radii <= ro
function bosses(g) {
  const wall = g.pocket_wall, top = g.H + 2;
  g.boss = {};
  let low = null;
  for (const side of [1, -1]) {
    const [fr, d, c] = g.pocket[side];
    const deep = pocketSamples(g, fr, d, c, g.tongue_shift, g.u0, 4), pts = pocketSamples(g, fr, d, c, g.tongue_shift, 0, 16);
    const cx = deep.reduce((s, p) => s + p[0], 0) / deep.length, cy = deep.reduce((s, p) => s + p[1], 0) / deep.length;
    const m = Math.hypot(cx, cy), ux = cx / m, uy = cy / m; // radial direction of the pocket
    const rho = pts.map((p) => p[0] * ux + p[1] * uy), lat = pts.map((p) => -p[0] * uy + p[1] * ux);
    const lo = Math.min(...lat) - wall, hi = Math.max(...lat) + wall, rhoIn = Math.min(...rho) - wall;
    const lim = Math.min(...pts.map((p, i) => p[2] - Math.sqrt(2) * wall + rho[i])); // z_a + rho_a <= lim
    const short = (z) => z + lidRCav(g, z) + 0.5 <= lim;
    let z = Math.min(...pts.map((p) => p[2])); // the highest z_a that fits: walk down, then bisect
    while (!short(z) && z > g.zs) z -= 0.25;
    let a = z, b = z + 0.25;
    for (let k = 0; k < 30; k++) { const mid = (a + b) / 2; if (short(mid)) a = mid; else b = mid; }
    const zA = a, rhoA = lidRCav(g, zA) + 0.5;
    g.boss[side] = { dir: [ux, uy], lat: (lo + hi) / 2, half: (hi - lo) / 2, rho_in: rhoIn, z_in: zA + rhoA - rhoIn, rho_a: rhoA, z_a: zA,
      rho_out: g.b + 5, top };
    low = low === null ? zA : Math.min(low, zA);
    const clear = zA + Math.max(0, rhoA - g.ro) - (g.zs + g.hc);
    g.boss_clear = side === 1 ? clear : Math.min(g.boss_clear, clear);
  }
  g.boss_low = low;
  g.boss_at = g.ear_at;
}

// ---- feet, tail ----

// height where the 45° cone under the tail ball (apex down, tangent to the ball) enters the body, or null
function tailEntry(g, rt, yc, zc) {
  const y0 = yc + rt / Math.sqrt(2), z0 = zc - rt / Math.sqrt(2);
  for (let i = 0; i <= 400; i++) {
    const dz = ((rt / Math.sqrt(2)) * i) / 400;
    if (y0 - dz <= rOut(g, z0 - dz)) return z0 - dz;
  }
  return null;
}
// smallest sink (fraction of rt, >= 0.2) for which the cone enters the body above z = floor; null if > 1
function tailFit(g, rt, zc, floor) {
  const ok = (k) => { const e = tailEntry(g, rt, rOut(g, zc) - k * rt, zc); return e !== null && e >= floor; };
  if (ok(0.2)) return 0.2;
  if (!ok(1)) return null;
  let lo = 0.2, hi = 1;
  for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
  return hi;
}
function feetTail(g) {
  const b = g.b, zs = g.zs;
  g.foot = { ax: g.foot_ax * b, ay: g.foot_ay * b, az: g.foot_az * b, x: g.foot_x * b, y: g.foot_y * b };
  const rt = g.tail_r * b, want = g.tail_z * g.H;
  if (g.tail_support) {
    // on the bed behind the lower part: the centre 0.6 rt high, so the bed cuts the ball where it leans 37° (its cone
    // ends below the bed: tailSolid stops at it), sunk tail_support_sink·rt into the body at that height
    const zc = 0.6 * rt, sink = g.tail_support_sink;
    Object.assign(g, { tail_part: "lower", tail_c: [0, rOut(g, zc) - sink * rt, zc], tail_rr: rt, tail_sink: sink, tail_ok: true });
    return;
  }
  // the ball keeps 2 mm off the seam: on the lower part its top stays below zs - 2, on the lid its cone enters the body
  // above zs + 1; it sinks into the body just as far as its 45° cone needs
  const cands = [];
  for (const [part, zc, floor] of [["lower", Math.min(want, zs - 2 - rt), -1e9], ["lid", Math.max(want, zs + 1 + 1.2 * rt), zs + 1]]) {
    if (zc - rt < 1 || zc + rt > g.zE) continue;
    const k = tailFit(g, rt, zc, floor);
    if (k !== null) cands.push([Math.abs(zc - want) + (k > 0.6 ? 40 : 0), part, zc, k]);
  }
  if (!cands.length) {
    Object.assign(g, { tail_ok: false, tail_part: null, tail_c: [0, 0, 0], tail_rr: rt, tail_sink: 0 });
    return;
  }
  cands.sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0) || x[2] - y[2] || x[3] - y[3]);
  const [, part, zc, k] = cands[0], sink = k + 0.05;
  Object.assign(g, { tail_part: part, tail_c: [0, rOut(g, zc) - sink * rt, zc], tail_rr: rt, tail_sink: sink, tail_ok: sink <= 0.7 });
}

// ---- the surface parameters (the skin: src/bunny_skin.js) ----

// inputs of the surface (bunny_params.json): they change the skin, not the OpenCascade bodies
export const SURFACE_PARAMS = ["pattern", "texture", "tex_size", "tex_height", "tex_slant", "tex_map", "tex_invert", "tex_ramp", "tex_zone",
  "texture2", "text", "text_font", "text_size", "text_pos", "face", "face_size", "stamp_height"];

// the surface's part of the environment (g: the bunny's sizes, bunnyEnv): tex (the texture: N cells around, about
// tex_size wide at the reference radius: the belly, on the round bunny's head zone the head), zone (both | lid | lower |
// two), tex2 (the lower part's texture in zone "two"), stamps (text on the belly's front, a face on the head's front),
// surfAmp (how far the surface stands out of the smooth bunny), skinned (a skin is needed)
export function surfaceEnv(spec, inputs, g) {
  const textured = inputs.pattern === "texture";
  const scale = (id) => spec.parameters.texture?.scale?.[id] ?? 1;
  const zone = textured ? inputs.tex_zone ?? "both" : null;
  const texOf = (id, r) => {
    const sc = scale(id), N = Math.max(Math.ceil(9 / sc), Math.round((2 * Math.PI * r) / (sc * (inputs.tex_size ?? 6))));
    return {
      texture: id, N, cell: (2 * Math.PI * r) / N, amp: inputs.tex_height, slant: inputs.tex_slant ?? 0, invert: Boolean(inputs.tex_invert),
      map: inputs.tex_map ?? "uniform", ramp: inputs.tex_ramp > 0 ? inputs.tex_ramp : Infinity,
    };
  };
  const rHead = g.style === "round" ? g.rH : g.b;
  const tex = textured ? texOf(inputs.texture, zone === "lid" || zone === "two" ? rHead : g.b) : null;
  const tex2 = zone === "two" ? texOf(inputs.texture2, g.b) : null;
  const text = String(inputs.text ?? "").trim(), face = inputs.face && inputs.face !== "none" ? inputs.face : null;
  const stamps = text || face ? {
    text, font: inputs.text_font, size: inputs.text_size, pos: (inputs.text_pos ?? 40) / 100, face, fsize: (inputs.face_size ?? 100) / 100,
    height: inputs.stamp_height,
  } : null;
  const surfAmp = textured || stamps ? Math.max(tex?.amp ?? 0, stamps ? (tex?.invert ? tex.amp : 0) + stamps.height : 0) : null;
  return { textured, tex, zone, tex2, stamps, surfAmp, skinned: textured || Boolean(stamps) };
}

// ---- the environment ----

// derived sizes, without the geometry kernel (names as in geom.py). inputs: bunny_params.json's parameters (style,
// height, wall, width, split, belly, belly_at, neck, head, head_top, chin, ear_length, ear_width,
// ear_spacing, ear_splay, fold, fold_at, fold_angle, inner_ear, ear_fit, feet, tail, colours, slicer).
// The searches take a few hundred ms on small bunnies: the last few results are kept
// (by the inputs of the shape); the surface's part (surfaceEnv) is added on every call
const envCache = new Map();
export const COLOUR_PARAMS = ["lid_filament", "ear_filament", "inner_filament", "pad_filament", "relief_filament", "colour_edge", "stamp_filament"];
const NOT_SHAPE = new Set([...SURFACE_PARAMS, ...COLOUR_PARAMS, "slicer"]);
export function bunnyEnv(spec, inputs) {
  const key = JSON.stringify(Object.keys(spec.parameters).filter((k) => !NOT_SHAPE.has(k)).map((k) => inputs[k]));
  let env = envCache.get(key);
  if (!env) {
    env = deriveEnv(spec, inputs);
    if (envCache.size > 16) envCache.delete(envCache.keys().next().value);
    envCache.set(key, env);
  }
  return { ...env, ...surfaceEnv(spec, inputs, env) };
}
function deriveEnv(spec, inputs) {
  const q = bunnyParams(spec, inputs), s = spec.shape;
  // the opening (2 ri) must reach min_open, the round head's shoulder lean at most max_shoulder: the egg body widens
  // (k), the round head's neck widens (kn), in 0.005 steps
  const [key, top] = q.style === "egg" ? ["k", 0.8] : ["kn", q.kh - 0.1];
  let val = q[key], bg;
  const why = [];
  for (;;) {
    bg = bodyOf(q, val);
    const small = 2 * (bg.rb - q.cr - q.tc) < q.min_open - 1e-9;
    const steep = q.style === "round" && bg.shoulder_lean > q.max_shoulder + 1e-9;
    if (!(small || steep) || val >= top) break;
    for (const [w, c] of [["opening", small], ["shoulder", steep]]) if (c && !why.includes(w)) why.push(w);
    val = Math.min(top, val + 0.005);
  }
  const g = { ...q, ...bg, shape: s };
  // feet: "none" | "feet" | "legs" (geom.py: True / False as feet / none)
  const kind = q.feet === true ? "feet" : q.feet === false ? "none" : q.feet ?? "none";
  Object.assign(g, { feet: kind === "feet", legs: kind === "legs", feet_kind: kind });
  g[`${key}_wanted`] = q[key];
  g.clamped = val > q[key] + 1e-9 ? key : null;
  g.clamp_why = why;
  Object.assign(g, bayonetSizes(s, g.zs, g.rb));
  g.thc = Math.atan(g.A1 / g.B1) + Math.asin((g.ri - g.hw) / Math.hypot(g.A1, g.B1));
  g.rim = g.b - g.rb - g.ce;
  g.z_ap = g.H - g.t; // lid ceiling: 45° cone to (0, H - t), as the egg
  // keyed pins: each leg spans -(dp + dst) .. lock + de from its pin; the gap between neighbouring legs (arc at ro)
  const ang = [...q.pins].sort((x, y) => x - y), span = (g.dp + g.dst) * RAD + q.lock + g.de * RAD;
  g.leg_span = span;
  g.leg_wall = Math.min(...ang.map((a, i) => ((((ang[(i + 1) % ang.length] - a) % 360) + 360) % 360 - span) * DEG * g.ro));
  // the ear root moves toward the pole (1° steps) until the pocket walls pass, the ear's root covers the pocket's mouth
  // and the boss blocks clear the collar
  g.ear_at_wanted = q.ear_at;
  let ok;
  for (;;) {
    ears(g);
    ok = g.pocket_side_wall >= g.pocket_wall - 1e-9 && g.pocket_gap >= g.pocket_wall && g.mouth_room >= 0.5;
    if (ok) { bosses(g); ok = g.boss_clear >= g.boss_gap - 1e-9; }
    if (ok || g.ear_at <= 12) break;
    g.ear_at -= 1;
  }
  if (!ok && g.boss_at !== g.ear_at) bosses(g);
  feetTail(g);
  // the legs' sizes (also without legs, as geom.py: the master's rows need the hip axis)
  g.leg = legSizes(s.leg, g.H, (z) => rOut(g, z), q.leg_play);
  // the ear root point and the tongue axis (gen.py's er0, ez0, da, dv), the folds
  g.er0 = g.rH * Math.sin(g.ear_at * DEG);
  g.ez0 = g.zE + g.a3 * Math.cos(g.ear_at * DEG);
  g.folded = { 1: g.fold === "both" || g.fold === "right", [-1]: g.fold === "both" || g.fold === "left" };
  delete g._prof; // (the profile sample is only for the searches; keep the env light for postMessage)
  delete g._cav;
  return g;
}

// [] when the bunny can be built, else reasons (geom.checks without the section leans, which the construction keeps):
// "rim" (lid rim under min_wall), "opening", "shoulder", "pocket", "mouth", "boss", "tail" (the ball sunk too deep),
// "legs" (the hip's rod would come out of the body: a narrow base)
export function bunnyProblems(env) {
  const out = [];
  if (env.rim < env.min_wall) out.push("rim");
  if (2 * env.ri < env.min_open - 1e-6) out.push("opening");
  if (env.style === "round" && env.shoulder_lean > env.max_shoulder + 0.05) out.push("shoulder");
  if (env.pocket_side_wall < env.pocket_wall - 1e-9 || env.pocket_gap < env.pocket_wall) out.push("pocket");
  if (env.mouth_room < 0.5 - 1e-9) out.push("mouth");
  if (env.boss_clear < env.boss_gap - 1e-9) out.push("boss");
  if (env.tail && !env.tail_ok) out.push("tail");
  if (env.legs && env.leg.rod_inside < 0.5) out.push("legs");
  return out;
}

// what the bunny changed to stay printable: "widened" (the egg body's width or the round head's neck, for the opening
// or the shoulder), "earsMoved" (the ear root toward the top), "tailOnLid" (a flat lower part)
export function bunnyNotes(env) {
  const out = [];
  if (env.clamped) out.push("widened");
  if (env.ear_at < env.ear_at_wanted - 1e-9) out.push("earsMoved");
  if (env.tail && env.tail_part === "lid") out.push("tailOnLid");
  if (env.rf / env.b > env.base + 0.025) out.push("baseWider");
  return out;
}

// ---- geometry ----

// the closed head (frame of the body): the lid's outside, also the hull the ears are trimmed by
export function lidOuter(R, env) {
  const { H, zs, b } = env;
  if (env.style === "egg") return revolve(R, [0, H], [[0, zs], [b, zs], [[0, H], b, env.a3]]);
  const { rN, zN, rH, zE, hs, hf, a3 } = env, dS = b - rN;
  return revolve(R, [0, H], [[0, zs], [b, zs],
    ...hermite((u) => [rN + (dS * (1 + Math.cos(Math.PI * u))) / 2, zs + hs * u], (u) => [((-dS * Math.PI) / 2) * Math.sin(Math.PI * u), hs], 0, 1, 24),
    ...hermite((u) => [rH + ((rN - rH) * (1 + Math.cos(Math.PI * u))) / 2, zN + hf * u], (u) => [((-(rN - rH) * Math.PI) / 2) * Math.sin(Math.PI * u), hf], 0, 1, 24),
    [[0, H], rH, a3]]);
}

// the lid's hollow (frame of the body): the bore, the cavity offset from the outside (egg: the ellipse (B2, A2); round:
// shoulder and flare offset radially by tr, the head ellipse (rH - tr, a3 - t)), cut back to the 45° shadow below a
// steep shoulder and to the 45° ceiling cone to (0, z_ap); without the boss blocks
function lidHollow(R, env) {
  const { zs, H, b, z_ap } = env;
  if (env.style === "egg") {
    const { A2, B2 } = env, thi = 2 * Math.atan(A2 / B2), q = [B2 * Math.sin(thi), zs - A2 * Math.cos(thi)]; // 45° chord to the apex
    return revolve(R, q, [[0, zs + A2], ...boreProfile(env), [q, B2, A2]]);
  }
  const { rN, zN, rH, zE, hs, hf, a3, tr, t, hb } = env, dS = b - rN, rHc = rH - tr, A3c = a3 - t;
  const ub1 = (hb + 0.5) / hs, rS1 = rN + (dS * (1 + Math.cos(ub1 * Math.PI))) / 2 - tr; // the shoulder 0.5 mm over the bore top
  const bore = boreProfile(env);
  let hollow = revolve(R, bore[0], [...bore.slice(1), [rS1, env.zb + 0.5],
    ...hermite((u) => [rN + (dS * (1 + Math.cos(Math.PI * u))) / 2 - tr, zs + hs * u], (u) => [((-dS * Math.PI) / 2) * Math.sin(Math.PI * u), hs], ub1, 1, 24),
    ...hermite((u) => [rH + ((rN - rH) * (1 + Math.cos(Math.PI * u))) / 2 - tr, zN + hf * u], (u) => [((-(rN - rH) * Math.PI) / 2) * Math.sin(Math.PI * u), hf], 0, 1, 24),
    [[0, zE + A3c], rHc, A3c]]);
  if ((Math.PI * dS) / (2 * hs) > 1) { // a shoulder steeper than 45°: below u2 the cavity keeps to the line r + z = rc2
    const u2 = 1 - Math.asin(Math.min(1, (2 * hs) / (Math.PI * dS))) / Math.PI;
    const rc2 = rN + (dS * (1 + Math.cos(u2 * Math.PI))) / 2 - tr + zs + hs * u2, z2 = zs + hs * u2, X = Math.max(b + 5, rc2 - zs + 3);
    hollow = cut(R, hollow, revolve(R, [rc2 - z2, z2], [[X, z2], [X, zs - 2], [rc2 - zs + 2, zs - 2]]));
  }
  return cut(R, hollow, revolve(R, [0, z_ap], [[0, H + 5], [b + 5, H + 5], [b + 5, z_ap - b - 5]]));
}

// the boss block round one pocket (geom.boss_outline): its outline in the vertical plane along the pocket's direction,
// 2·half across, lat off the axis plane
function bossBlock(R, bo) {
  const block = outline(R, [bo.rho_in, bo.top], [[bo.rho_in, bo.z_in], [bo.rho_a, bo.z_a], [bo.rho_out, bo.z_a], [bo.rho_out, bo.top]])
    .sketchOnPlane("XZ").extrude(2 * bo.half);
  const [y0, y1] = [block.boundingBox.bounds[0][1], block.boundingBox.bounds[1][1]];
  return block.translate([0, bo.lat - (y0 + y1) / 2, 0]).rotate(Math.atan2(bo.dir[1], bo.dir[0]) * RAD, [0, 0, 0], [0, 0, 1]);
}

// the tail: a ball on a tangent 45° cone (apex down), revolved about the vertical through its centre; a supporting
// tail stops at the bed (as gen.py: the arc ends there, the cone's line runs along it)
function tailSolid(R, env) {
  const r = env.tail_rr, zc = env.tail_c[2], ze = Math.min(r / Math.SQRT2, zc);
  return R.draw([0, r]).threePointsArcTo([Math.sqrt(r * r - ze * ze), -ze], [r, 0]).lineTo([0, -Math.min(r * Math.SQRT2, zc)]).close()
    .sketchOnPlane("XZ").revolve([0, 0, 1]).translate([0, env.tail_c[1], env.tail_c[2]]);
}

// the lower part (frame of the body, standing on its foot): foot and lower ellipse, collar, feet, tail, the hips' rods
// and knuckles, cavity (a flat floor t high, the ellipse (B1, A1) from thf to thc, then 45° to the collar's inner
// wall), keyed grooves, the hips' slots and sockets (the legs themselves: bunny_legs.js legSolids)
// the feet: half-ellipsoids at the front, cut at the bed
function feetSolids(R, env) {
  const f = env.foot, big = 4 * env.b;
  return [1, -1].map((side) => cut(R, R.makeEllipsoid(f.ax, f.ay, f.az).translate([side * f.x, -f.y, 0]), R.makeBox([-big, -big, -big], [big, big, 0])));
}
// plain: without feet, tail and hips (a textured part gets them by mesh booleans: bunnyAttachments)
export function makeLower(R, env, plain = false) {
  const { zs, b, a1, rf, rt, zt, B1, A1, thf, thc, ri, t, shape: s } = env;
  let body = fuse(R, revolve(R, [0, zs], [[0, 0], [rf, 0], [rt, zt], [[b, zs], b, a1]]), collar(R, env));
  if (env.feet && !plain) body = fuse(R, body, group(R, feetSolids(R, env)));
  if (env.tail && env.tail_part === "lower" && !plain) body = fuse(R, body, tailSolid(R, env));
  if (env.legs && !plain) for (const side of [1, -1]) body = fuse(R, body, hipAdd(R, env, side));
  body = cut(R, body, revolve(R, [B1 * Math.sin(thc), zs - A1 * Math.cos(thc)],
    [[ri, zs - s.hw], [ri, zs + s.hc + 1], [0, zs + s.hc + 1], [0, t], [B1 * Math.sin(thf), t], [[B1 * Math.sin(thc), zs - A1 * Math.cos(thc)], B1, A1]]));
  body = grooves(R, body, env, pinAngles(s));
  if (env.legs && !plain) for (const side of [1, -1]) body = cut(R, body, hipSub(R, env, side));
  return body;
}

// the lid (frame of the body, closed and locked): the head (with the tail on a flat bunny), hollowed but for the boss
// blocks, keyed pins, both ear pockets; plain: without the tail and the pockets (bunnyAttachments)
export function makeLid(R, env, plain = false) {
  let body = lidOuter(R, env);
  if (env.tail && env.tail_part === "lid" && !plain) body = fuse(R, body, tailSolid(R, env));
  const hollow = cut(R, lidHollow(R, env), group(R, [1, -1].map((side) => bossBlock(R, env.boss[side]))));
  body = pins(R, cut(R, body, hollow), env, pinAngles(env.shape));
  if (plain) return body;
  return cut(R, body, group(R, [1, -1].map((side) => earToBody(env, side, pocketTool(R, env, side)))));
}
// what a plain part (makeLower / makeLid with plain) lacks, as solids in the frame of the body: add (feet, tail, the
// hips' rods and knuckles), sub (the ear pockets, the hips' slots and sockets)
export function bunnyAttachments(R, env, part) {
  const add = [], sub = [];
  if (part === "lower" && env.feet) add.push(...feetSolids(R, env));
  if (part === "lower" && env.legs) for (const side of [1, -1]) { add.push(hipAdd(R, env, side)); sub.push(hipSub(R, env, side)); }
  if (env.tail && env.tail_part === part) add.push(tailSolid(R, env));
  if (part === "lid") for (const side of [1, -1]) sub.push(earToBody(env, side, pocketTool(R, env, side)));
  return { add, sub };
}

// ---- ears (print frame of one side: x = side * a, y = v, z = w + ear_t / 2) ----

// the ear's print frame -> the frame of the body (proper rotations; the shape is consumed): the ear plane (gen.py's
// ear_plane: x = side * a, -Y = w, Z = v), then turn, lean and splay, then to the root point
export function earToBody(env, side, shape) {
  return shape.translate([0, 0, -env.ear_t / 2]).rotate(90, [0, 0, 0], [1, 0, 0])
    .rotate(side * env.ear_turn, [0, 0, 0], [0, 0, 1]).rotate(-env.ear_lean, [0, 0, 0], [1, 0, 0]).rotate(side * env.ear_splay, [0, 0, 0], [0, 1, 0])
    .translate([side * env.er0, 0, env.ez0]);
}
export function bodyToEar(env, side, shape) {
  return shape.translate([-side * env.er0, 0, -env.ez0])
    .rotate(-side * env.ear_splay, [0, 0, 0], [0, 1, 0]).rotate(env.ear_lean, [0, 0, 0], [1, 0, 0]).rotate(-side * env.ear_turn, [0, 0, 0], [0, 0, 1])
    .rotate(-90, [0, 0, 0], [1, 0, 0]).translate([0, 0, env.ear_t / 2]);
}
// the same as a 3x4 matrix (rows), for meshes: body = M · [x, y, z, 1]
export function earMatrix(env, side) {
  const c = (a) => Math.cos(a * DEG), s = (a) => Math.sin(a * DEG);
  const mul = (A, B) => A.map((row) => [0, 1, 2].map((j) => row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j]));
  const Rx = (a) => [[1, 0, 0], [0, c(a), -s(a)], [0, s(a), c(a)]], Ry = (a) => [[c(a), 0, s(a)], [0, 1, 0], [-s(a), 0, c(a)]];
  const Rz = (a) => [[c(a), -s(a), 0], [s(a), c(a), 0], [0, 0, 1]];
  const M = mul(Ry(side * env.ear_splay), mul(Rx(-env.ear_lean), mul(Rz(side * env.ear_turn), Rx(90))));
  const T = [side * env.er0, 0, env.ez0], h = -env.ear_t / 2;
  return M.map((row, i) => [...row, row[2] * h + T[i]]);
}

// Ear B (bunny_spec.md "Ears"), as gen.py builds it in SolidCraft: the right ear's shape in its print frame (x = a, the
// left ear is its mirror image), moved by ear_shift along -a, trimmed by the head's hull, with its tongue
const to3 = (q, z) => [q[0], q[1], z];
const sampled = (f, u0, u1, n, warp = (x) => x) => Array.from({ length: n + 1 }, (_, i) => f(u0 + (u1 - u0) * warp(i / n)));
// a B-spline through the points at the parameters i / (n - 1), at height z: the rails of a ruled loft share their
// parameters, so its rulings join matching points (the back chamfer and the dish's drafted wall come out exact)
function bspline(R, pts, z) {
  const oc = R.getOC(), n = pts.length, P = new oc.NCollection_Array1_gp_Pnt(1, n), T = new oc.NCollection_Array1_double(1, n);
  pts.forEach((q, i) => {
    const p = new oc.gp_Pnt(q[0], q[1], z);
    P.SetValue(i + 1, p);
    p.delete();
    T.SetValue(i + 1, i / (n - 1));
  });
  const fit = new oc.GeomAPI_PointsToBSpline();
  fit.Init(P, T, 3, 5, oc.GeomAbs_Shape.GeomAbs_C2, 1e-4);
  if (!fit.IsDone()) throw new Error("ear: rail fit failed");
  const mk = new oc.BRepBuilderAPI_MakeEdge(fit.Curve()), edge = new R.Edge(mk.Edge());
  for (const o of [P, T, fit, mk]) o.delete();
  return edge;
}
// a closed loop of edges ({line: [p, q]} or {pts}) as a wire at height z
const loopWire = (R, loop, z) => R.assembleWire(loop.map((e) => (e.line ? R.makeLine(to3(e.line[0], z), to3(e.line[1], z)) : bspline(R, e.pts, z))));
// each edge starts exactly where the one before ends
function joined(E) {
  const pts = (k) => E[k].line ?? E[k].pts;
  for (let k = 0; k < E.length; k++) {
    const a = pts(k), b = pts((k + 1) % E.length);
    b[0] = a[a.length - 1].slice();
  }
  return E;
}
// the ear outline moved e inward in its plane (the root edge stays at v = -sink): the root sides, the lower parts (by
// v), the upper half-ellipses (by tau) to the tip
function earLoop(g, e) {
  const L = g.ear_L, vc = g.ear_c * L, A = L - vc, W = g.ear_W, sink = g.ear_sink;
  const xr = earSide(g, 1, 0) - e, xl = earSide(g, -1, 0) + e;
  const upOff = (s, tau) => {
    const [a, v] = earUp(g, s, tau), dv = -A * Math.sin(tau);
    const da = ((2 * g.ear_curve * v) / L) * dv + s * earK(g, s) * (W / 2) * Math.cos(tau), l = Math.hypot(da, dv);
    return [a + (e * s * dv) / l, v - (e * s * da) / l];
  };
  return joined([
    { line: [[xl, -sink], [xr, -sink]] }, { line: [[xr, -sink], [xr, 0]] },
    { pts: sampled((v) => earOff(g, 1, v, e), 0, vc, 160, (x) => x ** 1.6) },
    { pts: sampled((t) => upOff(1, t), Math.PI / 2, 0, 220, (x) => 1 - (1 - x) ** 1.5) },
    { pts: sampled((t) => upOff(-1, t), 0, Math.PI / 2, 220, (x) => x ** 1.5) },
    { pts: sampled((v) => earOff(g, -1, v, e), vc, 0, 160, (x) => 1 - (1 - x) ** 1.6) },
    { line: [[xl, 0], [xl, -sink]] },
  ]);
}
// the dish's outline moved e inward (0: its top edge in the front face; ins: its floor): the sides' offsets by rim + e
// from vb up, the straight top cap or the folded ear's corners (arcs, radius rcf) with the run between them, the bottom
// cap (the caps' offsets point by point)
function dishLoop(g, kind, e) {
  const d = g.dish, rim = d.rim, N = 160;
  const capIn = (c) => (x) => {
    const q = bezier(c, x), t = bezierD(c, x), l = Math.hypot(t[0], t[1]);
    return [q[0] - (e * t[1]) / l, q[1] + (e * t[0]) / l];
  };
  const bottom = { pts: sampled(capIn(d.bottom), 0, 1, N) };
  if (kind === "straight") {
    return joined([{ pts: sampled((v) => earOff(g, 1, v, rim + e), d.vb, d.vt, N) }, { pts: sampled(capIn(d.top), 0, 1, N) },
      { pts: sampled((v) => earOff(g, -1, v, rim + e), d.vt, d.vb, N) }, bottom]);
  }
  const c = d.corner, r = d.rcf - e, ang = (C, Q) => Math.atan2(Q[1] - C[1], Q[0] - C[0]);
  const arc = (C, Q0, Q1) => {
    const a0 = ang(C, Q0);
    let a1 = ang(C, Q1);
    if (a1 < a0) a1 += 2 * Math.PI;
    return sampled((t) => [C[0] + r * Math.cos(t), C[1] + r * Math.sin(t)], a0, a1, N / 2);
  };
  const ar = arc(c.cr, c.sr, c.er), al = arc(c.cl, c.el, c.sl);
  return joined([{ pts: sampled((v) => earOff(g, 1, v, rim + e), d.vb, c.vr, N) }, { pts: ar }, { line: [ar[ar.length - 1], al[0]] },
    { pts: al }, { pts: sampled((v) => earOff(g, -1, v, rim + e), c.vl, d.vb, N) }, bottom]);
}
// least distance from (x, y) to a polyline
function polyDist(pts, x, y) {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], dx = pts[i + 1][0] - x0, dy = pts[i + 1][1] - y0, l2 = dx * dx + dy * dy;
    const s = l2 > 0 ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - x0 - s * dx, y - y0 - s * dy));
  }
  return best;
}
// the right ear, flat, in its print frame (x = a, y = v, z from the back face): the outline ear_t thick with the back
// chamfer (45°, the ear prints on its back) as a ruled loft, the ear plain below v = ear_root_plain (the root sides
// stay upright: where the trim face met a chamfer, the corner leaned 62°), the front round, the dish (kind "straight"
// / "corner", null: none) cut by a drafted tool with its floor round, then the dish's rim round. dishRounds false: the
// dish without its two rounds, as the SolidCraft master has it (bunny_spec.md "Dish in the master"; for the checks
// against it)
function flatEar(R, env, kind, dishRounds = true) {
  const te = env.ear_t, ec = env.ear_ec;
  const rp = env.ear_root_plain, big = 4 * (env.ear_L + env.ear_W);
  let ear = R.loft([loopWire(R, earLoop(env, ec), 0), loopWire(R, earLoop(env, 0), ec), loopWire(R, earLoop(env, 0), te)], { ruled: true });
  const plain = R.basicFaceExtrusion(R.makeFace(loopWire(R, earLoop(env, 0), 0)), new R.Vector([0, 0, te]));
  ear = fuse(R, cut(R, ear, R.makeBox([-big, -big, -1], [big, rp, te + 1])), common(R, plain, R.makeBox([-big, -big, -1], [big, rp, te + 1])));
  ear = ear.fillet(env.ear_er, (e) => e.inPlane("XY", te).not((f) => f.inDirection("X")));
  if (!kind) return ear;
  const d = env.dish, top = dishLoop(env, kind, 0);
  let tool = R.loft([loopWire(R, dishLoop(env, kind, d.ins), te - d.dd), loopWire(R, top, te), loopWire(R, top, te + 0.6)], { ruled: true });
  if (!dishRounds) return cut(R, ear, tool);
  tool = tool.fillet(d.rf, (e) => e.inPlane("XY", te - d.dd));
  ear = cut(R, ear, tool);
  // the rim: the front face's edges on the dish's top outline (the front round's edge lies rim - er away)
  const rimPts = top.flatMap((e) => e.line ?? e.pts);
  return ear.fillet(d.rr, (e) => e.inPlane("XY", te).when(({ element }) => {
    const p = element.pointAt(0.5), on = polyDist(rimPts, p.x, p.y) < 0.2;
    p.delete();
    return on;
  }));
}
// the bend's section: the cut face (plane y = 0, z up from the back face) with its back chamfers at 45° in that plane,
// from FOLD_D under the side's foot (z = ec) down; their old bottoms lay ec/sin θ inward (θ: where the line crosses
// the outline). The master does the same with a triangle on each end (gen.py), whose 45° edge would lie within µm of
// the foot there: hence FOLD_D, the side runs down to ec - FOLD_D. Returns the face, its back's ends x0, x1 and the
// sides' feet l0, l1 (x at z = ec)
const FOLD_D = 0.02;
function bendSection(R, face, ec) {
  const edges = face.outerWire().edges, ends = edges.map((e) => [e.startPoint, e.endPoint]);
  const z0 = (p) => Math.abs(p.z) < 1e-6, zc = (p) => Math.abs(p.z - ec) < 1e-6;
  const chamfer = ends.map(([a, b]) => (z0(a) && zc(b)) || (zc(a) && z0(b)));
  const tops = ends.filter((_, i) => chamfer[i]).map(([a, b]) => (zc(a) ? a : b)).sort((p, q) => p.x - q.x);
  if (tops.length !== 2) throw new Error(`bend section: ${tops.length} chamfer edges`);
  const bot = (top) => [top.x + (top === tops[0] ? ec - FOLD_D : FOLD_D - ec), 0, 0];
  // each chamfer becomes two lines, in the wire's order: from the end the previous edge shares
  const near = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.z - q.z) < 1e-6;
  const out = edges.flatMap((e, i) => {
    const [a, b] = ends[i];
    if (chamfer[i]) {
      const top = zc(a) ? a : b, t = tops.find((p) => Math.abs(p.x - top.x) < 1e-9);
      const pts = [[top.x, top.y, top.z], [top.x, top.y, ec - FOLD_D], bot(t)];
      if (!ends[(i + edges.length - 1) % edges.length].some((p) => near(p, top))) pts.reverse();
      return [R.makeLine(pts[0], pts[1]), R.makeLine(pts[1], pts[2])];
    }
    if (z0(a) && z0(b)) return [R.makeLine(bot(tops[0]), bot(tops[1]))];
    return [e];
  });
  return { face: R.makeFace(R.assembleWire(out)), x0: bot(tops[0])[0], x1: bot(tops[1])[0], l0: tops[0].x, l1: tops[1].x };
}
// the master's triangles in the cut plane (gen.py, the checks against it only): on each end from ec - FOLD_D inward
// of the side's foot at 45° up to a corner 0.08 mm outside the side and ec + 0.06 high, back to 2·ec inward. Joined
// to the cut face they make the same section as bendSection, plus a sliver ridge outside each side
function masterTriangles(R, sec, ec) {
  return [[sec.l0, 1], [sec.l1, -1]].map(([l, s]) => R.makeFace(R.assembleWire([
    [l + s * (ec - FOLD_D), 0, 0], [l - s * 0.08, 0, ec + 0.06], [l + s * 2 * ec, 0, 0],
  ].map((p, i, a) => R.makeLine(p, a[(i + 1) % 3])))));
}
// fold the right ear (print frame) as gen.py does (bunny_spec.md "Fold"): the fold line (through (0, fold_v), rising
// outward at fold_tilt) turned onto the x axis, the ear cut there (the tip from a copy), the bend the base's cut face
// revolved by fold_ang about an axis fold_r above the front face, so the ear's round and chamfer go on round the bend.
// The cut face's back chamfers become 45° in the cut plane first (bendSection): the fold line crosses the outline at an
// angle, which flattens them, and revolved they would hang over 45° near the bed. The tip turns with the bend, and a
// 45° foot under the bend's outer arc near the bed is as wide as the section's back. masterFold: the bend as the
// master builds it (the cut face revolved, the triangles revolved and joined: their sliver ridges too)
function foldEar(R, env, ear, masterFold = false) {
  const te = env.ear_t, Ro = env.fold_r + te, zA = te + env.fold_r, ph = env.fold_ang, big = 4 * (env.ear_L + env.ear_W);
  const e2 = ear.translate([0, -env.fold_v, 0]).rotate(-env.fold_tilt, [0, 0, 0], [0, 0, 1]);
  const base = cut(R, e2.clone(), R.makeBox([-big, 0, -big], [big, big, big]));
  const cutFace = () => base.faces.find((f) => { const [lo, hi] = f.boundingBox.bounds; return Math.abs(lo[1]) < 1e-6 && Math.abs(hi[1]) < 1e-6; });
  const sec = bendSection(R, cutFace(), env.ear_ec);
  const tip = cut(R, e2, R.makeBox([-big, -big, -big], [big, 0, big])).rotate(ph, [0, 0, zA], [1, 0, 0]);
  let bend = R.revolution(masterFold ? cutFace() : sec.face, [0, 0, zA], [1, 0, 0], ph);
  if (masterFold) for (const tri of masterTriangles(R, sec, env.ear_ec)) bend = fuse(R, bend, R.revolution(tri, [0, 0, zA], [1, 0, 0], ph));
  const E = 0.3, rs = Ro - E;
  // the foot at radii over Ro - E, up to zA - Ro/√2 high, from E behind the fold line
  const foot = R.draw([-E, 0]).lineTo([(Math.SQRT2 - 1) * Ro, 0]).lineTo([Ro / Math.SQRT2, zA - Ro / Math.SQRT2])
    .lineTo([rs / Math.SQRT2, zA - rs / Math.SQRT2]).threePointsArcTo([0, zA - rs], [rs * Math.sin(22.5 * DEG), zA - rs * Math.cos(22.5 * DEG)])
    .lineTo([-E, zA - rs]).close().sketchOnPlane("YZ", sec.x0).extrude(sec.x1 - sec.x0);
  let out = fuse(R, base, bend);
  out = fuse(R, out, tip);
  out = fuse(R, out, foot);
  return out.rotate(env.fold_tilt, [0, 0, 0], [0, 0, 1]).translate([0, env.fold_v, 0]);
}
// the right ear's shape mirrored for the left one and moved by ear_shift along -a, in the print frame of its side
const earPlaced = (env, side, ear) => (side < 0 ? ear.mirror("YZ", [0, 0, 0]) : ear).translate([-side * env.ear_shift, 0, 0]);
// the tongue (print frame): the plug star's barbed tongue grown by pocket_play - ear_fit per side, flush with the back
// face, tk thick, pointing straight down in the lid's print pose (along (da, dv)), its top 1 mm above the head
function tongue(R, env, side) {
  const [, [da, dv], [ca, cv]] = env.pocket[side], c0 = -env.tongue_shift, gr = env.pocket_play - env.ear_fit;
  const hw = env.wt / 2 + gr, { bd, bl, u0 } = env, s2 = env.sw / 2, uc = env.ucat + gr, ue = env.uend + gr;
  const at = (c, u) => [side * ((c0 + c) * ca + u * da), (c0 + c) * cv + u * dv];
  const prong = [[hw, uc], [hw + bd, uc + bd], [hw + bd, uc + bd + bl], [hw, ue], [s2, ue], [s2, u0]];
  let pen = R.draw(at(-hw, env.u_tin)).lineTo(at(hw, env.u_tout));
  for (const [c, u] of prong) pen = pen.lineTo(at(c, u));
  pen = pen.threePointsArcTo(at(-s2, u0), at(0, u0 - s2));
  for (const [c, u] of [...prong].reverse().slice(1)) pen = pen.lineTo(at(-c, u));
  return pen.close().sketchOnPlane("XY").extrude(env.tk);
}
// the pocket tool (print frame of its ear): pocket_play round the plug star's tongue, from the flat top above the head
// down past the catch shoulder to the floor
function pocketTool(R, env, side) {
  const [, [da, dv], [ca, cv]] = env.pocket[side], c0 = -env.tongue_shift, pp = env.pocket_play, { wf, bd } = env;
  const at = (c, u) => [side * ((c0 + c) * ca + u * da), (c0 + c) * cv + u * dv];
  const uc = env.ucat + pp, ue = env.uend + pp, half = [[wf, env.u_top], [wf, uc], [wf + bd, uc + bd], [wf + bd, ue]];
  const pts = [...half, ...[...half].reverse().map(([c, u]) => [-c, u])].map(([c, u]) => at(c, u));
  return outline(R, pts[0], pts.slice(1)).sketchOnPlane("XY", -pp).extrude(env.tk + 2 * pp);
}
// one ear in its print frame (laid on its back): flat with its dish, folded if chosen, trimmed by the head's hull (so
// it sits flush), with its tongue. hull: lidOuter (frame of the body, kept). dishRounds false, masterFold true: as the
// SolidCraft master builds it (the checks against the master)
export function makeEar(R, env, side, hull, { dishRounds = true, masterFold = false } = {}) {
  let ear = flatEar(R, env, env.dish_kind[side], dishRounds);
  if (env.folded[side]) ear = foldEar(R, env, ear, masterFold);
  ear = cut(R, earPlaced(env, side, ear), bodyToEar(env, side, hull.clone()));
  return fuse(R, ear, tongue(R, env, side));
}

// ---- fit test ----

// the fit test at the bunny's own size: the lower part's collar with FIT_BAND mm of shell below the split, the lid's
// rim up to FIT_TOP mm above the bore (both: the keyed bayonet), the head's cap above both boss blocks (the pockets,
// printed on its cut face) and an ear stub per side (the ear up to its widest point, plain, with the tongue)
export const FIT_BAND = 5, FIT_TOP = 3;
export const fitCapZ = (env) => Math.max(env.zs + env.hb + FIT_TOP + 2, Math.min(env.boss[1].z_a, env.boss[-1].z_a) - 2);
export function fitPart(R, env, part, solid, hull = null) {
  const big = env.b + env.H;
  const keep = (lo, hi) => { const box = R.makeBox([-big, -big, lo], [big, big, hi]), out = common(R, solid, box); box.delete(); return out; };
  if (part === "fit_lower") return keep(env.zs - FIT_BAND, env.H + 1);
  if (part === "fit_lid") return keep(env.zs - 1, env.zs + env.hb + FIT_TOP);
  if (part === "fit_head") return keep(fitCapZ(env), env.H + big);
  const side = part === "fit_ear_right" ? 1 : -1, vc = env.ear_c * env.ear_L;
  let ear = cut(R, flatEar(R, env, null), R.makeBox([-big, vc, -big], [big, big, big]));
  ear = cut(R, earPlaced(env, side, ear), bodyToEar(env, side, hull.clone()));
  return fuse(R, ear, tongue(R, env, side));
}

// ---- printing and files ----

export const PARTS = ["lower", "lid", "ear_right", "ear_left"];
export const FIT_PARTS = ["fit_lower", "fit_lid", "fit_head", "fit_ear_right", "fit_ear_left"];
export const PART_KEYS = {
  lower: "bunny.partLower", lid: "bunny.partLid", ear_right: "bunny.partEarRight", ear_left: "bunny.partEarLeft",
  fit_lower: "bunny.partFitLower", fit_lid: "bunny.partFitLid", fit_head: "bunny.partFitHead",
  fit_ear_right: "bunny.partFitEarRight", fit_ear_left: "bunny.partFitEarLeft",
};
export const sideOf = (part) => (part.endsWith("right") ? 1 : -1);
export const isEar = (part) => part.includes("ear");
// z offset from the part's build frame to its print pose: the lower part stands on its foot, the lid and its ring lie
// on their rims, the cap on its cut face; ears and stubs are built in their print frame
export const printLift = (env, part) => ({ lower: 0, lid: -env.zs, fit_lower: -(env.zs - FIT_BAND), fit_lid: -env.zs, fit_head: -fitCapZ(env) })[part] ?? 0;
export const liftMesh = (mesh, dz) => {
  const pos = Float64Array.from(mesh.pos);
  for (let i = 2; i < pos.length; i += 3) pos[i] += dz;
  return { ...mesh, pos };
};
// a mesh {pos} moved by a 3x4 matrix (earMatrix: an ear from its print frame into the body)
export function placeMesh(mesh, M) {
  const p = mesh.pos, pos = new Float64Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    for (let r = 0; r < 3; r++) pos[i + r] = M[r][0] * p[i] + M[r][1] * p[i + 1] + M[r][2] * p[i + 2] + M[r][3];
  }
  return { ...mesh, pos };
}
// the ear outline's points in its own frame (a outward), from the outer root corner (v = 0) over the tip to the inner one
function earOutline(g, n = 200) {
  const vc = g.ear_c * g.ear_L, out = [];
  for (let i = 0; i <= n; i++) { const v = vc * (i / n) ** 1.6; out.push([earSide(g, 1, v), v]); }
  for (let i = 1; i < n; i++) out.push(earUp(g, 1, (Math.PI / 2) * (1 - i / n)));
  out.push([g.ear_curve * g.ear_L, g.ear_L]);
  for (let i = 1; i <= n; i++) out.push(earUp(g, -1, (Math.PI / 2) * (i / n)));
  for (let i = 1; i <= n; i++) { const v = vc * (1 - i / n) ** 1.6; out.push([earSide(g, -1, v), v]); }
  return out;
}
// the tips of the ears in the frame of the body (a folded ear: the tip after the fold), for the height with the ears
function earTop(env, side) {
  const fr = earFrame(env, side), es = env.ear_shift;
  if (!env.folded[side]) return toBody(fr, env.ear_curve * env.ear_L - es, env.ear_L, 0)[2];
  // fold_map (geom.py) of the outline's points, the highest
  const bt = env.fold_tilt * DEG, d = [Math.cos(bt), Math.sin(bt)], np = [-Math.sin(bt), Math.cos(bt)], wa = env.ear_t / 2 + env.fold_r;
  const ph = env.fold_ang * DEG;
  let top = -Infinity;
  for (const [a, v] of earOutline(env)) for (const w of [-env.ear_t / 2, env.ear_t / 2]) {
    const s = a * np[0] + (v - env.fold_v) * np[1];
    let p = [a, v, w];
    if (s > 0) {
      const along = a * d[0] + (v - env.fold_v) * d[1], rw = w - wa;
      const s2 = s * Math.cos(ph) - rw * Math.sin(ph), w2 = s * Math.sin(ph) + rw * Math.cos(ph) + wa;
      p = [along * d[0] + s2 * np[0], env.fold_v + along * d[1] + s2 * np[1], w2];
    }
    top = Math.max(top, toBody(fr, p[0] - es, p[1], p[2])[2]);
  }
  return top;
}
// sizes: the body's and the parts' as they print [width, depth, height] (estimates before the build; the ears with
// their tongues, the lower part with its legs), the height with the ears
export function bunnySizes(env) {
  const w = 2 * env.b, earLen = env.ear_L + env.ear_sink + env.uend * 0.9;
  return {
    total: Math.max(env.H, earTop(env, 1), earTop(env, -1)),
    lower: [w, env.legs ? env.b + Math.max(env.b, env.leg.length + env.leg.pad_h) : w, env.zs + env.shape.hc], lid: [w, w, env.H - env.zs],
    ear: [env.ear_W, earLen, env.ear_t],
  };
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

// the inner ear's faces of an ear's mesh (replicad's solid.mesh() in the print frame of side: float32 vertices per
// face, faceGroups in index units): the dish's faces, whose points all lie in its depth band (ear_t - dd .. ear_t, not
// all on the front face) and more than rim / 2 inside the ear outline (the front round reaches er in, the dish's rim
// round about rim - 1.1 mm). Returns a flag per triangle (1: inner ear)
export function innerEarFlags(env, m, side) {
  const te = env.ear_t, d = env.dish, out = new Uint8Array(m.triangles.length / 3);
  if (!env.dish_kind[side]) return out;
  const z0 = te - d.dd - 1e-3, rim = earOutline(env, 400);
  for (const { start, count } of m.faceGroups) {
    let ok = true, below = false;
    for (let k = start; k < start + count && ok; k++) {
      const i = 3 * m.triangles[k], z = m.vertices[i + 2];
      if (z < z0 || z > te + 1e-3) ok = false;
      else {
        if (z < te - 1e-3) below = true;
        if (polyDist(rim, side * m.vertices[i] + env.ear_shift, m.vertices[i + 1]) < d.rim / 2) ok = false;
      }
    }
    if (ok && below) out.fill(1, start / 3, (start + count) / 3);
  }
  return out;
}

// the unit normal of triangle a, b, c of points V ([0, 0, 0] if degenerate)
function triNormal(V, a, b, c) {
  const ux = V[3 * b] - V[3 * a], uy = V[3 * b + 1] - V[3 * a + 1], uz = V[3 * b + 2] - V[3 * a + 2];
  const vx = V[3 * c] - V[3 * a], vy = V[3 * c + 1] - V[3 * a + 1], vz = V[3 * c + 2] - V[3 * a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
  return l < 1e-12 ? [0, 0, 0] : [nx / l, ny / l, nz / l];
}
// the down-facing lean of triangle a, b, c (degrees from vertical: 90 a ceiling, 45 a 45° overhang)
const triLean = (V, a, b, c) => (Math.asin(Math.max(-1, Math.min(1, -triNormal(V, a, b, c)[2]))) * 180) / Math.PI;
// the lean of edge u-v between triangles (u, v, w) and (v, u, x) as a leading corner ridge (overhang.js ridgeCheck:
// both faces down, folded 20° or more, convex, the edge's run leading outward), else 0; x undefined: no neighbour
function ridgeLean(V, u, v, w, x) {
  if (x === undefined) return 0;
  const n1 = triNormal(V, u, v, w), n2 = triNormal(V, v, u, x);
  if (n1[2] > -1e-3 || n2[2] > -1e-3 || n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] > Math.cos((20 * Math.PI) / 180)) return 0;
  if (n2[0] * (V[3 * w] - V[3 * u]) + n2[1] * (V[3 * w + 1] - V[3 * u + 1]) + n2[2] * (V[3 * w + 2] - V[3 * u + 2]) > -1e-9) return 0;
  let ex = V[3 * v] - V[3 * u], ey = V[3 * v + 1] - V[3 * u + 1], ez = V[3 * v + 2] - V[3 * u + 2];
  if (ez < 0) { ex = -ex; ey = -ey; ez = -ez; }
  if (ez < 1e-9 * Math.hypot(ex, ey, ez)) return 0;
  const mx = ex / ez, my = ey / ez, det = n1[0] * n2[1] - n1[1] * n2[0];
  if (Math.abs(det) < 1e-12 || (mx * n2[1] - my * n2[0]) / det < 0 || (n1[0] * my - n1[1] * mx) / det < 0) return 0;
  return (Math.atan(Math.hypot(mx, my)) * 180) / Math.PI;
}

// OCC tessellates a trimmed 45° cone about Z (the lid's ceiling beside the ear pockets) into skewed triangles: their
// third corner lies beyond the opposite chord, and they lean up to 51° (59° on the smallest bunnies), where a slicer
// supports them (PrusaSlicer from 49°, its threshold 40° + 1°). A finer mesh does not cure it. So the edge between two
// triangles of one face whose four corners lie on one 45° cone about Z (r + z or r - z equal within 1 µm) is flipped
// where that lowers the worst of the two triangles' leans and the leading ridges (ridgeLean) of the shared edge and
// the four around (a flip can fold a ridge outward): the points stay, the faces keep their borders (solid.mesh() has
// its points per face), and the cone's worst facet drops to about 45.5°. In place on m (replicad's solid.mesh() with
// faceGroups, Z the part's axis); running it again changes nothing. Returns the number of flips
export function coneFlips(m) {
  const V = m.vertices, T = m.triangles;
  const on = (q) => {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const v of q) {
      const r = Math.hypot(V[3 * v], V[3 * v + 1]), z = V[3 * v + 2];
      a0 = Math.min(a0, r + z); a1 = Math.max(a1, r + z); b0 = Math.min(b0, r - z); b1 = Math.max(b1, r - z);
    }
    return a1 - a0 < 1e-3 || b1 - b0 < 1e-3;
  };
  let flips = 0;
  for (const { start, count } of m.faceGroups) {
    for (let pass = 0; pass < 30; pass++) {
      const edge = new Map(), key = (a, b) => a * 4294967296 + b;
      for (let k = start; k < start + count; k += 3) for (let e = 0; e < 3; e++) edge.set(key(T[k + e], T[k + (e + 1) % 3]), k);
      const opp = (u, v) => { // the third corner of the triangle with edge u -> v
        const t = edge.get(key(u, v));
        return t === undefined ? undefined : [T[t], T[t + 1], T[t + 2]].find((x) => x !== u && x !== v);
      };
      const done = new Set();
      let n = 0;
      for (let k = start; k < start + count; k += 3) {
        if (done.has(k)) continue;
        for (let e = 0; e < 3; e++) {
          const a = T[k + e], b = T[k + (e + 1) % 3], c = T[k + (e + 2) % 3], j = edge.get(key(b, a));
          if (j === undefined || done.has(j)) continue;
          const d = opp(b, a);
          if (Math.max(triLean(V, a, b, c), triLean(V, b, a, d)) < 45.5 || edge.has(key(c, d)) || edge.has(key(d, c)) || !on([a, b, c, d])) continue;
          const xcb = opp(c, b), xac = opp(a, c), xda = opp(d, a), xbd = opp(b, d);
          const old = Math.max(triLean(V, a, b, c), triLean(V, b, a, d), ridgeLean(V, a, b, c, d), ridgeLean(V, b, c, a, xcb),
            ridgeLean(V, c, a, b, xac), ridgeLean(V, a, d, b, xda), ridgeLean(V, d, b, a, xbd));
          const nab = triNormal(V, a, b, c), nba = triNormal(V, b, a, d), s = [nab[0] + nba[0], nab[1] + nba[1], nab[2] + nba[2]];
          if (![[c, a, d], [c, d, b]].every(([p, q, r]) => { const w = triNormal(V, p, q, r); return w[0] * s[0] + w[1] * s[1] + w[2] * s[2] > 1e-9; })) continue;
          const neu = Math.max(triLean(V, c, a, d), triLean(V, c, d, b), ridgeLean(V, c, d, b, a), ridgeLean(V, c, a, d, xac),
            ridgeLean(V, a, d, c, xda), ridgeLean(V, d, b, c, xbd), ridgeLean(V, b, c, d, xcb));
          if (neu >= old - 1e-6) continue;
          T[k] = c; T[k + 1] = a; T[k + 2] = d; T[j] = c; T[j + 1] = d; T[j + 2] = b;
          edge.delete(key(a, b)); edge.delete(key(b, a));
          for (const [p, q, t] of [[c, a, k], [a, d, k], [d, c, k], [c, d, j], [d, b, j], [b, c, j]]) edge.set(key(p, q), t);
          done.add(k); done.add(j); n++;
          break;
        }
      }
      flips += n;
      if (!n) break;
    }
  }
  return flips;
}

// a part's mesh as it prints: replicad's mesh m of the part's solid (build frame) welded (as src/paint3mf.js weld,
// degenerate triangles dropped), moved into its print pose (the print face exactly on z = 0); a flag per triangle
// carried along: an ear's inner ear, the pads of the lower part's legs (m: the lower part and its legs); the 45° cones of
// the other parts flipped first (coneFlips, in place on m). Returns {mesh: {pos, tri}, inner: Uint8Array | null}
export function printMesh(env, part, m) {
  const ear = part === "ear_right" || part === "ear_left";
  const flags = ear ? innerEarFlags(env, m, sideOf(part)) : part === "lower" && env.legs ? padFlags(soleY(env), m.vertices, m.triangles) : null;
  if (!ear) coneFlips(m);
  const map = new Map(), pos = [], remap = new Int32Array(m.vertices.length / 3), dz = printLift(env, part);
  for (let i = 0; i < remap.length; i++) {
    const x = m.vertices[3 * i], y = m.vertices[3 * i + 1], z = m.vertices[3 * i + 2];
    const key = `${Math.round(x * 1e6)},${Math.round(y * 1e6)},${Math.round(z * 1e6)}`;
    let j = map.get(key);
    if (j === undefined) { j = pos.length / 3; map.set(key, j); pos.push(x, y, Math.abs(z + dz) < 1e-4 ? 0 : z + dz); } // (float32 points)
    remap[i] = j;
  }
  const tri = [], inner = [];
  for (let f = 0; f < m.triangles.length / 3; f++) {
    const a = remap[m.triangles[3 * f]], b = remap[m.triangles[3 * f + 1]], c = remap[m.triangles[3 * f + 2]];
    if (a !== b && b !== c && a !== c) { tri.push(a, b, c); if (flags) inner.push(flags[f]); }
  }
  return { mesh: { pos, tri }, inner: flags && inner.some((x) => x) ? Uint8Array.from(inner) : null };
}
// the y of the legs' soles (frame of the body: the pads lie beyond it)
export const soleY = (env) => -(env.leg.ub + env.leg.paw_t);
// the paint of a part (bunnyPaint): null on filament 1 throughout, else the filament per triangle (the lid and its fit
// parts, the ears and their stubs; the flagged triangles of printMesh: the inner ear, the pads of the lower part's legs)
export function partStates(part, ntri, inner, paint) {
  const base = part === "lid" || part === "fit_lid" || part === "fit_head" ? paint.lid : isEar(part) ? paint.ears : 1;
  const mark = isEar(part) ? paint.inner : part === "lower" ? paint.pads : 0;
  if (base === 1 && !(inner && mark > 1)) return null;
  const st = new Uint8Array(ntri).fill(base);
  if (inner && mark) for (let f = 0; f < ntri; f++) if (inner[f]) st[f] = mark;
  return st;
}

// colours: filaments 1-4 of the lid, the ears, the inner ear (0: the ear's), the legs' pads (0: the paw's), the
// texture's raised parts and the text and face (0: their part's ground); edge: the share of the texture's height from
// which it takes its colour; sole: the legs' soles (soleY, null without legs). The lower part is filament 1
export function bunnyPaint(env, inputs) {
  const fil = (v, lo) => Math.max(lo, Math.min(4, Math.round(Number(v) || 0)));
  const P = {
    lid: fil(inputs.lid_filament ?? 1, 1), ears: fil(inputs.ear_filament ?? 1, 1), inner: env.dish_kind[1] || env.dish_kind[-1] ? fil(inputs.inner_filament ?? 0, 0) : 0,
    pads: env.legs ? fil(inputs.pad_filament ?? 2, 0) : 0, sole: env.legs ? soleY(env) : null,
    relief: env.textured ? fil(inputs.relief_filament ?? 0, 0) : 0, stamps: env.stamps ? fil(inputs.stamp_filament ?? 0, 0) : 0,
    edge: (inputs.colour_edge ?? 50) / 100,
  };
  P.filaments = [...new Set([1, P.lid, P.ears, P.inner, P.pads, P.relief, P.stamps].filter((f) => f > 0))].sort((x, y) => x - y);
  return P;
}

// the objects of a 3MF (src/paint3mf.js threemfEntries): items [{mesh (as it prints), name, states}] packed in rows
// on a bed of `bed` mm (the first that fits of BEDS): the big round parts first, then the rest in rows; a part with
// states is painted per triangle. Returns {objects, bed, fits: {bed size: true}}
export const BEDS = [256, 360];
export function plateObjects(items, gap = 8) {
  const boxes = items.map(({ mesh }) => meshBox(mesh)), size = boxes.map(([lo, hi]) => [hi[0] - lo[0], hi[1] - lo[1]]);
  const pack = (W) => { // shelf packing into rows at most W wide: positions of the boxes' corners
    const at = [];
    let x = 0, y = 0, row = 0, width = 0;
    size.forEach(([w, d]) => {
      if (x > 0 && x + w > W) { y += row + gap; x = 0; row = 0; }
      at.push([x, y]);
      x += w + gap;
      row = Math.max(row, d);
      width = Math.max(width, x - gap);
    });
    return { at, w: width, d: y + row };
  };
  let best = null;
  for (const bed of BEDS) {
    for (let W = bed - 2 * gap; W >= 40 && !best; W -= 4) {
      const p = pack(W);
      if (p.w <= bed - 2 * gap && p.d <= bed - 2 * gap) best = { ...p, bed };
    }
    if (best) break;
  }
  best ??= { ...pack(BEDS[BEDS.length - 1] - 2 * gap), bed: BEDS[BEDS.length - 1] };
  const ox = (best.bed - best.w) / 2, oy = (best.bed - best.d) / 2;
  const objects = items.map(({ mesh, name, states }, i) => {
    const [lo] = boxes[i], [x, y] = best.at[i];
    return { mesh, name, states: states ?? null, offset: [ox + x - lo[0], oy + y - lo[1], 0] };
  });
  return { objects, bed: best.bed };
}

export const bunnyTag = (env) => `${env.style === "egg" ? "egg" : "round"}_${env.H}mm${env.fold !== "none" ? `_fold-${env.fold}` : ""}${env.legs ? "_legs" : ""}`;

// Markdown build sheet; title in the sheet's language; t: translator of src/strings.js; file(part): its STL name;
// slicer: label of the slicer the 3MF is for; sizes: {part: [x, y, z] as printed} of the built parts; plateBed: the bed
// the 3MF's plate needs (BEDS); printers: {name: [x, y, z]}; extra: {surface: lines on the surface (bunny_skin.js
// bunnySheetSurface), changes: the plate's colour changes (paint.js colourChanges) or null, speck: the smallest relief
// speck kept (mm²), ramp: the ramps' cap under raised parts (mm; Infinity: none) or undefined without a surface}
export function bunnyBuildSheet(env, paint, title, printers, slicer, sizes, plateBed, t, file, extra = {}) {
  const s = env.shape, nf = paint.filaments.length, notes = bunnyNotes(env);
  const lines = [
    `# ${title} ${bunnyTag(env)}`,
    "",
    t(env.style === "egg" ? "bunny.sheetSizeEgg" : "bunny.sheetSizeRound", { h: env.H, w: 2 * env.b, z: env.zs, o: 2 * env.ri, e: bunnySizes(env).total }),
    "",
    t("bunny.sheetEars", { l: env.ear_L, w: env.ear_W, at: env.ear_at, sp: env.ear_splay }),
  ];
  const foldKey = { left: "bunny.sheetFoldLeft", right: "bunny.sheetFoldRight", both: "bunny.sheetFoldBoth" }[env.fold];
  if (foldKey) lines.push("", t(foldKey, { a: env.fold_ang, p: 100 * env.fold_at }));
  const extras = [env.feet ? t("bunny.sheetFeet") : null, env.legs ? t("bunny.sheetLegs", { l: env.leg.length + env.leg.pad_h - env.b, h: env.leg.paw_h, c: env.leg.c }) : null,
    env.tail ? t(env.tail_part === "lid" ? "bunny.sheetTailLid" : "bunny.sheetTail") : null].filter(Boolean);
  if (extras.length) lines.push("", extras.join(" "));
  if (notes.includes("widened")) lines.push("", t(env.style === "egg" ? "bunny.sheetWidenedEgg" : "bunny.sheetWidenedRound", { a: 100 * env[`${env.clamped}_wanted`], b: 100 * env[env.clamped] }));
  if (notes.includes("earsMoved")) lines.push("", t("bunny.sheetEarsMoved", { a: env.ear_at_wanted, b: env.ear_at }));
  lines.push(...(extra.surface ?? []));
  lines.push("", `## ${t("bunny.sheetParts")}`, "");
  for (const part of PARTS) {
    const sz = sizes[part];
    if (sz) lines.push(`- ${t("bunny.sheetPartRow", { part: t(PART_KEYS[part]), file: file(part), x: sz[0], y: sz[1], z: sz[2] })}`);
  }
  lines.push(`- ${t(nf > 1 ? "bunny.sheet3mfPainted" : "bunny.sheet3mfOne", { slicer, n: nf, bed: plateBed })}`);
  if (nf > 1) {
    lines.push("", `## ${t("bunny.sheetColours")}`, "", `- ${t("bunny.sheetColourParts", { lid: paint.lid, ears: paint.ears })}`);
    if (paint.inner) lines.push(`- ${t("bunny.sheetColourInner", { n: paint.inner })}`);
    if (paint.pads) lines.push(`- ${t("bunny.sheetColourPads", { n: paint.pads })}`);
    if (paint.relief) lines.push(`- ${t("bunny.sheetColourRelief", { n: paint.relief, e: 100 * paint.edge, s: extra.speck ?? 0.5 })}`);
    if (paint.stamps) lines.push(`- ${t("bunny.sheetColourStamps", { n: paint.stamps })}`);
    if (extra.changes) lines.push(`- ${t("bunny.sheetColourChanges", { n: extra.changes.changes, m: extra.changes.multi, k: extra.changes.layers })}`);
    lines.push(`- ${t(paint.relief || paint.stamps ? "bunny.sheetColourSlicerSurface" : "bunny.sheetColourSlicer")}`);
  }
  lines.push("", `## ${t("bunny.sheetPrinting")}`, "", `- ${t("bunny.sheetFitFirst")}`, `- ${t("bunny.sheetNoSupports", { a: s.aov })}`,
    `- ${t("bunny.sheetPoses")}`, `- ${t("bunny.sheetWall", { t: env.t })}`);
  if (env.legs) lines.push(`- ${t("bunny.sheetLegsPrint", { c: env.leg.c })}`);
  if (extra.ramp !== undefined) lines.push(`- ${Number.isFinite(extra.ramp) ? t("bunny.sheetTexRamps", { r: extra.ramp }) : t("bunny.sheetTexRampsFree")}`);
  if (plateBed > 256) lines.push(`- ${t("bunny.sheetPlateBig", { bed: plateBed })}`);
  for (const [name, [x, y, z]] of Object.entries(printers)) {
    const big = Object.values(sizes).some(([a, b, c]) => Math.max(a, b) > Math.max(x, y) || Math.min(a, b) > Math.min(x, y) || c > z);
    if (big) lines.push(`- ${t("bunny.sheetTooBig", { printer: name })}`);
  }
  lines.push("", `## ${t("bunny.sheetAssembly")}`, "");
  if (env.legs) lines.push(`- ${t("bunny.sheetLegsFree")}`);
  lines.push(`- ${t("bunny.sheetEarsIn", { f: env.ear_fit })}`, `- ${t("bunny.sheetEarsOut")}`,
    `- ${t("bunny.sheetClose1")}`, `- ${t("bunny.sheetClose2", { lock: s.lock })}`, `- ${t("bunny.sheetClose3")}`);
  return lines.join("\n") + "\n";
}
