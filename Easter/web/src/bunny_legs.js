// Movable legs of the Easter bunny (bunny_spec.md "Legs"): two print-in-place chain legs with three joints (hip, knee,
// ankle) and an upright paw, a port of the SolidCraft master's (Easter/solidcraft/bunny_gen/gen.py leg_*), sizes as
// geom.py's legs / paw_layout / paw_domes with the same names (bunny_check.mjs compares them), reference model legs.py.
// Frame of a leg: u forward (-Y), w across (x - side * xs), z up, the bed z = 0; joint k has its axis along w at
// u_k = A + k * pitch, z = a. The proximal part P owns the knuckle's cheeks (|w| >= wt/2 + cf, with conical sockets)
// and the slot S behind them; the distal part D the tongue (|w| <= wt/2) with double-cone pins.
// The play: c between the pins and their sockets, cf = c + cx (more) between all other faces, which need not guide
// anything: at 45° a layer's edge comes 0.2 mm nearer to the next layer's, so 0.25 mm there fused in a full print.
// The hip's rod and knuckle belong to the lower part (joined before its cavity is cut, the slot and sockets after), the
// paw is an upright plate with a rounded rim, toe domes on its back and pads (their own filament) on its sole.
// The solids are built at w = 0 in the frame of the body (x = w, y = -u, z) and moved to x = side * xs: a leg is
// symmetric in w, so the left one is the right one moved. Runs in the page's workers and in Node (replicad passed in
// as R).
import { fuse, cut } from "./occ.js";

const S2 = Math.SQRT2, DEG = Math.PI / 180;

// ---- sizes (geom.py) ----

// the circle of radius rn outside two convex circles (c1, r1), (c2, r2) and tangent to both (the closing of their
// concave corner), on the side of out (a direction): its centre and the two tangent points (geom.circle_fillet)
function circleFillet(c1, r1, c2, r2, rn, out) {
  const dx = c2[0] - c1[0], dy = c2[1] - c1[1], d = Math.hypot(dx, dy), d1 = r1 + rn, d2 = r2 + rn;
  const x = (d * d + d1 * d1 - d2 * d2) / (2 * d), h = Math.sqrt(d1 * d1 - x * x), ex = dx / d, ey = dy / d;
  let nx = -ey, ny = ex;
  if (nx * out[0] + ny * out[1] < 0) { nx = -nx; ny = -ny; }
  const f = [c1[0] + x * ex + h * nx, c1[1] + x * ey + h * ny];
  return [f, [c1[0] + (r1 * (f[0] - c1[0])) / d1, c1[1] + (r1 * (f[1] - c1[1])) / d1],
    [c2[0] + (r2 * (f[0] - c2[0])) / d2, c2[1] + (r2 * (f[1] - c2[1])) / d2]];
}

