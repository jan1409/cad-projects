// Parametric printer table made of slot-8 40 x 40 profiles: every part with its place and size, from the inputs alone.
// The 3-D view, the shopping list, the cut lists, the DXFs and the STEP file all read the same list (tableParts), so
// they cannot drift apart. Same numbers as the SolidCraft master (../../spec/table_spec.md; node/table_check.mjs).
//
// Axes: origin on the floor in the middle, X to the right, Y to the back (front = -Y), Z up, mm.
// A part is {kind, mat, prisms, cut?, len?, pull?, door?, level?, of?}; level: its frame in env.levels. A prism is a plane outline pushed along a world axis: its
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

// ---------- numbers ----------
// which inputs are shown: the others have no effect
export function visible(key, i) {
  const free = Math.max(0, i.mid - (i.drawers > 0 ? 1 : 0));
  switch (key) {
    case "hc": return i.base === "castors";
    case "hf": return i.base === "feet";
    case "mid_auto": return free > 0;
    case "hm1": case "hm2": case "hm3": return !i.mid_auto && free >= Number(key[2]);
    case "sd": return i.drawers > 0;
    case "hu": case "top_door": return i.top;
    case "low_door": return i.low;
    case "ta": return i.top || i.low;
    default: return true;
  }
}

export function tableEnv(spec, inputs) {
  const S = spec.shape, E = spec.estimate, i = { ...inputs }, p = S.p, problems = [], warnings = [], forced = [];
  if (i.top && !i.top_plate) { i.top_plate = true; forced.push("top_plate"); }
  if (i.low && i.drawers > 0 && i.mid < 1) { i.mid = 1; forced.push("mid"); }
  const { L, B, H, tp, ta, sd } = i, hb = i.base === "castors" ? i.hc : i.hf, tTop = i.top_plate ? tp : 0;
  const bracket = i.joint === "bracket", gw = S.gw[i.joint];
  const zU = hb + gw, zO = H - tTop - p, zT = i.top ? H + i.hu + p : H - tTop;
  const floorTop = zU + p + (i.bottom_plate ? tp : 0);
  const X1 = L / 2 - p, Y1 = B / 2 - p, PX = L / 2 - p / 2, PY = B / 2 - p / 2, wb = L - 2 * p - 2 * S.sp;
  const SL = Math.max(Math.min(Math.floor((B - 50) / 50) * 50, 700), 250);

  // from the table top down: drawers, the plate right below them, the spool pull-out, the other plates
  let z = zO, need = 0; // need: mm missing in height
  const drawers = Array.from({ length: i.drawers }, (_, k) => zO - (k + 1) * sd); // their zones' bottoms
  z -= i.drawers * sd;
  const mids = []; // upper faces of the middle plates
  const under = i.drawers > 0 && i.mid > 0;
  if (under) { mids.push(z); z -= tp + p; }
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
  else need = Math.max(need, (under ? p + 5 : 0) - room);
  const doorZ = [zU + p - 15, (under ? mids[0] - tp - p : zO) + 15]; // the lower doors
  if (i.low) need = Math.max(need, 200 - (doorZ[1] - doorZ[0]));
  if (need > 0) problems.push({ code: "height", vars: { n: Math.ceil((H + need) / 10) * 10 } });

  const env = { ...i, p, S, E, hb, gw, bracket, tTop, zU, zO, zT, floorTop, X1, Y1, PX, PY, wb, SL, drawerZ: drawers, mids, under, spools, doorZ, problems, warnings, forced,
    ok: problems.length === 0, post: zT - hb, levels: [] };
  // the frames: z is the beams' underside; x, y: along the width / depth, in pairs
  env.levels.push({ id: "bottom", z: zU, x: true, y: true }, { id: "top", z: zO, x: true, y: true });
  mids.forEach((h, k) => env.levels.push({ id: "mid", n: k + 1, z: h - tp - p, x: true, y: true }));
  drawers.forEach((zb, k) => env.levels.push({ id: "drawer", n: k + 1, z: zb + 45, y: true }));
  if (spools) env.levels.push({ id: "spools", z: spools.zS + 20, y: true });
  if (i.top) env.levels.push({ id: "hood", z: H + i.hu, x: true, y: true });
  env.levels.sort((a, b) => a.z - b.z);
  env.tip = null;
  if (env.ok) {
    weigh(env);
    if (env.tip !== null && env.tip < E.tip_min) warnings.push({ code: "tip", vars: { f: env.tip } });
    if (env.spoolMass > E.slide_max) warnings.push({ code: "slide", vars: { m: env.spoolMass, max: E.slide_max } });
    if (Math.max(L - 80, B - 80, env.post) > i.bar) warnings.push({ code: "bar", vars: { n: Math.max(L - 80, B - 80, env.post) } });
    if (L > 1000 && ((i.top && i.top_door !== "double") || (i.low && i.low_door !== "double"))) warnings.push({ code: "door", vars: {} });
  }
  return env;
}

