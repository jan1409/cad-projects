// Parametric printer table made of slot-8 40 x 40 profiles: every part with its place and size, from the inputs alone.
// The 3-D view, the shopping list, the cut lists, the DXFs and the STEP file all read the same list (tableParts), so
// they cannot drift apart. Same numbers as the SolidCraft master (../../spec/table_spec.md; node/table_check.mjs).
//
// Axes: origin on the floor in the middle, X to the right, Y to the back (front = -Y), Z up, mm.
// A part is {kind, mat, prisms, cut?, len?, pull?, door?, level?, of?, through?}; level: its frame in env.levels. A prism is a plane outline pushed along a world axis: its
// points are world coordinates [u, v] of the two other axes (x: y z, y: z x, z: x y: right-handed), from w0 on for len.
export const AXES = { x: [1, 2, 0], y: [2, 0, 1], z: [0, 1, 2] }; // the world axes of u, v, w

// ---------- the profile, as in the master: 2 mm webs, hollow corners, core hole; 6.4 cm² (item 0.0.026.33: 6.46) ----------
const turn = (pts, k) => {
  for (let i = 0; i < k; i++) pts = pts.map(([x, y]) => [y, -x]);
  return pts;
};
const QUARTERS = [0, 1, 2, 3], R45 = 4 * Math.SQRT1_2, o = Math.SQRT2, cav = 10, core = 7.75;
const side = [[-20, 16], [-16 - R45, 16 + R45], [-16, 20], [-4.1, 20], [-4.1, 15.5], [-cav, 15.5], [-cav, cav + o], [-(core - o), core],
  [core - o, core], [cav, cav + o], [cav, 15.5], [4.1, 15.5], [4.1, 20]];
export const PROFILE = {
  poly: QUARTERS.flatMap((k) => turn(side, k)),
  inner: QUARTERS.map((k) => turn([[11.3, 11.3], [11.3, 18.3], [17.1, 18.3], [18.3, 17.1], [18.3, 11.3]], k)),
  holes: [{ c: [0, 0], r: 3.4 }],
};
const polyArea = (p) => Math.abs(p.reduce((a, [x, y], i) => a + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0)) / 2;

// ---------- prisms ----------
const rect = (a, b, da, db) => [[a, b], [a + da, b], [a + da, b + db], [a, b + db]];
const box = (x, y, z, dx, dy, dz) => ({ axis: "z", poly: rect(x, y, dx, dy), w0: z, len: dz });
const cyl = (axis, u, v, d, w0, len) => ({ axis, circle: { c: [u, v], r: d / 2 }, w0, len });
const member = (axis, u, v, w0, len) => ({ axis, profile: [u, v], w0, len });
const yz = (poly, x, len) => ({ axis: "x", poly, w0: x, len });
const xz = (poly, y, len) => ({ axis: "y", poly: poly.map(([x, z]) => [z, x]), w0: y, len });

export function prismArea(p) {
  if (p.circle) return Math.PI * p.circle.r ** 2;
  const { poly, inner = [], holes = [] } = p.profile ? PROFILE : p;
  return polyArea(poly) - inner.reduce((a, q) => a + polyArea(q), 0) - holes.reduce((a, h) => a + Math.PI * h.r ** 2, 0);
}
export const partVolume = (part) => part.prisms.reduce((v, p) => v + prismArea(p) * p.len, 0);
export function prismBox(p) {
  const [u, v, w] = AXES[p.axis], lo = [0, 0, 0], hi = [0, 0, 0];
  const pts = p.profile ? [[p.profile[0] - 20, p.profile[1] - 20], [p.profile[0] + 20, p.profile[1] + 20]]
    : p.circle ? [p.circle.c.map((x) => x - p.circle.r), p.circle.c.map((x) => x + p.circle.r)] : p.poly;
  lo[u] = Math.min(...pts.map((q) => q[0])); hi[u] = Math.max(...pts.map((q) => q[0]));
  lo[v] = Math.min(...pts.map((q) => q[1])); hi[v] = Math.max(...pts.map((q) => q[1]));
  lo[w] = p.w0; hi[w] = p.w0 + p.len;
  return [lo, hi];
}
export function partBox(part) {
  const boxes = part.prisms.map(prismBox);
  return [[0, 1, 2].map((i) => Math.min(...boxes.map((b) => b[0][i]))), [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b[1][i])))];
}

