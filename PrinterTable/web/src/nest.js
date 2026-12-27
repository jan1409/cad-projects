// Cutting plans for many tables at once (Jan, 2026-12-27): profile pieces onto bars of several stock lengths, boards and
// panes onto sheets in guillotine cuts (every cut runs from edge to edge of the piece of board it splits, as with a track
// saw or a table saw). Leftovers from earlier work are used first, at no cost. Pure functions without texts;
// node/list_test.mjs checks that every piece is placed once, inside its bar or sheet, without overlaps, and that the
// recorded cuts free every piece in their order.

const EPS = 1e-6;
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
// what a piece of stock costs: its price, else the others' median price per mm (per mm² for sheets) times its size, else its size
function costOf(items, size) {
  const priced = items.filter((s) => s.price > 0), rate = priced.length ? median(priced.map((s) => s.price / size(s))) : 1;
  return (s) => (s.rest ? 0 : s.price > 0 ? s.price : size(s) * rate);
}

// ---------- bars ----------
// pieces: [{len, …}]; stock: [{len, price}]; rests: [{len, n}] (bar pieces in store, used first); kerf: the saw blade;
// trim: what is cut off a new bar's end first (its kerf included). → {bars: [{len, price, rest, pieces, used, left}],
// bought: [{len, price, n}], cost, unplaced: [pieces], unused: [rests left over]}. left: the bar's rest after the last cut.
export function barPlan(pieces, { stock, rests = [], kerf = 3, trim = 0 }) {
  const items = [...pieces].sort((a, b) => b.len - a.len);
  const start = (bar) => (bar.rest ? 0 : trim);
  const used = (bar) => (bar.pieces.length ? start(bar) + bar.pieces.reduce((s, p) => s + p.len, 0) + kerf * (bar.pieces.length - 1) : 0);
  const room = (bar) => bar.len - used(bar) - (bar.pieces.length ? kerf : start(bar)); // the longest piece that still fits
  const restBars = rests.flatMap((r) => Array.from({ length: Math.max(0, Math.round(r.n ?? 1)) }, () => ({ len: r.len, price: 0, rest: true, pieces: [] })))
    .sort((a, b) => a.len - b.len);
  const left = [];
  for (const p of items) { // best fit into the rests
    let best = null;
    for (const b of restBars) if (room(b) >= p.len - EPS && (!best || room(b) < room(best))) best = b;
    if (best) best.pieces.push(p);
    else left.push(p);
  }
  const types = stock.filter((s) => s.len > 0).sort((a, b) => a.len - b.len), cost = costOf(types, (s) => s.len);
  const fitsType = (s, l) => s.len - trim >= l - EPS;
  const unplaced = left.filter((p) => !types.some((s) => fitsType(s, p.len))), todo = left.filter((p) => !unplaced.includes(p));
  let best = null;
  const total = (bars) => bars.reduce((s, b) => s + cost(b), 0);
  for (const open of types.filter((s) => !todo.length || fitsType(s, todo[0].len))) for (const rule of ["first", "best"]) {
    const bars = [];
    for (const p of todo) {
      let at = null;
      for (const b of bars) if (room(b) >= p.len - EPS && (!at || (rule === "best" && room(b) < room(at)))) { at = b; if (rule === "first") break; }
      if (at) at.pieces.push(p);
      else bars.push({ len: open.len, price: open.price, rest: false, pieces: [p] });
    }
    // empty the emptiest bar into the others while that works
    for (let again = true; again && bars.length > 1;) {
      again = false;
      const order = [...bars].sort((a, b) => used(a) - used(b)), from = order[0], others = order.slice(1);
      const tryBars = others.map((b) => ({ b, pieces: [...b.pieces] }));
      const fake = (o) => ({ len: o.b.len, rest: false, pieces: o.pieces });
      let ok = true;
      for (const p of [...from.pieces].sort((a, b) => b.len - a.len)) {
        let at = null;
        for (const o of tryBars) if (room(fake(o)) >= p.len - EPS && (!at || room(fake(o)) < room(fake(at)))) at = o;
        if (!at) { ok = false; break; }
        at.pieces.push(p);
      }
      if (ok) {
        for (const o of tryBars) o.b.pieces = o.pieces;
        bars.splice(bars.indexOf(from), 1);
        again = true;
      }
    }
    // each bar as the cheapest stock length that holds it
    for (const b of bars) {
      const need = used(b), fit = types.filter((s) => s.len >= need - EPS).sort((x, y) => cost(x) - cost(y) || x.len - y.len)[0];
      b.len = fit.len;
      b.price = fit.price;
    }
    const c = total(bars), spare = Math.max(0, ...bars.map((b) => b.len - used(b)));
    if (!best || c < best.c - EPS || (Math.abs(c - best.c) < EPS && (bars.length < best.bars.length || (bars.length === best.bars.length && spare > best.spare))))
      best = { c, bars, spare };
  }
  const bars = [...restBars.filter((b) => b.pieces.length), ...(best?.bars ?? [])].map((b) => {
    const u = used(b);
    return { len: b.len, price: b.price, rest: b.rest, pieces: b.pieces, used: u, left: Math.max(0, b.len - u - kerf) };
  });
  const bought = [];
  for (const b of bars.filter((q) => !q.rest)) {
    const row = bought.find((q) => q.len === b.len);
    if (row) row.n++;
    else bought.push({ len: b.len, price: b.price, n: 1 });
  }
  const unused = [];
  for (const b of restBars.filter((q) => !q.pieces.length)) {
    const row = unused.find((q) => q.len === b.len);
    if (row) row.n++;
    else unused.push({ len: b.len, n: 1 });
  }
  return { bars, bought: bought.sort((a, b) => a.len - b.len), cost: best?.c ?? 0, unplaced, unused };
}

