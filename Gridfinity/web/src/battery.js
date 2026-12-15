// Gridfinity battery boxes: standard boxes (src/bin.js) whose floor slab is raised to the fill top F (like the tool
// insert), with
//   - standing cells (AAA, AA) in an n x n block per cell, pocket floors sunk into the feet; cells that end above the
//     lid frame of the Rugged Case stand under one window opening of the lid (standEnv / makeStandBox), or
//   - lying cells (AA) in troughs along Y with a seesaw pit under one end and a finger dish over it: press that end
//     down and the other end rises out of the trough (lieEnv / makeLieTray). Trays stack (two in a 6-unit case).
// Spec: Gridfinity/spec/battery_params.json, rules in Gridfinity/spec/battery_spec.md. Frame as src/bin.js: centred in
// X/Y, z = 0 under the feet.
import { binEnv, makeBin } from "./bin.js";
import { occHelpers } from "./occ.js";
import { polygonDrawing } from "./geom2d.js";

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

// ---------- standing cells ----------
// inputs: x_count, y_count, z_count?, clearance (number, or one per block row), web, per_cell, case_z (for the report)
export function standEnv(spec, binSpec, inputs) {
  const S = spec.stand, cell = spec.cells[inputs.cell ?? S.cell], n = inputs.per_cell ?? S.per_cell;
  const web = inputs.web ?? S.web, floorZ = inputs.floor_z ?? S.floor_z;
  const env = binEnv(binSpec, { variant: "standard", x_count: inputs.x_count, y_count: inputs.y_count,
    z_count: inputs.z_count ?? S.z_count, magnets: false });
  const { seat, F } = fillTop(binSpec, env);
  const clr = Array.isArray(inputs.clearance) ? inputs.clearance : Array(n).fill(inputs.clearance ?? S.clearance);
  const dRow = clr.map((c) => cell.d + 2 * c);
  // rows of the block (Y) with their own pocket size; columns spaced by that row's pocket + web
  const rowY = [0];
  for (let j = 1; j < n; j++) rowY.push(rowY[j - 1] + (dRow[j - 1] + dRow[j]) / 2 + web);
  const yMid = (rowY[0] + rowY[n - 1]) / 2;
  const block = []; // pockets relative to the cell centre
  for (let j = 0; j < n; j++) {
    const p = dRow[j] + web;
    for (let i = 0; i < n; i++) block.push({ x: p * (i - (n - 1) / 2), y: rowY[j] - yMid, d: dRow[j] });
  }
  const pockets = [];
  for (const cx of cellCentres(env.x_count)) for (const cy of cellCentres(env.y_count))
    for (const b of block) pockets.push({ x: cx + b.x, y: cy + b.y, d: b.d });

  // limits: pockets inside the foot (floor_z and the underside); in the case (case_z units high) cells that end above
  // the lid frame stand inside one window opening of the lid and below its window
  const reach = (b, r) => Math.max(Math.abs(b.x), Math.abs(b.y)) + r;
  const pocketReach = Math.max(...block.map((b) => reach(b, b.d / 2)));
  const cellReach = Math.max(...block.map((b) => reach(b, cell.d / 2)));
  const footLimit = Math.min(footHalf(binSpec, floorZ), footHalf(binSpec, 0) + S.foot_wall) - S.foot_wall;
  const lidLimit = S.lid_opening / 2 - S.lid_margin;
  const caseZ = inputs.case_z ?? spec.case.z_count, C = spec.case;
  const lidFrame = 7 * caseZ + 3.3, windowSeat = 7 * caseZ + 8.8 - 1.2 - C.window_t - C.window_gap;
  const cellTop = floorZ + cell.l, intoLid = cellTop > lidFrame - S.lid_margin; // within lid_margin of the frame: under an opening
  const problems = [];
  if (pocketReach > footLimit + 1e-9) problems.push(`pockets reach ${pocketReach.toFixed(2)} from the cell centre, the foot allows ${footLimit.toFixed(2)}`);
  if (intoLid && cellReach > lidLimit + 1e-9) problems.push(`cells reach ${cellReach.toFixed(2)} from the cell centre, the lid opening allows ${lidLimit.toFixed(2)}`);
  if (cellTop > windowSeat - S.lid_margin + 1e-9) problems.push(`cells end at ${cellTop.toFixed(2)}, the lid window of a ${caseZ}-unit case sits at ${windowSeat.toFixed(2)}`);
  if (F <= floorZ + 5) problems.push("box too low");
  return {
    ...env, kind: "stand", cell: inputs.cell ?? S.cell, cellSize: cell, per_cell: n, web, clearance: clr, floorZ, F, seat,
    pockets, count: pockets.length, cellTop, protrude: cellTop - F, caseZ, lidFrame, windowSeat, intoLid,
    lidPlay: (intoLid ? windowSeat : lidFrame) - cellTop, pocketReach, cellReach, footLimit, lidLimit,
    minWeb: web, problems, ok: problems.length === 0,
  };
}

export function makeStandBox(R, spec, binSpec, env) {
  const { cut, step } = occHelpers(R);
  const bin = makeBin(R, binSpec, { variant: "standard", x_count: env.x_count, y_count: env.y_count, z_count: env.z_count,
    magnets: false, fill_top: env.F });
  function box() {
    let body = bin.box();
    const tools = env.pockets.map((p) => R.drawCircle(p.d / 2).translate(p.x, p.y)
      .sketchOnPlane("XY", [0, 0, env.floorZ]).extrude(env.F + 1 - env.floorZ));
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
  if (top > seat - 0.3) problems.push(`cells end at ${top.toFixed(2)}, a box stacked on top stands at ${seat.toFixed(2)}`);
  // X: two troughs per cell at +-a from the cell centre (pulled in where the outer ones would leave the allowed area)
  const cxs = cellCentres(env.x_count);
  const a = Math.min(L.pitch / 2, ax - R - ch - Math.max(...cxs));
  const pitHalf = Math.sqrt(R * R - (R - (d.bridge_z - (zt - L.pit.depth))) ** 2); // pit width at the bridge height
  const pitFootX = footHalf(binSpec, zt - L.pit.depth) - L.pit.foot_wall;
  if (a + pitHalf > pitFootX + 1e-9) problems.push(`pits reach ${(a + pitHalf).toFixed(2)} in X, the foot allows ${pitFootX.toFixed(2)}`);
  if (2 * a < 2 * (R + ch) + 1) problems.push("troughs of one cell overlap");
  const xs = cxs.flatMap((cx) => [{ cx, x: cx - a }, { cx, x: cx + a }]);
  // Y: rows
  const E = L.relief_slope * (F + 1 - zt) + 0.6; // relief reach at the top (see battery_spec.md)
  const rows = placeRows({ Lt, ay, cys: cellCentres(env.y_count), footY: footHalf(binSpec, zt - L.pit.depth) - L.pit.foot_wall,
    E, gmin: L.row_gap_min, pitLen: L.pit.length });
  if (!rows) problems.push("no row layout puts every pit inside a foot");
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
  if (env.kind === "stand")
    return env.pockets.map((p) => R.makeCylinder(c.d / 2, c.l, [p.x, p.y, env.floorZ], [0, 0, 1]));
  return env.troughs.map((t) => {
    const y0 = (t.y0 + t.y1) / 2 - c.l / 2;
    return R.makeCylinder(c.d / 2, c.l, [t.x, y0, env.zt + c.d / 2], [0, 1, 0]);
  });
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
