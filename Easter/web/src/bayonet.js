// The Easter egg's bayonet (Easter/spec/egg_spec.md "Bayonet"), shared by the egg (src/egg.js) and the bunny
// (src/bunny.js): a collar with L-grooves on the lower part, pins inside the lid's bore. Only the bore radius rb comes
// from the body; the egg puts its pins at even angles (np of them), the bunny at uneven ones (keyed: the lid locks in
// one position only). Frame: axis = Z, split plane z = zs, the lid modelled closed and locked (pin 1 at phi = 0); it
// locks clockwise seen from above. s: the constants (egg_params.json / bunny_params.json "shape"). replicad passed in as R.
import { cut, fuse, group, revolve, sector, turned, pt } from "./occ.js";

const deg = Math.PI / 180;

// the pin angles (radians): s.pins (degrees) when given, else np even ones
export const pinAngles = (s) => (s.pins ? s.pins.map((a) => a * deg) : Array.from({ length: s.np }, (_, i) => (i * 2 * Math.PI) / s.np));

// sizes from the bore radius rb (names as in the .sc): ro / ri collar outside / inside (ri: the opening), rg groove floor,
// dp / de / dst half angles of the pin, the entry slot and the end stop clearance (radians), zlb / hlb the groove floor's
// band, rdc / phid the detent bump's radius and angle from the locked pin
export function bayonetSizes(s, zs, rb) {
  const ro = rb - s.cr, ri = ro - s.tc, rg = rb - s.hp - s.cg;
  const dp = s.wp / 2 / rb, de = (s.wp / 2 + s.cs) / ro, dst = s.cs / ro;
  const zlb = zs + s.zp - s.hpz / 2 + s.cg - s.cz, hlb = s.hpz - 2 * s.cg + 2 * s.cz;
  const rdc = rb - s.hp + s.di - s.rd, phid = dp + (s.rd + s.dg) / rdc;
  return { hb: s.hc + s.cz, ro, ri, rg, dp, de, dst, zlb, hlb, rdc, phid };
}

// the collar: a ring ri..ro from 0.5 below the split to hc above it, chamfered cc at the top outside
// (env: s, zs, ri, ro)
export function collar(R, env) {
  const { zs, ri, ro, shape: s } = env, hc = s.hc;
  return revolve(R, [ri, zs - 0.5], [[ro, zs - 0.5], [ro, zs + hc - s.cc], [ro - s.cc, zs + hc], [ri, zs + hc]]);
}

// the lower part's grooves (env: shape, zs and bayonetSizes): per pin a leg (the pin's profile grown by the clearances,
// out to ro + 1) from the end stop to beyond the entry slot, an entry slot from the groove floor up through the collar
// top, a detent bump on the groove floor. angles: pinAngles. Returns the body cut and joined (body is consumed)
export function grooves(R, body, env, angles) {
  const s = env.shape, zs = env.zs, hc = s.hc;
  const { rg, rb, ro, dp, dst, de, zlb, hlb, rdc, phid } = env;
  const lock = s.lock * deg, zp = zs + s.zp, K = ro + 1 - rb + s.hp;
  const leg = sector(R, [rg, zp - s.hpz / 2 + s.cg - s.cz], [[rg, zp + s.hpz / 2 - s.cg + s.cz], [ro + 1, zp + s.hpz / 2 + K + s.cz],
    [ro + 1, zp - s.hpz / 2 - K - s.cz]], -(dp + dst), lock + de);
  const slot = R.draw(pt(rg, lock - de)).lineTo(pt(ro + 1, lock - de)).threePointsArcTo(pt(ro + 1, lock + de), pt(ro + 1, lock))
    .lineTo(pt(rg, lock + de)).threePointsArcTo(pt(rg, lock - de), pt(rg, lock)).close().sketchOnPlane("XY", zlb).extrude(zs + hc + 1 - zlb);
  const bump = R.makeCylinder(s.rd, hlb, [rdc * Math.cos(phid), rdc * Math.sin(phid), zlb], [0, 0, 1]);
  body = cut(R, body, group(R, angles.map((a) => turned(leg, a))));
  body = cut(R, body, group(R, angles.map((a) => turned(slot, a))));
  return fuse(R, body, group(R, angles.map((a) => turned(bump, a))));
}

// the lid's bore below zb = zs + hb: the r-z points from the axis 1 mm under the split, out under the entry chamfer, up
// the bore to its top (a cavity profile goes on from the last point)
export const boreProfile = (env) => [[0, env.zs - 1], [env.rb + env.shape.ce + 1, env.zs - 1], [env.rb, env.zs + env.shape.ce], [env.rb, env.zs + env.hb]];

// the lid's pins: a trapezoid with 45° flanks, rooted pr inside the wall, over 2·dp about each angle (body is consumed)
export function pins(R, body, env, angles) {
  const s = env.shape, zp = env.zs + s.zp, { rb, dp } = env;
  const pin = sector(R, [rb + s.pr, zp - s.hpz / 2 - s.hp - s.pr], [[rb - s.hp, zp - s.hpz / 2], [rb - s.hp, zp + s.hpz / 2],
    [rb + s.pr, zp + s.hpz / 2 + s.hp + s.pr]], -dp, dp);
  return fuse(R, body, group(R, angles.map((a) => turned(pin, a))));
}