// ---------- parts ----------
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
  const bolts = [...PM.flatMap((a) => PM.map((b) => [a * L / 4, b * PY])), ...PM.flatMap((a) => PM.map((b) => [a * PX, b * B / 4]))];
  const plate = (id, z, notched) => {
    const a = L / 2, b = B / 2, n = p + 1;
    const poly = notched ? [[-a + n, -b], [a - n, -b], [a - n, -b + n], [a, -b + n], [a, b - n], [a - n, b - n], [a - n, b], [-a + n, b],
      [-a + n, b - n], [-a, b - n], [-a, -b + n], [-a + n, -b + n]] : rect(-a, -b, L, B);
    add("plate", "plate", { axis: "z", poly, holes: bolts.map((c) => ({ c, r: 3.3 })), w0: z, len: tp },
      { cut: { id: notched ? "plateNotched" : "plate", a: L, b: B, t: tp, dxf: true }, plate: id, level: env.levels.findIndex((l) => Math.abs(l.z + p - z) < 1e-6) });
  };
  if (env.top_plate) plate("top", H - tp, env.top);
  if (env.bottom_plate) plate("bottom", env.zU + p, true);
  env.mids.forEach((h) => plate("mid", h - tp, true));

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

  // drawers
  env.drawerZ.forEach((zb, k) => {
    const pull = { id: `drawer${k + 1}`, travel: SL }, y0 = -B / 2 - 1, bh = env.sd - 65;
    for (const x of [-X1, wb / 2]) add("slide", "steel", box(x, -B / 2 + 2, zb + 42.5, S.sp, SL, 45), { len: SL, of: "drawers" });
    add("wood", "front", box(-L / 2 + 1, y0 - S.tf, zb + 3, L - 2, S.tf, env.sd - 3), { pull, cut: { id: "drawerFront", a: L - 2, b: env.sd - 3, t: S.tf } });
    add("wood", "wood", box(-wb / 2, y0, zb + 9, wb, SL, S.tbb), { pull, cut: { id: "drawerBottom", a: wb, b: SL, t: S.tbb } });
    for (const x of [-wb / 2, wb / 2 - S.tb]) add("wood", "wood", box(x, y0, zb + 15, S.tb, SL, bh), { pull, cut: { id: "drawerSide", a: SL, b: bh, t: S.tb } });
    for (const y of [y0, y0 + SL - S.tb])
      add("wood", "wood", box(-wb / 2 + S.tb, y, zb + 15, wb - 2 * S.tb, S.tb, bh), { pull, cut: { id: "drawerEnd", a: wb - 2 * S.tb, b: bh, t: S.tb } });
    const y = y0 - S.tf;
    add("handle", "print", { axis: "z", poly: [[-64, 0], [-64, 30], [64, 30], [64, 0], [52, 0], [52, 20], [-52, 20], [-52, 0]].map(([x, d]) => [x, y - d]),
      w0: zb + env.sd / 2 - 5, len: 14 }, { pull });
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

  // acrylic: panes outside the frame, doors in front of it
  const pane = (id, prism, a, b) => add("pane", "acrylic", prism, { cut: { id, a, b, t: ta, dxf: true } });
  const yDoor = -B / 2 - S.gd - ta;
  const panes = (z0, z1, posts, beams) => {
    const at = (c, w) => [...PM.flatMap((s) => posts.map((z) => [s * w, z])), ...beams.map((z) => [0, z])].map(([w_, z]) => c(w_, z));
    const hole = (q) => ({ c: q, r: 3.5 }), h = z1 - z0;
    for (const x of [-L / 2 - ta, L / 2])
      pane("paneSide", { axis: "x", poly: rect(-B / 2, z0, B, h), holes: at((y, z) => [y, z], PY).map(hole), w0: x, len: ta }, B, h);
    pane("paneBack", { axis: "y", poly: rect(z0, -L / 2 - ta, h, L + 2 * ta), holes: at((x, z) => [z, x], PX).map(hole), w0: B / 2, len: ta }, L + 2 * ta, h);
  };
  const door = (which, mode, z0, z1, hinges) => {
    const leaves = mode === "double" ? [[-L / 2 + 31, -1.5, "left"], [1.5, L / 2 - 31, "right"]]
      : mode === "left" ? [[-L / 2 + 31, L / 2 - 10, "left"]] : [[-L / 2 + 10, L / 2 - 31, "right"]];
    for (const [x0, x1, hinge] of leaves) {
      const s = hinge === "left" ? -1 : 1, d = { id: which, x: s * (L / 2 - 30), y: -B / 2 - S.gd, dir: s };
      add("door", "acrylic", { axis: "y", poly: rect(z0, x0, z1 - z0, x1 - x0), w0: yDoor, len: ta },
        { door: d, cut: { id: "door", a: x1 - x0, b: z1 - z0, t: ta, dxf: true } });
      for (const z of hinges) add("hinge", "print", { axis: "z", w0: z, len: 50, poly: [[5, 0], [28, 0], [28, S.gd + ta], [72, S.gd + ta], [72, S.gd + ta + 6], [5, S.gd + ta + 6]]
        .map(([x, e]) => [s * (L / 2 - x), -B / 2 - e]) });
      const xh = mode === "double" ? (hinge === "left" ? -44 : 30) : hinge === "left" ? L / 2 - 64 : -L / 2 + 50, zh = which === "top" ? H + env.hu / 2 : (z0 + z1) / 2;
      add("handle", "print", yz([[0, -60], [30, -60], [30, 60], [0, 60], [0, 48], [20, 48], [20, -48], [0, -48]].map(([e, z]) => [yDoor - e, zh + z]), xh, 14), { door: d });
    }
  };
  if (env.top) {
    const hu = env.hu;
    panes(H - tp, H + hu + p, [H + 50, H + hu / 2, H + hu - 60], [H + hu + p / 2]);
    const holes = [...PM.flatMap((a) => PM.map((b) => [a * L / 4, b * PY])), ...PM.flatMap((a) => PM.map((b) => [a * PX, b * B / 4]))].map((c) => ({ c, r: 3.5 }));
    pane("paneRoof", { axis: "z", poly: rect(-L / 2 - ta, -B / 2, L + 2 * ta, B + ta), holes, w0: H + hu + p, len: ta }, L + 2 * ta, B + ta);
    door("top", env.top_door, H - 10, H + hu + 15, [H + 60, H + hu / 2 - 25, H + hu - 110]);
  }
  if (env.low) {
    const m = [env.zU + p / 2, env.zO + p / 2], [z0, z1] = env.doorZ;
    panes(env.zU, H - env.tTop, [m[0], (env.zU + env.zO) / 2, m[1]], m);
    door("low", env.low_door, z0, z1, [z0 + 30, z1 - 80]);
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
    case "rod": return m3 * E.alu;
    case "pane": case "door": return m3 * E.acrylic;
    case "hinge": case "handle": return m3 * E.print;
    default: return m3 * E.wood;
  }
}
function weigh(env) {
  const { B, E } = env, yf = -B / 2 + 20 + (env.base === "castors" ? E.castor_trail : 0), pulls = new Map();
  let mass = 0, hold = env.load * (0 - yf);
  for (const part of tableParts(env)) {
    const m = partMass(part, E), [lo, hi] = partBox(part), y = (lo[1] + hi[1]) / 2;
    mass += part.kind === "spool" ? 0 : m;
    hold += m * (y - yf);
    if (part.pull) {
      const q = pulls.get(part.pull.id) ?? { m: 0, my: 0, travel: part.pull.travel };
      q.m += m; q.my += m * y;
      pulls.set(part.pull.id, q);
    }
  }
  for (const [id, q] of pulls) if (id !== "spools") { // what lies in a drawer
    const y = -B / 2 - 1 + env.SL / 2;
    q.m += E.drawer_load; q.my += E.drawer_load * y;
    hold += E.drawer_load * (y - yf);
  }
  env.mass = mass; // the empty table
  env.spoolMass = pulls.get("spools")?.m ?? 0;
  for (const q of pulls.values()) {
    const pullOver = q.m * (yf + q.travel) - q.my; // its moment about the front, when out
    if (pullOver <= 0) continue;
    const rest = hold - (q.my - q.m * yf), f = rest / pullOver;
    env.tip = env.tip === null ? f : Math.min(env.tip, f);
  }
}