// ---------- sheets ----------
// pieces: [{a, b, fixed, …}]: a runs along the grain; fixed: it must keep the grain's direction (only if grain).
// stock: [{w, h, price}] (the grain along w); rests: [{w, h, n}] (offcuts in store, edges already clean: no trim).
// → {sheets: [{w, h, price, rest, trim, placed: [{piece, x, y, w, h, turned}], cuts: [{x1, y1, x2, y2}], offcuts: [{x, y, w, h}]}],
// bought: [{w, h, price, n}], cost, unplaced, unused}. A cut is the kerf's middle line; the cuts are listed in an order that
// can be sawn: each runs across a piece of board that the earlier cuts (or the sheet's edges) have made. edge: the rest beside
// the piece is narrower than the blade, so the cut only trims the piece to size.
const SORTS = [
  (p, q) => q.a * q.b - p.a * p.b,
  (p, q) => Math.max(q.a, q.b) - Math.max(p.a, p.b) || q.a * q.b - p.a * p.b,
  (p, q) => q.a - p.a || q.b - p.b,
  (p, q) => q.a + q.b - (p.a + p.b),
];
const SPLITS = ["short", "long", "area"];

// where a piece goes: best short side fit, best area fit, best long side fit (Jylänki's guillotine scores)
const SCORES = {
  short: (f, w, h) => [Math.min(f.w - w, f.h - h), Math.max(f.w - w, f.h - h)],
  area: (f, w, h) => [f.w * f.h - w * h, Math.min(f.w - w, f.h - h)],
  long: (f, w, h) => [Math.max(f.w - w, f.h - h), Math.min(f.w - w, f.h - h)],
};
function packRun(items, { open, extra, kerf, trim, grain, split, score = "short" }) {
  const rate = SCORES[score];
  const sheets = extra.map((r) => newSheet(r, 0, true)), unplaced = [];
  function newSheet(s, m, rest = false) {
    return { w: s.w, h: s.h, price: rest ? 0 : s.price, rest, trim: m, placed: [], cuts: [], free: [{ x: m, y: m, w: s.w - 2 * m, h: s.h - 2 * m }] };
  }
  const turns = (p) => (grain && p.fixed ? [[p.a, p.b, false]] : Math.abs(p.a - p.b) < EPS ? [[p.a, p.b, false]] : [[p.a, p.b, false], [p.b, p.a, true]]);
  const fitIn = (sheet, p) => {
    let best = null;
    for (const f of sheet.free) for (const [w, h, turned] of turns(p)) {
      if (w > f.w + EPS || h > f.h + EPS) continue;
      const [s1, s2] = rate(f, w, h);
      if (!best || s1 < best.s1 - EPS || (Math.abs(s1 - best.s1) < EPS && s2 < best.s2)) best = { f, w, h, turned, s1, s2 };
    }
    return best;
  };
  const place = (sheet, at, piece) => {
    const { f, w, h, turned } = at, wl = f.w - w, hl = f.h - h, k = kerf;
    sheet.free.splice(sheet.free.indexOf(f), 1);
    sheet.placed.push({ piece, x: f.x, y: f.y, w, h, turned });
    const across = split === "short" ? wl <= hl : split === "long" ? wl > hl : Math.max(f.w * hl, wl * h) >= Math.max(wl * f.h, w * hl);
    const add = (r) => { if (r.w > EPS && r.h > EPS) sheet.free.push(r); };
    // a rest narrower than the blade goes to dust: that cut only trims the piece (edge)
    const cut = (c, rest) => sheet.cuts.push(rest < k - EPS ? { ...c, edge: true } : c);
    if (across) { // first along the whole width of the board, then the piece off its strip
      if (hl > EPS) { cut({ x1: f.x, y1: f.y + h + k / 2, x2: f.x + f.w, y2: f.y + h + k / 2 }, hl); add({ x: f.x, y: f.y + h + k, w: f.w, h: hl - k }); }
      if (wl > EPS) { cut({ x1: f.x + w + k / 2, y1: f.y, x2: f.x + w + k / 2, y2: f.y + h }, wl); add({ x: f.x + w + k, y: f.y, w: wl - k, h }); }
    } else {
      if (wl > EPS) { cut({ x1: f.x + w + k / 2, y1: f.y, x2: f.x + w + k / 2, y2: f.y + f.h }, wl); add({ x: f.x + w + k, y: f.y, w: wl - k, h: f.h }); }
      if (hl > EPS) { cut({ x1: f.x, y1: f.y + h + k / 2, x2: f.x + w, y2: f.y + h + k / 2 }, hl); add({ x: f.x, y: f.y + h + k, w, h: hl - k }); }
    }
  };
  for (const p of items) {
    let best = null, on = null;
    for (const s of sheets) {
      const at = fitIn(s, p);
      if (at && (!best || at.s1 < best.s1 - EPS || (Math.abs(at.s1 - best.s1) < EPS && at.s2 < best.s2))) { best = at; on = s; }
    }
    if (!best && open) {
      const s = newSheet(open, trim), at = fitIn(s, p);
      if (at) { sheets.push(s); best = at; on = s; }
    }
    if (best) place(on, best, p);
    else unplaced.push(p);
  }
  return { sheets, unplaced };
}

