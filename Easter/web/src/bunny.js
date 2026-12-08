// Parametric Easter bunny: a port of the SolidCraft master (Easter/solidcraft/easter_bunny.sc, built by
// Easter/solidcraft/bunny_gen/gen.py) with its numbers from bunny_gen/geom.py (the same equations, searches and names).
// Two body styles, both solids of revolution about Z split at the belly z = zs and opened by the Easter egg's bayonet
// with keyed pins (src/bayonet.js): "egg" (the egg's profile) and "round" (lower ellipse, cosine shoulder in to the neck,
// cosine flare out to the head's equator, quarter ellipse to the pole). Ears are separate parts, printed flat and
// plugged into pockets in the head with a barbed tongue; one ear or both can be folded.
// Frame: body axis = Z, foot on z = 0, front = -Y (face, feet), ears at +-X (side +1: the ear on +X, the right one seen
// from the front), tail at +Y; the lid modelled closed and locked. An ear is built in its print frame (laid on its
// back: x = side * across, y = along from the root, z = out of the back face) and turned into place by earToBody.
// Spec: Easter/spec/bunny_params.json, equations and rules: Easter/spec/bunny_spec.md. Runs in the page's workers and in
// Node (replicad passed in as R).
import { fuse, cut, common, group, outline, revolve, hermite, smoothThrough } from "./occ.js";
import { bayonetSizes, collar, grooves, boreProfile, pins, pinAngles } from "./bayonet.js";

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
    aon: inputs.chin,
    ear_len: inputs.ear_length / 100, ear_w: inputs.ear_width / 100, ear_wmin: s.ear_wmin, ear_c: s.ear_c, ear_base: s.ear_base,
    ear_tip: inputs.ear_tip, ear_t: s.ear_t, ear_rim: s.ear_rim, ear_rec: inputs.inner_ear, ear_at: inputs.ear_spacing,
    ear_splay: inputs.ear_splay, ear_lean: s.ear_lean, ear_turn: s.ear_turn,
    fold: inputs.fold, fold_at: inputs.fold_at / 100, fold_ang: inputs.fold_angle, fold_tilt: s.fold_tilt, fold_r: s.fold_r,
    tk: s.tk, wt: s.wt, sw: s.sw, bd: s.bd, bl: s.bl, lp: s.lp, ear_fit: inputs.ear_fit, pocket_play: s.pocket_play,
    pocket_wall: s.pocket_wall, boss_gap: s.boss_gap,
    feet: inputs.feet, foot_ax: s.foot.ax, foot_ay: s.foot.ay, foot_az: s.foot.az, foot_x: s.foot.x, foot_y: s.foot.y,
    tail: inputs.tail, tail_r: s.tail_r, tail_z: s.tail_z,
  };
}

