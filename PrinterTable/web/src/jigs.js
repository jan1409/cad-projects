// Printed assembly aids that depend on the table: corner drill templates for the plates (../../spec/jigs_spec.md). The
// universal ones (slot-nut strip) are files in print/, from ../../solidcraft/fittings_gen.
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
  if (env.bottom_plate || env.mids.length) add(0, 0, "", "plates");
  if (env.top_plate) {
    const f = env.ov, s = env.tx;
    if (f === s) add(s, f, "", "top");
    else { add(s, f, "left", "topFrontLeft"); add(s, f, "right", "topFrontRight"); add(s, s, "", "topBack"); }
  }
  return list;
}

// the template as a replicad solid, laid for printing: upside down (its top on the bed, the fences up); right ones mirrored
export function jigSolid(R, env, d) {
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
