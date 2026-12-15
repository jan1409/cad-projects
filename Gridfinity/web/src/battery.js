// Gridfinity battery boxes: standard boxes (src/bin.js) whose floor slab is raised to the fill top F (like the tool
// insert), with
//   - standing cells (AAA, AA round, 9V rectangular) in an n x n block per cell, pocket floors sunk into the feet;
//     cells that end above the lid frame of the Rugged Case stand under one window opening of the lid
//     (standEnv / makeStandBox), or
//   - lying cells (AA) in troughs along Y with a seesaw pit under one end and a finger dish over it: press that end
//     down and the other end rises out of the trough (lieEnv / makeLieTray). Trays stack (two in a 6-unit case).
// Spec: Gridfinity/spec/battery_params.json, rules in Gridfinity/spec/battery_spec.md. Frame as src/bin.js: centred in
// X/Y, z = 0 under the feet. Problems are {code, text, vars, case?}: text for the node scripts, code + vars for the page
// (battery/app.js), case = only a matter of the Rugged Case height.
import { binEnv, makeBin } from "./bin.js";
import { occHelpers } from "./occ.js";
import { polygonDrawing, rrectPrims, primsToDrawing } from "./geom2d.js";

// half size of a foot (from its cell centre) at height z: the official sections, vertical from 4.75 up to the bridge
export function footHalf(binSpec, z) {
  const s = binSpec.official.foot.sections, half = binSpec.official.pitch / 2;
  if (z <= s[0][0]) return half - s[0][1];
  for (let i = 1; i < s.length; i++)
    if (z <= s[i][0]) {
      const [z0, o0] = s[i - 1], [z1, o1] = s[i];
      return half - (o0 + ((o1 - o0) * (z - z0)) / (z1 - z0));
    }
  return half - s.at(-1)[1];
}

// fill top and stacking numbers of a box h units high (same rule as the tool insert, src/insert.js)
function fillTop(binSpec, env) {
  const o = binSpec.official, d = binSpec.design, I = binSpec.insert;
  const seat = env.T + o.lip.height - o.foot.height; // a box stacked on top stands here (T - 0.35)
  let F = seat - I.stack_gap;
  for (const z of [env.T - d.lip_support, env.supportLow]) if (Math.abs(F - z) < 0.1) F = z - 0.1; // no sliver faces
  return { seat, F };
}

const cellCentres = (n) => Array.from({ length: n }, (_, i) => 42 * (i - (n - 1) / 2));
const problem = (code, text, vars = {}, isCase = false) => ({ code, text, vars, case: isCase });

// ---------- standing cells ----------
// footprint of a cell type: round {d} or rectangular {w, t, r} (9V: w along X, t along Y, r the smallest corner radius
// of the cell); half sizes and corner radius, grown by clearance c
export const cellFoot = (cell, c = 0) => (cell.d
  ? { hx: cell.d / 2 + c, hy: cell.d / 2 + c, r: cell.d / 2 + c }
  : { hx: cell.w / 2 + c, hy: cell.t / 2 + c, r: cell.r + c });

