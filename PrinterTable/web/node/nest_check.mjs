// Checks of the cutting plans (src/nest.js), used by node/list_test.mjs and runnable alone: random pieces onto bars and
// sheets. A plan passes when every piece is placed exactly once (or named as unplaced), inside its bar or sheet's usable
// area, with a kerf between neighbours; fixed pieces keep the grain; and the recorded cuts, in their order, each run across a
// whole piece of board without touching a piece, and end with every piece on its own.
import { barPlan, sheetPlan } from "../src/nest.js";

const EPS = 1e-6;

export function checkBars(plan, pieces, { kerf, trim }) {
  const errs = [], seen = new Set();
  for (const b of plan.bars) {
    const start = b.rest ? 0 : trim, need = start + b.pieces.reduce((s, p) => s + p.len, 0) + kerf * (b.pieces.length - 1);
    if (need > b.len + EPS) errs.push(`bar ${b.len}: ${need} mm of pieces`);
    if (Math.abs(need - b.used) > EPS) errs.push(`bar ${b.len}: used ${b.used} instead of ${need}`);
    for (const p of b.pieces) {
      if (seen.has(p)) errs.push("a piece twice");
      seen.add(p);
    }
  }
  for (const p of plan.unplaced) {
    if (seen.has(p)) errs.push("an unplaced piece is placed");
    seen.add(p);
  }
  if (seen.size !== pieces.length || pieces.some((p) => !seen.has(p))) errs.push(`${seen.size} of ${pieces.length} pieces`);
  const bought = plan.bars.filter((b) => !b.rest).length, counted = plan.bought.reduce((s, r) => s + r.n, 0);
  if (bought !== counted) errs.push(`bought ${counted}, bars ${bought}`);
  return errs;
}

// cuts in order: a cut must lie wholly inside one current piece of board and run from one of its edges to the other
export function checkSheet(sheet, { kerf, grain }) {
  const errs = [], m = sheet.trim, k = kerf;
  const area = { x: m, y: m, w: sheet.w - 2 * m, h: sheet.h - 2 * m };
  for (const q of sheet.placed) {
    if (q.x < area.x - EPS || q.y < area.y - EPS || q.x + q.w > area.x + area.w + EPS || q.y + q.h > area.y + area.h + EPS) errs.push(`piece outside ${q.x},${q.y}`);
    const [a, b] = [q.piece.a, q.piece.b];
    const sizeOk = q.turned ? Math.abs(q.w - b) < EPS && Math.abs(q.h - a) < EPS : Math.abs(q.w - a) < EPS && Math.abs(q.h - b) < EPS;
    if (!sizeOk) errs.push("piece size");
    if (grain && q.piece.fixed && q.turned) errs.push("a fixed piece turned");
  }
  for (let i = 0; i < sheet.placed.length; i++) for (let j = i + 1; j < sheet.placed.length; j++) {
    const p = sheet.placed[i], q = sheet.placed[j];
    const gapX = Math.max(q.x - (p.x + p.w), p.x - (q.x + q.w)), gapY = Math.max(q.y - (p.y + p.h), p.y - (q.y + q.h));
    if (gapX < k - EPS && gapY < k - EPS) errs.push(`pieces ${i} and ${j} closer than the kerf`);
  }
  // saw: boards are rectangles; each cut splits one board into two
  let boards = [area];
  for (const [n, c] of sheet.cuts.entries()) {
    const vertical = Math.abs(c.x1 - c.x2) < EPS;
    if (c.edge) { // trims a board's far edge: the kerf's near side lies inside the board, its middle within half a kerf of the edge
      const at = boards.findIndex((r) => vertical
        ? Math.abs(Math.min(c.y1, c.y2) - r.y) < EPS && Math.abs(Math.max(c.y1, c.y2) - (r.y + r.h)) < EPS && c.x1 - k / 2 > r.x + EPS && c.x1 - k / 2 < r.x + r.w - EPS && c.x1 + k / 2 >= r.x + r.w - EPS
        : Math.abs(Math.min(c.x1, c.x2) - r.x) < EPS && Math.abs(Math.max(c.x1, c.x2) - (r.x + r.w)) < EPS && c.y1 - k / 2 > r.y + EPS && c.y1 - k / 2 < r.y + r.h - EPS && c.y1 + k / 2 >= r.y + r.h - EPS);
      if (at < 0) { errs.push(`edge cut ${n + 1} does not trim a board`); continue; }
      const r = boards[at];
      boards[at] = vertical ? { ...r, w: c.x1 - k / 2 - r.x } : { ...r, h: c.y1 - k / 2 - r.y };
      continue;
    }
    const at = boards.findIndex((r) => vertical
      ? c.x1 > r.x + EPS && c.x1 < r.x + r.w - EPS && Math.abs(Math.min(c.y1, c.y2) - r.y) < EPS && Math.abs(Math.max(c.y1, c.y2) - (r.y + r.h)) < EPS
      : c.y1 > r.y + EPS && c.y1 < r.y + r.h - EPS && Math.abs(Math.min(c.x1, c.x2) - r.x) < EPS && Math.abs(Math.max(c.x1, c.x2) - (r.x + r.w)) < EPS);
    if (at < 0) { errs.push(`cut ${n + 1} does not run across a board`); continue; }
    const r = boards[at];
    for (const q of sheet.placed) {
      const hit = vertical ? c.x1 > q.x - k / 2 + EPS && c.x1 < q.x + q.w + k / 2 - EPS && q.y < r.y + r.h - EPS && q.y + q.h > r.y + EPS
        : c.y1 > q.y - k / 2 + EPS && c.y1 < q.y + q.h + k / 2 - EPS && q.x < r.x + r.w - EPS && q.x + q.w > r.x + EPS;
      if (hit) errs.push(`cut ${n + 1} touches a piece`);
    }
    boards.splice(at, 1, ...(vertical
      ? [{ x: r.x, y: r.y, w: c.x1 - k / 2 - r.x, h: r.h }, { x: c.x1 + k / 2, y: r.y, w: r.x + r.w - c.x1 - k / 2, h: r.h }]
      : [{ x: r.x, y: r.y, w: r.w, h: c.y1 - k / 2 - r.y }, { x: r.x, y: c.y1 + k / 2, w: r.w, h: r.y + r.h - c.y1 - k / 2 }]).filter((b) => b.w > EPS && b.h > EPS));
  }
  // every piece alone on a board, flush with its lower left corner
  for (const q of sheet.placed) {
    const holds = boards.filter((r) => q.x >= r.x - EPS && q.y >= r.y - EPS && q.x + q.w <= r.x + r.w + EPS && q.y + q.h <= r.y + r.h + EPS);
    if (holds.length !== 1) { errs.push("piece not on one board"); continue; }
    const r = holds[0], others = sheet.placed.filter((o) => o !== q && o.x >= r.x - EPS && o.y >= r.y - EPS && o.x + o.w <= r.x + r.w + EPS && o.y + o.h <= r.y + r.h + EPS);
    if (others.length) errs.push("pieces share a board after the last cut");
  }
  return errs;
}