// ---------- outlines of the printed parts (../../spec/fittings_spec.md), as the master draws them ----------
const arc = (cu, cv, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, k) => {
  const a = ((a0 + ((a1 - a0) * k) / n) * Math.PI) / 180;
  return [cu + r * Math.cos(a), cv + r * Math.sin(a)];
});
// the hinge from above, [from the table's side inwards, in front of the post]; e: the door's outer face in front of the post
export const HINGE = { axis: 31.5, out: 7.5, post: 34, washer: 1, door: 26, holes: [46, 66] }; // the pin: out in front of the door's face; heights
export const HINGE_H = HINGE.post + HINGE.washer + HINGE.door;
const hingePost = (e) => [[3, 0], [25, 0], [25, 5], [28, 8], ...arc(HINGE.axis, e + HINGE.out, 6.5, -122.578970, 202.619865, 26), [25.5, 12.5], [3, 12.5]];
const hingeDoor = (e) => [[31, e], [76, e], [76, e + 6], ...arc(HINGE.axis, e + HINGE.out, 6.5, -13.342363, 266.330000, 24)];
// the handle from the side, [along, out]: 128 mm between its screws
export const HANDLE = { w: 16, screws: 64 };
const BOW = [[-71, 0], ...arc(-51, 16, 20, 180, 90, 6), ...arc(51, 16, 20, 90, 0, 6), [71, 0], [57, 0], ...arc(47, 15, 10, 0, 90, 6), ...arc(-47, 15, 10, 90, 180, 6), [-57, 0]];
const MAGNET = { w: 20, h: 12.5, front: 2.6, d: 29.6 }; // the door magnet's holder; front: in front of the posts
// the wall bracket: on the uppermost surface (the roof, the table top or the top frame), over its two back screws (plateBolts),
// reaching back over the plate's or the walls' edge to the wall (gap). Its profile [a, b]: a from the screw towards the wall,
// b up from the surface; a wall leg t thick and up high, a gusset in the corner, but never under the screw's washer (a < 7)
export function anchorPlace(env) {
  const { H, B, L, p, S, ta } = env, wall = env.low ? (env.wall === "wood" ? env.tw : ta) : 0;
  const surf = env.top ? H + env.hu + p + ta : env.top_plate ? H : env.zO + p;
  const back = env.top ? B / 2 + ta : B / 2 + Math.max(env.tx, wall);
  return { surf, back, reach: back + env.gap - env.PY, under: env.top ? ta : env.top_plate ? env.tp : 0, xs: [-1, 1].map((s) => s * (L / 2 - p - S.ph)) };
}
export function anchorProfile(env) {
  const { t, up, gusset } = env.S.anchor, D = anchorPlace(env).reach, g = Math.min(gusset, D - t - 7);
  return [[-20, 0], [D, 0], [D, up], [D - t, up], ...(g >= 3 ? [[D - t, t + g], [D - t - g, t]] : [[D - t, t]]), [-20, t]];
}
// the plate bracket (plates screwed from below; Jan, 2026-12-27): on a beam's inner face under a plate's bolt, the bottom plate's
// aside. Its profile [u, d]: u from the beam's inner face inwards, d down from the beam's top; drawn without its tongue (in the slot)
// and its holes (fittings_spec.md)
export function plateBracketProfile(S) {
  const { gap: g, leg, flat, reach, down, gusset: k } = S.pbracket;
  return [[0, g], [reach, g], [reach, g + flat], [leg + k, g + flat], [leg, g + flat + k], [leg, down], [0, down]];
}

// ---------- numbers ----------
// which inputs are shown: the others have no effect
// the drawers fill the base down to the bottom plate: spread evenly, or some with their own height and the rest evenly
export const fills = (i) => i.drawers > 0 && (i.layout === "even" || (i.layout === "custom" && Array.from({ length: i.drawers }, (_, k) => !i[`fix${k + 1}`]).some(Boolean)));
// with a printer shelf, the drawer below it is a choice of its own: the other pull-outs and plates are hidden
const SHELF_HIDES = /^(mid|mid_auto|hm\d|drawers|layout|sd|fix\d|h\d|dry|spool_rows)$/;
export function visible(key, i) {
  if (i.shelf && SHELF_HIDES.test(key)) return false;
  const fill = !i.shelf && fills(i), free = fill ? 0 : Math.max(0, i.mid - (i.drawers + i.dry > 0 ? 1 : 0));
  const k = Number(key.slice(-1));
  switch (key) {
    case "shelf_under": case "load2": return i.shelf;
    case "shelf_auto": return i.shelf && i.shelf_under !== "none";
    case "hs": return i.shelf && (i.shelf_under === "none" || !i.shelf_auto);
    case "gap": return i.anchor;
    case "plate_fix": return i.top_plate || i.top || i.shelf || i.mid > 0;
    case "hc": return i.base === "castors";
    case "hf": return i.base === "feet";
    case "mid_auto": return free > 0;
    case "hm1": case "hm2": case "hm3": return !i.mid_auto && free >= Number(key[2]);
    case "sd": return i.drawers > 0 && i.layout === "fixed";
    case "layout": return i.drawers > 0;
    case "fix1": case "fix2": case "fix3": case "fix4": case "fix5": case "fix6": return i.layout === "custom" && i.drawers >= k;
    case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": return i.layout === "custom" && i.drawers >= k && i[`fix${k}`];
    case "mid": case "spool_rows": return !fill;
    case "ov": return i.top_plate || i.top;
    case "top_over": return i.low && i.top_plate && !i.top;
    case "fs": return i.shelf ? i.shelf_under !== "none" : i.drawers + i.dry > 0;
    case "hu": case "top_door": return i.top;
    case "low_door": return i.low && (i.shelf || !fill);
    case "wall": return i.low;
    case "tw": return i.low && i.wall === "wood";
    case "ta": return i.top || i.low;
    default: return true;
  }
}