// dense layouts: pockets of half size hx x hy (corner r) with `web` between them, centres within |x| <= ax - hx,
// |y| <= ay - hy. Candidates: a grid; for round cells rows staggered by half a pitch (along X or Y); for rectangular cells
// the grid turned and strips of both orientations (k rows / columns of one, the rest of the other). The fullest wins
// (first on a tie); the result is centred.
function denseLayout(f, web, ax, ay, round) {
  const turned = { hx: f.hy, hy: f.hx, r: f.r, turned: true };
  const grid = (o, X0, X1, Y0, Y1) => { // grid of o centred in [X0, X1] x [Y0, Y1] (pocket edges)
    if (X1 - X0 < 2 * o.hx - 1e-9 || Y1 - Y0 < 2 * o.hy - 1e-9) return [];
    const px = 2 * o.hx + web, py = 2 * o.hy + web;
    const nx = Math.floor((X1 - X0 - 2 * o.hx) / px + 1e-9) + 1, ny = Math.floor((Y1 - Y0 - 2 * o.hy) / py + 1e-9) + 1;
    const out = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++)
      out.push({ ...o, x: (X0 + X1) / 2 + px * (i - (nx - 1) / 2), y: (Y0 + Y1) / 2 + py * (j - (ny - 1) / 2) });
    return out;
  };
  const stagger = (hx, ax_, ay_) => { // rows along X, every other row shifted half a pitch; left-aligned, centred later
    const p = 2 * hx + web, s = (p * Math.sqrt(3)) / 2, out = [];
    if (2 * ax_ < 2 * hx || 2 * ay_ < 2 * hx) return out;
    const rows = Math.floor((2 * ay_ - 2 * hx) / s + 1e-9) + 1;
    for (let j = 0; j < rows; j++) {
      const x0 = -ax_ + hx + (j % 2) * (p / 2);
      for (let x = x0; x <= ax_ - hx + 1e-9; x += p) out.push({ x, y: -ay_ + hx + j * s });
    }
    return out;
  };
  const cands = [grid(f, -ax, ax, -ay, ay)];
  if (round) {
    cands.push(stagger(f.hx, ax, ay).map((q) => ({ ...f, ...q })));
    cands.push(stagger(f.hx, ay, ax).map((q) => ({ ...f, x: q.y, y: q.x })));
  } else {
    cands.push(grid(turned, -ax, ax, -ay, ay));
    for (const [a, b] of [[f, turned], [turned, f]]) {
      for (let k = 1; ; k++) { // k rows of a along -Y, then b
        const h = k * 2 * a.hy + (k - 1) * web;
        if (h > 2 * ay + 1e-9) break;
        cands.push([...grid(a, -ax, ax, -ay, -ay + h), ...grid(b, -ax, ax, -ay + h + web, ay)]);
      }
      for (let k = 1; ; k++) { // k columns of a along -X, then b
        const w = k * 2 * a.hx + (k - 1) * web;
        if (w > 2 * ax + 1e-9) break;
        cands.push([...grid(a, -ax, -ax + w, -ay, ay), ...grid(b, -ax + w + web, ax, -ay, ay)]);
      }
    }
  }
  const best = cands.reduce((m, c) => (c.length > m.length ? c : m), []);
  if (!best.length) return best;
  const cx = (Math.min(...best.map((q) => q.x - q.hx)) + Math.max(...best.map((q) => q.x + q.hx))) / 2;
  const cy = (Math.min(...best.map((q) => q.y - q.hy)) + Math.max(...best.map((q) => q.y + q.hy))) / 2;
  return best.map((q) => ({ ...q, x: q.x - cx, y: q.y - cy }));
}

// lowest pocket floor under a pocket (half size hx x hy at x, y): inside one cell it may sink into that cell's foot as far
// as the foot (minus foot_wall) is wide at that height, from floor_z; across a cell border it stands on the bridge
function pocketFloor(spec, binSpec, env, q) {
  const S = spec.stand, half = binSpec.official.pitch / 2;
  const near = (v, n) => 42 * Math.min(n - 1, Math.max(0, Math.round(v / 42 + (n - 1) / 2))) - 42 * ((n - 1) / 2);
  const dx = Math.abs(q.x - near(q.x, env.x_count)), dy = Math.abs(q.y - near(q.y, env.y_count));
  const bridge = binSpec.design.bridge_z + S.bridge_floor;
  if (dx + q.hx > half + 1e-9 || dy + q.hy > half + 1e-9) return { z: bridge, r: Infinity };
  const r = Math.max(dx + q.hx, dy + q.hy);
  const room = (z) => (z <= S.floor_z ? Math.min(footHalf(binSpec, z), footHalf(binSpec, 0) + S.foot_wall) : footHalf(binSpec, z)) - S.foot_wall;
  if (room(S.floor_z) >= r - 1e-9) return { z: S.floor_z, r };
  const top = binSpec.official.foot.sections.at(-1)[0];
  if (room(top) < r - 1e-9) return { z: bridge, r };
  let lo = S.floor_z, hi = top; // footHalf rises with z: bisect for the lowest z with room
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (room(m) >= r - 1e-9) hi = m; else lo = m; }
  return { z: Math.ceil(hi * 100) / 100, r }; // to 0.01 mm, on the safe side
}

