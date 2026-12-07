// Vector shapes for stamps and vector textures: SVG path data -> closed polylines -> a signed-distance raster, from
// which a height profile with a bevelled edge is sampled (stamp.js, patterns.js). Pure JavaScript, page workers and
// Node alike, resolution independent (the raster is made for the size a shape is used at).
//
// Polylines are Float64Arrays [x0, y0, x1, y1, ...], each closed (the last point joins the first). Path data: M L H V C S
// Q T A Z, absolute and relative; an open subpath counts as closed (as SVG fills it).
const TAU = 2 * Math.PI;

// path data -> polylines, curves flattened to within tol (path units)
export function parsePath(d, tol = 0.01) {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
  const polys = [];
  let i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, prev = "", pts = null;
  const num = () => {
    const v = Number(tokens[i++]);
    if (!Number.isFinite(v)) throw new Error(`path data: number expected near token ${i}`);
    return v;
  };
  const flags = () => { // arc flags may be written without separators ("a5 5 0 011 1")
    const tk = tokens[i];
    if (/^[01]$/.test(tk)) { i++; return Number(tk); }
    if (/^[01][01]?\d*\.?\d*$/.test(tk)) { tokens.splice(i, 1, tk[0], tk.slice(1)); i++; return Number(tk[0]); }
    return num() ? 1 : 0;
  };
  const close = () => { if (pts && pts.length >= 6) polys.push(Float64Array.from(pts)); pts = null; };
  const lineTo = (nx, ny) => { if (!pts) pts = [x, y]; pts.push(nx, ny); x = nx; y = ny; };
  const quad = (x1, y1, x2, y2) => {
    const n = Math.max(1, Math.ceil(Math.sqrt(Math.hypot(x - 2 * x1 + x2, y - 2 * y1 + y2) / (4 * tol))));
    const x0 = x, y0 = y;
    for (let k = 1; k <= n; k++) {
      const t = k / n, s = 1 - t;
      lineTo(s * s * x0 + 2 * s * t * x1 + t * t * x2, s * s * y0 + 2 * s * t * y1 + t * t * y2);
    }
  };
  const cubic = (x1, y1, x2, y2, x3, y3) => {
    const dd = Math.max(Math.hypot(x - 2 * x1 + x2, y - 2 * y1 + y2), Math.hypot(x1 - 2 * x2 + x3, y1 - 2 * y2 + y3));
    const n = Math.max(1, Math.ceil(Math.sqrt((0.75 * dd) / tol)));
    const x0 = x, y0 = y;
    for (let k = 1; k <= n; k++) {
      const t = k / n, s = 1 - t;
      lineTo(s * s * s * x0 + 3 * s * s * t * x1 + 3 * s * t * t * x2 + t * t * t * x3,
        s * s * s * y0 + 3 * s * s * t * y1 + 3 * s * t * t * y2 + t * t * t * y3);
    }
  };
  const arc = (rx, ry, rot, large, sweep, x2, y2) => { // SVG endpoint arc -> centre form
    rx = Math.abs(rx); ry = Math.abs(ry);
    if (!rx || !ry || (x === x2 && y === y2)) { lineTo(x2, y2); return; }
    const ph = (rot * Math.PI) / 180, c = Math.cos(ph), s = Math.sin(ph);
    const dx = (x - x2) / 2, dy = (y - y2) / 2, x1p = c * dx + s * dy, y1p = -s * dx + c * dy;
    const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
    const num2 = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
    const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num2 / (rx * rx * y1p * y1p + ry * ry * x1p * x1p)));
    const cxp = (k * rx * y1p) / ry, cyp = (-k * ry * x1p) / rx;
    const ccx = c * cxp - s * cyp + (x + x2) / 2, ccy = s * cxp + c * cyp + (y + y2) / 2;
    const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
    let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!sweep && dt > 0) dt -= TAU; else if (sweep && dt < 0) dt += TAU;
    const r = Math.max(rx, ry), step = 2 * Math.acos(Math.max(-1, 1 - tol / r));
    const n = Math.max(2, Math.ceil(Math.abs(dt) / Math.max(1e-3, step)));
    for (let j = 1; j <= n; j++) {
      const t = t1 + (dt * j) / n, ex = rx * Math.cos(t), ey = ry * Math.sin(t);
      if (j === n) lineTo(x2, y2); else lineTo(c * ex - s * ey + ccx, s * ex + c * ey + ccy);
    }
  };
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++];
    else if (!cmd) throw new Error("path data must start with a command");
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
    switch (C) {
      case "M": close(); x = num() + ox; y = num() + oy; sx = x; sy = y; pts = [x, y]; cmd = rel ? "l" : "L"; break;
      case "L": lineTo(num() + ox, num() + oy); break;
      case "H": lineTo(num() + ox, y); break;
      case "V": lineTo(x, num() + oy); break;
      case "C": { const a = num() + ox, b = num() + oy, c2 = num() + ox, d2 = num() + oy, e = num() + ox, f = num() + oy; cubic(a, b, c2, d2, e, f); cx = c2; cy = d2; break; }
      case "S": {
        const a = /[CS]/.test(prev) ? 2 * x - cx : x, b = /[CS]/.test(prev) ? 2 * y - cy : y;
        const c2 = num() + ox, d2 = num() + oy, e = num() + ox, f = num() + oy;
        cubic(a, b, c2, d2, e, f); cx = c2; cy = d2; break;
      }
      case "Q": { const a = num() + ox, b = num() + oy, e = num() + ox, f = num() + oy; quad(a, b, e, f); cx = a; cy = b; break; }
      case "T": {
        const a = /[QT]/.test(prev) ? 2 * x - cx : x, b = /[QT]/.test(prev) ? 2 * y - cy : y;
        const e = num() + ox, f = num() + oy;
        quad(a, b, e, f); cx = a; cy = b; break;
      }
      case "A": { const rx = num(), ry = num(), rot = num(), large = flags(), sweep = flags(); arc(rx, ry, rot, large, sweep, num() + ox, num() + oy); break; }
      case "Z": close(); x = sx; y = sy; break;
      default: throw new Error(`path data: unknown command ${cmd}`);
    }
    prev = C;
  }
  close();
  return polys.map(dedupe).filter((p) => p.length >= 6);
}
// drop repeated points (and a last point equal to the first)
function dedupe(p) {
  const out = [];
  for (let k = 0; k < p.length; k += 2) {
    const n = out.length;
    if (n && Math.abs(out[n - 2] - p[k]) < 1e-9 && Math.abs(out[n - 1] - p[k + 1]) < 1e-9) continue;
    out.push(p[k], p[k + 1]);
  }
  while (out.length >= 4 && Math.abs(out[0] - out[out.length - 2]) < 1e-9 && Math.abs(out[1] - out[out.length - 1]) < 1e-9) out.length -= 2;
  return Float64Array.from(out);
}

