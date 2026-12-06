// Parametric Easter egg: a port of the SolidCraft model (Easter/solidcraft/easter_egg.sc, built by
// Easter/solidcraft/egg_gen) with the same equations and names. Two half-ellipses meet at the widest point, the split
// plane z = zs; the lower half carries a collar with three L-grooves (entry slot, turn, detent bump, end stop), the lid
// three pins inside its bore: it locks clockwise seen from above. Pattern "fins": the shell becomes a core (b - d) with
// nf twisted fins out to the envelope (b); inside the cap radius rcap the fins merge into a smooth cap.
// Frame: egg axis = Z, foot on z = 0, the lid modelled closed (pin 1 at phi = 0). Print poses: the lower half as
// modelled (on its foot), the lid on its rim (translated by -zs).
// Spec: Easter/spec/egg_params.json, equations: Easter/spec/egg_spec.md. Runs in the page's worker and in Node
// (replicad passed in as R).
const deg = Math.PI / 180;

// derived sizes, without the geometry kernel (names as in the .sc). inputs: height, width (%), split (%), wall,
// pattern (smooth | fins), fins, twist (deg), fin_width, depth
export function eggEnv(spec, inputs) {
  const s = spec.shape;
  const H = inputs.height, k = inputs.width / 100, sp = inputs.split / 100, t = inputs.wall;
  const finned = inputs.pattern === "fins";
  const d = finned ? inputs.depth : 0;
  const ta = Math.tan(s.aov * deg);
  const b = (k * H) / 2, zs = sp * H, a1 = zs, a2 = H - zs, R0 = b - d;
  // foot: tangent cones at aov on the envelope (b) and on the core (R0)
  const tht = Math.atan(b / (a1 * ta)), rt = b * Math.sin(tht), zt = zs - a1 * Math.cos(tht), rf = rt - zt * ta;
  const thtc = Math.atan(R0 / (a1 * ta)), rtc = R0 * Math.sin(thtc), ztc = zs - a1 * Math.cos(thtc), rfc = rtc - ztc * ta;
  // bayonet
  const hb = s.hc + s.cz, A2 = a2 - t, B2 = R0 - t;
  const rb = B2 * Math.sqrt(1 - (hb / A2) ** 2), thb = Math.acos(-hb / A2);
  const ro = rb - s.cr, ri = ro - s.tc, rg = rb - s.hp - s.cg;
  const A1 = a1 - t, B1 = R0 - t;
  const thc = Math.atan(A1 / B1) + Math.asin((ri - s.hw) / Math.hypot(A1, B1));
  const thi = 2 * Math.atan(A2 / B2);
  const dp = s.wp / 2 / rb, de = (s.wp / 2 + s.cs) / ro, dst = s.cs / ro; // radians
  const zlb = zs + s.zp - s.hpz / 2 + s.cg - s.cz, hlb = s.hpz - 2 * s.cg + 2 * s.cz;
  const rdc = rb - s.hp + s.di - s.rd, phid = dp + (s.rd + s.dg) / rdc;
  // fins: at most cap_max of the core radius for the cap. Twist rate tau = tw / H: the fin side faces lean atan(r tau),
  // at most aov at the widest point (r = b); the leading edge of a fin on the lower half (its descending side face
  // meets the envelope, whose slope dr/dz is 1 on the foot cone) leans atan(sqrt(slope^2 + (r tau)^2)), at most acl:
  // steepest near the top of the foot cone, so sample the envelope from there (theta = tht) to the widest point
  const wf = inputs.fin_width, gf = s.gf;
  const nfMax = 3 * Math.floor((2 * Math.PI * s.cap_max * R0) / (wf + gf) / 3);
  const nf = Math.max(3, Math.min(inputs.fins, nfMax));
  const tc = Math.tan(s.acl * deg);
  let tau = ta / b;
  for (let i = 0; i <= 90; i++) {
    const th = tht + ((Math.PI / 2 - tht) * i) / 90, slope = (b * Math.cos(th)) / (a1 * Math.sin(th));
    tau = Math.min(tau, Math.sqrt(Math.max(0, tc * tc - slope * slope)) / (b * Math.sin(th)));
  }
  const twMax = (H * tau) / deg;
  const tw = Math.sign(inputs.twist) * Math.min(Math.abs(inputs.twist), Math.floor(twMax));
  const rcap = (nf * (wf + gf)) / (2 * Math.PI), xi = Math.sqrt(rcap ** 2 - wf ** 2 / 4), af = (2 * Math.PI) / nf;
  return {
    ...inputs, shape: s, H, k, sp, t, finned, d, b, zs, a1, a2, R0, tht, rt, zt, rf, thtc, rtc, ztc, rfc, hb, A2, B2, rb, thb,
    ro, ri, rg, A1, B1, thc, thi, dp, de, dst, zlb, hlb, rdc, phid, wf, gf, nf, nfMax, twMax, tw, rcap, xi, af, zf: s.zf,
    rim: R0 - rb - s.ce, // lid rim beside the bore chamfer
  };
}