export function tableEnv(spec, inputs) {
  const S = spec.shape, E = spec.estimate, i = { ...inputs }, p = S.p, problems = [], warnings = [], forced = [];
  if (i.top && !i.top_plate) { i.top_plate = true; forced.push("top_plate"); }
  // a printer shelf: one drawer (filament or drybox) or none below it, nothing else
  if (i.shelf) Object.assign(i, { mid: 0, spool_rows: 0, layout: "fixed", drawers: i.shelf_under === "filament" ? 1 : 0, dry: i.shelf_under === "dry" ? 1 : 0 });
  const fill = !i.shelf && fills(i);
  if (fill) Object.assign(i, { mid: 0, spool_rows: 0 });
  if (i.low && i.low_door !== "none" && !fill && !i.shelf && i.drawers + i.dry > 0 && i.mid < 1) { i.mid = 1; forced.push("mid"); }
  // the width is the whole table's, the enclosure's panels included: the frame is narrower by them
  const ts = Math.max(i.top ? i.ta : 0, i.low ? (i.wall === "wood" ? i.tw : i.ta) : 0), LA = i.L;
  i.L = LA - 2 * ts;
  const tx = i.low && i.top_plate && !i.top && i.top_over ? (i.wall === "wood" ? i.tw : i.ta) : 0; // the table top over the lower walls
  const { L, B, H, tp, ta, sd } = i, hb = i.base === "castors" ? i.hc : i.hf, tTop = i.top_plate ? tp : 0;
  const bracket = i.joint === "bracket", gw = S.gw[i.joint];
  const zU = hb + gw, zO = H - tTop - p, zT = i.top ? H + i.hu + p : H - tTop;
  const floorTop = zU + p + (i.bottom_plate ? tp : 0);
  const X1 = L / 2 - p, Y1 = B / 2 - p, PX = L / 2 - p / 2, PY = B / 2 - p / 2, wb = L - 2 * p - 2 * S.sp;
  const SL = Math.max(Math.min(Math.floor((B - 50) / 50) * 50, 700), 250);

  // the printer shelf (hS: its top): as low as its drawer allows (zone: 9 below the box, the bottom, the spools, room under
  // the shelf frame as for a top drawer), or where it is set; the drawers hang below its frame (zK) instead of the table top's
  let hS = null, zK = zO, need = 0; // need: mm missing in height
  if (i.shelf) {
    const zone = i.shelf_under === "filament" ? 9 + S.fil.bottom + S.fil.d + (bracket ? 50 : 10) : i.shelf_under === "dry" ? S.dry.zone : 60;
    const lo = floorTop + zone + tp + p;
    hS = i.shelf_under !== "none" && i.shelf_auto ? lo : i.hs;
    if (hS < lo - 1e-6) problems.push({ code: "shelf", vars: { h: hS, lo: Math.ceil(lo) } });
    zK = hS - tp - p;
    need = Math.max(need, 200 - (zO - hS)); // the printer compartment: at least 200 clear
  }
  // from the table top (or the shelf) down: drawers, drybox drawers, the plate right below them, the spool pull-out, the other plates
  let z = zK;
  // the drawers' heights: fixed: all sd; custom: the ones with their own height, the others share what is left down to
  // the bottom plate (with all of them fixed, a plate lies below them as with sd); even: all share it
  const own = i.shelf ? (i.drawers ? [zK - floorTop] : []) // the filament drawer fills the room below the shelf
    : Array.from({ length: i.drawers }, (_, k) => (i.layout === "fixed" ? sd : i.layout === "custom" && i[`fix${k + 1}`] ? i[`h${k + 1}`] : null));
  const nFree = own.filter((h) => h === null).length, room0 = zO - floorTop - i.dry * S.dry.zone - own.reduce((a, h) => a + (h ?? 0), 0);
  const each = nFree ? room0 / nFree : 0;
  // every drawer at least 100 (its box covers the slide); with brackets the top one at least 120: its box passes below the
  // brackets of the table frame, and its beam sits lower, its brackets hanging into the zone below (140 with a plate there)
  const topLow = bracket && (i.drawers > 1 || i.dry > 0), minTop = bracket ? (topLow ? 120 : 140) : 100;
  if (nFree && each < 100) {
    let most = 0;
    for (let n = i.drawers - 1; n >= 1 && !most; n--) {
      const o = own.slice(0, n), f = o.filter((h) => h === null).length, r = room0 + own.slice(n).reduce((a, h) => a + (h ?? 0), 0);
      if (f ? r / f >= 100 : r >= 0) most = n;
    }
    if (most) problems.push({ code: "drawers", vars: { h: Math.floor(each), n: most } });
    else need = Math.max(need, 100 * nFree - room0);
  } else if (i.drawers && (own[0] ?? each) < minTop) problems.push({ code: "topDrawer", vars: { h: Math.floor(own[0] ?? each), m: minTop } });
  const drawerH = own.map((h) => h ?? each), drawers = [];
  // the slide's middle above the zone's bottom, the height of the box's walls: 10 below the zone's top, the top one with brackets 50
  // the filament drawer's bottom is 12 thick (37 kg of spools): its walls lower by the difference
  const drawerBottom = drawerH.map(() => (i.shelf ? S.fil.bottom : S.tbb));
  const drawerHp = drawerH.map((h, k) => (k === 0 && topLow ? Math.min(65, h - 75) : 65)), drawerBh = drawerH.map((h, k) => (k === 0 && bracket ? h - 65 : h - 25) - (drawerBottom[k] - S.tbb));
  for (const h of drawerH) drawers.push((z -= h)); // their zones' bottoms
  const dryZ = Array.from({ length: i.dry }, (_, k) => z - (k + 1) * S.dry.zone);
  z -= i.dry * S.dry.zone;
  const mids = []; // upper faces of the middle plates
  const under = !fill && !i.shelf && i.drawers + i.dry > 0 && i.mid > 0;
  if (under) { mids.push(z); z -= tp + p; }
  // dryboxes stand side by side, their wheels along the width
  const dryFit = { per: Math.floor((wb - 2 * S.tb) / S.dry.pitch[0]), rows: Math.floor((SL - 2 * S.tb) / S.dry.pitch[1]) };
  dryFit.count = i.dry * dryFit.per * dryFit.rows;
  let spools = null;
  if (i.spool_rows) {
    const n = i.spool_rows, D = 75 + 175 * n, slide = S.spool_slides[n - 1], back = 62 + 104 * (n - 1);
    z -= 150 + 110 * n;
    spools = { n, D, back, slide, zS: z, per: Math.floor((wb - 2 * S.tb) / S.spool_pitch) };
    spools.count = n * spools.per;
    if (B < slide + 50) problems.push({ code: "depth", vars: { n: slide + 50 } });
  }
  const free = i.mid - (under ? 1 : 0), room = z - floorTop;
  if (free && i.mid_auto) {
    const gap = (room - free * (tp + p)) / (free + 1);
    need = Math.max(need, (100 - gap) * (free + 1));
    for (let k = 1; k <= free; k++) mids.push(z - k * gap - (k - 1) * (tp + p));
  } else if (free) {
    const tops = Array.from({ length: free }, (_, k) => i[`hm${k + 1}`]).sort((a, b) => b - a);
    let above = z;
    for (const h of tops) {
      if (h > above - 60 || h - tp - p < floorTop + 60) problems.push({ code: "plate", vars: { h, lo: Math.ceil(floorTop + 60 + tp + p), hi: Math.floor(above - 60) } });
      mids.push(h);
      above = h - tp - p;
    }
  } else if (spools) need = Math.max(need, 20 - room);
  else if (!fill && !i.shelf) need = Math.max(need, (under ? p + 5 : 0) - room);
  if (i.shelf) mids.unshift(hS);
  // the lower doors: below the drawers, or in front of the printer compartment (above a drawer front, else over the shelf's beam)
  const lowDoors = i.low && i.low_door !== "none" && (i.shelf || !fill);
  const doorZ = i.shelf ? [i.drawers + i.dry ? hS - 1 : hS - tp - 15, zO + 15] : [zU + p - 15, (under ? mids[0] - tp - p : zO) + 15];
  if (lowDoors) need = Math.max(need, 200 - (doorZ[1] - doorZ[0]));
  if (need > 0) problems.push({ code: "height", vars: { n: Math.ceil((H + need) / 10) * 10 } });
  // a wooden back wall comes from one sheet of 2440 × 1220: wide and high at once it does not
  const wallA = L + 2 * ts, wallH = H - tTop - zU;
  if (i.low && i.wall === "wood" && Math.min(wallA, wallH) > 1220) problems.push({ code: "wallSheet", vars: { a: wallA, b: wallH } });

  // spools upright in the filament drawer; the printer compartment's clear size and the printers that fit into it
  const fil = i.shelf && i.drawers ? { per: Math.floor((wb - 2 * S.tb) / S.fil.pitch[0]), rows: Math.floor((SL - 2 * S.tb) / S.fil.pitch[1]) } : null;
  if (fil) fil.count = fil.per * fil.rows;
  const comp = i.shelf ? { w: L - 2 * p, d: B, h: zO - hS } : null;
  if (comp) comp.fits = S.printers.filter((q) => q.size[0] <= comp.w && q.size[1] <= comp.d && q.size[2] + S.printer_room <= comp.h).map((q) => q.name);
  const env = { ...i, LA, ts, tx, drawerHp, drawerBh, drawerBottom, p, S, E, hb, gw, bracket, tTop, zU, zO, zT, floorTop, X1, Y1, PX, PY, wb, SL, drawerZ: drawers, drawerH, dryZ, dryFit, mids, under, spools, doorZ, fill, lowDoors,
    hS, zK, fil, comp, below: i.plate_fix === "below", problems, warnings, forced, ok: problems.length === 0, post: zT - hb, levels: [] };
  // the frames: z is the beams' underside; x, y: along the width / depth, in pairs
  env.levels.push({ id: "bottom", z: zU, x: true, y: true }, { id: "top", z: zO, x: true, y: true });
  mids.forEach((h, k) => env.levels.push({ id: i.shelf ? "shelf" : "mid", n: k + 1, z: h - tp - p, x: true, y: true }));
  drawers.forEach((zb, k) => env.levels.push({ id: "drawer", n: k + 1, z: zb + drawerHp[k] - 20, y: true }));
  dryZ.forEach((zb, k) => env.levels.push({ id: "dry", n: k + 1, z: zb + 45, y: true }));
  if (spools) env.levels.push({ id: "spools", z: spools.zS + 20, y: true });
  if (i.top) env.levels.push({ id: "hood", z: H + i.hu, x: true, y: true });
  env.levels.sort((a, b) => a.z - b.z);
  env.tip = null;
  if (env.ok) {
    weigh(env);
    if (env.tip !== null && env.tip < E.tip_min && !i.anchor) warnings.push({ code: "tip", vars: { f: env.tip } });
    if (!i.anchor && H >= 1.5 * B) warnings.push({ code: "high", vars: { h: H, b: B } }); // a printer high up on a narrow base: it sways and can tip
    if (env.spoolMass > E.slide_max) warnings.push({ code: "slide", vars: { m: env.spoolMass, max: E.slide_max } });
    if (env.filMass > E.slide_max) warnings.push({ code: "slideFil", vars: { m: env.filMass, max: E.slide_max, n: env.fil.count, k: Math.floor((E.slide_max - env.filMass) / E.spool) + env.fil.count } });
    if (env.dryMass > E.slide_max) warnings.push({ code: "slideDry", vars: { m: env.dryMass, max: E.slide_max } });
    if (Math.max(L - 80, B - 80, env.post) > i.bar) warnings.push({ code: "bar", vars: { n: Math.max(L - 80, B - 80, env.post) } });
    if (L > 1000 && ((i.top && i.top_door !== "double") || (i.low && i.low_door !== "double"))) warnings.push({ code: "door", vars: {} });
  }
  return env;
}