// x' = a x + c y + e, y' = b x + d y + f (SVG matrix order)
export function transformPolys(polys, [a, b, c, d, e, f]) {
  return polys.map((p) => {
    const q = new Float64Array(p.length);
    for (let k = 0; k < p.length; k += 2) { q[k] = a * p[k] + c * p[k + 1] + e; q[k + 1] = b * p[k] + d * p[k + 1] + f; }
    return q;
  });
}
export function polysBox(polys) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of polys) for (let k = 0; k < p.length; k += 2) {
    x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); y0 = Math.min(y0, p[k + 1]); y1 = Math.max(y1, p[k + 1]);
  }
  return [x0, y0, x1, y1];
}
// signed area (positive counter-clockwise, y up)
export function polyArea(p) {
  let a = 0;
  for (let k = 0, n = p.length; k < n; k += 2) {
    const j = (k + 2) % n;
    a += p[k] * p[j + 1] - p[j] * p[k + 1];
  }
  return a / 2;
}
// a circle (or ellipse) as path data, counter-clockwise in y-up coordinates when ccw
export const circlePath = (cx, cy, r, ry = r) => `M${cx + r} ${cy}A${r} ${ry} 0 1 1 ${cx - r} ${cy}A${r} ${ry} 0 1 1 ${cx + r} ${cy}Z`;