// cosine blend from (r0, z0) to (r1, z1), vertical tangent at both ends: [r, z, dr/du, dz/du] at u in [0, 1]
function cosine(r0, z0, r1, z1, u) {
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
  g.b = b; g.zs = zs; g.a1 = zs;
  // foot cone (as the egg): tangent to the lower ellipse where it leans aov
  g.tht = Math.atan(b / (zs * ta));
  g.rt = b * Math.sin(g.tht);
  g.zt = zs - zs * Math.cos(g.tht);
  g.rf = g.rt - g.zt * ta;
  g.A1 = zs - t; g.B1 = b - t; // lower cavity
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
  if (z < g.zt) return g.rf + z * Math.tan(g.aov * DEG);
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

// half-width of the ear outline at v (v from the root, 0, to the tip, L); the root width continues below 0
function earHalfWidth(g, v) {
  const L = g.ear_L, W = g.ear_W, wb = g.ear_wb, vc = g.ear_c * L;
  if (v <= 0) return wb / 2;
  if (v <= vc) return wb / 2 + ((W - wb) / 2) * Math.sin(((Math.PI / 2) * v) / vc);
  if (v >= L) return 0;
  const tau = Math.acos((v - vc) / (L - vc)); // upper part: v = vc + A cos(tau), a = W/2 sin(tau)^p
  return (W / 2) * Math.sin(tau) ** g.ear_tip;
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
  const wf = (g.wf = g.wt / 2 + fit), wb = (g.ear_wb = Math.max(g.ear_base * W, 2 * wf + 3));
  g.fold_v = g.fold_at * L;
  const w0 = -te / 2 - fit, w1 = -te / 2 + g.tk + fit; // the tongue lies flush with the back face
  g.pocket_w = [w0, w1];
  g.pocket = {};
  const sinks = [], frames = {};
  for (const side of [1, -1]) {
    const fr = earFrame(g, side);
    let da = -fr.ea[2], dv = -fr.ev[2]; // body -Z projected into the ear plane
    const m = Math.hypot(da, dv);
    da /= m; dv /= m;
    frames[side] = [fr, [da, dv], [-dv, da]]; // across: +c outward
    let deep = 0;
    for (const sg of [-1, 1]) for (const w of [-te / 2, te / 2]) deep = Math.max(deep, entryDepth(g, fr, (sg * wb) / 2, 0, w, 0, -1));
    sinks.push(deep + 1);
  }
  g.ear_sink = Math.max(...sinks);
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
  // the ear's root must cover the pocket's mouth, and the tongue's top must lie inside the ear (0.5 mm in)
  const room = [];
  for (const [cc, u] of [...mouth.map(([sg, u]) => [-shift + sg * wf, u]), ...[-1, 1].map((sg) => [-shift + sg * wtop, tops[sg]])]) {
    const a = cc * c[0] + u * d[0], v = cc * c[1] + u * d[1];
    room.push(v >= -g.ear_sink ? earHalfWidth(g, v) - Math.abs(a) : -1);
  }
  g.mouth_room = Math.min(...room);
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

// ---- the environment ----

// derived sizes, without the geometry kernel (names as in geom.py). inputs: bunny_params.json's parameters (style,
// height, wall, width, split, belly, belly_at, neck, head, head_top, chin, ear_length, ear_width, ear_tip,
// ear_spacing, ear_splay, fold, fold_at, fold_angle, inner_ear, ear_fit, feet, tail, colours, slicer).
// The searches take a few hundred ms on small bunnies: the last few results are kept
const envCache = new Map();
export function bunnyEnv(spec, inputs) {
  const key = JSON.stringify(Object.keys(spec.parameters).map((k) => inputs[k]));
  if (envCache.has(key)) return envCache.get(key);
  const env = deriveEnv(spec, inputs);
  if (envCache.size > 16) envCache.delete(envCache.keys().next().value);
  envCache.set(key, env);
  return env;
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
  // the ear root point and the tongue axis (gen.py's er0, ez0, da, dv), the folds
  g.er0 = g.rH * Math.sin(g.ear_at * DEG);
  g.ez0 = g.zE + g.a3 * Math.cos(g.ear_at * DEG);
  g.folded = { 1: g.fold === "both" || g.fold === "right", [-1]: g.fold === "both" || g.fold === "left" };
  delete g._prof; // (the profile sample is only for the searches; keep the env light for postMessage)
  delete g._cav;
  return g;
}

// [] when the bunny can be built, else reasons (geom.checks without the section leans, which the construction keeps):
// "rim" (lid rim under min_wall), "opening", "shoulder", "pocket", "mouth", "boss", "tail" (the ball sunk too deep)
export function bunnyProblems(env) {
  const out = [];
  if (env.rim < env.min_wall) out.push("rim");
  if (2 * env.ri < env.min_open - 1e-6) out.push("opening");
  if (env.style === "round" && env.shoulder_lean > env.max_shoulder + 0.05) out.push("shoulder");
  if (env.pocket_side_wall < env.pocket_wall - 1e-9 || env.pocket_gap < env.pocket_wall) out.push("pocket");
  if (env.mouth_room < 0.5 - 1e-9) out.push("mouth");
  if (env.boss_clear < env.boss_gap - 1e-9) out.push("boss");
  if (env.tail && !env.tail_ok) out.push("tail");
  return out;
}

// what the bunny changed to stay printable: "widened" (the egg body's width or the round head's neck, for the opening
// or the shoulder), "earsMoved" (the ear root toward the top), "tailOnLid" (a flat lower part)
export function bunnyNotes(env) {
  const out = [];
  if (env.clamped) out.push("widened");
  if (env.ear_at < env.ear_at_wanted - 1e-9) out.push("earsMoved");
  if (env.tail && env.tail_part === "lid") out.push("tailOnLid");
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

// the tail: a ball on a tangent 45° cone (apex down), revolved about the vertical through its centre
function tailSolid(R, env) {
  const r = env.tail_rr;
  return R.draw([0, r]).threePointsArcTo([r / Math.SQRT2, -r / Math.SQRT2], [r, 0]).lineTo([0, -r * Math.SQRT2]).close()
    .sketchOnPlane("XZ").revolve([0, 0, 1]).translate([0, env.tail_c[1], env.tail_c[2]]);
}

// the lower part (frame of the body, standing on its foot): foot cone and lower ellipse, collar, feet, tail, cavity
// (ellipse (B1, A1) to thc, then 45° to the collar's inner wall), keyed grooves
export function makeLower(R, env) {
  const { zs, b, a1, rf, rt, zt, B1, A1, thc, ri, shape: s } = env;
  let body = fuse(R, revolve(R, [0, zs], [[0, 0], [rf, 0], [rt, zt], [[b, zs], b, a1]]), collar(R, env));
  if (env.feet) { // half-ellipsoids at the front, cut at the bed
    const f = env.foot, big = 4 * b, below = R.makeBox([-big, -big, -big], [big, big, 0]);
    const feet = [1, -1].map((side) => cut(R, R.makeEllipsoid(f.ax, f.ay, f.az).translate([side * f.x, -f.y, 0]), below));
    body = fuse(R, body, group(R, feet));
  }
  if (env.tail && env.tail_part === "lower") body = fuse(R, body, tailSolid(R, env));
  body = cut(R, body, revolve(R, [B1 * Math.sin(thc), zs - A1 * Math.cos(thc)],
    [[ri, zs - s.hw], [ri, zs + s.hc + 1], [0, zs + s.hc + 1], [0, zs - A1], [[B1 * Math.sin(thc), zs - A1 * Math.cos(thc)], B1, A1]]));
  return grooves(R, body, env, pinAngles(s));
}

// the lid (frame of the body, closed and locked): the head (with the tail on a flat bunny), hollowed but for the boss
// blocks, keyed pins, both ear pockets
export function makeLid(R, env) {
  let body = lidOuter(R, env);
  if (env.tail && env.tail_part === "lid") body = fuse(R, body, tailSolid(R, env));
  const hollow = cut(R, lidHollow(R, env), group(R, [1, -1].map((side) => bossBlock(R, env.boss[side]))));
  body = pins(R, cut(R, body, hollow), env, pinAngles(env.shape));
  return cut(R, body, group(R, [1, -1].map((side) => earToBody(env, side, pocketTool(R, env, side)))));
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

// the ear outline's four curves from (wb/2, 0) over the tip to (-wb/2, 0), as {c} segments in (a, v): cubic Hermite
// pieces with exact tangents, denser towards the tip (the tip's half-width ~ sin^p)
function earCurves(env, map) {
  const L = env.ear_L, W = env.ear_W, wb = env.ear_wb, vc = env.ear_c * L, A = L - vc, p = env.ear_tip;
  const low = (v) => [wb / 2 + ((W - wb) / 2) * Math.sin(((Math.PI / 2) * v) / vc), v];
  const dlow = (v) => [((W - wb) / 2) * (Math.PI / (2 * vc)) * Math.cos(((Math.PI / 2) * v) / vc), 1];
  const up = (tau) => [(W / 2) * Math.sin(tau) ** p, vc + A * Math.cos(tau)];
  const dup = (tau) => [(W / 2) * p * Math.sin(tau) ** (p - 1) * Math.cos(tau), -A * Math.sin(tau)];
  const tauAt = (k) => (Math.PI / 2) * (1 - k / 32) ** 2; // pi/2 .. 0, dense near the tip
  const mirror = (f) => (x) => { const [a, v] = f(x); return [-a, v]; };
  const seg = (pieces) => pieces.map(({ c }) => ({ c: c.map(map) }));
  return [
    ...seg(hermite(low, dlow, 0, vc, 16)),
    ...seg(hermite(up, dup, 0, 0, 32, tauAt)),
    ...seg(hermite(mirror(up), mirror(dup), 0, 0, 32, (k) => tauAt(32 - k))),
    ...seg(hermite(mirror(low), mirror(dlow), vc, 0, 16)),
  ];
}
// the ear's outline points in (a, v), dense (for the inner ear's inset and the fold's chord): the four curves
function earPolygon(env, n = 1500) {
  const L = env.ear_L, W = env.ear_W, wb = env.ear_wb, vc = env.ear_c * L, A = L - vc, p = env.ear_tip, right = [];
  for (let i = 0; i <= n; i++) { const v = (vc * i) / n; right.push([wb / 2 + ((W - wb) / 2) * Math.sin(((Math.PI / 2) * v) / vc), v]); }
  for (let i = 1; i <= n; i++) { const tau = (Math.PI / 2) * (1 - i / n) ** 1.5; right.push([(W / 2) * Math.sin(tau) ** p, vc + A * Math.cos(tau)]); }
  right[right.length - 1] = [0, L];
  return [...right, ...right.slice(0, -1).reverse().map(([a, v]) => [-a, v])]; // counter-clockwise, (0, L) once
}
// a convex polygon (counter-clockwise) clipped by the half-planes {q: (q - p)·n >= d}: returns its points
function clipConvex(poly, planes) {
  let out = poly;
  for (const { p, n, d } of planes) {
    const f = ([x, y]) => (x - p[0]) * n[0] + (y - p[1]) * n[1] - d, next = [];
    for (let i = 0; i < out.length; i++) {
      const a = out[i], b = out[(i + 1) % out.length], fa = f(a), fb = f(b);
      if (fa >= 0) next.push(a);
      if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); next.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
    }
    out = next;
    if (!out.length) break;
  }
  return out;
}
// the inner ear's recess outline in (a, v): the ear outline inset by ear_rim (the four curves closed across v = 0, a
// convex outline: its inset is the intersection of the edges' half-planes, so the tip needs no trimming), from
// v = 0.12 L up; on a folded ear up to ear_rim short of the fold line. Returns [points], counter-clockwise, or null
export function innerEarPolygon(env, folded) {
  const poly = earPolygon(env), rim = env.ear_rim, planes = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    if (l > 1e-12) planes.push({ p: a, n: [-dy / l, dx / l], d: rim });
  }
  planes.push({ p: [0, 0.12 * env.ear_L], n: [0, 1], d: 0 });
  if (folded) {
    const bt = env.fold_tilt * DEG; // toward the tip: (-sin bt, cos bt); keep s <= -ear_rim
    planes.push({ p: [0, env.fold_v], n: [Math.sin(bt), -Math.cos(bt)], d: rim });
  }
  const box = [[-1e3, -1e3], [1e3, -1e3], [1e3, 1e3], [-1e3, 1e3]];
  const out = clipConvex(box, planes);
  return out.length >= 3 ? out : null;
}
// a convex polygon drawn as curves: straight runs (edges over 1 mm, from the cut planes) as lines, the rest split at
// its corners (turns over 8°) and drawn smooth through points about 0.6 mm apart (src/occ.js smoothThrough)
function smoothPolygon(R, pts, map) {
  const n = pts.length, edge = (i) => Math.hypot(pts[(i + 1) % n][0] - pts[i][0], pts[(i + 1) % n][1] - pts[i][1]);
  const turn = (i) => {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
    const u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
    return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
  };
  // break points: both ends of a long edge, and corners
  const brk = new Set();
  for (let i = 0; i < n; i++) {
    if (edge(i) > 1) { brk.add(i); brk.add((i + 1) % n); }
    if (turn(i) > 8 * DEG) brk.add(i);
  }
  if (!brk.size) brk.add(0);
  const starts = [...brk].sort((x, y) => x - y), segs = [];
  for (let k = 0; k < starts.length; k++) {
    const i0 = starts[k], i1 = starts[(k + 1) % starts.length] + (k + 1 === starts.length ? n : 0);
    const run = [];
    for (let i = i0; i <= i1; i++) run.push(pts[i % n]);
    if (run.length === 2 || (run.length > 1 && edge(i0) > 1 && i1 - i0 === 1)) { segs.push(map(run[1])); continue; }
    // resample the run by arc length
    const cum = [0];
    for (let i = 1; i < run.length; i++) cum.push(cum[i - 1] + Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]));
    const len = cum[cum.length - 1], m = Math.max(1, Math.round(len / 0.6)), res = [run[0]];
    for (let j = 1, c = 0; j < m; j++) {
      const want = (len * j) / m;
      while (c < cum.length - 2 && cum[c + 1] < want) c++;
      const t = (want - cum[c]) / Math.max(1e-12, cum[c + 1] - cum[c]);
      res.push([run[c][0] + t * (run[c + 1][0] - run[c][0]), run[c][1] + t * (run[c + 1][1] - run[c][1])]);
    }
    res.push(run[run.length - 1]);
    segs.push(...smoothThrough(res.map(map)));
  }
  return outline(R, map(pts[starts[0]]), segs);
}

