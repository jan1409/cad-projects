// Motifs for stamps: our own drawings, made of ellipses, circles and polygons (bold silhouettes, as relief prints best).
// A motif is {name: {en, de}, tip (true: made for the lid's tip, round), face (true: a bunny's face, the nose at 0, 0),
// layers: [{polys, level}]}: closed polylines in motif units, y up, filled by the non-zero rule (counter-clockwise adds,
// clockwise cuts a hole: an eye), each layer raised to `level` (0..1 of the stamp's height; the highest layer wins).
// stamp.js scales a motif to its size in mm.
const TAU = 2 * Math.PI, deg = Math.PI / 180;

// an ellipse as a polyline, counter-clockwise (cw: clockwise, a hole), rotated by rot degrees
export function ellipse(cx, cy, rx, ry = rx, rot = 0, { cw = false, n = 0 } = {}) {
  n = n || Math.max(24, Math.ceil(Math.max(rx, ry) * 3));
  const p = new Float64Array(2 * n), c = Math.cos(rot * deg), s = Math.sin(rot * deg);
  for (let k = 0; k < n; k++) {
    const t = ((cw ? -1 : 1) * TAU * k) / n, x = rx * Math.cos(t), y = ry * Math.sin(t);
    p[2 * k] = cx + c * x - s * y;
    p[2 * k + 1] = cy + s * x + c * y;
  }
  return p;
}
// a polygon from [x, y] points, made counter-clockwise (cw: clockwise)
export function polygon(points, { cw = false } = {}) {
  let a = 0;
  for (let k = 0; k < points.length; k++) {
    const [x0, y0] = points[k], [x1, y1] = points[(k + 1) % points.length];
    a += x0 * y1 - x1 * y0;
  }
  const pts = (a > 0) === !cw ? points : [...points].reverse();
  return Float64Array.from(pts.flat());
}
// a star with n points between radii R (points) and r (notches), the first point at angle rot (deg)
export function star(cx, cy, R, r, n, rot = 90, opts = {}) {
  const pts = [];
  for (let k = 0; k < 2 * n; k++) {
    const t = rot * deg + (Math.PI * k) / n, q = k % 2 ? r : R;
    pts.push([cx + q * Math.cos(t), cy + q * Math.sin(t)]);
  }
  return polygon(pts, opts);
}
// a quadratic Bezier curve's points (for leaves and petals): [x, y] list without the end point
const quadPts = (a, c, b, n = 12) => Array.from({ length: n }, (_, k) => {
  const t = k / n, s = 1 - t;
  return [s * s * a[0] + 2 * s * t * c[0] + t * t * b[0], s * s * a[1] + 2 * s * t * c[1] + t * t * b[1]];
});
// a leaf or petal from a to b, bulging by w on both sides
function leaf(a, b, w) {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
  const nx = (-dy / l) * w, ny = (dx / l) * w;
  return polygon([...quadPts(a, [mx + nx, my + ny], b), ...quadPts(b, [mx - nx, my - ny], a)]);
}