// signed distance raster of a filled shape: d < 0 inside, clamped to +-band (units of the polylines). The pixel grid
// covers box (default: the shape's box) grown by band, res apart (pixel centres at x0 + (i + 0.5) res). rule: "nonzero"
// or "evenodd". period [W, H]: the shape repeats with that period (a tile from 0,0); the raster covers one tile and
// distances wrap around. Returns {x0, y0, res, w, h, band, d: Float32Array, period}
export function distanceRaster(polys, { res, band, rule = "nonzero", box = null, period = null, maxPixels = 6e6 }) {
  let [x0, y0, x1, y1] = period ? [0, 0, period[0], period[1]] : box ?? polysBox(polys);
  if (!period) { x0 -= band; y0 -= band; x1 += band; y1 += band; }
  if (!(x1 > x0 && y1 > y0)) return { x0: 0, y0: 0, res, w: 1, h: 1, band, d: new Float32Array([band]), period };
  res = Math.max(res, Math.sqrt(((x1 - x0) * (y1 - y0)) / maxPixels));
  let w = Math.max(1, Math.ceil((x1 - x0) / res)), h = Math.max(1, Math.ceil((y1 - y0) / res));
  if (period) { res = period[0] / w; h = Math.max(1, Math.round(period[1] / res)); } // whole pixels per period (x)
  const resY = period ? period[1] / h : res;
  const inside = new Uint8Array(w * h), d = new Float32Array(w * h).fill(band);
  // segments (period: the shape and its neighbours, for the distances across the tile's edges)
  const segs = [];
  const shifts = period ? [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => [i * period[0], j * period[1]])) : [[0, 0]];
  for (const p of polys) for (let k = 0, n = p.length; k < n; k += 2) {
    const j = (k + 2) % n;
    for (const [sx, sy] of shifts) segs.push(p[k] + sx, p[k + 1] + sy, p[j] + sx, p[j + 1] + sy);
  }
  // inside: scanlines through the pixel centres (the shape as given, not shifted: tiles carry their cut shapes twice)
  const xs = [];
  for (let r = 0; r < h; r++) {
    const yc = y0 + (r + 0.5) * resY;
    xs.length = 0;
    for (const p of polys) for (let k = 0, n = p.length; k < n; k += 2) {
      const j = (k + 2) % n, ya = p[k + 1], yb = p[j + 1];
      if ((ya <= yc) === (yb <= yc)) continue;
      xs.push(p[k] + ((yc - ya) / (yb - ya)) * (p[j] - p[k]), yb > ya ? 1 : -1);
    }
    if (!xs.length) continue;
    const order = [...Array(xs.length / 2).keys()].sort((a, b) => xs[2 * a] - xs[2 * b]);
    let wind = 0;
    for (let q = 0; q < order.length; q++) {
      const o = order[q];
      wind += xs[2 * o + 1];
      const on = rule === "evenodd" ? (q + 1) % 2 === 1 : wind !== 0;
      if (!on || q + 1 >= order.length) continue;
      const xa = xs[2 * o], xb = xs[2 * order[q + 1]];
      let ca = Math.ceil((xa - x0) / res - 0.5), cb = Math.floor((xb - x0) / res - 0.5);
      if (period) { // wrap around the tile
        for (let c = ca; c <= cb; c++) inside[r * w + (((c % w) + w) % w)] = 1;
      } else {
        ca = Math.max(0, ca); cb = Math.min(w - 1, cb);
        for (let c = ca; c <= cb; c++) inside[r * w + c] = 1;
      }
    }
  }
  // distances within band of the shape's outline: the segments cut into pieces about a pixel long, and only the pieces
  // with the inside on one side and the outside on the other count (overlapping parts of a shape leave no seam)
  const insideAt = (x, y) => {
    let c = Math.floor((x - x0) / res), r = Math.floor((y - y0) / resY);
    if (period) { c = ((c % w) + w) % w; r = ((r % h) + h) % h; } else if (c < 0 || r < 0 || c >= w || r >= h) return 0;
    return inside[r * w + c];
  };
  const pieces = [];
  for (let s = 0; s < segs.length; s += 4) {
    const ax = segs[s], ay = segs[s + 1], bx = segs[s + 2], by = segs[s + 3], len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-12) continue;
    const n = Math.max(1, Math.ceil(len / res)), nx = (-(by - ay) / len) * 1.5 * res, ny = ((bx - ax) / len) * 1.5 * res;
    for (let k = 0; k < n; k++) {
      const pa = k / n, pb = (k + 1) / n, mx = ax + (bx - ax) * (pa + pb) / 2, my = ay + (by - ay) * (pa + pb) / 2;
      if (insideAt(mx + nx, my + ny) === insideAt(mx - nx, my - ny)) continue;
      pieces.push(ax + (bx - ax) * pa, ay + (by - ay) * pa, ax + (bx - ax) * pb, ay + (by - ay) * pb);
    }
  }
  for (let s = 0; s < pieces.length; s += 4) {
    const ax = pieces[s], ay = pieces[s + 1], bx = pieces[s + 2], by = pieces[s + 3];
    const ex = bx - ax, ey = by - ay, ll = ex * ex + ey * ey;
    const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - band - x0) / res)), c1 = Math.min(w - 1, Math.ceil((Math.max(ax, bx) + band - x0) / res));
    const r0 = Math.max(0, Math.floor((Math.min(ay, by) - band - y0) / resY)), r1 = Math.min(h - 1, Math.ceil((Math.max(ay, by) + band - y0) / resY));
    for (let r = r0; r <= r1; r++) {
      const py = y0 + (r + 0.5) * resY;
      for (let c = c0; c <= c1; c++) {
        const px = x0 + (c + 0.5) * res;
        let t = ll > 0 ? ((px - ax) * ex + (py - ay) * ey) / ll : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dd = Math.hypot(px - ax - t * ex, py - ay - t * ey), o = r * w + c;
        if (dd < d[o]) d[o] = dd;
      }
    }
  }
  for (let o = 0; o < w * h; o++) if (inside[o]) d[o] = -d[o];
  return { x0, y0, res, resY, w, h, band, d, period };
}

