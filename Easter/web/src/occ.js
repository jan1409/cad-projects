// OpenCascade helpers shared by the Easter generators (src/egg.js, src/bunny.js, src/bayonet.js); replicad is passed in
// as R. Raw booleans, r-z profiles revolved about Z, sectors and turns about Z.
const deg = Math.PI / 180;

// raw OpenCascade booleans, without replicad's UnifySameDomain clean-up: on the egg's twisted fins the clean-up costs as
// much as the boolean itself (Node, default egg: 7 s instead of 16 s per half); the faces stay split, which the mesh
// ignores. The arguments are kept (clone nothing).
export function bop(R, cls, a, b) {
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
export const fuse = (R, a, b) => bop(R, "BRepAlgoAPI_Fuse", a, b);
export const cut = (R, a, b) => bop(R, "BRepAlgoAPI_Cut", a, b);
export const common = (R, a, b) => bop(R, "BRepAlgoAPI_Common", a, b);
// disjoint tools in one boolean
export const group = (R, shapes) => R.makeCompound(shapes);

// a closed outline in a plane: start point, then segments [x, y] (line), [[x, y], B, A] (arc of the axis-parallel
// ellipse with semi-axes B (along x) and A (along y), counter-clockwise, under 180°) or {c: [end, control 1,
// control 2]} (cubic Bézier, see hermite)
const ARC_SWEEP = true;
export function outline(R, start, segs) {
  let pen = R.draw(start);
  for (const sg of segs) {
    if (sg.c) pen = pen.cubicBezierCurveTo(sg.c[0], sg.c[1], sg.c[2]);
    else if (typeof sg[0] === "number") pen = pen.lineTo(sg);
    else pen = pen.ellipseTo(sg[0], sg[1], sg[2], 0, false, ARC_SWEEP);
  }
  return pen.close();
}
// an r-z profile (x = radius, y = height) revolved about Z
export const profile = (R, start, segs) => outline(R, start, segs).sketchOnPlane("XZ");
export const revolve = (R, start, segs) => profile(R, start, segs).revolve([0, 0, 1]);
// the profile revolved from angle a0 to a1 (radians, a1 - a0 < 180°) about Z
export function sector(R, start, segs, a0, a1) {
  const A = (a1 - a0) / deg;
  const solid = profile(R, start, segs).revolve([0, 0, 1], { angle: A });
  const bb = solid.boundingBox.bounds;
  const ccw = bb[1][1] > -bb[0][1]; // which way the revolve turned
  return solid.rotate((ccw ? a0 : a1) / deg, [0, 0, 0], [0, 0, 1]);
}
export const turned = (shape, a) => (a === 0 ? shape : shape.clone().rotate(a / deg, [0, 0, 0], [0, 0, 1]));
export const pt = (r, a) => [r * Math.cos(a), r * Math.sin(a)];

// a parametric curve f(u) -> [x, y] with derivative df(u) from u0 to u1 as n cubic Hermite pieces ({c} segments of
// outline): exact points and tangents at the piece ends. at(k): the parameter of piece end k (default: even steps)
export function hermite(f, df, u0, u1, n, at = (k) => u0 + ((u1 - u0) * k) / n) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const a = at(k), b = at(k + 1), h = (b - a) / 3, p = f(a), q = f(b), dp = df(a), dq = df(b);
    out.push({ c: [q, [p[0] + h * dp[0], p[1] + h * dp[1]], [q[0] - h * dq[0], q[1] - h * dq[1]]] });
  }
  return out;
}
// a polyline's points (arc length about step apart, the ends kept) as Catmull-Rom pieces through them ({c} segments);
// t0 / t1: the end tangents (unit vectors; default one-sided)
export function smoothThrough(points, t0 = null, t1 = null) {
  const n = points.length - 1, out = [];
  const tan = (i) => {
    if (i === 0 && t0) return t0.map((x) => x * Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]));
    if (i === n && t1) return t1.map((x) => x * Math.hypot(points[n][0] - points[n - 1][0], points[n][1] - points[n - 1][1]));
    const a = points[Math.max(0, i - 1)], b = points[Math.min(n, i + 1)], s = i === 0 || i === n ? 1 : 0.5;
    return [(b[0] - a[0]) * s, (b[1] - a[1]) * s];
  };
  for (let i = 0; i < n; i++) {
    const p = points[i], q = points[i + 1], tp = tan(i), tq = tan(i + 1);
    out.push({ c: [q, [p[0] + tp[0] / 3, p[1] + tp[1] / 3], [q[0] - tq[0] / 3, q[1] - tq[1] / 3]] });
  }
  return out;
}

// exact volume of a B-rep (replicad's measureVolume integrates curved faces coarsely: 0.15 mm³ off on a sphere)
export function exactVolume(R, solid) {
  const oc = R.getOC(), props = new oc.GProp_GProps();
  oc.BRepGProp.VolumePropertiesGK(solid.wrapped, props, 1e-9, false, false, false, false, false);
  const v = props.Mass();
  props.delete();
  return v;
}
