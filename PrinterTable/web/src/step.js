// The table's parts as solids for a STEP file, with replicad (R: the module, kernel already set).
import { PROFILE } from "./table.js";

export const COLORS = {
  alu: "#c8ccd1", dark: "#858c93", plate: "#626a73", wood: "#b98d58", front: "#565d66", print: "#e0672a", acrylic: "#8fd3ef", ply: "#d9bd90", mdf: "#e9e7e1", rubber: "#2a2c2f",
  steel: "#9aa0a6", spool1: "#f0a23c", spool2: "#3b7dd8", spool3: "#57a64a", drybox: "#e8ebee",
};
const FRAME = { x: [[0, 1, 0], [1, 0, 0]], y: [[0, 0, 1], [0, 1, 0]], z: [[1, 0, 0], [0, 0, 1]] }; // the outline's u direction, the push direction

function polygon(R, pts) {
  const pen = R.draw(pts[0]);
  for (const q of pts.slice(1)) pen.lineTo(q);
  return pen.close();
}
export function prismSolid(R, p) {
  const [u, w] = FRAME[p.axis], at = (c) => [c[0] + (p.profile?.[0] ?? 0), c[1] + (p.profile?.[1] ?? 0)];
  let d;
  if (p.circle) d = R.drawCircle(p.circle.r).translate(p.circle.c);
  else {
    const { poly, inner = [], holes = [] } = p.profile ? PROFILE : p;
    d = polygon(R, poly.map(at));
    for (const q of inner) d = d.cut(polygon(R, q.map(at)));
    for (const h of holes) d = d.cut(R.drawCircle(h.r).translate(at(h.c)));
  }
  return d.sketchOnPlane(new R.Plane(w.map((x) => x * p.w0), u, w)).extrude(p.len);
}
// [{shape, name, color}] for R.exportSTEP; spools and dryboxes are only there for the picture
export const stepShapes = (R, parts) => parts.filter((p) => p.kind !== "spool" && p.kind !== "drybox").map((part, i) => {
  const solids = part.prisms.map((p) => prismSolid(R, p));
  return { shape: solids.length > 1 ? R.makeCompound(solids) : solids[0], name: `${String(i + 1).padStart(3, "0")} ${part.kind}`, color: COLORS[part.mat] };
});