// ---------- parts ----------
// the plates' (and the roof's) screws: over the beams' slots, S.ph from the posts' inner faces, so that one drill template and
// one slot-nut strip serve every size (Jan, 2026-12-25)
export const plateBolts = ({ L, B, p, S }) => [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [[a * (L / 2 - p - S.ph), b * (B / 2 - p / 2)], [a * (L / 2 - p / 2), b * (B / 2 - p - S.ph)]]));
export function tableParts(env) {
  const { L, B, H, p, S, tp, ta, X1, Y1, PX, PY, wb, SL, hb } = env, parts = [];
  const add = (kind, mat, prisms, more = {}) => parts.push({ kind, mat, prisms: Array.isArray(prisms) ? prisms : [prisms], ...more });
  const PM = [-1, 1];

  // frame
  for (const sx of PM) for (const sy of PM) add("post", "alu", member("z", sx * PX, sy * PY, hb, env.post), { len: env.post });
  const wedge = (s, e, z) => [[0, 0], [40, 0], [40, 6], [6, 40], [0, 40]].map(([a, d]) => [s * (e - a), z - d]);
  for (const [level, l] of env.levels.entries()) {
    if (l.x) for (const s of PM) {
      add("beamX", "alu", member("x", s * PY, l.z + p / 2, -X1, 2 * X1), { len: 2 * X1, level });
      if (env.bracket) for (const e of PM) add("bracket", "dark", xz(wedge(e, X1, l.z), s < 0 ? -B / 2 + 1 : B / 2 - 39, 38), { level });
    }
    if (l.y) for (const s of PM) {
      add("beamY", "alu", member("y", l.z + p / 2, s * PX, -Y1, 2 * Y1), { len: 2 * Y1, level });
      if (env.bracket) for (const e of PM) add("bracket", "dark", yz(wedge(e, Y1, l.z), s < 0 ? -L / 2 + 1 : L / 2 - 39, 38), { level });
    }
  }

  // plates on the beams: notched around posts that run through
  const bolts = plateBolts(env);
  // ov: the table top stands out at the front, flush with the drawer fronts by default
  // tx: over the lower walls, flush with them at the sides and the back
  // screwed from below: no holes but the table top's two at the back for the wall brackets (they bolt through it into the slot)
  const plate = (id, z, notched, ov = 0, tx = 0) => {
    const a = L / 2 + tx, b = B / 2, n = p + 1, f = -b - ov;
    const own = !env.below || id === "bottom" ? bolts : id === "top" && env.anchor && !env.top ? bolts.filter((c, k) => k % 2 === 0 && c[1] > 0) : [];
    const poly = notched ? [[-a + n, f], [a - n, f], [a - n, -b + n], [a, -b + n], [a, b - n], [a - n, b - n], [a - n, b], [-a + n, b],
      [-a + n, b - n], [-a, b - n], [-a, -b + n], [-a + n, -b + n]] : rect(-a, f, L + 2 * tx, B + ov + tx);
    add("plate", "plate", { axis: "z", poly, holes: own.map((c) => ({ c, r: 3.3 })), w0: z, len: tp },
      { cut: { id: notched ? "plateNotched" : "plate", a: L + 2 * tx, b: B + ov + tx, t: tp, dxf: true }, plate: id, level: env.levels.findIndex((l) => Math.abs(l.z + p - z) < 1e-6) });
  };
  if (env.top_plate) plate("top", H - tp, env.top, env.ov, env.tx);
  if (env.bottom_plate) plate("bottom", env.zU + p, true);
  env.mids.forEach((h) => plate(env.shelf ? "shelf" : "mid", h - tp, true));
  // plate brackets under each bolt of the plates screwed from below: bolts alternate between a beam along x and one along y
  if (env.below) for (const pl of parts.filter((q) => q.kind === "plate" && q.plate !== "bottom")) {
    const zt = pl.prisms[0].w0, w = S.pbracket.w, prof = plateBracketProfile(S);
    bolts.forEach(([x, y], k) => {
      if (k % 2 === 0) { const s = Math.sign(y); add("pbracket", "print", yz(prof.map(([u, d]) => [s * (B / 2 - p - u), zt - d]), x - w / 2, w), { level: pl.level, under: pl.plate }); }
      else { const s = Math.sign(x); add("pbracket", "print", { axis: "y", poly: prof.map(([u, d]) => [zt - d, s * (L / 2 - p - u)]), w0: y - w / 2, len: w }, { level: pl.level, under: pl.plate }); }
    });
  }

  // castors or feet
  for (const sx of PM) for (const sy of PM) {
    const x = sx * PX, y = sy * PY;
    if (env.base === "castors") {
      const d = hb - 25, t = hb - 21; // wheel diameter, the fork's upper plate
      add("castor", "rubber", cyl("x", y + 30, d / 2, d, x - 14, 28), { wheel: true });
      add("castor", "steel", [cyl("z", x, y, 50, t + 5, hb - t - 5), box(x - 20, y - 22, t, 40, 66, 5),
        box(x - 20, y + 10, d / 2 - 9.5, 4, 34, t - d / 2 + 9.5), box(x + 16, y + 10, d / 2 - 9.5, 4, 34, t - d / 2 + 9.5)]);
    } else add("foot", "rubber", [cyl("z", x, y, 40, 0, 10), cyl("z", x, y, 8, 10, hb - 10)]);
  }

  // drawers; h: their zone, bottom: the box bottom's thickness, bh: the box walls' height, zh: the handle's middle above the zone's bottom
  // (null: in the middle of the front, within the box's wall). The top front reaches up to 3 mm below the table top, over the frame; when the
  // drawers fill the base, the lowest one reaches down over the bottom frame and plate.
  const pulls = [...env.drawerZ.map((zb, k) => ["drawer", k, zb]), ...env.dryZ.map((zb, k) => ["dry", k, zb])];
  // below a printer shelf the top front reaches up to 3 mm below the shelf's top, and a drawer on the floor down over the bottom frame
  const fTop = (zb, h) => (zb === pulls[0][2] ? (env.shelf ? env.hS : H - env.tTop) - 3 : zb + h);
  const fBottom = (zb) => ((env.fill && zb === pulls.at(-1)[2]) || (env.shelf && Math.abs(zb - env.floorTop) < 1e-6) ? env.zU : zb + 3);
  // hp: the slide's middle above zb. The fronts span the whole table's width less fs at each side, over the enclosure's edges
  const drawer = (id, zb, h, bottom, bh, zh, hp = 65) => {
    const pull = { id, travel: SL }, y0 = -B / 2 - 1, z0 = zb + 9 + bottom, y = y0 - S.tf, f0 = fBottom(zb), f1 = fTop(zb, h), fw = env.LA - 2 * env.fs;
    for (const x of [-X1, wb / 2]) add("slide", "steel", box(x, -B / 2 + 2, zb + hp - 22.5, S.sp, SL, 45), { len: SL, of: id.startsWith("dry") ? "dry" : "drawers" });
    add("wood", "front", box(-fw / 2, y, f0, fw, S.tf, f1 - f0), { pull, cut: { id: "drawerFront", a: fw, b: f1 - f0, t: S.tf } });
    add("wood", "wood", box(-wb / 2, y0, zb + 9, wb, SL, bottom), { pull, cut: { id: "drawerBottom", a: wb, b: SL, t: bottom } });
    for (const x of [-wb / 2, wb / 2 - S.tb]) add("wood", "wood", box(x, y0, z0, S.tb, SL, bh), { pull, cut: { id: "drawerSide", a: SL, b: bh, t: S.tb } });
    for (const w of [y0, y0 + SL - S.tb])
      add("wood", "wood", box(-wb / 2 + S.tb, w, z0, wb - 2 * S.tb, S.tb, bh), { pull, cut: { id: "drawerEnd", a: wb - 2 * S.tb, b: bh, t: S.tb } });
    // in the middle of the front, but its screws at least 12 mm inside the box's front wall
    const zm = zh === null ? Math.min(Math.max((f0 + f1) / 2, z0 + 12), z0 + bh - 12) : zb + zh;
    add("handle", "print", { axis: "z", poly: BOW.map(([x, d]) => [x, y - d]), w0: zm - HANDLE.w / 2, len: HANDLE.w }, { pull, grip: zm - f0 });
    return { pull, y0, z0 };
  };
  env.drawerZ.forEach((zb, k) => {
    const { pull, y0, z0 } = drawer(`drawer${k + 1}`, zb, env.drawerH[k], env.drawerBottom[k], env.drawerBh[k], null, env.drawerHp[k]);
    if (!env.fil) return;
    const { per, rows } = env.fil, [px, py] = S.fil.pitch, zc = z0 + S.fil.d / 2; // spools upright on the bottom, their axes along the width
    for (let r = 0; r < rows; r++) for (let c = 0; c < per; c++) {
      const x = (c - (per - 1) / 2) * px, y = y0 + SL / 2 + (r - (rows - 1) / 2) * py;
      add("spool", "spool1", [cyl("x", y, zc, 180, x - 28, 56), cyl("x", y, zc, 200, x - 33, 5), cyl("x", y, zc, 200, x + 28, 5)], { pull });
    }
  });
  env.dryZ.forEach((zb, k) => {
    const { zone, bottom, wall, box: [w, d, h], pitch } = S.dry, { pull, y0, z0 } = drawer(`dry${k + 1}`, zb, zone, bottom, wall, 65), { per, rows } = env.dryFit;
    for (let r = 0; r < rows; r++) for (let c = 0; c < per; c++) {
      const y = y0 + SL / 2 + (r - (rows - 1) / 2) * pitch[1];
      add("drybox", "drybox", { ...yz([[-d / 2, z0], [d / 2, z0], ...arc(0, z0 + h - d / 2, d / 2, 0, 180, 24)].map(([v, q]) => [y + v, q]), (c - (per - 1) / 2) * pitch[0] - w / 2, w),
        holes: [{ c: [y, z0 + h - d / 2], r: 23.5 }] }, { pull });
    }
  });

  // spool pull-out: rows 175 mm apart, 110 mm higher each, on round bars
  if (env.spools) {
    const { n, D, back, slide, zS, per } = env.spools, y0 = -B / 2 + 5, pull = { id: "spools", travel: slide }, wi = wb - 2 * S.tb;
    const rods = Array.from({ length: n }, (_, r) => [-62, 62].map((d) => [115 + 175 * r + d, 22.5 + 110 * r])).flat(); // their middles on the cheek
    for (const x of [-X1, wb / 2]) add("slide", "steel", box(x, -B / 2 + 2, zS + 17.5, S.sp, slide, 45), { len: slide, of: "spools" });
    for (const x of [-wb / 2, wb / 2 - S.tb])
      add("wood", "wood", yz([[0, 0], [D, 0], [D, back], [D - 230, back], [0, 62]].map(([y, z]) => [y0 + y, zS + z]), x, S.tb),
        { pull, cut: { id: "cheek", a: D, b: back, t: S.tb, dxf: true, drill: rods.map(([y, z]) => ({ c: [y0 + y, zS + z], r: 3.3 })) } });
    for (const [y, h] of [[0, 60], [D - 12, Math.min(120, back)]])
      add("wood", "wood", box(-wi / 2, y0 + y, zS, wi, S.tb, h), { pull, cut: { id: "strip", a: wi, b: h, t: S.tb } });
    for (let r = 0; r < n; r++) {
      const y = y0 + 115 + 175 * r;
      for (const [ry, rz] of rods.slice(2 * r, 2 * r + 2)) add("rod", "alu", cyl("x", y0 + ry, zS + rz, 16, -wi / 2, wi), { pull, len: wi });
      for (let k = 0; k < per; k++) {
        const x = (k - (per - 1) / 2) * S.spool_pitch, z = zS + 111 + 110 * r;
        add("spool", `spool${r + 1}`, [cyl("x", y, z, 180, x - 28, 56), cyl("x", y, z, 200, x - 33, 5), cyl("x", y, z, 200, x + 28, 5)], { pull });
      }
    }
  }

  // panes, or wooden walls below, outside the frame; doors in front of it
  const pane = (id, prism, a, b, more = {}) => add("pane", "acrylic", prism, { cut: { id, a, b, t: ta, dxf: true, ...more } });
  const wall = (id, prism, a, b, more = {}) => add("wall", env.tw === 3 ? "mdf" : "ply", prism, { cut: { id, a, b, t: env.tw, dxf: true, ...more } });
  const yDoor = -B / 2 - S.gd - ta;
  // cable: the back's hole for the lower printer's cables (drilled, not drawn), [z, x]
  const panes = (z0, z1, posts, beams, wood = false, cable = null) => {
    const [side, back, th] = wood ? [wall.bind(null, "wallSide"), wall.bind(null, "wallBack"), env.tw] : [pane.bind(null, "paneSide"), pane.bind(null, "paneBack"), ta];
    const at = (c, w) => [...PM.flatMap((s) => posts.map((z) => [s * w, z])), ...beams.map((z) => [0, z])].map(([w_, z]) => c(w_, z));
    const hole = (q) => ({ c: q, r: 3.5 }), h = z1 - z0;
    for (const x of [-L / 2 - th, L / 2])
      side({ axis: "x", poly: rect(-B / 2, z0, B, h), holes: at((y, z) => [y, z], PY).map(hole), w0: x, len: th }, B, h);
    back({ axis: "y", poly: rect(z0, -L / 2 - th, h, L + 2 * th), holes: at((x, z) => [z, x], PX).map(hole), w0: B / 2, len: th }, L + 2 * th, h, cable ? { drill: [{ c: cable, r: S.cable / 2 }] } : {});
  };
  // below, above: where the magnet holders stand and hang; plate: the lower ones stand on a plate
  const door = (which, mode, z0, z1, hinges, { below, above, plate }) => {
    const leaves = mode === "double" ? [[-L / 2 + 31, -1.5, "left"], [1.5, L / 2 - 31, "right"]]
      : mode === "left" ? [[-L / 2 + 31, L / 2 - 10, "left"]] : [[-L / 2 + 10, L / 2 - 31, "right"]];
    const e = S.gd + ta, xy = (s) => ([x, d]) => [s * (L / 2 - x), -B / 2 - d];
    for (const [x0, x1, hinge] of leaves) {
      const s = hinge === "left" ? -1 : 1, d = { id: which, x: s * (L / 2 - HINGE.axis), y: -B / 2 - e - HINGE.out, dir: s };
      const xh = mode === "double" ? s * 36 : s * (56 - L / 2), zh = which === "top" ? H + env.hu / 2 : (z0 + z1) / 2; // the handle's middle
      const holes = [...hinges.flatMap((z) => HINGE.holes.map((x) => [z + HINGE_H - HINGE.door / 2, s * (L / 2 - x)])), ...PM.map((k) => [zh + k * HANDLE.screws, xh])];
      add("door", "acrylic", { axis: "y", poly: rect(z0, x0, z1 - z0, x1 - x0), w0: yDoor, len: ta },
        { door: d, cut: { id: "door", a: x1 - x0, b: z1 - z0, t: ta, dxf: true, drill: holes.map((c) => ({ c, r: 3 })) } });
      for (const z of hinges) {
        add("hinge", "print", { axis: "z", w0: z, len: HINGE.post, poly: hingePost(e).map(xy(s)) });
        add("hinge", "print", { axis: "z", w0: z + HINGE.post + HINGE.washer, len: HINGE.door, poly: hingeDoor(e).map(xy(s)) }, { door: d });
      }
      add("handle", "print", yz(BOW.map(([z, out]) => [yDoor - out, zh + z]), xh - HANDLE.w / 2, HANDLE.w), { door: d });
      const xm = mode === "double" ? s * 17 : s * (95 - L / 2); // at the side that opens, clear of the brackets
      for (const z of [below, above - MAGNET.h])
        add("magnet", "print", box(xm - MAGNET.w / 2, -B / 2 - MAGNET.front, z, MAGNET.w, MAGNET.d, MAGNET.h), { door_of: which, through: plate && z === below });
    }
  };
  if (env.top) {
    const hu = env.hu;
    panes(H - tp, H + hu + p, [H + 50, H + hu / 2, H + hu - 60], [H + hu + p / 2]);
    const holes = plateBolts(env).map((c) => ({ c, r: 3.5 }));
    pane("paneRoof", { axis: "z", poly: rect(-L / 2 - ta, -B / 2, L + 2 * ta, B + ta), holes, w0: H + hu + p, len: ta }, L + 2 * ta, B + ta);
    door("top", env.top_door, env.ov > S.gd ? H + 2 : H - 10, H + hu + 15, [H + 60, H + hu / 2 - 30, H + hu - 60 - HINGE_H], { below: H, above: H + hu, plate: true });
  }
  if (env.low) {
    const m = [env.zU + p / 2, env.zO + p / 2], [z0, z1] = env.doorZ;
    panes(env.zU, H - env.tTop, [m[0], (env.zU + env.zO) / 2, m[1]], m, env.wall === "wood", env.shelf ? [env.hS + 20 + S.cable / 2, 0] : null);
    if (env.lowDoors) door("low", env.low_door, z0, z1, [z0 + 30, z1 - 30 - HINGE_H],
      env.shelf ? { below: env.hS, above: env.zO, plate: true } : { below: env.floorTop, above: z1 - 15, plate: env.bottom_plate });
  }

  // wall brackets on the top surface's two back screws, reaching to the wall
  if (env.anchor) {
    const { surf, xs } = anchorPlace(env), w = S.anchor.w, poly = anchorProfile(env).map(([a, b]) => [env.PY + a, surf + b]);
    for (const x of xs) add("anchor", "print", yz(poly, x - w / 2, w));
  }
  return parts;
}

