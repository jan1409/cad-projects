// The detailed build guide (Jan, 2026-12-26): every profile, board and pane gets a short name for its label; the steps go
// from the tools to the last screw, each with numbered actions, what it needs, and a close-up of the 3-D view with
// dimensions (app.js, `view`) or a drawing (manual.js, `drawings`). The same steps make the compact checklist.
//
// A step is {phase, title, lead: intro line, items: [a bullet list after it], text: [actions], add: [parts], tools: [keys], drills: [mm], need: [lines], omit: [row ids],
// auto: bool, drawings: [{kind, …}], view: {focus: [lo, hi], from?, dims: [{a, b, text}]} | null, check: [lines]}.
// Every part comes on in exactly one step (node/table_test.mjs checks it).
import { anchorPrints, drillJigs } from "./jigs.js";
import { anchorScrew, bracketScrew, cutLists, jigUse, levelName, magnetScrew, mm, plateScrew, printFiles, printNotes, rowCount, rowName, shoppingList, wallScrew } from "./shopping.js";
import { anchorPlace, partBox } from "./table.js";

const centre = (p) => {
  const [lo, hi] = partBox(p);
  return lo.map((v, i) => (v + hi[i]) / 2);
};
const PULL_OF = (p) => p.of ?? (p.pull ? (p.pull.id === "spools" ? "spools" : p.pull.id.startsWith("dry") ? "dry" : "drawers") : null);

// ---------- names ----------
// Map part → {code, what, size}: posts P1 (front left) to P4 clockwise; beams by their frame from the floor up and their side;
// plates by the frame they lie on; boards by their drawer; panes and walls by enclosure and side
export function partNames(t, env, parts) {
  const out = new Map(), { B, H } = env, len = (p) => `${mm(t, p.len)} mm`, sheet = (p) => `${mm(t, p.cut.a)} × ${mm(t, p.cut.b)} × ${mm(t, p.cut.t)} mm`;
  const POS = { front: t("table.posFront"), back: t("table.posBack"), left: t("table.posLeft"), right: t("table.posRight") };
  const SUF = { front: t("table.sfFront"), back: t("table.sfBack"), left: "L", right: "R" };
  const doors = (up) => parts.filter((q) => q.kind === "door" && centre(q)[2] > H === up).length;
  for (const p of parts) {
    const c = centre(p);
    if (p.kind === "post") {
      const n = c[1] < 0 ? (c[0] < 0 ? 1 : 2) : c[0] > 0 ? 3 : 4;
      const pos = [t("table.posFrontLeft"), t("table.posFrontRight"), t("table.posBackRight"), t("table.posBackLeft")][n - 1];
      out.set(p, { code: t("table.lbPost", { n }), what: t("table.nmPost", { pos }), size: len(p) });
    } else if (p.kind === "beamX" || p.kind === "beamY") {
      const s = p.kind === "beamX" ? (c[1] < 0 ? "front" : "back") : c[0] < 0 ? "left" : "right";
      out.set(p, { code: t("table.lbBeam", { f: p.level + 1, s: SUF[s] }), what: t("table.nmBeam", { pos: POS[s], frame: levelName(t, env.levels[p.level]) }), size: len(p) });
    } else if (p.kind === "plate") {
      const what = p.plate === "top" ? t("table.nmPlateTop") : p.plate === "bottom" ? t("table.nmPlateBottom") : levelName(t, env.levels[p.level]);
      out.set(p, { code: t("table.lbPlate", { f: p.level + 1 }), what, size: sheet(p) });
    } else if (p.cut && p.pull) {
      const id = p.pull.id, k = Number(id.replace(/\D/g, "")) || 0;
      const pre = id === "spools" ? t("table.lbSpools") : id.startsWith("dry") ? t("table.lbDry", { k }) : t("table.lbDrawer", { k });
      const owner = id === "spools" ? t("table.lvSpools") : id.startsWith("dry") ? t("table.lvDry", { n: k }) : t("table.lvDrawer", { n: k });
      const boxMid = -B / 2 - 1 + env.SL / 2, spoolMid = -B / 2 + 5 + (env.spools?.D ?? 0) / 2;
      const [s, part] = {
        drawerFront: [t("table.sfPanel"), t("table.wdFront")], drawerBottom: [t("table.sfBottom"), t("table.wdBottom")],
        drawerSide: c[0] < 0 ? ["L", t("table.wdSideL")] : ["R", t("table.wdSideR")],
        drawerEnd: c[1] < boxMid ? [t("table.sfWallF"), t("table.wdWallF")] : [t("table.sfWallB"), t("table.wdWallB")],
        cheek: c[0] < 0 ? ["L", t("table.wdCheekL")] : ["R", t("table.wdCheekR")],
        strip: c[1] < spoolMid ? [t("table.sfFront"), t("table.wdStripF")] : [t("table.sfBack"), t("table.wdStripB")],
      }[p.cut.id];
      out.set(p, { code: t("table.lbPart", { pre, s }), what: t("table.nmPart", { part, owner }), size: sheet(p) });
    } else if (p.kind === "pane" || p.kind === "wall" || p.kind === "door") {
      const up = c[2] > H, where = up ? t("table.whUpper") : t("table.whLower"), code = (s) => (up ? t("table.lbUpper", { s }) : t("table.lbLower", { s }));
      if (p.kind === "door") {
        const one = doors(up) === 1, lr = c[0] < 0 ? "L" : "R";
        out.set(p, {
          code: up ? t("table.lbDoorUp", { s: one ? "" : `-${lr}` }) : t("table.lbDoorLow", { s: one ? "" : `-${lr}` }),
          what: one ? t("table.nmDoor", { where }) : t("table.nmDoorLeaf", { where, pos: c[0] < 0 ? POS.left : POS.right }), size: sheet(p),
        });
      } else if (p.cut.id === "paneRoof") out.set(p, { code: code(t("table.sfRoof")), what: t("table.nmRoof", { where }), size: sheet(p) });
      else {
        const s = p.prisms[0].axis === "x" ? (c[0] < 0 ? "left" : "right") : "back", kind = p.kind === "wall" ? t("table.wdWall") : t("table.wdPane");
        out.set(p, { code: code(SUF[s]), what: t("table.nmPanel", { where, kind, pos: POS[s] }), size: sheet(p) });
      }
    }
  }
  return out;
}