export function checkSheets(plan, pieces, opts) {
  const errs = [], seen = new Set();
  for (const s of plan.sheets) {
    errs.push(...checkSheet(s, opts));
    for (const q of s.placed) {
      if (seen.has(q.piece)) errs.push("a piece twice");
      seen.add(q.piece);
    }
  }
  for (const p of plan.unplaced) seen.add(p);
  if (seen.size !== pieces.length || pieces.some((p) => !seen.has(p))) errs.push(`${seen.size} of ${pieces.length} pieces`);
  return errs;
}

// random runs (alone: node node/nest_check.mjs [runs])
export function randomRuns(runs = 200, seed = 7) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const errs = [];
  for (let r = 0; r < runs; r++) {
    const kerf = [3, 4][r % 2], trim = [0, 10][(r >> 1) % 2];
    const bars = Array.from({ length: 2 + Math.floor(rnd() * 40) }, () => ({ len: Math.round(200 + rnd() * 1800) }));
    const stock = [{ len: 2000, price: rnd() < 0.5 ? null : 20 }, { len: 3000, price: 27 }, { len: 6000, price: rnd() < 0.3 ? null : 50 }];
    const rests = rnd() < 0.5 ? [{ len: 900, n: 2 }, { len: 1500, n: 1 }] : [];
    const bp = barPlan(bars, { stock, rests, kerf, trim });
    errs.push(...checkBars(bp, bars, { kerf, trim }).map((e) => `bars run ${r}: ${e}`));
    const grain = rnd() < 0.7;
    const sheets = Array.from({ length: 1 + Math.floor(rnd() * 30) }, () => ({ a: Math.round(80 + rnd() * 1100), b: Math.round(60 + rnd() * 700), fixed: rnd() < 0.5 }));
    const srests = rnd() < 0.5 ? [{ w: 900, h: 600, n: 1 }] : [];
    const sp = sheetPlan(sheets, { stock: [{ w: 2500, h: 1250, price: rnd() < 0.5 ? 60 : null }, { w: 1250, h: 1250, price: 35 }], rests: srests, kerf, trim, grain });
    errs.push(...checkSheets(sp, sheets, { kerf, grain }).map((e) => `sheets run ${r}: ${e}`));
    if (sp.unplaced.length) errs.push(`sheets run ${r}: ${sp.unplaced.length} unplaced`);
  }
  return errs;
}

if (import.meta.url === `file:///${process.argv[1].replaceAll("\\", "/")}` || process.argv[1]?.endsWith("nest_check.mjs")) {
  const t0 = Date.now(), errs = randomRuns(Number(process.argv[2]) || 200);
  console.log(errs.length ? errs.slice(0, 20).join("\n") : `nest ok (${Date.now() - t0} ms)`);
  process.exitCode = errs.length ? 1 : 0;
}