// the paw's outline in its plane (w across, z up; the bed z = 0 cuts the heel circle at 45°) as arcs and lines, CCW
// from the heel's left tangent point: segs [["arc", centre, r, p0, p1, ccw] | ["line", p0, p1]] (geom.paw_layout)
function pawLayout(L, PAW) {
  const pw = L.paw_w, ph = L.paw_h;
  const Rh = PAW.heel * pw, Rt = pw / 2, rt = PAW.toe_r * pw, dl = PAW.toe_out * pw, rn = PAW.notch * pw;
  const zh = Rh / S2, Dl = Rt - rt + dl, zt = ph - Rt - dl, lean = Math.asin((Rt - Rh) / (zt - zh));
  const lobes = PAW.lobes.map((al) => [Dl * Math.cos(al * DEG), zt + Dl * Math.sin(al * DEG), al]);
  const P = { Rh, zh, Rt, zt, rt, Dl, rn, lean: lean / DEG, lobes };
  const ch = [0, zh], cp = [0, zt], on = (c, r, a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
  const hr = on(ch, Rh, -lean), hl = on(ch, Rh, Math.PI + lean), pr = on(cp, Rt, -lean), pl = on(cp, Rt, Math.PI + lean);
  // along the top, right to left: the palm, each lobe, between two lobes the palm again where it shows (their outer
  // crossing lies inside the palm circle), every concave corner closed by a notch circle
  const crossingR = (c1, c2) => {
    const d = Math.hypot(c2[0] - c1[0], c2[1] - c1[1]), h = Math.sqrt(Math.max(0, rt * rt - (d * d) / 4));
    return Math.hypot((c1[0] + c2[0]) / 2 - cp[0], (c1[1] + c2[1]) / 2 - cp[1]) + h;
  };
  const order = [...lobes].reverse(), seq = [["palm", null]];
  order.forEach((lb, i) => {
    seq.push(["lobe", lb]);
    if (i + 1 < order.length && crossingR(lb, order[i + 1]) < Rt) seq.push(["palm", null]);
  });
  seq.push(["palm", null]);
  const circ = (e) => (e[0] === "palm" ? [cp, Rt] : [[e[1][0], e[1][1]], rt]);
  const notches = [];
  for (let i = 0; i + 1 < seq.length; i++) {
    const e1 = seq[i], e2 = seq[i + 1];
    let out;
    if (e1[0] === "lobe" && e2[0] === "lobe") out = [(e1[1][0] + e2[1][0]) / 2 - cp[0], (e1[1][1] + e2[1][1]) / 2 - cp[1]];
    else if (e2[0] === "lobe") { const a = e2[1][2] * DEG; out = [Math.sin(a), -Math.cos(a)]; } // the corner before it
    else { const a = e1[1][2] * DEG; out = [-Math.sin(a), Math.cos(a)]; } // the corner after it
    const [c1, r1] = circ(e1), [c2, r2] = circ(e2);
    notches.push([[c1, r1], circleFillet(c1, r1, c2, r2, rn, out)]);
  }
  const segs = [["arc", ch, Rh, hl, hr, true], ["line", hr, pr]];
  let start = pr;
  for (const [[c, r], [f, t1, t2]] of notches) {
    segs.push(["arc", c, r, start, t1, true], ["arc", f, rn, t1, t2, false]);
    start = t2;
  }
  segs.push(["arc", cp, Rt, start, pl, true], ["line", pl, hl]);
  P.segs = segs;
  return P;
}

// domes of the paw: "pads" (sole) or "toes" (back): [[cw, cz, fa, fb, rot, h]], rot the turn (deg) of the fb axis from
// +z toward -w (the lobe's direction is rot + 90), h the wanted height (geom.paw_domes)
function pawDomes(L, P, PAW, which) {
  const pw = L.paw_w, out = [];
  const [fa, fb] = which === "pads" ? PAW.bean : PAW.toe, d = P.Dl - (which === "pads" ? PAW.bean_in : PAW.toe_in) * pw;
  const h = which === "pads" ? L.pad_h : L.toe_h;
  for (const [, , al] of P.lobes) out.push([d * Math.cos(al * DEG), P.zt + d * Math.sin(al * DEG), fa * pw, fb * pw, al - 90, h]);
  if (which === "pads") {
    const span = P.zt - P.zh, [ha, hb] = PAW.heel_pad;
    out.push([0, P.zh + PAW.heel_at * span, ha * pw, hb * span, 0, L.pad_h]);
  }
  return out;
}

// an ellipsoid cap of footprint semi-axes fa x fb that meets its face at 45° (or less) and is at most h high: its
// semi-axes [A, B, C] (C normal to the face; the centre lies C/sqrt2 under the face) (geom.dome_axes)
export const domeAxes = (fa, fb, h) => [fa * S2, fb * S2, Math.min(h / (1 - 1 / S2), fa * S2, fb * S2)];

// half-width of the rod's section at height z (a circle Rl about the axis line, 45° flanks down to the flat bottom
// |w| <= wb), 0 outside (geom.leg_rod_half)
function rodHalf(L, z) {
  if (z < 0 || z > L.a + L.Rl) return 0;
  if (z <= (L.a - L.wb) / 2) return L.wb + z;
  return Math.sqrt(Math.max(0, L.Rl * L.Rl - (z - L.a) ** 2));
}
// the back boundary (x relative to the joint axis) of the slot S at height y above the axis (geom.slot_back)
function slotBack(L, y) {
  const R = L.Rs + L.cf;
  if (y <= 0) return -R;
  if (y <= R / S2) return -Math.sqrt(R * R - y * y);
  return y - R * S2;
}

// the legs' sizes and places (geom.legs): k the shape constants (bunny_params.json shape.leg), H the bunny's height,
// rOut(z) its outer radius. The hip axis A: the least distance in front of the bunny's axis that keeps the body clear of
// the hip's slot (the band |w| <= wt/2 + cf up to hip_top over the axis) by k.clear. play: the pins' play c
export function legSizes(k, H, rOut, play = k.c) {
  const s = H / 150, sj = Math.max(s, k.sjmin), a = k.a * sj, wt = k.wt * sj, c = play, cf = c + k.cx;
  const L = { s, sj, a, wt, c, cf, e0: k.e0, rp: k.rp * Math.max(sj, 1), hp: k.hp * Math.max(sj, 1), Rs: a };
  // the cheeks and the knuckle's middle behind the slot meet within the first layer (z 0.2)
  L.Rk = Math.sqrt((a - 0.2) ** 2 + (a + cf) ** 2 + (wt / 2 + cf) ** 2) + 0.02;
  L.Rcam = k.cam * a;
  L.wb = wt / 2 - L.e0;
  L.Rl = (a + L.wb) / S2; // the flanks continue the tongue's chamfers
  L.pitch = Math.max(k.pitch * s, 2 * (L.Rk + cf) + 1.4);
  L.top_ang = 135 - Math.acos(a / L.Rcam) / DEG; // the cam line meets the circle Rcam
  L.lim = Math.sqrt((L.Rk + cf) ** 2 - a * a) + 0.5; // the tongue's side chamfers end there
  L.r0 = L.rp - cf + c * S2; // the socket at the cheek face
  L.hip_top = L.Rk + k.hip_top;
  L.paw_w = k.paw_w * s; L.paw_h = k.paw_h * s;
  L.paw_t = Math.max(k.paw_t * s, k.paw_tmin);
  L.neck = k.paw_neck * s; L.rf = k.paw_rf * s;
  L.pad_h = k.pad_h; L.toe_h = k.toe_h;
  L.xs = L.paw_w / 2 + k.gap * s;
  L.clear = k.clear;
  const xin = L.xs - wt / 2 - cf, n = 1200;
  let best = -1e9;
  for (let i = 0; i <= n; i++) {
    const z = ((a + L.hip_top) * i) / n, r = rOut(z);
    if (r > xin) best = Math.max(best, Math.sqrt(r * r - xin * xin) - slotBack(L, z - a));
  }
  L.A = best + L.clear;
  L.uj = [0, 1, 2].map((j) => L.A + j * L.pitch); // hip, knee, ankle
  L.ub = L.uj[2] + L.Rk + cf + L.neck; // the paw's back face (the sole at ub + paw_t)
  L.paw = pawLayout(L, k.paw);
  L.pads = pawDomes(L, L.paw, k.paw, "pads");
  L.toes = pawDomes(L, L.paw, k.paw, "toes");
  // the hip's rod runs from the bunny's axis (u = 0, inside the lower part: the cavity takes what lies in it)
  let inside = Infinity;
  for (let i = 0; i <= 200; i++) { const z = ((a + L.Rl) * i) / 200; inside = Math.min(inside, rOut(z) - (L.xs + rodHalf(L, z))); }
  L.rod_inside = inside;
  L.length = L.ub + L.paw_t; // the sole's distance from the bunny's axis
  return L;
}

// ---- solids (frame of the body, the leg's centre plane at x = 0) ----

const P2 = (uk, a) => (x, y) => [-(uk + x), a + y]; // (u - u_k, z - a) -> the YZ plane's sketch (y, z)
const polar = (P, r, deg) => P(r * Math.cos(deg * DEG), r * Math.sin(deg * DEG));
const bedCut = (R, s, big) => cut(R, s, R.makeBox([-big, -big, -big], [big, big, 0]));

// the rod from u0 to u1: a circle Rl about the axis line, 45° flanks down to the flat bottom |w| <= wb
function rod(R, L, u0, u1) {
  const { a, wb, Rl } = L, e = (a + wb) / 2, f = (a - wb) / 2;
  return R.draw([-wb, 0]).lineTo([wb, 0]).lineTo([e, f]).threePointsArcTo([-e, f], [0, a + Rl]).close()
    .sketchOnPlane("XZ", [0, -u0, 0]).extrude(u1 - u0);
}
const knuckle = (R, L, uk, big) => bedCut(R, R.makeSphere(L.Rk).translate([0, -uk, L.a]), big);

// a profile in the leg's centre plane (sketch on YZ: x = -u, y = z) extruded over |w| <= half
const slab = (R, drawing, half) => drawing.sketchOnPlane("YZ", [-half, 0, 0]).extrude(2 * half);

// D's tongue at joint uk: the circle Rcam in front and on top, the 45° cam line on the back tangent to the circle Rs at
// 135°, the arc Rs to 180°, a 45° chamfer to the bed, the bed, a 45° tangent up to the circle's 315° point
function tongue(R, L, uk) {
  const { a, Rs, Rcam: Rc, top_ang: ta } = L, P = P2(uk, a);
  return slab(R, R.draw(polar(P, Rc, -45)).threePointsArcTo(polar(P, Rc, ta), polar(P, Rc, (ta - 45) / 2))
    .lineTo(polar(P, Rs, 135)).threePointsArcTo(polar(P, Rs, 180), polar(P, Rs, 157.5))
    .lineTo(P(a - Rs, -a)).lineTo(P(S2 * Rc - a, -a)).close(), L.wt / 2);
}
// P's slot S at joint uk (|w| <= wt/2 + cf): the line Rs + cf behind the cam line, the arc Rs + cf to 180°, the wall down
// below the bed, everything in front, up to hip_top over the axis
function slot(R, L, uk) {
  const { a, cf, hip_top: top } = L, Rr = L.Rs + cf, P = P2(uk, a);
  return slab(R, R.draw(P(top - Rr * S2, top)).lineTo(polar(P, Rr, 135)).threePointsArcTo(polar(P, Rr, 180), polar(P, Rr, 157.5))
    .lineTo(P(-Rr, -a - 5)).lineTo(P(60, -a - 5)).lineTo(P(60, top)).close(), L.wt / 2 + cf);
}
// a cone about the joint axis (along X) at uk from radius r0 at x = w0 to r1 at x = w1 (a revolved trapezoid)
function coneW(R, L, uk, w0, r0, w1, r1) {
  return R.draw([w0, -uk]).lineTo([w1, -uk]).lineTo([w1, -uk + r1]).lineTo([w0, -uk + r0]).close()
    .sketchOnPlane("XY", [0, 0, L.a]).revolve([1, 0, 0], { origin: [0, -uk, L.a] });
}
// the double-cone pins (radius rp at |w| = wt/2, the tip rp - hp; they start 0.02 inside the tongue) or their sockets
// (45° cones of radius r0 at the cheek faces |w| = wt/2 + cf, to the flat tip rp - hp; 0.02 inside the slot)
function cones(R, L, uk, socket) {
  const { wt, c, cf, rp, hp, r0 } = L;
  const [w0, ra, h] = socket ? [wt / 2 + cf - 0.02, r0 + 0.02, hp + c * S2 - cf + 0.02] : [wt / 2 - 0.02, rp + 0.02, hp + 0.02];
  return [1, -1].map((sg) => coneW(R, L, uk, sg * w0, ra, sg * (w0 + h), rp - hp));
}
// 45° prisms cutting the tongue's bottom side edges over u0..u1: their faces lie on the rod's flank planes |w| = wb + z
function sideChamfers(R, L, u0, u1) {
  const { wt, wb } = L, hi = wt / 2 + 0.5;
  return [1, -1].map((sg) => R.draw([sg * (wb - 0.5), -0.5]).lineTo([sg * hi, -0.5]).lineTo([sg * hi, hi - wb]).close()
    .sketchOnPlane("XZ", [0, -u0, 0]).extrude(u1 - u0));
}
const fuseAll = (R, body, parts) => parts.reduce((m, p) => fuse(R, m, p), body);
const cutAll = (R, body, parts) => parts.reduce((m, p) => cut(R, m, p), body);

// D's end at joint uk: body (a rod starting at uk) cut back by the sphere Rk + cf outside the tongue band, the tongue and
// its pins, the tongue's bottom side edges chamfered from 0.2 behind its back chamfer's foot
function dEnd(R, L, uk, body) {
  const { a, wt, cf, Rk } = L, big = 4 * Rk;
  const ball = R.makeSphere(Rk + cf).translate([0, -uk, a]);
  const caps = cut(R, ball, R.makeBox([-wt / 2, -uk - big, a - big], [wt / 2, -uk + big, a + big]));
  const m = fuseAll(R, fuse(R, cut(R, body, caps), tongue(R, L, uk)), cones(R, L, uk, false));
  return cutAll(R, m, sideChamfers(R, L, uk + a - L.Rs - 0.2, uk + L.lim));
}
// P's end at joint uk: body (ending at uk) plus the knuckle, minus the slot and the sockets
function pEnd(R, L, uk, body, big) {
  return cutAll(R, cut(R, fuse(R, body, knuckle(R, L, uk, big)), slot(R, L, uk)), cones(R, L, uk, true));
}

// the paw's outline as a closed drawing (w, z)
function pawDrawing(R, segs) {
  const mid = ([, c, r, p0, p1, ccw]) => {
    let a0 = Math.atan2(p0[1] - c[1], p0[0] - c[0]), a1 = Math.atan2(p1[1] - c[1], p1[0] - c[0]);
    if (ccw) while (a1 <= a0) a1 += 2 * Math.PI;
    else while (a1 >= a0) a1 -= 2 * Math.PI;
    return [c[0] + r * Math.cos((a0 + a1) / 2), c[1] + r * Math.sin((a0 + a1) / 2)];
  };
  let pen = R.draw(segs[0][3]);
  for (const sg of segs.slice(0, -1)) pen = sg[0] === "line" ? pen.lineTo(sg[2]) : pen.threePointsArcTo(sg[4], mid(sg));
  return pen.close(); // the last segment: the line back to the start
}
// an ellipsoid cap [cw, cz, fa, fb, rot, h] on the face u = uFace facing +u (facing 1: the sole's pads) or -u (-1: the
// back's toes), reaching `overlap` into the paw
function dome(R, [cw, cz, fa, fb, rot, h], uFace, facing, overlap, big) {
  const [A, B, C] = domeAxes(fa, fb, h);
  let e = R.makeEllipsoid(A, C, B);
  if (Math.abs(rot) > 1e-9) e = e.rotate(-rot, [0, 0, 0], [0, 1, 0]); // about +u by rot: about +Y by -rot
  e = e.translate([cw, -(uFace - (facing * C) / S2), cz]);
  const y0 = facing > 0 ? -(uFace - overlap) : -(uFace + overlap); // keep y <= y0 (pads) or y >= y0 (toes)
  return cut(R, e, facing > 0 ? R.makeBox([-big, y0, -big], [big, y0 + big, big]) : R.makeBox([-big, y0 - big, -big], [big, y0, big]));
}
// the paw: D's end at the ankle, a rod into the paw, the plate (outline extruded from the back face u = ub to the sole,
// its rim rounded, cut at the bed) with the toe domes on its back
function paw(R, L, big) {
  const ua = L.uj[2], ub = L.ub, t = L.paw_t;
  let plate = pawDrawing(R, L.paw.segs).sketchOnPlane("XZ", [0, -ub, 0]).extrude(t);
  plate = plate.fillet(L.rf, (e) => e.either([(f) => f.inPlane("XZ", [0, -ub, 0]), (f) => f.inPlane("XZ", [0, -ub - t, 0])]));
  plate = fuseAll(R, bedCut(R, plate, big), L.toes.map((d) => dome(R, d, ub, -1, 0.02, big)));
  return fuse(R, dEnd(R, L, ua, rod(R, L, ua, ub + L.rf + 0.5)), plate);
}

// the hip's solids on one side (frame of the body): add (rod from the bunny's axis to A, the knuckle: joined before the
// lower part's cavity is cut) and sub (the slot and the sockets: cut afterwards)
export function hipAdd(R, env, side) {
  const L = env.leg, big = env.b + L.length + 50;
  return fuse(R, rod(R, L, 0, L.A), knuckle(R, L, L.A, big)).translate([side * L.xs, 0, 0]);
}
export function hipSub(R, env, side) {
  const L = env.leg;
  return fuseAll(R, slot(R, L, L.A), cones(R, L, L.A, true)).translate([side * L.xs, 0, 0]);
}

// both legs (frame of the body, as they print with the lower part): [{name, side, solid}] with the master's body names:
// Bein_<side>_1 / _2 (the links hip-knee and knee-ankle), Pfote_<side> (the paw) and, with padsApart, Ballen_<side> (the
// pads, ending on the sole, as the master has them); else the pads are joined to the paw (0.02 into it)
export const LEG_SIDES = [[1, "rechts"], [-1, "links"]];
export function legSolids(R, env, { padsApart = false } = {}) {
  const L = env.leg, big = env.b + L.length + 50, [u0, u1, u2] = L.uj;
  const link = (ua, ue) => pEnd(R, L, ue, dEnd(R, L, ua, rod(R, L, ua, ue)), big);
  const parts = [["Bein_{}_1", link(u0, u1)], ["Bein_{}_2", link(u1, u2)]];
  let p = paw(R, L, big);
  const pads = L.pads.map((d) => dome(R, d, L.ub + L.paw_t, 1, padsApart ? 0 : 0.02, big));
  if (padsApart) parts.push(["Pfote_{}", p], ["Ballen_{}", fuseAll(R, pads[0], pads.slice(1))]);
  else parts.push(["Pfote_{}", fuseAll(R, p, pads)]);
  const out = [];
  for (const [side, sn] of LEG_SIDES) {
    for (const [name, s] of parts) out.push({ name: name.replace("{}", sn), side, solid: (side > 0 ? s.clone() : s).translate([side * L.xs, 0, 0]) });
  }
  return out;
}

// the pads' triangles of a mesh of the lower part with its legs (pos: points, tri: corner indices): those beyond the
// sole (nothing else of the bunny reaches there), all corners at most 0.1 µm short of it and one 1 µm beyond. sole: the
// sole's y (-(ub + paw_t)). Returns a flag per triangle
export function padFlags(sole, pos, tri) {
  const out = new Uint8Array(tri.length / 3);
  for (let f = 0; f < out.length; f++) {
    let all = true, one = false;
    for (let k = 0; k < 3; k++) {
      const y = pos[3 * tri[3 * f + k] + 1];
      all &&= y <= sole + 1e-4;
      one ||= y < sole - 1e-3;
    }
    if (all && one) out[f] = 1;
  }
  return out;
}