// the profiles' codes on each bar of the sawing plan, in the plan's order
export function barCodes(env, parts, names) {
  const free = parts.filter((p) => ["post", "beamX", "beamY"].includes(p.kind));
  return cutLists(env, parts).bars.map((bar) => bar.map((l) => {
    const k = free.findIndex((p) => Math.abs(p.len - l) < 1e-9);
    return names.get(free.splice(k, 1)[0]).code;
  }));
}
// what the label sheet holds: the named parts, in the order of the sawing and cutting
export const labelList = (env, parts, names = null) => {
  const order = ["post", "beamX", "beamY", "plate", "wood", "wall", "pane", "door"];
  return parts.filter((p) => names.has(p)).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || (a.level ?? 0) - (b.level ?? 0)
    || names.get(a).code.localeCompare(names.get(b).code, undefined, { numeric: true })).map((p) => ({ part: p, ...names.get(p) }));
};

// ---------- steps ----------
export function buildSteps(t, env, parts) {
  const names = partNames(t, env, parts), code = (p) => names.get(p).code;
  const codes = (ps) => ps.map(code).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(", ");
  const { L, B, H, p: P, hb, S } = env, taken = new Set(), steps = [];
  const step = (phase, title, o = {}) => {
    const add = o.take ? parts.filter((q) => !taken.has(q) && o.take(q)) : [];
    add.forEach((q) => taken.add(q));
    steps.push({ phase, title, lead: o.lead ?? "", items: o.items ?? [], text: o.text ?? [], add, tools: o.tools ?? [], drills: o.drills ?? [], need: o.need ?? [], omit: o.omit ?? [], auto: o.auto ?? true,
      drawings: o.drawings ?? [], view: o.view ?? null, check: o.check ?? [] });
  };
  const of = (kind) => parts.filter((q) => q.kind === kind), has = (kind) => of(kind).length > 0;
  const num = (v) => mm(t, v);
  const need = (id, key, n, vars = {}, unit = "pc") => ({ id, key, n, vars, unit });
  const box = (ps, pad = 0) => {
    const b = ps.map(partBox);
    return [[0, 1, 2].map((i) => Math.min(...b.map((q) => q[0][i])) - pad), [0, 1, 2].map((i) => Math.max(...b.map((q) => q[1][i])) + pad)];
  };
  const dim = (a, b, v) => ({ a, b, text: `${num(v)} mm` });
  const label = (a, text) => ({ a, b: a, text });
  const posts = of("post"), P1 = posts.find((q) => code(q) === t("table.lbPost", { n: 1 }));
  const plates = of("plate").sort((a, b) => a.level - b.level), jigs = env.jigs ? drillJigs(env) : [], anchorFiles = anchorPrints(env);

  // ---- A: preparation ----
  step("prep", t("table.gdTiTools")); // filled in at the end, from all the steps' tools
  const printed = shoppingList(env, parts).find((g) => g.id === "printed");
  if (printed) printed.rows = printed.rows.filter((r) => r.id !== "m5insert"); // bought: the group keeps them beside the handles
  if (printed || jigs.length) step("prep", t("table.gdTiPrint"), {
    lead: t("table.gdPrint0"),
    items: [...(printed?.rows ?? []).filter((r) => r.id !== "anchor").map((r) => t("table.gdPrintRow", { n: r.n, part: rowName(t, r) })),
      ...jigs.map((j) => t("table.gdPrintJig", { file: j.name, use: j.use.map((u) => jigUse(t, u)).join(", ") })),
      ...anchorFiles.map((j) => t("table.gdPrintAnchor", { file: j.name, g: Math.round(env.gap) }))],
    text: [t("table.gdPrintFiles", { list: [...printFiles(env, parts), ...jigs.map((j) => j.name), ...anchorFiles.map((j) => j.name)].join(", ") }), ...printNotes(t, parts)],
    check: [t("table.ckPrint", { n: (printed?.rows ?? []).reduce((a, r) => a + r.n, 0) + jigs.length })],
  });
  const bars = barCodes(env, parts, names);
  step("prep", t("table.gdTiSaw"), {
    text: [t("table.gdSaw1"), ...bars.map((b, i) => t("table.gdSawBar", { n: i + 1, list: b.join(", ") })), t("table.gdSaw2"), t("table.gdSaw3")],
    tools: ["table.toolSaw", "table.toolDeburr", "table.toolMeasure"], drawings: [{ kind: "bars", bars }],
    check: bars.map((b, i) => t("table.gdSawBar", { n: i + 1, list: b.join(", ") })),
  });
  const beams = [...of("beamX"), ...of("beamY")], rods = of("rod");
  step("prep", t("table.gdTiThreads"), {
    text: [t("table.gdTap0"), t(env.base === "castors" ? "table.gdTapPostsCastor" : "table.gdTapPostsFoot", { list: codes(posts) }),
      ...(env.bracket ? [] : [t("table.gdTapBeams", { list: codes(beams), n: 2 * beams.length })]),
      ...(rods.length ? [t("table.gdTapRods", { n: rods.length })] : []), t("table.gdTap1")],
    tools: ["table.toolTapM8", ...(rods.length ? ["table.toolTapM6"] : [])],
    check: [t("table.ckThreads", { n: posts.length + (env.bracket ? 0 : 2 * beams.length) + 2 * rods.length })],
  });
  // heights over the posts' lower ends: of the beams' undersides (brackets) or of their middles (screwed: the access holes)
  const levelsOf = (axis) => env.levels.map((l, i) => ({ l, i })).filter(({ l }) => l[axis]);
  const hx = levelsOf("x").map(({ l }) => l.z - hb + (env.bracket ? 0 : P / 2)), hy = levelsOf("y").map(({ l }) => l.z - hb + (env.bracket ? 0 : P / 2));
  const list = (hs) => hs.map(num).join("; ");
  if (env.bracket) step("prep", t("table.gdTiMark"), {
    text: [t("table.gdMark1", { list: codes(posts) }), t("table.gdMark2", { x: list(hx), y: list(hy) }), t("table.gdMark3")],
    tools: ["table.toolMeasure"], drawings: [{ kind: "post", hx, hy, holes: false }], check: [t("table.ckMark", { x: list(hx), y: list(hy) })],
  });
  else step("prep", t("table.gdTiAccess"), {
    text: [t("table.gdAccess1", { list: codes(posts) }), t("table.gdAccess2", { x: list(hx), y: list(hy) }), t("table.gdAccess3")],
    tools: ["table.toolDrillPress", "table.toolMeasure"], drills: [7], drawings: [{ kind: "post", hx, hy, holes: true }], check: [t("table.ckAccess", { x: list(hx), y: list(hy) })],
  });
  const magnets = of("magnet").filter((m) => m.through), magsOn = (pl) => magnets.filter((m) => { const c = centre(m), [a, b] = partBox(pl); return c[0] > a[0] && c[0] < b[0] && Math.abs(m.prisms[0].w0 - b[2]) < 1; });
  const drilled = plates.filter((pl) => pl.prisms[0].holes.length || magsOn(pl).length), holes = (pl) => pl.prisms[0].holes.length;
  if (drilled.length) {
    const lines = [];
    for (const pl of drilled) {
      const corners = jigs.flatMap((j) => j.use.filter((u) => (pl.plate === "top" ? u.startsWith("top") : u === "plates")).map((u) => ({ file: j.name, u })));
      const where = (c) => ({ plates: t("table.gdJigAll", { file: c.file }), top: t("table.gdJigAll", { file: c.file }), topFrontLeft: t("table.gdJigFL", { file: c.file }),
        topFrontRight: t("table.gdJigFR", { file: c.file }), topBack: t("table.gdJigBack", { file: c.file }) })[c.u];
      const [lo] = partBox(pl), mags = magsOn(pl);
      if (holes(pl)) lines.push(jigs.length ? t("table.gdPlateJig", { code: code(pl), what: names.get(pl).what, list: corners.map(where).join("; ") })
        : t("table.gdPlateFree", { code: code(pl), what: names.get(pl).what }));
      for (const m of mags) lines.push(t("table.gdPlateMagnet", { code: code(pl), x: num(centre(m)[0] - lo[0]), y: num(-B / 2 + P / 2 - lo[1]) }));
    }
    step("prep", t("table.gdTiPlates"), {
      text: [t("table.gdPlate0"), ...lines, t(jigs.length ? "table.gdPlate1" : "table.gdPlate1Free"), t("table.gdPlate2"),
        ...(!env.below && drilled.some((q) => q.plate === "top" && env.ov > 0) ? [t("table.gdPlate3", { ov: env.ov })] : []),
        ...(env.below ? [t("table.gdPlateBelow", { list: codes(plates.filter((q) => q.plate !== "bottom")) })] : [])],
      tools: ["table.toolSink", "table.toolClamps"], drills: [6.6],
      drawings: [...new Set(drilled.map((q) => `${q.cut.id} ${q.cut.a} ${q.cut.b} ${holes(q)}`))].map((k) => drilled.find((q) => `${q.cut.id} ${q.cut.a} ${q.cut.b} ${holes(q)}` === k)).map((q) => ({ kind: "sheet", part: q, codes: codes(drilled.filter((r) => `${r.cut.id} ${r.cut.a} ${r.cut.b} ${holes(r)}` === `${q.cut.id} ${q.cut.a} ${q.cut.b} ${holes(q)}`)) })),
      check: [t("table.ckPlates", { n: drilled.reduce((a, q) => a + holes(q), 0), codes: codes(drilled) })],
    });
  }
  const panels = parts.filter((q) => ["wall", "pane", "door"].includes(q.kind) || q.cut?.id === "cheek");
  if (panels.length) {
    const groups = [...new Set(panels.map((q) => `${q.cut.id} ${q.cut.a} ${q.cut.b} ${q.cut.t}`))].map((k) => panels.filter((q) => `${q.cut.id} ${q.cut.a} ${q.cut.b} ${q.cut.t}` === k));
    const acrylic = panels.some((q) => q.kind === "pane" || q.kind === "door"), wood = panels.some((q) => q.kind === "wall");
    step("prep", t("table.gdTiPanels"), {
      text: [t("table.gdPanel0"), ...(acrylic ? [t("table.gdPanelAcrylic")] : []), ...(wood ? [t("table.gdPanelWood")] : []),
        ...(has("door") ? [t("table.gdPanelDoor")] : []), ...(of("wood").some((q) => q.cut?.id === "cheek") ? [t("table.gdPanelCheek")] : []),
        ...(env.top_door === "double" && env.top || env.lowDoors && env.low_door === "double" ? [t("table.wkDoorPair")] : []),
        ...(env.shelf && env.low ? [t("table.gdPanelCable", { d: S.cable, z: 20 + S.cable / 2 })] : [])],
      tools: env.shelf && env.low ? ["table.toolHoleSaw"] : [],
      drills: [...(has("pane") || has("wall") ? [7] : []), ...(has("door") ? [6] : []), ...(rods.length ? [6.6] : [])],
      drawings: groups.map((g) => ({ kind: "sheet", part: g[0], codes: codes(g) })), check: [t("table.ckPanels", { codes: codes(panels) })],
    });
  }
  const handles = of("handle");
  if (handles.length) step("prep", t("table.gdTiInserts"), {
    text: [t("table.gdInsert1", { n: 2 * handles.length, k: handles.length }), t("table.gdInsert2"), t("table.gdInsert3")],
    tools: ["table.toolSolder"], need: [need("m5insert", "table.itInsert", 2 * handles.length)], check: [t("table.ckInserts", { n: 2 * handles.length })],
  });

  // ---- B: frame ----
  const fl = [-L / 2, -B / 2]; // the front left corner of the frame
  step("frame", t(env.base === "castors" ? "table.gdTiCastors" : "table.gdTiFeet"), {
    take: (q) => ["post", "castor", "foot"].includes(q.kind), omit: ["cap"],
    text: env.base === "castors" ? [t("table.gdCastor1", { list: codes(posts) }), t("table.gdCastor2")] : [t("table.gdFoot1", { list: codes(posts), h: hb }), t("table.gdFoot2")],
    // the front left foot and the post's lower end; the height beside it, from the floor to the post
    view: { focus: [[fl[0] - 110, fl[1] - 40, 0], [fl[0] + P + 110, fl[1] + P + 40, hb + 120]], dims: [dim([fl[0] - 25, fl[1], hb], [fl[0] - 25, fl[1], 0], hb)] },
    check: [t(env.base === "castors" ? "table.ckCastors" : "table.ckFeet", { h: hb })],
  });
  const box1 = (id) => id === "drawer" || id === "dry";
  for (let i = 0; i < env.levels.length; i++) {
    const first = i, l = env.levels[i];
    while (box1(l.id) && box1(env.levels[i + 1]?.id)) i++;
    const lv = env.levels.slice(first, i + 1).map((q, k) => ({ q, i: first + k }));
    const own = (q) => (q.kind === "beamX" || q.kind === "beamY" || q.kind === "bracket") && q.level >= first && q.level <= i;
    const mine = parts.filter(own), bs = mine.filter((q) => q.kind !== "bracket"), nBr = mine.length - bs.length;
    const z = (lvl) => lvl.z - hb, sides = (k) => bs.filter((q) => q.level === k);
    const text = [];
    if (l.x) {
      const s = sides(first), byPos = (pos) => s.filter((q) => names.get(q).code.endsWith(pos));
      text.push(t("table.gdFrame1", { front: codes(byPos(t("table.sfFront"))), back: codes(byPos(t("table.sfBack"))), left: codes(byPos("L")), right: codes(byPos("R")) }));
    } else text.push(t("table.gdSide1", { list: lv.map(({ q, i: k }) => t("table.gdSideBeam", { list: codes(sides(k)), z: num(z(q)) })).join("; ") }));
    if (l.id === "bottom") text.push(t("table.gdStand"));
    if (env.bracket) text.push(t("table.gdBracket1", { n: nBr }), t(l.x ? "table.gdBracket2" : "table.gdBracket2Side", { z: lv.map(({ q }) => num(z(q))).join("; ") }));
    else text.push(t("table.gdScrew1"), t("table.gdScrew2"));
    if (l.x) text.push(t("table.gdDiag", { d: num(Math.hypot(L, B)) }));
    text.push(t("table.gdTighten"));
    const top = Math.max(...lv.map(({ q }) => q.z + P));
    const title = l.x ? t("table.gdTiFrame", { f: first + 1, name: levelName(t, l) }) : lv.length > 1 ? t("table.gdTiSideBeams", { a: first + 1, b: i + 1 }) : t("table.gdTiSideBeam", { f: first + 1, name: levelName(t, l) });
    step("frame", title, {
      take: own, text,
      view: l.x
        ? { focus: [[fl[0] - 40, fl[1] - 40, Math.max(0, l.z - 260)], [fl[0] + 320, fl[1] + 320, top + 60]], dims: [dim([fl[0] - 4, fl[1] - 4, hb], [fl[0] - 4, fl[1] - 4, l.z], z(l))] }
        : { focus: [[fl[0] - 40, fl[1] - 40, lv[0].q.z - 120], [fl[0] + 60, B / 2 + 20, top + 80]], from: [-1, -0.45, 0.35], dims: lv.map(({ q }) => label([fl[0] - 2, fl[1] + 60, q.z + P / 2], `${num(z(q))} mm`)) },
      check: [l.x ? t("table.ckFrame", { f: first + 1, z: num(z(l)), d: num(Math.hypot(L, B)) }) : t("table.ckSide", { z: lv.map(({ q }) => num(z(q))).join("; ") })],
    });
    // the plate on this frame
    const pl = plates.find((q) => q.level >= first && q.level <= i);
    if (pl) {
      const zp = partBox(pl)[1][2], over = pl.plate === "top", brs = of("pbracket").filter((q) => q.level === pl.level), n = holes(pl);
      const lay = over ? (env.top ? t("table.gdPlateOnHood", { code: code(pl) }) : env.tx ? t("table.gdPlateOnWalls", { code: code(pl), ov: env.ov, tx: env.tx }) : t("table.gdPlateOn", { code: code(pl), ov: env.ov }))
        : t("table.gdPlateIn", { code: code(pl) });
      if (brs.length) {
        // screwed from below: brackets in the beams' inner slots, wood screws up into the plate; the table top keeps its two back bolts for the wall brackets
        const l = bracketScrew(env.tp);
        step("frame", t("table.gdTiPlate", { code: code(pl), what: names.get(pl).what }), {
          take: (q) => q === pl || brs.includes(q),
          text: [...(n ? [t(jigs.length ? "table.gdPbBackStrips" : "table.gdPbBackNuts")] : []), lay, ...(n ? [t("table.gdPbBackScrews", { l: plateScrew(env.tp) })] : []),
            t("table.gdPb1", { n: brs.length }), t("table.gdPb2"), t("table.gdPb3", { l }), t("table.gdPb4", { l })],
          tools: ["table.toolDriver"], drills: [2.5],
          // from below, inside the frame: the brackets at the front left corner, their middles 100 mm from the posts
          view: { focus: [[fl[0] - 20, fl[1] - 20, zp - 90], [fl[0] + 200, fl[1] + 200, zp + 10]], from: [0.75, 0.55, -0.6],
            dims: [dim([fl[0] + P, fl[1] + P + 2, zp - 36], [fl[0] + P + S.ph, fl[1] + P + 2, zp - 36], S.ph)] },
          check: [t("table.ckPlateBelow", { code: code(pl), n: brs.length, l })],
        });
        continue;
      }
      const t1 = jigs.length ? t("table.gdStrips") : t("table.gdNuts"), lines = [t1, lay];
      lines.push(t("table.gdPlateScrews", { l: plateScrew(env.tp) }));
      step("frame", t("table.gdTiPlate", { code: code(pl), what: names.get(pl).what }), {
        take: (q) => q === pl, text: lines,
        view: { focus: [[fl[0] - 40, fl[1] - 40 - (over ? env.ov : 0), zp - 120], [fl[0] + 260, fl[1] + 260, zp + 30]],
          dims: [dim([fl[0] + P, fl[1] + P / 2, zp + 1], [fl[0] + P + S.ph, fl[1] + P / 2, zp + 1], S.ph), dim([fl[0] + P / 2, fl[1] + P, zp + 1], [fl[0] + P / 2, fl[1] + P + S.ph, zp + 1], S.ph)] },
        check: [t("table.ckPlate", { code: code(pl), n: 8, l: plateScrew(env.tp) })],
      });
    }
  }

  // ---- C: pull-outs ----
  const fronts = parts.filter((q) => q.cut?.id === "drawerFront").sort((a, b) => partBox(b)[1][2] - partBox(a)[1][2]);
  const slidesStep = (kind, title) => {
    const sl = of("slide").filter((q) => q.of === kind);
    if (!sl.length) return;
    const zs = sl.map((q) => partBox(q)), zlo = Math.min(...zs.map((b) => b[0][2])), zhi = Math.max(...zs.map((b) => b[1][2]));
    step("pulls", title, {
      take: (q) => sl.includes(q),
      text: [t("table.gdSlide0"), t("table.gdSlide1", { n: 3 * sl.length }), t("table.gdSlide2"), t("table.gdSlide3")],
      omit: ["w35x12"],
      view: { focus: [[fl[0] - 20, fl[1] - 30, zlo - 60], [fl[0] + 340, fl[1] + 300, zhi + 60]], from: [0.35, -1, 0.42], dims: [label([fl[0] + P + 6, fl[1] + 2, (zlo + zhi) / 2], t("table.dimSlide"))] },
      check: [t("table.ckSlides", { n: sl.length / 2 })],
    });
  };
  const boxStep = (id, thick) => {
    const ps = parts.filter((q) => q.pull?.id === id && q.cut && q.cut.id !== "drawerFront");
    const bottom = ps.find((q) => q.cut.id === "drawerBottom"), sideL = ps.find((q) => q.cut.id === "drawerSide" && centre(q)[0] < 0), sideR = ps.find((q) => q.cut.id === "drawerSide" && centre(q)[0] > 0);
    const ends = ps.filter((q) => q.cut.id === "drawerEnd").sort((a, b) => centre(a)[1] - centre(b)[1]);
    const k = Number(id.replace(/\D/g, "")), zb = id.startsWith("dry") ? env.dryZ[k - 1] : env.drawerZ[k - 1], hp = id.startsWith("dry") ? 65 : env.drawerHp[k - 1];
    const bh = sideL.cut.b, rail = hp - 9, [lo, hi] = box(ps);
    const name = id.startsWith("dry") ? t("table.lvDry", { n: k }) : t("table.lvDrawer", { n: k });
    step("pulls", t("table.gdTiBox", { name }), {
      take: (q) => ps.includes(q),
      text: [t("table.gdBox1", { l: code(sideL), r: code(sideR), f: code(ends[0]), b: code(ends[1]) }), t("table.gdBox2", { e: S.tb / 2 }), t("table.gdBox3", { d: num(Math.hypot(env.wb, env.SL)) }),
        t(thick ? "table.gdBox4Thick" : "table.gdBox4", { code: code(bottom) }), t("table.gdBox5", { h: num(rail), s: num(rail - bottom.cut.t) }), t("table.gdBox6"), t("table.gdBox7")],
      tools: ["table.toolDriver", "table.toolMeasure"], drills: thick ? [2.5] : [2.5, 2], auto: true,
      need: [need("w4x40", "table.itWood40", thick ? 20 : 8), ...(thick ? [] : [need("w3x16", "table.itWood16", 12)]), need("w35x12", "table.itWood12", 6)],
      omit: ["w4x40", "w3x16", "w35x12", "w4x25"],
      drawings: [{ kind: "boxSide", part: sideL, rail: rail - bottom.cut.t, bottom: bottom.cut.t, code: `${code(sideL)}, ${code(sideR)}` }],
      view: { focus: [lo, hi], pull: env.SL, dims: [dim([lo[0] - 1, lo[1] + 40, zb + 9], [lo[0] - 1, lo[1] + 40, zb + hp], rail)] },
      check: [t("table.ckBox", { name, h: num(rail), d: num(Math.hypot(env.wb, env.SL)) })],
    });
    return { zb, bh, hp };
  };
  const frontStep = (front, first) => {
    const id = front.pull.id, handle = parts.find((q) => q.kind === "handle" && q.pull?.id === id), [lo, hi] = partBox(front), k = Number(id.replace(/\D/g, ""));
    const name = id.startsWith("dry") ? t("table.lvDry", { n: k }) : t("table.lvDrawer", { n: k }), g = handle.grip, x0 = (lo[0] + hi[0]) / 2, y = lo[1] - 2;
    const lowest = (env.fill || env.shelf) && Math.abs(lo[2] - env.zU) < 1e-6;
    const pos = first ? t(env.shelf ? "table.gdFrontShelf" : env.top_plate ? "table.gdFrontTop" : "table.gdFrontTopFrame") : t("table.gdFrontNext");
    step("pulls", t("table.gdTiFront", { name }), {
      take: (q) => q === front || q === handle,
      text: [t("table.gdFront0"), t("table.gdFront1", { code: code(front), pos, fs: env.fs }), ...(lowest ? [t("table.gdFrontLowest")] : []), t("table.gdFront2"),
        t("table.gdFront3", { z: num(g) }), t("table.gdFront4")],
      tools: ["table.toolClamps", "table.toolSpacer", "table.toolDriver"], drills: [5.5], omit: ["w4x40", "w3x16", "w35x12", "m5insert"],
      drawings: [{ kind: "front", part: front, grip: g, code: code(front) }],
      view: { focus: [[lo[0] + 0.25 * (hi[0] - lo[0]), lo[1] - 60, lo[2] - 40], [hi[0] - 0.25 * (hi[0] - lo[0]), hi[1] + 40, hi[2] + 40]], from: [-0.25, -1, 0.3], pull: front.pull.travel,
        // labels go to the left of a line's direction: the height's left of it, the hole distance's above the grip
        dims: [dim([x0 - 64, y, lo[2] + g], [x0 - 64, y, lo[2]], g), dim([x0 + 64, y - 30, lo[2] + g], [x0 - 64, y - 30, lo[2] + g], 128)] },
      check: [t("table.ckFront", { name, code: code(front), z: num(g) })],
    });
  };
  if (env.drawers || env.dry) {
    slidesStep("drawers", t("table.gdTiSlides"));
    slidesStep("dry", t("table.gdTiSlidesDry"));
    for (let k = 1; k <= env.drawers; k++) boxStep(`drawer${k}`, env.drawerBottom[k - 1] > S.tbb);
    for (let k = 1; k <= env.dry; k++) boxStep(`dry${k}`, true);
    fronts.forEach((f, i) => frontStep(f, i === 0));
    if (env.dry) step("pulls", t("table.gdTiDryFill"), {
      text: [t("table.stDryFill", { n: env.dryFit.count / env.dry, per: env.dryFit.per, rows: env.dryFit.rows, ...Object.fromEntries(["w", "d", "h"].map((key, j) => [key, S.dry.box[j]])) })],
      take: (q) => q.kind === "drybox", check: [t("table.ckDryFill", { n: env.dryFit.count })],
    });
    if (env.fil) step("pulls", t("table.gdTiFilFill"), {
      text: [t("table.stFilFill", { n: env.fil.count, per: env.fil.per, rows: env.fil.rows })],
      take: (q) => q.kind === "spool", check: [t("table.ckFilFill", { n: env.fil.count })],
    });
  }
  if (env.spools) {
    slidesStep("spools", t("table.gdTiSlidesSpools"));
    const ps = parts.filter((q) => q.pull?.id === "spools" && (q.cut || q.kind === "rod"));
    const cheeks = ps.filter((q) => q.cut?.id === "cheek"), strips = ps.filter((q) => q.cut?.id === "strip");
    step("pulls", t("table.gdTiSpoolBuild"), {
      take: (q) => ps.includes(q),
      text: [t("table.gdSpool1", { list: codes(strips), cheeks: codes(cheeks) }), t("table.gdSpool2", { n: rods.length }), t("table.gdSpool3"), t("table.gdSpool4")],
      tools: ["table.toolDriver"], drills: [2.5], need: [need("w35x12", "table.itWood12", 6)], view: { focus: box(ps, 30), pull: env.spools.slide, dims: [] }, check: [t("table.ckSpools", { n: rods.length })],
    });
    step("pulls", t("table.gdTiSpoolsIn"), { take: (q) => q.kind === "spool", text: [t("table.gdSpool5"), t("table.stSpools")], check: [t("table.ckSpoolsIn")] });
  }

  // ---- D: walls, panes, doors ----
  const sideOf = (q) => (q.cut.id === "paneRoof" ? 3 : q.prisms[0].axis === "x" ? (centre(q)[0] < 0 ? 0 : 1) : 2);
  for (const up of [false, true]) {
    const ps = parts.filter((q) => (q.kind === "wall" || q.kind === "pane") && centre(q)[2] > H === up).sort((a, b) => sideOf(a) - sideOf(b));
    for (const q of ps) {
      const pr = q.prisms[0], roof = q.cut.id === "paneRoof", wood = q.kind === "wall", screw = wood ? wallScrew(env.tw) : 16;
      // its holes: into posts (the outer slot, at heights above their lower ends) or beams (their middles)
      const holes = pr.holes.map((h) => (pr.axis === "x" ? { w: h.c[0], z: h.c[1] } : pr.axis === "y" ? { w: h.c[1], z: h.c[0] } : null)).filter(Boolean);
      const inPosts = holes.filter((h) => Math.abs(Math.abs(h.w) - (pr.axis === "x" ? env.PY : env.PX)) < 1e-6), zs = [...new Set(inPosts.map((h) => h.z - hb))].sort((a, b) => a - b);
      const text = roof
        ? [jigs.length ? t("table.gdStrips") : t("table.gdNuts"), t("table.gdRoof", { code: code(q) })]
        : [t("table.gdPanelNuts", { post: zs.length, z: zs.map(num).join("; "), beam: holes.length - inPosts.length, n: holes.length }),
          t(wood ? "table.gdPanelOnWood" : "table.gdPanelOn", { code: code(q), l: screw }), ...(sideOf(q) === 2 && !roof ? [t("table.gdPanelBack")] : []),
          ...(wood && env.tw === 3 ? [t("table.stWallsWhite")] : []), ...(!wood ? [t("table.gdPanelFilm")] : [])];
      const [lo, hi] = partBox(q);
      step("shell", t("table.gdTiPanel", { code: code(q), what: names.get(q).what }), {
        take: (r) => r === q, text, view: { focus: [lo, hi], from: sideOf(q) === 1 ? [0.6, -1, 0.35] : sideOf(q) === 2 ? [-0.5, 1, 0.45] : roof ? [-0.55, -1, 0.9] : null, dims: [] },
        check: [t("table.ckPanel", { code: code(q), n: holes.length || pr.holes.length })],
      });
    }
  }
  for (const which of ["low", "top"]) {
    const doors = of("door").filter((q) => q.door.id === which);
    if (!doors.length) continue;
    const up = which === "top", hingesPost = of("hinge").filter((q) => !q.door && (q.prisms[0].w0 > H) === up), hingesDoor = of("hinge").filter((q) => q.door?.id === which);
    const zs = [...new Set(hingesPost.map((q) => q.prisms[0].w0 - hb))].sort((a, b) => a - b), handles = of("handle").filter((q) => q.door?.id === which), mags = of("magnet").filter((q) => q.door_of === which);
    const where = up ? t("table.whUpper") : t("table.whLower");
    const tape = Math.ceil(doors.reduce((a, d) => a + 2 * (d.cut.a + d.cut.b), 0) / 500) / 2;
    step("shell", t("table.gdTiTape", { where }), { text: [t("table.stDoors", { d: S.gd })], need: [need("tape", "table.itTape", tape, { d: S.gd }, "m")], check: [t("table.ckTape", { d: S.gd })] });
    const [hl, hh] = box(hingesPost, 30);
    step("shell", t("table.gdTiHinges", { where }), {
      take: (q) => hingesPost.includes(q), auto: false, text: [t("table.gdHinge1", { n: hingesPost.length, z: zs.map(num).join("; ") }), t("table.gdHinge2")],
      need: [need("hinge", "table.itHinge", hingesPost.length, { t: env.ta }), need("m6x20p", "table.itPrintM6", hingesPost.length), need("m6nut", "table.itNutM6", hingesPost.length)],
      view: { focus: [hl, [hh[0], hh[1], Math.min(hh[2], hl[2] + 500)]], dims: [dim([fl[0] - 4, fl[1] - 4, hb], [fl[0] - 4, fl[1] - 4, hb + zs[0]], zs[0])] },
      check: [t("table.ckHinges", { z: zs.map(num).join("; ") })],
    });
    const [dl, dh] = box(doors);
    step("shell", t("table.gdTiHang", { where }), {
      take: (q) => doors.includes(q) || hingesDoor.includes(q), auto: false,
      text: [t(doors.length > 1 ? "table.gdHang1" : "table.gdHang1One", { list: codes(doors) }), t("table.stHang"), t("table.gdHang2")],
      need: [need("m5x20", "table.itHingeScrew", 2 * hingesDoor.length), need("m5x70", "table.itPin", hingesDoor.length), need("m5lock", "table.itLock", 3 * hingesDoor.length), need("m5w", "table.itWasherM5", 4 * hingesDoor.length)],
      view: { focus: [dl, dh], dims: [] }, check: [t("table.ckHang", { list: codes(doors) })],
    });
    if (handles.length) step("shell", t("table.gdTiDoorHandles", { where }), {
      take: (q) => handles.includes(q), auto: false, text: [t("table.stDoorHandle")],
      need: [need("handle", "table.itHandle", handles.length), need("m5x16", "table.itDoorHandleScrew", 2 * handles.length), need("m5w", "table.itWasherM5", 2 * handles.length)],
      view: { focus: box(handles, 120), from: [-0.3, -1, 0.25], dims: [] }, check: [t("table.ckDoorHandles", { n: handles.length })],
    });
    const through = mags.filter((q) => q.through).length;
    step("shell", t("table.gdTiMagnets", { where }), {
      take: (q) => mags.includes(q), auto: false, text: [t("table.gdMagnet1"), t("table.gdMagnet2"), t("table.gdMagnet3", { l: magnetScrew(env.tp) }), t("table.gdMagnet4")],
      need: [need("magnetholder", "table.itMagnetHolder", mags.length), need("magnet10", "table.itMagnet", mags.length), need("washer18", "table.itCatch", mags.length),
        ...(mags.length - through ? [need("m6x20p", "table.itPrintM6", mags.length - through)] : []), ...(through ? [need(`m6mag ${magnetScrew(env.tp)}`, "table.itMagnetScrew", through, { l: magnetScrew(env.tp) })] : []), need("m6nut", "table.itNutM6", mags.length)],
      view: { focus: box(mags, 140), dims: [] }, check: [t("table.ckMagnets", { n: mags.length })],
    });
  }

  // ---- E: finish ----
  step("finish", t("table.gdTiFinish"), {
    text: [t(env.base === "castors" ? "table.gdFinishCastors" : "table.gdFinishFeet"), ...(!env.top && !env.top_plate ? [t("table.gdFinishCaps")] : []), t("table.gdFinish1"),
      ...(env.drawers + env.dry + (env.spools ? 1 : 0) ? [t("table.gdFinish2")] : []), ...(env.tip !== null && !env.anchor ? [t("table.gdFinishTip", { f: env.tip })] : [])],
    tools: env.base === "castors" ? [] : ["table.toolLevel"], need: !env.top && !env.top_plate ? [need("cap", "table.itCap", posts.length)] : [], check: [t("table.ckFinish")],
  });
  // the wall brackets: on the uppermost surface's back screws, then to the wall
  const anchors = of("anchor");
  if (anchors.length) {
    const l = anchorScrew(env), on = env.top ? "table.gdAnchorRoof" : env.top_plate ? "table.gdAnchorTop" : "table.gdAnchorFrame", [lo, hi] = box(anchors);
    step("finish", t("table.gdTiAnchor"), {
      take: (q) => anchors.includes(q),
      text: [t("table.gdAnchor1", { g: Math.round(env.gap) }), t(on, { l, x: S.ph }), t("table.gdAnchor2"), t("table.gdAnchor3"), t("table.gdFinishAnchor")],
      tools: ["table.toolWallDrill"],
      // the gap to the wall, beside the right bracket on the surface
      view: { focus: [[hi[0] - 160, lo[1] - 140, lo[2] - 120], [hi[0] + 120, hi[1] + 40, hi[2] + 40]], from: [0.45, -1, 0.6],
        dims: env.gap > 0 ? [dim([hi[0] + 20, hi[1] - env.gap, lo[2] + 2], [hi[0] + 20, hi[1], lo[2] + 2], env.gap)] : [] },
      check: [t("table.ckAnchor", { n: anchors.length })],
    });
  }

  // the tools of all steps, into the first one
  const tools = [...new Set(["table.toolHex", ...steps.flatMap((s) => s.tools)])], drills = [...new Set(steps.flatMap((s) => s.drills))].sort((a, b) => b - a);
  steps[0].lead = t("table.gdTools0");
  steps[0].items = [...tools.map((k) => t(k)), ...(drills.length ? [t("table.toolDrills", { list: drills.map((d) => t.num(d)).join(", ") })] : [])];
  steps[0].check = [t("table.ckTools")];
  return steps;
}