// inputs: x_count, y_count, z_count?, cell, clearance (number, or one per block row), web, per_cell, case_z,
// packing "cell" (n x n block per cell, floors sunk into the feet; default) or "dense" (over the whole box)
export function standEnv(spec, binSpec, inputs) {
  const S = spec.stand, cell = spec.cells[inputs.cell ?? S.cell], n = inputs.per_cell ?? S.per_cell;
  const packing = inputs.packing ?? "cell", web = inputs.web ?? S.web, floorZ = inputs.floor_z ?? S.floor_z;
  const env = binEnv(binSpec, { variant: "standard", x_count: inputs.x_count, y_count: inputs.y_count,
    z_count: inputs.z_count ?? S.z_count, magnets: false });
  const { seat, F } = fillTop(binSpec, env);
  const bare = cellFoot(cell);
  const nearest = (v, k) => 42 * Math.min(k - 1, Math.max(0, Math.round(v / 42 + (k - 1) / 2))) - 42 * ((k - 1) / 2);
  let clr, pockets, pocketReach = 0;
  const footLimit = Math.min(footHalf(binSpec, floorZ), footHalf(binSpec, 0) + S.foot_wall) - S.foot_wall;
  if (packing === "dense") {
    const c = Array.isArray(inputs.clearance) ? inputs.clearance[0] : inputs.clearance ?? S.clearance;
    clr = [c];
    const o = binSpec.official, ax = env.W / 2 - o.lip.depth - S.rim, ay = env.D / 2 - o.lip.depth - S.rim; // pocket edges
    pockets = denseLayout(cellFoot(cell, c), web, ax, ay, Boolean(cell.d)).map((q) => {
      const pf = pocketFloor(spec, binSpec, env, q);
      return { ...q, d: cell.d ? 2 * q.hx : undefined, floorZ: pf.z, bx: q.turned ? bare.hy : bare.hx, by: q.turned ? bare.hx : bare.hy };
    });
  } else {
    clr = Array.isArray(inputs.clearance) ? inputs.clearance : Array(n).fill(inputs.clearance ?? S.clearance);
    const foot = clr.map((c) => cellFoot(cell, c)); // pocket per block row
    // rows of the block (Y) with their own pocket size; columns spaced by that row's pocket + web
    const rowY = [0];
    for (let j = 1; j < n; j++) rowY.push(rowY[j - 1] + foot[j - 1].hy + foot[j].hy + web);
    const yMid = (rowY[0] + rowY[n - 1]) / 2;
    const block = []; // pockets relative to the cell centre
    for (let j = 0; j < n; j++) {
      const { hx, hy, r } = foot[j], p = 2 * hx + web;
      for (let i = 0; i < n; i++) block.push({ x: p * (i - (n - 1) / 2), y: rowY[j] - yMid, hx, hy, r, d: cell.d ? 2 * hx : undefined });
    }
    pockets = [];
    for (const cx of cellCentres(env.x_count)) for (const cy of cellCentres(env.y_count))
      for (const b of block) pockets.push({ ...b, x: cx + b.x, y: cy + b.y, floorZ, bx: bare.hx, by: bare.hy });
    pocketReach = Math.max(...block.map((b) => Math.max(Math.abs(b.x) + b.hx, Math.abs(b.y) + b.hy)));
  }

  // limits per pocket: in the case (case_z units high) a cell that ends above the lid frame stands inside one window
  // opening of the lid (its cell, the lid's openings are per cell) and below its window
  const lidLimit = S.lid_opening / 2 - S.lid_margin;
  const caseZ = inputs.case_z ?? spec.case.z_count, C = spec.case;
  const lidFrame = 7 * caseZ + 3.3, windowSeat = 7 * caseZ + 8.8 - 1.2 - C.window_t - C.window_gap;
  let cellTop = -Infinity, cellTopMin = Infinity, floorMax = -Infinity, floorMin = Infinity, cellReach = 0, intoLid = false;
  for (const q of pockets) {
    const top = q.floorZ + cell.l;
    cellTop = Math.max(cellTop, top); cellTopMin = Math.min(cellTopMin, top);
    floorMax = Math.max(floorMax, q.floorZ); floorMin = Math.min(floorMin, q.floorZ);
    if (top > lidFrame - S.lid_margin) { // within lid_margin of the frame: under an opening
      intoLid = true;
      const dx = Math.abs(q.x - nearest(q.x, env.x_count)), dy = Math.abs(q.y - nearest(q.y, env.y_count));
      cellReach = Math.max(cellReach, dx + q.bx, dy + q.by);
    }
  }
  if (!pockets.length) { cellTop = cellTopMin = floorZ + cell.l; floorMax = floorMin = floorZ; }
  const problems = [];
  if (!pockets.length) problems.push(problem("empty", "no pocket fits the box"));
  if (pocketReach > footLimit + 1e-9) problems.push(problem("foot",
    `pockets reach ${pocketReach.toFixed(2)} from the cell centre, the foot allows ${footLimit.toFixed(2)}`, { r: pocketReach, max: footLimit }));
  if (intoLid && cellReach > lidLimit + 1e-9) problems.push(problem("lidOpening",
    `cells reach ${cellReach.toFixed(2)} from the cell centre, the lid opening allows ${lidLimit.toFixed(2)}`, { r: cellReach, max: lidLimit }, true));
  if (cellTop > windowSeat - S.lid_margin + 1e-9) problems.push(problem("window",
    `cells end at ${cellTop.toFixed(2)}, the lid window of a ${caseZ}-unit case sits at ${windowSeat.toFixed(2)}`, { top: cellTop, z: caseZ, seat: windowSeat }, true));
  if (F <= floorMax + 5) problems.push(problem("low", "box too low"));
  else if (cellTopMin - F < S.grip_min - 1e-9) problems.push(problem("grip",
    `cells stand out ${(cellTopMin - F).toFixed(2)} above the box, at least ${S.grip_min} to grip them`, { out: cellTopMin - F, min: S.grip_min }));
  return {
    ...env, kind: "stand", packing, cell: inputs.cell ?? S.cell, cellSize: cell, per_cell: n, web, clearance: clr,
    floorZ: floorMin, floorMax, F, seat, pockets, count: pockets.length, cellTop, cellTopMin, protrude: cellTopMin - F,
    caseZ, lidFrame, windowSeat, intoLid, lidPlay: (intoLid ? windowSeat : lidFrame) - cellTop, pocketReach, cellReach,
    footLimit, lidLimit, minWeb: web, problems, ok: problems.length === 0,
  };
}