// the fold line's chord across the ear outline in the fold frame (the line on the x axis): [l0, l1]
function foldChord(env, side) {
  const poly = earPolygon(env), bt = env.fold_tilt * DEG, xs = [];
  const toFold = ([a, v]) => { const x = side * a, y = v - env.fold_v, c = Math.cos(-side * bt), s = Math.sin(-side * bt); return [x * c - y * s, x * s + y * c]; };
  const q = poly.map(toFold);
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length];
    if ((a[1] >= 0) !== (b[1] >= 0)) xs.push(a[0] + ((0 - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
  }
  return [Math.min(...xs), Math.max(...xs)];
}

// x range of the face of a solid in the plane y = 0 (its vertices), or null
function cutChord(R, solid) {
  const oc = R.getOC();
  for (const f of R.iterTopo(solid.wrapped, "face")) {
    const xs = [];
    let flat = true;
    for (const v of R.iterTopo(f, "vertex")) {
      const p = oc.BRep_Tool.Pnt(v);
      if (Math.abs(p.Y()) > 1e-6) flat = false;
      xs.push(p.X());
      p.delete();
    }
    if (flat && xs.length >= 4) return [Math.min(...xs), Math.max(...xs)];
  }
  return null;
}

// the flat ear in its print frame: outline from the root edge (v = -sink) over the tip, ear_t thick; the inner ear's
// recess ear_rec deep in the front face (top), unless plain
function flatEar(R, env, side, recess = true, folded = false) {
  const map = ([a, v]) => [side * a, v], { ear_wb: wb, ear_sink: sink, ear_t: te } = env;
  let ear = outline(R, map([-wb / 2, -sink]), [map([wb / 2, -sink]), map([wb / 2, 0]), ...earCurves(env, map)])
    .sketchOnPlane("XY").extrude(te);
  const rec = recess && env.ear_rec > 0 ? innerEarPolygon(env, folded) : null;
  if (rec) ear = cut(R, ear, smoothPolygon(R, rec, map).sketchOnPlane("XY", te - env.ear_rec).extrude(env.ear_rec + 1));
  return ear;
}
// fold the flat ear (print frame): the fold line through (0, fold_v) rising outward at fold_tilt turned onto the x axis;
// the base stays, the tip turns up (toward the front face) by fold_ang about an axis fold_r above the front face, the
// bend is the base's cut face revolved about that axis, a 45° foot fills under the bend's outer arc near the bed
// (bunny_spec.md "Fold")
function foldEar(R, env, side, ear) {
  const te = env.ear_t, Ro = env.fold_r + te, zA = te + env.fold_r, ph = env.fold_ang, bt = env.fold_tilt;
  const big = 4 * (env.ear_L + env.ear_W);
  const e2 = ear.translate([0, -env.fold_v, 0]).rotate(-side * bt, [0, 0, 0], [0, 0, 1]);
  const base = cut(R, e2, R.makeBox([-big, 0, -big], [big, big, big]));
  // the chord from the corners of the base's cut face (as SolidCraft revolves the face itself): the outline's B-rep
  // edges cross the fold line microns off a sampled outline, and a bend or foot that misses them by that much leaves
  // slivers that wreck the fuse
  const [l0, l1] = cutChord(R, base) ?? foldChord(env, side);
  const tip = cut(R, e2, R.makeBox([-big, -big, -big], [big, 0, big])).rotate(ph, [0, zA * 0, zA], [1, 0, 0]);
  const bend = R.draw([l0, 0]).lineTo([l1, 0]).lineTo([l1, te]).lineTo([l0, te]).close().sketchOnPlane("XZ")
    .revolve([1, 0, 0], { origin: [0, 0, zA], angle: ph });
  const E = 0.3, rs = Ro - E;
  const foot = R.draw([-E, 0]).lineTo([(Math.SQRT2 - 1) * Ro, 0]).lineTo([Ro / Math.SQRT2, zA - Ro / Math.SQRT2])
    .lineTo([rs / Math.SQRT2, zA - rs / Math.SQRT2]).threePointsArcTo([0, zA - rs], [rs * Math.sin(22.5 * DEG), zA - rs * Math.cos(22.5 * DEG)])
    .lineTo([-E, zA - rs]).close().sketchOnPlane("YZ", l0).extrude(l1 - l0);
  let out = fuse(R, base, bend);
  out = fuse(R, out, tip);
  out = fuse(R, out, foot);
  return out.rotate(side * bt, [0, 0, 0], [0, 0, 1]).translate([0, env.fold_v, 0]);
}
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
// one ear in its print frame (laid on its back): flat ear with the inner ear, folded if chosen, trimmed by the head's
// hull (so it sits flush), with its tongue. hull: lidOuter (frame of the body, kept)
export function makeEar(R, env, side, hull) {
  let ear = flatEar(R, env, side, true, env.folded[side]);
  if (env.folded[side]) ear = foldEar(R, env, side, ear);
  ear = cut(R, ear, bodyToEar(env, side, hull.clone()));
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
  let ear = flatEar(R, env, side, false);
  ear = cut(R, ear, R.makeBox([-big, vc, -big], [big, big, big]));
  ear = cut(R, ear, bodyToEar(env, side, hull.clone()));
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
// the tips of the ears in the frame of the body (a folded ear: the tip after the fold), for the height with the ears
function earTop(env, side) {
  const fr = earFrame(env, side);
  if (!env.folded[side]) return toBody(fr, 0, env.ear_L, 0)[2];
  // fold_map (geom.py) of the outline's points, the highest
  const bt = env.fold_tilt * DEG, d = [Math.cos(bt), Math.sin(bt)], np = [-Math.sin(bt), Math.cos(bt)], wa = env.ear_t / 2 + env.fold_r;
  const ph = env.fold_ang * DEG;
  let top = -Infinity;
  for (const [a, v] of earPolygon(env, 200)) for (const w of [-env.ear_t / 2, env.ear_t / 2]) {
    const s = a * np[0] + (v - env.fold_v) * np[1];
    let p = [a, v, w];
    if (s > 0) {
      const along = a * d[0] + (v - env.fold_v) * d[1], rw = w - wa;
      const s2 = s * Math.cos(ph) - rw * Math.sin(ph), w2 = s * Math.sin(ph) + rw * Math.cos(ph) + wa;
      p = [along * d[0] + s2 * np[0], env.fold_v + along * d[1] + s2 * np[1], w2];
    }
    top = Math.max(top, toBody(fr, ...p)[2]);
  }
  return top;
}
// sizes: the body's and the parts' as they print [width, depth, height] (estimates before the build; the ears with
// their tongues), the height with the ears
export function bunnySizes(env) {
  const w = 2 * env.b, earLen = env.ear_L + env.ear_sink + env.uend * 0.9;
  return {
    total: Math.max(env.H, earTop(env, 1), earTop(env, -1)),
    lower: [w, w, env.zs + env.shape.hc], lid: [w, w, env.H - env.zs],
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

// the inner ear's faces of an ear's mesh (replicad's solid.mesh() in the print frame: float32 vertices per face,
// faceGroups in index units): faces whose points all lie in the recess band (ear_t - ear_rec .. ear_t, not all on the
// front face) above the root (y > 0.05 L). Returns a flag per triangle (1: inner ear)
export function innerEarFlags(env, m) {
  const te = env.ear_t, z0 = te - env.ear_rec - 1e-3, out = new Uint8Array(m.triangles.length / 3);
  if (!(env.ear_rec > 0)) return out;
  for (const { start, count } of m.faceGroups) {
    let ok = true, below = false;
    for (let k = start; k < start + count && ok; k++) {
      const v = m.triangles[k], y = m.vertices[3 * v + 1], z = m.vertices[3 * v + 2];
      if (z < z0 || z > te + 1e-3 || y < 0.05 * env.ear_L) ok = false;
      else if (z < te - 1e-3) below = true;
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
// degenerate triangles dropped), moved into its print pose (the print face exactly on z = 0); an ear's inner-ear flag
// per triangle carried along; the 45° cones of the other parts flipped first (coneFlips, in place on m). Returns
// {mesh: {pos, tri}, inner: Uint8Array | null}
export function printMesh(env, part, m) {
  const flags = part === "ear_right" || part === "ear_left" ? innerEarFlags(env, m) : null;
  if (!flags) coneFlips(m);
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
// the paint of a part (bunnyPaint): null on filament 1 throughout, else the filament per triangle (the lid and its fit
// parts, the ears and their stubs, the inner ear: inner flags of printMesh)
export function partStates(part, ntri, inner, paint) {
  const base = part === "lid" || part === "fit_lid" || part === "fit_head" ? paint.lid : isEar(part) ? paint.ears : 1;
  if (base === 1 && !(inner && paint.inner > 1)) return null;
  const st = new Uint8Array(ntri).fill(base);
  if (inner && paint.inner) for (let f = 0; f < ntri; f++) if (inner[f]) st[f] = paint.inner;
  return st;
}

// colours: filaments 1-4 of the lid, the ears and the inner ear (0: the ear's); the lower part is filament 1
export function bunnyPaint(env, inputs) {
  const fil = (v, lo) => Math.max(lo, Math.min(4, Math.round(Number(v) || 0)));
  const P = { lid: fil(inputs.lid_filament ?? 1, 1), ears: fil(inputs.ear_filament ?? 1, 1), inner: env.ear_rec > 0 ? fil(inputs.inner_filament ?? 0, 0) : 0 };
  P.filaments = [...new Set([1, P.lid, P.ears, P.inner].filter((f) => f > 0))].sort((x, y) => x - y);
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

export const bunnyTag = (env) => `${env.style === "egg" ? "egg" : "round"}_${env.H}mm${env.fold !== "none" ? `_fold-${env.fold}` : ""}`;

// Markdown build sheet; title in the sheet's language; t: translator of src/strings.js; file(part): its STL name;
// slicer: label of the slicer the 3MF is for; sizes: {part: [x, y, z] as printed} of the built parts; plateBed: the bed
// the 3MF's plate needs (BEDS); printers: {name: [x, y, z]}
export function bunnyBuildSheet(env, paint, title, printers, slicer, sizes, plateBed, t, file) {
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
  const extras = [env.feet ? t("bunny.sheetFeet") : null, env.tail ? t(env.tail_part === "lid" ? "bunny.sheetTailLid" : "bunny.sheetTail") : null].filter(Boolean);
  if (extras.length) lines.push("", extras.join(" "));
  if (notes.includes("widened")) lines.push("", t(env.style === "egg" ? "bunny.sheetWidenedEgg" : "bunny.sheetWidenedRound", { a: 100 * env[`${env.clamped}_wanted`], b: 100 * env[env.clamped] }));
  if (notes.includes("earsMoved")) lines.push("", t("bunny.sheetEarsMoved", { a: env.ear_at_wanted, b: env.ear_at }));
  lines.push("", `## ${t("bunny.sheetParts")}`, "");
  for (const part of PARTS) {
    const sz = sizes[part];
    if (sz) lines.push(`- ${t("bunny.sheetPartRow", { part: t(PART_KEYS[part]), file: file(part), x: sz[0], y: sz[1], z: sz[2] })}`);
  }
  lines.push(`- ${t(nf > 1 ? "bunny.sheet3mfPainted" : "bunny.sheet3mfOne", { slicer, n: nf, bed: plateBed })}`);
  if (nf > 1) {
    lines.push("", `## ${t("bunny.sheetColours")}`, "", `- ${t("bunny.sheetColourParts", { lid: paint.lid, ears: paint.ears })}`);
    if (paint.inner) lines.push(`- ${t("bunny.sheetColourInner", { n: paint.inner })}`);
    lines.push(`- ${t("bunny.sheetColourSlicer")}`);
  }
  lines.push("", `## ${t("bunny.sheetPrinting")}`, "", `- ${t("bunny.sheetFitFirst")}`, `- ${t("bunny.sheetNoSupports", { a: s.aov })}`,
    `- ${t("bunny.sheetPoses")}`, `- ${t("bunny.sheetWall", { t: env.t })}`);
  if (plateBed > 256) lines.push(`- ${t("bunny.sheetPlateBig", { bed: plateBed })}`);
  for (const [name, [x, y, z]] of Object.entries(printers)) {
    const big = Object.values(sizes).some(([a, b, c]) => Math.max(a, b) > Math.max(x, y) || Math.min(a, b) > Math.min(x, y) || c > z);
    if (big) lines.push(`- ${t("bunny.sheetTooBig", { printer: name })}`);
  }
  lines.push("", `## ${t("bunny.sheetAssembly")}`, "", `- ${t("bunny.sheetEarsIn", { f: env.ear_fit })}`, `- ${t("bunny.sheetEarsOut")}`,
    `- ${t("bunny.sheetClose1")}`, `- ${t("bunny.sheetClose2", { lock: s.lock })}`, `- ${t("bunny.sheetClose3")}`);
  return lines.join("\n") + "\n";
}