export function sheetPlan(pieces, { stock, rests = [], kerf = 4, trim = 10, grain = true, keep = 100 }) {
  const types = stock.filter((s) => s.w > 2 * trim && s.h > 2 * trim), cost = costOf(types, (s) => s.w * s.h);
  const extra = rests.flatMap((r) => Array.from({ length: Math.max(0, Math.round(r.n ?? 1)) }, () => ({ w: r.w, h: r.h, price: 0 })));
  const fitsSheet = (s, p, m) => [[p.a, p.b], ...(grain && p.fixed ? [] : [[p.b, p.a]])].some(([w, h]) => w <= s.w - 2 * m + EPS && h <= s.h - 2 * m + EPS);
  const unplaced = pieces.filter((p) => !types.some((s) => fitsSheet(s, p, trim)) && !extra.some((s) => fitsSheet(s, p, 0)));
  const todo = pieces.filter((p) => !unplaced.includes(p));
  const total = (run) => run.sheets.reduce((s, q) => s + (q.placed.length ? cost(q) : 0), 0);
  const spare = (run) => Math.max(0, ...run.sheets.filter((q) => q.placed.length).at(-1)?.free.map((f) => f.w * f.h) ?? [0]);
  let best = null;
  // the orders to try: the fixed ones, then the area order shuffled a little (seeded: the same plan every time)
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const orders = SORTS.map((o) => [...todo].sort(o));
  const shuffles = Math.max(6, Math.min(40, Math.round(3000 / Math.max(1, todo.length))));
  for (let k = 0; k < shuffles; k++) orders.push(todo.map((p) => [p, p.a * p.b * (0.7 + 0.6 * rnd())]).sort((x, y) => y[1] - x[1]).map(([p]) => p));
  const tryRun = (open, items, split, score) => {
    const run = packRun(items, { open, extra, kerf, trim, grain, split, score });
    if (run.unplaced.length) return; // this sheet size cannot take every piece
    // each bought sheet as the cheapest size that holds its pieces alone
    for (const [i, s] of run.sheets.entries()) {
      if (s.rest || !s.placed.length) continue;
      for (const t of types.filter((q) => cost(q) < cost(s) - EPS).sort((x, y) => cost(x) - cost(y))) {
        const mine = s.placed.map((q) => q.piece);
        const again = SORTS.flatMap((o) => SPLITS.map((sp) => packRun([...mine].sort(o), { open: t, extra: [], kerf, trim, grain, split: sp })))
          .find((r) => !r.unplaced.length && r.sheets.length === 1);
        if (again) { run.sheets[i] = again.sheets[0]; break; }
      }
    }
    const c = total(run), n = run.sheets.filter((q) => !q.rest && q.placed.length).length, sp = spare(run);
    if (!best || c < best.c - EPS || (Math.abs(c - best.c) < EPS && (n < best.n || (n === best.n && sp > best.sp)))) best = { c, n, sp, run };
  };
  for (const open of types.length ? types : [null]) for (const [k, items] of orders.entries())
    for (const split of SPLITS) for (const score of k < SORTS.length ? Object.keys(SCORES) : ["short", "area"]) tryRun(open, items, split, score);
  const sheets = (best?.run.sheets ?? []).filter((s) => s.placed.length).map((s) => ({
    w: s.w, h: s.h, price: s.price, rest: s.rest, trim: s.trim, placed: s.placed, cuts: s.cuts,
    offcuts: s.free.filter((f) => Math.min(f.w, f.h) >= keep).sort((p, q) => q.w * q.h - p.w * p.h),
  }));
  const bought = [];
  for (const s of sheets.filter((q) => !q.rest)) {
    const row = bought.find((q) => q.w === s.w && q.h === s.h);
    if (row) row.n++;
    else bought.push({ w: s.w, h: s.h, price: s.price, n: 1 });
  }
  const usedRests = sheets.filter((s) => s.rest), unused = [];
  const pool = [...extra];
  for (const s of usedRests) pool.splice(pool.findIndex((r) => r.w === s.w && r.h === s.h), 1);
  for (const r of pool) {
    const row = unused.find((q) => q.w === r.w && q.h === r.h);
    if (row) row.n++;
    else unused.push({ w: r.w, h: r.h, n: 1 });
  }
  return { sheets, bought, cost: best?.c ?? 0, unplaced: best ? unplaced : [...unplaced, ...todo], unused };
}