export function makeStandBox(R, spec, binSpec, env) {
  const { cut, step } = occHelpers(R);
  const bin = makeBin(R, binSpec, { variant: "standard", x_count: env.x_count, y_count: env.y_count, z_count: env.z_count,
    magnets: false, fill_top: env.F });
  function box() {
    let body = bin.box();
    const outline = (p) => (p.d ? R.drawCircle(p.d / 2).translate(p.x, p.y)
      : primsToDrawing(R.draw, rrectPrims(p.x, p.y, 2 * p.hx, 2 * p.hy, p.r)));
    const tools = env.pockets.map((p) => outline(p).sketchOnPlane("XY", [0, 0, p.floorZ]).extrude(env.F + 1 - p.floorZ));
    body = step("pockets", () => cut(body, R.makeCompound(tools)));
    return body;
  }
  return { env, box };
}

// ---------- lying cells ----------
// rows of troughs along Y: k rows, each with its pit at one end. The pit (trough shifted down by pit.depth) must lie
// inside one foot in Y; the end at the pit leans outward (relief) and needs that much free space before the next
// trough end or the edge of the allowed area. Searches the row positions with the largest smallest slack.
function placeRows(ctx) {
  const { Lt, ay, cys, footY, E, gmin, pitLen } = ctx;
  const pitSlack = (y0, end) => { // slack of the pit inside the best foot (negative: outside)
    const a = end === "lo" ? y0 : y0 + Lt - pitLen, b = a + pitLen;
    let best = -Infinity;
    for (const cy of cys) best = Math.max(best, Math.min(a - (cy - footY), cy + footY - b));
    return best;
  };
  const step = 0.1, kMax = Math.max(1, Math.floor((2 * ay + gmin) / (Lt + gmin)));
  for (let k = kMax; k >= 1; k--) {
    let best = null;
    for (let mask = 0; mask < 1 << k; mask++) {
      const ends = Array.from({ length: k }, (_, i) => ((mask >> i) & 1 ? "hi" : "lo"));
      const need = (i) => { // free space before row i (i = 0: from the -Y edge; i = k: to the +Y edge)
        const below = i > 0 && ends[i - 1] === "hi" ? E : 0, above = i < k && ends[i] === "lo" ? E : 0;
        return Math.max(i > 0 && i < k ? gmin : 0, below + above);
      };
      const walk = (i, yFree, ys, slack) => {
        for (let y0 = yFree + need(i); y0 + Lt <= ay - (i === k - 1 ? need(k) : 0) + 1e-9; y0 += step) {
          const s = pitSlack(y0, ends[i]);
          if (s < 0) continue;
          if (i === k - 1) {
            const sl = Math.min(slack, s), centre = (ys.length ? ys[0] : y0) / 2 + (y0 + Lt) / 2;
            const score = Math.min(sl, 3) - 0.01 * Math.abs(centre);
            if (!best || score > best.score) best = { k, ends, ys: [...ys, y0], slack: sl, score };
          } else {
            walk(i + 1, y0 + Lt, [...ys, y0], Math.min(slack, s));
            if (k > 2) return; // greedy beyond two rows
          }
        }
      };
      walk(0, -ay, [], Infinity);
    }
    if (best) return best;
  }
  return null;
}