// ---------- weight and tipping (estimates, see "estimate" in the spec) ----------
// Tipping: one pull-out fully out, the others in, about the front castors (which may point backwards) or feet. The
// factor is what holds the table down over what pulls it over.
function partMass(part, E) {
  const m3 = partVolume(part) / 1e9;
  switch (part.kind) {
    case "post": case "beamX": case "beamY": return (part.len / 1000) * E.profile;
    case "bracket": return E.bracket;
    case "castor": return part.wheel ? 0 : E.castor;
    case "foot": return 0.15;
    case "slide": return (part.len / 1000) * E.slide;
    case "spool": return E.spool;
    case "drybox": return E.drybox;
    case "rod": return m3 * E.alu;
    case "pane": case "door": return m3 * E.acrylic;
    case "wall": return m3 * E.wall;
    case "hinge": case "handle": case "magnet": case "anchor": case "pbracket": return m3 * E.print;
    default: return m3 * E.wood;
  }
}
function weigh(env) {
  const { B, E } = env, yf = -B / 2 + 20 + (env.base === "castors" ? E.castor_trail : 0), pulls = new Map();
  let mass = 0, hold = (env.load + (env.shelf ? env.load2 : 0)) * (0 - yf); // the printers, in the middle
  for (const part of tableParts(env)) {
    const m = partMass(part, E), [lo, hi] = partBox(part), y = (lo[1] + hi[1]) / 2;
    mass += part.kind === "spool" || part.kind === "drybox" ? 0 : m;
    hold += m * (y - yf);
    if (part.pull) {
      const q = pulls.get(part.pull.id) ?? { m: 0, my: 0, travel: part.pull.travel };
      q.m += m; q.my += m * y;
      pulls.set(part.pull.id, q);
    }
  }
  for (const [id, q] of pulls) if (id.startsWith("drawer") && !env.fil) { // what lies in a drawer (the filament drawer's spools are parts)
    const y = -B / 2 - 1 + env.SL / 2;
    q.m += E.drawer_load; q.my += E.drawer_load * y;
    hold += E.drawer_load * (y - yf);
  }
  env.mass = mass; // the empty table
  env.spoolMass = pulls.get("spools")?.m ?? 0;
  env.dryMass = pulls.get("dry1")?.m ?? 0;
  env.filMass = env.fil ? pulls.get("drawer1").m : 0;
  for (const q of pulls.values()) {
    const pullOver = q.m * (yf + q.travel) - q.my; // its moment about the front, when out
    if (pullOver <= 0) continue;
    const rest = hold - (q.my - q.m * yf), f = rest / pullOver;
    env.tip = env.tip === null ? f : Math.min(env.tip, f);
  }
}