export const MOTIFS = {
  // a sitting bunny, side view, looking left
  bunny: {
    name: { en: "Bunny", de: "Hase" },
    layers: () => [{
      level: 1,
      polys: [
        ellipse(58, 36, 30, 25),            // body
        ellipse(67, 31, 22, 21),            // haunch
        ellipse(30, 57, 16.5, 14.5, -8),    // head
        ellipse(39, 82, 6.5, 19, -18),      // ears
        ellipse(26, 83, 6, 18, 8),
        ellipse(38, 14, 10, 6.5),           // front paw
        ellipse(70, 8, 19, 5.5),            // back foot
        ellipse(89, 40, 8, 8),              // tail
        ellipse(23, 59, 2.6, 2.6, 0, { cw: true }), // eye
      ],
    }],
  },
  // a chick, side view, looking left, with a wing and two feet
  chick: {
    name: { en: "Chick", de: "Küken" },
    layers: () => [{
      level: 1,
      polys: [
        ellipse(55, 40, 28, 25),            // body
        ellipse(38, 68, 17, 16),            // head
        polygon([[24, 73], [9, 67], [24, 62]]), // beak
        polygon([[80, 50], [94, 62], [86, 40]]), // tail
        ellipse(40, 87, 4, 7, 25),          // tuft
        ellipse(46, 86, 3.5, 6, -10),
        polygon([[46, 18], [50, 18], [50, 6], [46, 6]]), // legs
        polygon([[60, 18], [64, 18], [64, 6], [60, 6]]),
        polygon([[38, 7], [54, 7], [54, 2], [38, 2]]),   // toes
        polygon([[52, 7], [68, 7], [68, 2], [52, 2]]),
        ellipse(33, 71, 2.6, 2.6, 0, { cw: true }),      // eye
        reverseLeaf([47, 45], [75, 37], 6), // wing (a groove)
      ],
    }],
  },
  // a tulip: three petals on a stem with a leaf
  tulip: {
    name: { en: "Tulip", de: "Tulpe" },
    layers: () => [{
      level: 1,
      polys: [
        polygon([[47, 4], [53, 4], [53, 56], [47, 56]]), // stem
        leaf([50, 6], [78, 44], 9),                      // leaf
        leaf([50, 52], [30, 92], 11),                    // petals
        leaf([50, 52], [70, 92], 11),
        leaf([50, 52], [50, 96], 13),
        ellipse(50, 64, 17, 13),                         // cup
      ],
    }],
  },
  // a heart
  heart: {
    name: { en: "Heart", de: "Herz" },
    layers: () => [{
      level: 1,
      polys: [ellipse(33, 66, 22, 22), ellipse(67, 66, 22, 22), polygon([[15.3, 52.9], [50, 6], [84.7, 52.9], [50, 66]])],
    }],
  },
  // a flower: six petals around a raised middle
  flower: {
    name: { en: "Flower", de: "Blume" },
    layers: () => [
      { level: 0.7, polys: Array.from({ length: 6 }, (_, k) => ellipse(50 + 26 * Math.cos(k * 60 * deg), 50 + 26 * Math.sin(k * 60 * deg), 20, 13, k * 60)) },
      { level: 1, polys: [ellipse(50, 50, 15, 15)] },
    ],
  },
  // star rosette for the lid's tip: a twelve-pointed star, a six-pointed star on top, a dot in the middle
  rosette: {
    name: { en: "Star rosette", de: "Sternrosette" }, tip: true,
    layers: () => [
      { level: 0.55, polys: [star(0, 0, 50, 34, 12)] },
      { level: 1, polys: [star(0, 0, 33, 17, 6, 90), ellipse(0, 0, 7, 7, 0, { cw: true })] },
      { level: 0.55, polys: [ellipse(0, 0, 4.5, 4.5)] },
    ],
  },
  // flower rosette for the lid's tip: twelve petals in two rings
  petals: {
    name: { en: "Petal rosette", de: "Blütenrosette" }, tip: true,
    layers: () => [
      { level: 0.55, polys: [...Array.from({ length: 12 }, (_, k) => leaf([0, 0], [48 * Math.cos((k * 30 + 15) * deg), 48 * Math.sin((k * 30 + 15) * deg)], 9)), ellipse(0, 0, 9, 9)] },
      { level: 1, polys: [...Array.from({ length: 6 }, (_, k) => leaf([0, 0], [32 * Math.cos(k * 60 * deg), 32 * Math.sin(k * 60 * deg)], 9)), ellipse(0, 0, 6, 6, 0, { cw: true })] },
    ],
  },
};
// a stroke along a circular arc (centre cx, cy, radius r, from angle a0 to a1 in degrees, width w) with round ends
export function arcStroke(cx, cy, r, a0, a1, w, n = 24) {
  const pts = [], at = (q, a) => [cx + q * Math.cos(a * deg), cy + q * Math.sin(a * deg)];
  for (let k = 0; k <= n; k++) pts.push(at(r + w / 2, a0 + ((a1 - a0) * k) / n));
  const e1 = at(r, a1), e0 = at(r, a0), s = Math.sign(a1 - a0) || 1;
  for (let k = 1; k < 12; k++) { const a = a1 + s * (180 * k) / 12; pts.push([e1[0] + (w / 2) * Math.cos(a * deg), e1[1] + (w / 2) * Math.sin(a * deg)]); }
  for (let k = n; k >= 0; k--) pts.push(at(r - w / 2, a0 + ((a1 - a0) * k) / n));
  for (let k = 1; k < 12; k++) { const a = a0 + 180 - s * (180 * k) / 12; pts.push([e0[0] + (w / 2) * Math.cos(a * deg), e0[1] + (w / 2) * Math.sin(a * deg)]); }
  return polygon(pts);
}
// the parts of the bunny faces (motif units: the nose in the middle at 0, 0, the eyes 53 across)
const face = {
  eyes: () => [ellipse(-20, 16, 6.5, 8.5), ellipse(20, 16, 6.5, 8.5)],
  closed: () => [arcStroke(-20, 19, 6.5, 200, 340, 2.6), arcStroke(20, 19, 6.5, 200, 340, 2.6)],
  nose: () => [polygon([[-5, 2.5], [5, 2.5], [0, -3.5]]), ellipse(-5, 2.5, 2.4), ellipse(5, 2.5, 2.4), ellipse(0, -3.5, 2.4)],
  mouth: () => [polygon([[-1.2, -4], [1.2, -4], [1.2, -9.5], [-1.2, -9.5]]), arcStroke(-4.6, -9.5, 4.6, 0, -180, 2.4), arcStroke(4.6, -9.5, 4.6, -180, 0, 2.4)],
};
for (const [id, name, parts] of [
  ["face_eyes", { en: "Eyes and nose", de: "Augen und Nase" }, ["eyes", "nose"]],
  ["face_mouth", { en: "Eyes, nose and mouth", de: "Augen, Nase und Mund" }, ["eyes", "nose", "mouth"]],
  ["face_sleepy", { en: "Closed eyes", de: "Geschlossene Augen" }, ["closed", "nose", "mouth"]],
]) MOTIFS[id] = { name, face: true, layers: () => [{ level: 1, polys: parts.flatMap((k) => face[k]()) }] };

// a leaf traced clockwise (a groove inside a filled shape)
function reverseLeaf(a, b, w) {
  const p = leaf(a, b, w), q = new Float64Array(p.length);
  for (let k = 0; k < p.length; k += 2) { q[k] = p[p.length - 2 - k]; q[k + 1] = p[p.length - 1 - k]; }
  return q;
}

export const MOTIF_IDS = Object.keys(MOTIFS);
// a motif's layers, made once
const made = new Map();
export function motifLayers(id) {
  if (!MOTIFS[id]) throw new Error(`unknown motif "${id}"`);
  if (!made.has(id)) made.set(id, MOTIFS[id].layers());
  return made.get(id);
}