// inputs: x_count, y_count, z_count?, clearance?, case_z?
export function lieEnv(spec, binSpec, inputs) {
  const L = spec.lie, cell = spec.cells[inputs.cell ?? L.cell], o = binSpec.official, d = binSpec.design;
  const env = binEnv(binSpec, { variant: "standard", x_count: inputs.x_count, y_count: inputs.y_count,
    z_count: inputs.z_count ?? L.z_count, magnets: false });
  const { seat, F } = fillTop(binSpec, env);
  const c = inputs.clearance ?? L.clearance, R = cell.d / 2 + c, Lt = cell.l + 2 * L.end_gap;
  const zt = d.bridge_z + L.floor, ch = L.chamfer, top = zt + cell.d;
  const ax = env.W / 2 - o.lip.depth - binSpec.insert.min_wall, ay = env.D / 2 - o.lip.depth - binSpec.insert.min_wall;
  const problems = [];
  if (top > seat - 0.3) problems.push(problem("stack", `cells end at ${top.toFixed(2)}, a box stacked on top stands at ${seat.toFixed(2)}`, { top, seat }));
  // X: two troughs per cell at +-a from the cell centre (pulled in where the outer ones would leave the allowed area)
  const cxs = cellCentres(env.x_count);
  const a = Math.min(L.pitch / 2, ax - R - ch - Math.max(...cxs));
  const pitHalf = Math.sqrt(R * R - (R - (d.bridge_z - (zt - L.pit.depth))) ** 2); // pit width at the bridge height
  const pitFootX = footHalf(binSpec, zt - L.pit.depth) - L.pit.foot_wall;
  if (a + pitHalf > pitFootX + 1e-9) problems.push(problem("pit", `pits reach ${(a + pitHalf).toFixed(2)} in X, the foot allows ${pitFootX.toFixed(2)}`, { r: a + pitHalf, max: pitFootX }));
  if (2 * a < 2 * (R + ch) + 1) problems.push(problem("overlap", "troughs of one cell overlap"));
  const xs = cxs.flatMap((cx) => [{ cx, x: cx - a }, { cx, x: cx + a }]);
  // Y: rows
  const E = L.relief_slope * (F + 1 - zt) + 0.6; // relief reach at the top (see battery_spec.md)
  const rows = placeRows({ Lt, ay, cys: cellCentres(env.y_count), footY: footHalf(binSpec, zt - L.pit.depth) - L.pit.foot_wall,
    E, gmin: L.row_gap_min, pitLen: L.pit.length });
  if (!rows) problems.push(problem("rows", "no row layout puts every pit inside a foot"));
  const troughs = [];
  if (rows)
    rows.ys.forEach((y0, i) => {
      const end = rows.ends[i], yEnd = end === "lo" ? y0 : y0 + Lt, dir = end === "lo" ? 1 : -1; // dir: from the pit end inwards
      for (const { cx, x } of xs) troughs.push({ cx, x, y0, y1: y0 + Lt, end, yEnd, dir });
    });
  return {
    ...env, kind: "lie", cell: inputs.cell ?? L.cell, cellSize: cell, clearance: c, R, Lt, zt, ch, F, seat, cellTop: top,
    stackPlay: seat - top, a, E, ax, ay, rows, troughs, count: troughs.length,
    rise: (L.pit.depth * (cell.l - (L.pit.length - L.end_gap))) / (L.pit.length - L.end_gap),
    problems, ok: problems.length === 0,
  };
}