// [] when the egg can be built, else reasons: "wall" (the lid rim beside the bore would be thinner than min_wall)
export function eggProblems(env) {
  return env.rim < env.shape.min_wall ? ["wall"] : [];
}

// inputs the egg had to lower: "fins" (the count to nfMax at this size), "twist" (to the overhang limits, twMax)
export function eggNotes(env) {
  if (!env.finned) return [];
  const out = [];
  if (env.nf < env.fins) out.push("fins");
  if (Math.abs(env.tw) < Math.abs(env.twist)) out.push("twist");
  return out;
}

// ---- geometry ----

// raw OpenCascade booleans, without replicad's UnifySameDomain clean-up: on the twisted fins the clean-up costs as much
// as the boolean itself (Node, default egg: 7 s instead of 16 s per half); the faces stay split, which the mesh ignores.
// The arguments are kept (clone nothing).
function bop(R, cls, a, b) {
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
const fuse = (R, a, b) => bop(R, "BRepAlgoAPI_Fuse", a, b);
const cut = (R, a, b) => bop(R, "BRepAlgoAPI_Cut", a, b);
const common = (R, a, b) => bop(R, "BRepAlgoAPI_Common", a, b);
// disjoint tools in one boolean
const group = (R, shapes) => R.makeCompound(shapes);

// an r-z profile revolved about Z: start point, then segments [r, z] (line) or [[r, z], B, A] (arc of the ellipse with
// semi-axes B (radial) and A (axial) centred on the split plane, counter-clockwise in the r-z plane, under 180°)
const ARC_SWEEP = true;
function profile(R, start, segs) {
  let pen = R.draw(start);
  for (const sg of segs) pen = typeof sg[0] === "number" ? pen.lineTo(sg) : pen.ellipseTo(sg[0], sg[1], sg[2], 0, false, ARC_SWEEP);
  return pen.close().sketchOnPlane("XZ");
}
const revolve = (R, start, segs) => profile(R, start, segs).revolve([0, 0, 1]);
// the profile revolved from angle a0 to a1 (radians, a1 - a0 < 180°) about Z
function sector(R, start, segs, a0, a1) {
  const A = (a1 - a0) / deg;
  const solid = profile(R, start, segs).revolve([0, 0, 1], { angle: A });
  const bb = solid.boundingBox.bounds;
  const ccw = bb[1][1] > -bb[0][1]; // which way the revolve turned
  return solid.rotate((ccw ? a0 : a1) / deg, [0, 0, 0], [0, 0, 1]);
}
const turned = (shape, a) => (a === 0 ? shape : shape.clone().rotate(a / deg, [0, 0, 0], [0, 0, 1]));
const pt = (r, a) => [r * Math.cos(a), r * Math.sin(a)];

// lower core: ellipse (R0, a1) with its foot cone; the collar on top
function lowerCore(R, env) {
  const { zs, a1, R0, rfc, rtc, ztc, ri, ro, shape: s } = env, hc = s.hc;
  const body = revolve(R, [0, zs], [[0, 0], [rfc, 0], [rtc, ztc], [[R0, zs], R0, a1]]);
  return fuse(R, body, revolve(R, [ri, zs - 0.5], [[ro, zs - 0.5], [ro, zs + hc - s.cc], [ro - s.cc, zs + hc], [ri, zs + hc]]));
}
// lid core: ellipse (R0, a2)
const lidCore = (R, env) => revolve(R, [0, env.H], [[0, env.zs], [env.R0, env.zs], [[0, env.H], env.R0, env.a2]]);
// envelope halves (b, with the envelope's foot cone below)
const lowerEnvelope = (R, env) => revolve(R, [0, env.zs], [[0, 0], [env.rf, 0], [env.rt, env.zt], [[env.b, env.zs], env.b, env.a1]]);
const upperEnvelope = (R, env) => revolve(R, [0, env.H], [[0, env.zs], [env.b, env.zs], [[0, env.H], env.b, env.a2]]);

// the fin profile: the cap circle rcap with nf fins of width wf out to b + 1 (one closed outline), swept from z = zf
// up to H - zf with the twist tw over H (fin 1 along +X at z = zf, as in the .sc)
export function makeFinStar(R, env) {
  const { nf, wf, xi, rcap, af, b, zf, H, tw } = env;
  const turn = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  let pen = R.draw([xi, -wf / 2]);
  for (let i = 0; i < nf; i++) {
    const a = i * af;
    pen = pen.lineTo(turn([b + 1, -wf / 2], a)).lineTo(turn([b + 1, wf / 2], a)).lineTo(turn([xi, wf / 2], a));
    const end = turn([xi, -wf / 2], a + af);
    pen = i === nf - 1 ? pen.threePointsArcTo([xi, -wf / 2], pt(rcap, a + af / 2)) : pen.threePointsArcTo(end, pt(rcap, a + af / 2));
  }
  const L = H - 2 * zf;
  const sk = pen.done().sketchOnPlane("XY", zf);
  return tw === 0 ? sk.extrude(L) : sk.extrude(L, { twistAngle: (tw * L) / H });
}

// the lower half (frame of the egg, standing on its foot). star: the fin solid (makeFinStar) for pattern "fins".
// Order (the result is the same set as the .sc's): core and collar, bayonet, fins, cavity last (it also clears the
// fins' cap column inside the core); the bayonet lies above the split, the fins below it
export function makeLower(R, env, star = null) {
  const s = env.shape, zs = env.zs, hc = s.hc;
  let body = lowerCore(R, env);
  // bayonet: leg (the pin's profile grown by the clearances, out to ro + 1) from the end stop to beyond the entry slot,
  // entry slot from the groove floor up through the collar top, detent bump on the groove floor; np of each
  const { rg, rb, ro, dp, dst, de, zlb, hlb, rdc, phid } = env;
  const lock = s.lock * deg, zp = zs + s.zp, K = ro + 1 - rb + s.hp;
  const leg = sector(R, [rg, zp - s.hpz / 2 + s.cg - s.cz], [[rg, zp + s.hpz / 2 - s.cg + s.cz], [ro + 1, zp + s.hpz / 2 + K + s.cz],
    [ro + 1, zp - s.hpz / 2 - K - s.cz]], -(dp + dst), lock + de);
  const slot = R.draw(pt(rg, lock - de)).lineTo(pt(ro + 1, lock - de)).threePointsArcTo(pt(ro + 1, lock + de), pt(ro + 1, lock))
    .lineTo(pt(rg, lock + de)).threePointsArcTo(pt(rg, lock - de), pt(rg, lock)).close().sketchOnPlane("XY", zlb).extrude(zs + hc + 1 - zlb);
  const bump = R.makeCylinder(s.rd, hlb, [rdc * Math.cos(phid), rdc * Math.sin(phid), zlb], [0, 0, 1]);
  const turns = Array.from({ length: s.np }, (_, i) => (i * 2 * Math.PI) / s.np);
  body = cut(R, body, group(R, turns.map((a) => turned(leg, a))));
  body = cut(R, body, group(R, turns.map((a) => turned(slot, a))));
  body = fuse(R, body, group(R, turns.map((a) => turned(bump, a))));
  if (env.finned) body = fuse(R, body, common(R, lowerEnvelope(R, env), star));
  // cavity: ellipse (B1, A1) from the bottom pole to thc, then 45° to the collar's inner wall, open at the top
  const { B1, A1, thc, ri } = env;
  return cut(R, body, revolve(R, [B1 * Math.sin(thc), zs - A1 * Math.cos(thc)],
    [[ri, zs - s.hw], [ri, zs + hc + 1], [0, zs + hc + 1], [0, zs - A1], [[B1 * Math.sin(thc), zs - A1 * Math.cos(thc)], B1, A1]]));
}

// the lid (frame of the egg, closed). star: as for makeLower
export function makeLid(R, env, star = null) {
  const s = env.shape, { zs, A2, B2, thi, rb, hb } = env;
  let body = lidCore(R, env);
  if (env.finned) body = fuse(R, body, common(R, upperEnvelope(R, env), star));
  // hollow: bore with the entry chamfer, cavity ellipse (B2, A2) from the bore top to thi, 45° cone to the apex
  const q = [B2 * Math.sin(thi), zs - A2 * Math.cos(thi)];
  body = cut(R, body, revolve(R, q, [[0, zs + A2], [0, zs - 1], [rb + s.ce + 1, zs - 1], [rb, zs + s.ce], [rb, zs + hb], [q, B2, A2]]));
  // pins: a trapezoid with 45° flanks, rooted pr inside the wall, over 2·dp about phi = 0; np of them
  const zp = zs + s.zp, { dp } = env;
  const pin = sector(R, [rb + s.pr, zp - s.hpz / 2 - s.hp - s.pr], [[rb - s.hp, zp - s.hpz / 2], [rb - s.hp, zp + s.hpz / 2],
    [rb + s.pr, zp + s.hpz / 2 + s.hp + s.pr]], -dp, dp);
  return fuse(R, body, group(R, Array.from({ length: s.np }, (_, i) => turned(pin, (i * 2 * Math.PI) / s.np))));
}

// one half ("lower" | "lid") in the frame of the egg, with its own fin solid (the page builds the halves in two workers)
export function makeHalf(R, env, part) {
  const star = env.finned ? makeFinStar(R, env) : null;
  const solid = part === "lower" ? makeLower(R, env, star) : makeLid(R, env, star);
  star?.delete();
  return solid;
}

// the fit test at the egg's own size (as Jan's test rings): the lower half's collar with FIT_BAND mm of shell below the
// split, the lid's rim up to FIT_TOP mm above the bore; in the frame of the egg. solid: the half (kept)
export const FIT_BAND = 5, FIT_TOP = 3;
export function fitRing(R, env, part, solid) {
  const big = env.b + 10;
  const box = part === "lower" ? R.makeBox([-big, -big, env.zs - FIT_BAND], [big, big, env.H + 1])
    : R.makeBox([-big, -big, env.zs - 1], [big, big, env.zs + env.hb + FIT_TOP]);
  const ring = common(R, solid, box);
  box.delete();
  return ring;
}

// ---- printing and files ----

// z offset from the frame of the egg to the print pose: the lower half stands on its foot, the lid lies on its rim,
// the lower fit ring on its cut face
export const printLift = (env, part) => ({ lower: 0, lid: -env.zs, fit_lower: -(env.zs - FIT_BAND), fit_lid: -env.zs })[part];
export const liftMesh = (mesh, dz) => {
  const pos = Float64Array.from(mesh.pos);
  for (let i = 2; i < pos.length; i += 3) pos[i] += dz;
  return { ...mesh, pos };
};

// size of the parts as they print: [width, depth, height] (both halves are b wide)
export function printSizes(env) {
  return { lower: [2 * env.b, 2 * env.b, env.zs + env.shape.hc], lid: [2 * env.b, 2 * env.b, env.H - env.zs] };
}
// which printers take both halves ({name: [x, y, z]})
export function printFit(env, printers) {
  const sz = printSizes(env), w = 2 * env.b, h = Math.max(sz.lower[2], sz.lid[2]);
  return Object.fromEntries(Object.entries(printers).map(([name, [x, y, z]]) => [name, w <= Math.min(x, y) && h <= z]));
}

// bounding box [[x, y, z], [x, y, z]] of a mesh {pos}
export function meshBox(mesh) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], p = mesh.pos;
  for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); }
  return [lo, hi];
}
// surface area (mm²) of a mesh {pos, tri}
export function meshArea({ pos, tri }) {
  let a = 0;
  for (let i = 0; i < tri.length; i += 3) {
    const [p, q, r] = [3 * tri[i], 3 * tri[i + 1], 3 * tri[i + 2]];
    const ux = pos[q] - pos[p], uy = pos[q + 1] - pos[p + 1], uz = pos[q + 2] - pos[p + 2];
    const vx = pos[r] - pos[p], vy = pos[r + 1] - pos[p + 1], vz = pos[r + 2] - pos[p + 2];
    a += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return a;
}
// filament (g): a shell of about 1.2 mm under the surface solid, `infill` inside; PLA 1.24 g/cm³
export const partGrams = ({ volume, area }, infill = 0.15) => (1.24 * (Math.min(volume, area * 1.2) + Math.max(0, volume - area * 1.2) * infill)) / 1000;

// the objects of a 3MF (src/paint3mf.js threemfEntries): items [{mesh (as it prints), slot, name}] on a 256 mm bed (the
// smallest printer): side by side about (128, 128), or two halves too wide for that on the diagonal (their footprints
// are round); a part in slot n > 1 is painted all over with filament n
export const BED = 256;
export function plateObjects(items, gap = 10) {
  const boxes = items.map(({ mesh }) => meshBox(mesh)), widths = boxes.map(([lo, hi]) => hi[0] - lo[0]);
  const width = widths.reduce((sum, w) => sum + w, 0) + gap * (items.length - 1);
  let centres;
  if (items.length === 2 && width > BED - 2 * gap) {
    const s = (widths[0] / 2 + widths[1] / 2 + gap) / (2 * Math.SQRT2);
    centres = [[BED / 2 - s, BED / 2 - s], [BED / 2 + s, BED / 2 + s]];
  } else {
    let x = BED / 2 - width / 2;
    centres = widths.map((w) => { const c = [x + w / 2, BED / 2]; x += w + gap; return c; });
  }
  return items.map(({ mesh, slot, name }, i) => {
    const [lo, hi] = boxes[i], [cx, cy] = centres[i];
    return {
      mesh, name, offset: [cx - (lo[0] + hi[0]) / 2, cy - (lo[1] + hi[1]) / 2, 0],
      states: slot > 1 ? new Uint8Array(mesh.tri.length / 3).fill(slot) : null,
    };
  });
}

export const eggTag = (env) => `${env.H}mm${env.finned ? `_fins${env.nf}_tw${env.tw}` : "_smooth"}`;
export const PART_KEYS = { lower: "egg.partLower", lid: "egg.partLid", fit_lower: "egg.partFitLower", fit_lid: "egg.partFitLid" };

// Markdown build sheet; title in the sheet's language; t: translator of src/strings.js; file(part): its STL name;
// slicer: label of the slicer the 3MF is for; lid2: the lid painted with filament 2
export function eggBuildSheet(env, title, printers, slicer, lid2, t, file) {
  const sz = printSizes(env), fit = printFit(env, printers);
  const lines = [
    `# ${title} ${eggTag(env)}`,
    "",
    t("egg.sheetSize", { h: env.H, w: 2 * env.b, z: env.zs, o: 2 * env.ri }),
    "",
    env.finned ? t("egg.sheetFins", { n: env.nf, tw: env.tw, d: env.d, wf: env.wf }) : t("egg.sheetSmooth"),
    "",
    `## ${t("egg.sheetParts")}`,
    "",
    `- ${t("egg.sheetPartRow", { part: t(PART_KEYS.lower), file: file("lower"), x: sz.lower[0], z: sz.lower[2] })}`,
    `- ${t("egg.sheetPartRow", { part: t(PART_KEYS.lid), file: file("lid"), x: sz.lid[0], z: sz.lid[2] })}`,
    `- ${t(lid2 ? "egg.sheet3mfTwo" : "egg.sheet3mfOne", { slicer })}`,
    "",
    `## ${t("egg.sheetPrinting")}`,
    "",
    `- ${t("egg.sheetFitFirst")}`,
    `- ${t("egg.sheetNoSupports", { a: env.shape.aov })}`,
    `- ${t("egg.sheetWall", { t: env.t })}`,
  ];
  for (const name of Object.keys(printers)) if (!fit[name]) lines.push(`- ${t("egg.sheetTooBig", { printer: name })}`);
  lines.push("", `## ${t("egg.sheetClosing")}`, "", `- ${t("egg.sheetClose1")}`, `- ${t("egg.sheetClose2", { lock: env.shape.lock })}`,
    `- ${t("egg.sheetClose3")}`);
  return lines.join("\n") + "\n";
}