// the raster's distance at (x, y), bilinear; +band outside it (a period wraps)
export function sampleDistance(R, x, y) {
  let fx = (x - R.x0) / R.res - 0.5, fy = (y - R.y0) / R.resY - 0.5;
  const { w, h, d } = R;
  if (R.period) {
    const c0 = Math.floor(fx), r0 = Math.floor(fy), tx = fx - c0, ty = fy - r0;
    const ca = ((c0 % w) + w) % w, cb = (ca + 1) % w, ra = ((r0 % h) + h) % h, rb = (ra + 1) % h;
    return (d[ra * w + ca] * (1 - tx) + d[ra * w + cb] * tx) * (1 - ty) + (d[rb * w + ca] * (1 - tx) + d[rb * w + cb] * tx) * ty;
  }
  if (fx < -0.5 || fy < -0.5 || fx > w - 0.5 || fy > h - 0.5) return R.band;
  fx = Math.min(w - 1, Math.max(0, fx)); fy = Math.min(h - 1, Math.max(0, fy));
  const c0 = Math.min(w - 2, Math.floor(fx)), r0 = Math.min(h - 2, Math.floor(fy));
  if (w < 2 || h < 2) return d[Math.round(fy) * w + Math.round(fx)];
  const tx = fx - c0, ty = fy - r0, o = r0 * w + c0;
  return (d[o] * (1 - tx) + d[o + 1] * tx) * (1 - ty) + (d[o + w] * (1 - tx) + d[o + w + 1] * tx) * ty;
}

// height 0..1 of a shape with a bevelled edge: 1 deeper than bevel/2 inside, 0 further than bevel/2 outside, linear
// between (the edge sits half way up)
export const bevel = (dist, width) => (dist <= -width / 2 ? 1 : dist >= width / 2 ? 0 : 0.5 - dist / width);