export function makeLieTray(R, spec, binSpec, env) {
  const L = spec.lie, { cut, step } = occHelpers(R);
  const bin = makeBin(R, binSpec, { variant: "standard", x_count: env.x_count, y_count: env.y_count, z_count: env.z_count,
    magnets: false, fill_top: env.F });
  const { R: r, zt, ch, F } = env;
  // trough cross-section in the XZ plane (X, Z), dropped by `drop`: half round, vertical sides, 45 deg chamfer at F
  const profile = (x, drop) => {
    const zc = zt + r - drop;
    return R.draw([x - r, zc]).threePointsArcTo([x + r, zc], [x, zc - r]).lineTo([x + r, F - ch]).lineTo([x + r + ch, F])
      .lineTo([x + r + ch, F + 1]).lineTo([x - r - ch, F + 1]).lineTo([x - r - ch, F]).lineTo([x - r, F - ch]).close();
  };
  // prism along Y from ya to yb (XZ plane normal is -Y: sketch at yb, extrude yb - ya)
  const alongY = (drawing, ya, yb) => drawing.sketchOnPlane("XZ", [0, yb, 0]).extrude(yb - ya);
  function box() {
    let body = bin.box();
    const troughs = env.troughs.map((t) => alongY(profile(t.x, 0), t.y0, t.y1));
    body = step("troughs", () => cut(body, R.makeCompound(troughs)));
    const pits = env.troughs.map((t) => {
      const [ya, yb] = t.dir > 0 ? [t.yEnd, t.yEnd + L.pit.length] : [t.yEnd - L.pit.length, t.yEnd];
      return alongY(profile(t.x, L.pit.depth), ya, yb);
    });
    body = step("pits", () => cut(body, R.makeCompound(pits)));
    // one relief and one finger dish per cell and row, over both troughs of the cell (no thin fins between them)
    const groups = new Map();
    for (const t of env.troughs) {
      const k = `${t.cx}|${t.yEnd}`;
      if (!groups.has(k)) groups.set(k, t);
    }
    const xOut = Math.max(...env.troughs.map((t) => Math.abs(t.x))) + r; // outer side of the outermost troughs
    // relief: the end wall at the pit leans outward from 2.1 below the trough floor (0.6 + slope * h, h above the floor)
    const reliefs = [...groups.values()].map((t) => {
      const z0 = zt - 0.6 / L.relief_slope, out = env.E, inn = 1, x0 = t.cx - env.a - r, w = 2 * (env.a + r);
      const pts = [[t.yEnd, z0, 0], [t.yEnd - t.dir * out, F + 1, 0], [t.yEnd + t.dir * inn, F + 1, 0], [t.yEnd + t.dir * inn, z0, 0]];
      return polygonDrawing(R.draw, t.dir > 0 ? pts : pts.reverse()).sketchOnPlane("YZ", [x0, 0, 0]).extrude(w);
    });
    body = step("reliefs", () => cut(body, R.makeCompound(reliefs)));
    // finger dish over the pit end; at the outermost troughs it stops flush with their outer side (square corners)
    const D = L.dish, rd = D.d / 2;
    const dishes = [...groups.values()].map((t) => {
      const yc = t.yEnd + t.dir * D.offset;
      let x0 = t.cx - env.a - rd, x1 = t.cx + env.a + rd;
      const r0 = x0 < -xOut ? 0 : rd - 1e-3, r1 = x1 > xOut ? 0 : rd - 1e-3;
      x0 = Math.max(x0, -xOut); x1 = Math.min(x1, xOut);
      const y0 = Math.max(yc - rd, -env.ay), y1 = Math.min(yc + rd, env.ay);
      return polygonDrawing(R.draw, [[x0, y0, r0], [x1, y0, r1], [x1, y1, r1], [x0, y1, r0]])
        .sketchOnPlane("XY", [0, 0, F - D.depth]).extrude(D.depth + 1);
    });
    body = step("dishes", () => cut(body, R.makeCompound(dishes)));
    return body;
  }
  return { env, box };
}

