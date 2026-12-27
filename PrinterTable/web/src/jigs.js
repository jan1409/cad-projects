// Printed parts that depend on the table: corner drill templates for the plates (../../spec/jigs_spec.md) and the wall
// brackets (their reach follows the distance to the wall). The universal ones (slot-nut strip) are files in print/, from
// ../../solidcraft/fittings_gen.
import { anchorPlace, anchorProfile } from "./table.js";
//
// A template lies on a plate's corner, its two fences against the two edges. Its frame: the plate's corner at the origin, the
// front (or back) edge along +x, the side edge along +y, the plate at x, y >= 0, the plate's upper face at z 0. sx, sy: how far
// the plate stands out beyond the frame at that side and at that front / back (the table top: tx, ov / tx), so the holes sit
// over the beams' slots, ph from the posts. With sx = sy it fits all four corners (turned); else a left and a mirrored right one.
export const JIG = { t: 8, fence: 12, wall: 6, d: 6.8, reach: 25, rim: 18, clear: 45 }; // clear: fences start beyond the posts' notch (41)

export const jigHoles = (env, { sx, sy }) => {
  const a = env.p + env.S.ph, c = env.p / 2;
  return [[sx + a, sy + c], [sx + c, sy + a]];
};
// outlines in the template's frame: the plate (L-shaped), the fences (they reach 1 mm under the plate, for volume overlap)
export function jigOutline(env, d) {
  const [[ax, ay], [bx, by]] = jigHoles(env, d), { reach, rim, wall, clear } = JIG;
  const xe = ax + reach, ye = by + reach;
  return {
    plate: [[0, 0], [xe, 0], [xe, ay + rim], [bx + rim, ay + rim], [bx + rim, ye], [0, ye]],
    fences: [[[d.sx + clear, -wall], [xe, -wall], [xe, 1], [d.sx + clear, 1]], [[-wall, d.sy + clear], [1, d.sy + clear], [1, ye], [-wall, ye]]],
    holes: jigHoles(env, d),
  };
}

// the templates a table needs: [{name, sx, sy, hand ("" | "left" | "right"), use: [keys]}]; each plate's corners named by use
export function drillJigs(env) {
  if (!env.jigs) return [];
  const list = [], add = (sx, sy, hand, use) => {
    const name = sx === 0 && sy === 0 ? "drill_template_plates.stl" : `drill_template_${use.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}.stl`;
    const old = list.find((j) => j.sx === sx && j.sy === sy && j.hand === hand);
    if (old) old.use.push(use);
    else list.push({ name, sx, sy, hand, use: [use] });
  };
  // plates screwed from below have no holes, the table top but its two at the back for the wall brackets
  if (env.bottom_plate || (env.mids.length && !env.below)) add(0, 0, "", "plates");
  if (env.top_plate && env.below) {
    if (env.anchor && !env.top) add(env.tx, env.tx, "", "topBack");
  } else if (env.top_plate) {
    const f = env.ov, s = env.tx;
    if (f === s) add(s, f, "", "top");
    else { add(s, f, "left", "topFrontLeft"); add(s, f, "right", "topFrontRight"); add(s, s, "", "topBack"); }
  }
  return list;
}

// the wall brackets: one file for both, [{name, kind: "anchor", poly, w, t, up, reach}]
export const ANCHOR_HOLES = { screw: 6.6, wall: 6.5 }; // M6 through the leg, a 6 mm wall screw
export function anchorPrints(env) {
  if (!env.anchor) return [];
  const { w, t, up } = env.S.anchor, gap = Math.round(env.gap);
  return [{ name: `wall_bracket_${gap}mm.stl`, kind: "anchor", use: ["anchor"], poly: anchorProfile(env), w, t, up, reach: anchorPlace(env).reach, n: 2 }];
}
// every printed part the page builds for this table
export const madePrints = (env) => [...drillJigs(env), ...anchorPrints(env)];

// a hole across a printed part that lies on its side: a teardrop (its tip up, 45°), so it prints without support.
// Built along +Z from z0 for len, the tip towards +Y; the caller turns it.
function teardrop(R, d, z0, len) {
  const r = d / 2, pts = [];
  for (let k = 0; k <= 36; k++) {
    const a = ((135 + (270 * k) / 36) * Math.PI) / 180; // from the left tangent point (135°), round below, to the right one (45°)
    pts.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  pts.push([0, r * Math.SQRT2]);
  const pen = R.draw(pts[0]);
  for (const q of pts.slice(1)) pen.lineTo(q);
  return pen.close().sketchOnPlane("XY", z0).extrude(len);
}
// the wall bracket laid for printing: its profile on the bed (a → X, b → Y), its width up (Z); the screw hole along Y
// through the flat leg at a = 0, the wall hole along X through the wall leg, both teardrops pointing up (+Z)
export function anchorSolid(R, d) {
  const { poly, w, t, up, reach } = d;
  const pen = R.draw(poly[0]);
  for (const q of poly.slice(1)) pen.lineTo(q);
  let solid = pen.close().sketchOnPlane("XY", 0).extrude(w);
  // rotating +90° about X takes the tip (+Y) to +Z and the axis (+Z) to -Y: z0 = -(t + 5) gives y from -5 to t + 5
  const screw = teardrop(R, ANCHOR_HOLES.screw, -(t + 5), t + 10).rotate(90, [0, 0, 0], [1, 0, 0]).translate([0, 0, w / 2]);
  // then +90° about Z takes the axis (-Y) to +X: x runs from z0 to z0 + len
  const wall = teardrop(R, ANCHOR_HOLES.wall, reach - t - 5, t + 10).rotate(90, [0, 0, 0], [1, 0, 0]).rotate(90, [0, 0, 0], [0, 0, 1])
    .translate([0, t + (up - t) / 2 + 4, w / 2]);
  return solid.cut(screw).cut(wall);
}

// the template as a replicad solid, laid for printing: upside down (its top on the bed, the fences up); right ones mirrored
export function jigSolid(R, env, d) {
  if (d.kind === "anchor") return anchorSolid(R, d);
  const { plate, fences, holes } = jigOutline(env, d), { t, fence } = JIG;
  const pen = (pts) => {
    const p = R.draw(pts[0]);
    for (const q of pts.slice(1)) p.lineTo(q);
    return p.close();
  };
  let top = pen(plate);
  for (const c of holes) top = top.cut(R.drawCircle(JIG.d / 2).translate(c));
  let solid = top.sketchOnPlane("XY", 0).extrude(t);
  for (const f of fences) solid = solid.fuse(pen(f).sketchOnPlane("XY", -fence).extrude(fence + t));
  if (d.hand === "right") solid = solid.mirror("YZ");
  return solid.rotate(180, [0, 0, 0], [1, 0, 0]).translate([0, 0, t]);
}