// what a step needs from the shopping list: its parts' screws, nuts and bought parts (less `omit`), and its own `need` rows
const SHEETS = /^(plate|plateNotched|paneSide|paneBack|paneRoof|door|drawerFront|drawerBottom|drawerSide|drawerEnd|cheek|strip|wallboard) /;
export const needRows = (env, step) => [
  ...(step.auto ? shoppingList(env, step.add).flatMap((g) => g.rows).filter((r) => r.id !== "profile" && !SHEETS.test(r.id) && !step.omit.includes(r.id)) : []), ...step.need];
// a step's "you need": the named parts with their codes, then the rows
export function needLines(t, env, step, names) {
  const groups = new Map();
  for (const p of step.add.filter((q) => names.has(q))) {
    const { size, code } = names.get(p), key = `${p.kind.startsWith("beam") ? "beam" : p.kind}|${p.cut?.id ?? ""}|${size}`;
    if (!groups.has(key)) groups.set(key, { size, kind: p.kind, cut: p.cut?.id, list: [] });
    groups.get(key).list.push(code);
  }
  const kindName = (g) => ({ post: t("table.cutPost"), beamX: t("table.wdBeam"), beamY: t("table.wdBeam"), plate: t("table.wdPlate") })[g.kind] ?? ({
    drawerFront: t("table.wdFront"), drawerBottom: t("table.wdBottom"), drawerSide: t("table.wdSide"), drawerEnd: t("table.wdEnd"), cheek: t("table.wdCheek"), strip: t("table.wdStrip"),
    paneSide: t("table.wdPane"), paneBack: t("table.wdPane"), paneRoof: t("table.wdPane"), wallSide: t("table.wdWall"), wallBack: t("table.wdWall"), door: t("table.wdDoor"),
  })[g.cut] ?? "";
  const named = [...groups.values()].map((g) => t("table.needNamed", { n: g.list.length, what: kindName(g), size: g.size, list: g.list.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(", ") }));
  return [...named, ...needRows(env, step).map((r) => (r.unit === "m" ? `${rowCount(t, r)} ${rowName(t, r)}` : `${rowCount(t, r)} × ${rowName(t, r)}`))];
}