// cell solids (maximum size) in the box frame, for the fit checks: standing ones upright on the pocket floors, lying
// ones resting on the trough floors
export function cellSolids(R, env) {
  const c = env.cellSize;
  if (env.kind === "stand") {
    const f = cellFoot(c);
    return env.pockets.map((p) => (c.d ? R.makeCylinder(c.d / 2, c.l, [p.x, p.y, p.floorZ], [0, 0, 1])
      : primsToDrawing(R.draw, rrectPrims(p.x, p.y, 2 * p.bx, 2 * p.by, f.r)).sketchOnPlane("XY", [0, 0, p.floorZ]).extrude(c.l)));
  }
  return env.troughs.map((t) => {
    const y0 = (t.y0 + t.y1) / 2 - c.l / 2;
    return R.makeCylinder(c.d / 2, c.l, [t.x, y0, env.zt + c.d / 2], [0, 1, 0]);
  });
}

// largest n x n block per cell whose pockets stay inside the feet (1 if even one does not: standEnv reports it)
export function perCellMax(spec, binSpec, inputs) {
  const fits = (n) => { const e = standEnv(spec, binSpec, { ...inputs, packing: "cell", per_cell: n, case_z: 99 }); return e.pocketReach <= e.footLimit + 1e-9; };
  let n = 1;
  while (n < 8 && fits(n + 1)) n++;
  return n;
}

// smallest Rugged Case height (from z_min, at least the box) whose lid clears the cells of a standing box, or null up to
// z_max; problems of the box itself do not count here
export function caseHeightFor(spec, binSpec, inputs, zMin, zMax) {
  for (let z = Math.max(zMin, inputs.z_count ?? spec.stand.z_count); z <= zMax; z++)
    if (!standEnv(spec, binSpec, { ...inputs, case_z: z }).problems.some((p) => p.case)) return z;
  return null;
}

// ---------- generator page ----------
// page inputs (battery_params.json "parameters"): cell, layout stand / lie, x_count, y_count, z_count, per_cell,
// clearance, web. Lying is the tested AA seesaw tray, always lie.z_count high. caseNeed: smallest Rugged Case height
// (binSpec.rugged_case), caseWide: wider than its largest size
export function pageEnv(spec, binSpec, inputs) {
  const rc = binSpec.rugged_case, { x_count, y_count, clearance } = inputs;
  const lo = Math.min(x_count, y_count), hi = Math.max(x_count, y_count);
  const caseWide = hi > Math.max(rc.x_max, rc.y_max) || lo > Math.min(rc.x_max, rc.y_max);
  const caseXY = x_count <= rc.x_max && y_count <= rc.y_max ? [x_count, y_count] : [y_count, x_count];
  const caseSize = [Math.max(rc.x_min, caseXY[0]), Math.max(rc.y_min, caseXY[1])];
  if (inputs.layout === "lie") {
    const env = lieEnv(spec, binSpec, { cell: spec.lie.cell, x_count, y_count, z_count: spec.lie.z_count, clearance });
    return { ...env, layout: "lie", caseNeed: Math.max(rc.z_min, env.z_count), caseStack: 2 * env.z_count, caseWide, caseSize };
  }
  const base = { cell: inputs.cell, per_cell: inputs.per_cell, packing: inputs.packing, x_count, y_count, z_count: inputs.z_count, clearance, web: inputs.web };
  const caseNeed = caseHeightFor(spec, binSpec, base, rc.z_min, rc.z_max);
  const env = standEnv(spec, binSpec, { ...base, case_z: caseNeed ?? rc.z_max });
  return { ...env, layout: "stand", caseNeed, caseWide, caseSize };
}

// build sheet (Markdown) in the page's language; fit: the Rugged Case text of the page, t: translator of src/strings.js
export function batteryBuildSheet(env, tag, title, fit, t) {
  const L = [`# ${title} ${tag}`, "", `- ${t("battery.sheetOutside", { w: env.W, d: env.D, top: env.top, x: env.x_count, y: env.y_count, z: env.z_count })}`];
  if (env.kind === "stand") {
    const c = env.cellSize, clr = env.clearance[0];
    const dense = env.packing === "dense";
    L.push(`- ${dense ? t("battery.sheetDense", { n: env.count, cell: env.cell }) : t("battery.sheetStand", { n: env.count, cell: env.cell, k: env.per_cell })}`);
    L.push(`- ${c.d ? t("battery.sheetPocketRound", { d: c.d + 2 * clr, c: clr })
      : t("battery.sheetPocketRect", { w: c.w + 2 * clr, t: c.t + 2 * clr, c: clr })}`);
    if (dense || env.per_cell > 1) L.push(`- ${t("battery.sheetWeb", { web: env.web })}`);
    L.push(`- ${env.floorMax > env.floorZ
      ? t("battery.sheetDepthDense", { d0: env.F - env.floorMax, d1: env.F - env.floorZ, bridge: env.floorMax,
        out0: env.protrude, out1: env.cellTop - env.F, top: env.cellTop })
      : t("battery.sheetDepth", { depth: env.F - env.floorZ, out: env.protrude, top: env.cellTop })}`);
  } else {
    L.push(`- ${t("battery.sheetLie", { n: env.count, cell: env.cell, rows: env.rows?.k ?? 0 })}`);
    L.push(`- ${t("battery.sheetTrough", { d: 2 * env.R, c: env.clearance, l: env.Lt })}`);
    L.push(`- ${t("battery.sheetSeesaw", { rise: env.rise })}`);
  }
  L.push(`- ${fit}`);
  if (env.kind === "lie" && !env.caseWide) L.push(`- ${t("battery.sheetStack", { z: env.caseStack })}`);
  L.push("", `## ${t("sheet.printing")}`, "", `- ${t("battery.sheetPrint")}`, `- ${t("battery.sheetFit")}`);
  return L.join("\n") + "\n";
}

// ---------- parts ----------
// a named part of battery_params.json "parts": [kind, inputs]; kind stand / lie / bin (plain standard box)
export function partEnv(spec, binSpec, name, extra = {}) {
  const def = spec.parts[name];
  if (!def) throw new Error(`unknown part ${name}; parts: ${Object.keys(spec.parts).join(", ")}`);
  const [kind, inputs] = def;
  if (kind === "bin") {
    const env = binEnv(binSpec, { variant: "standard", magnets: false, ...inputs });
    return { ...env, kind, seat: env.T - 0.35, count: 0, problems: [], ok: true };
  }
  return (kind === "stand" ? standEnv : lieEnv)(spec, binSpec, { ...inputs, ...extra });
}

export function makePart(R, spec, binSpec, env) {
  if (env.kind === "bin")
    return makeBin(R, binSpec, { variant: "standard", magnets: false, x_count: env.x_count, y_count: env.y_count,
      z_count: env.z_count });
  return (env.kind === "stand" ? makeStandBox : makeLieTray)(R, spec, binSpec, env);
}
