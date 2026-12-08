// Procedural textures: h(u, v) in [0, 1], periodic with period 1 in u and v (one cell), so they tile seamlessly around a
// part (u = turns * repeats) and along it. aspect = the cell's height / width in real proportions (hexagons need sqrt 3).
// Raised parts are 1. Steps that face down are fine: the overhang rule (overhang.js) fills a ramp under them; textures
// whose steps face up (scales) need none.
const frac = (x) => x - Math.floor(x);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const tri = (x) => 1 - Math.abs(2 * frac(x) - 1); // triangle wave 0..1..0, peak at 0.5
const SQ3 = Math.sqrt(3);

export const TEXTURES = {
  // round studs on a diagonal lattice
  dimples: {
    name: { en: "Studs", de: "Noppen" }, aspect: 1,
    h(u, v) {
      const x = frac(u), y = frac(v), R = 0.34;
      let d = Math.min(Math.hypot(x - 0.5, y - 0.5), Math.hypot(Math.min(x, 1 - x), Math.min(y, 1 - y)));
      return d < R ? 0.5 + 0.5 * Math.cos((Math.PI * d) / R) : 0;
    },
  },
  // vertical ribs (slant turns them into spirals)
  ribs: {
    name: { en: "Ribs", de: "Riffel" }, aspect: 1,
    h: (u) => 0.5 + 0.5 * Math.cos(2 * Math.PI * u),
  },
  // U-grooves: flat lands with round-bottomed grooves (40 % of the cell), deepest in the middle (the bunny's deep ribs)
  grooves: {
    name: { en: "U-grooves", de: "U-Rillen" }, aspect: 1,
    h(u) {
      const x = (frac(u) - 0.5) / 0.2;
      return Math.abs(x) >= 1 ? 1 : 1 - Math.sqrt(1 - x * x);
    },
  },
  // sharp ribs: a pointed crest between hollow flanks (vertical; slant turns them into spirals)
  ridges: {
    name: { en: "Sharp ribs", de: "Scharfe Rippen" }, aspect: 1,
    h: (u) => tri(u) ** 1.6,
  },
  // horizontal waves with a sideways swing
  waves: {
    name: { en: "Waves", de: "Wellen" }, aspect: 0.5,
    h: (u, v) => 0.5 + 0.5 * Math.cos(2 * Math.PI * (v + 0.25 * Math.sin(2 * Math.PI * u))),
  },
  // diamond pyramids (knurling)
  diamonds: {
    name: { en: "Diamonds", de: "Rauten" }, aspect: 1,
    h: (u, v) => Math.min(tri(u + v), tri(u - v)),
  },
  // raised hexagons with bevelled edges (pointy top), cell 1 x sqrt 3 holds two of them
  hexagons: {
    name: { en: "Honeycomb", de: "Waben" }, aspect: SQ3,
    h(u, v) {
      const x = frac(u), y = frac(v) * SQ3;
      let d = Infinity;
      for (const [cx, cy] of [[0, 0], [1, 0], [0, SQ3], [1, SQ3], [0.5, SQ3 / 2]]) {
        const dx = Math.abs(x - cx), dy = Math.abs(y - cy);
        d = Math.min(d, Math.max(dx, dx / 2 + (dy * SQ3) / 2));
      }
      return clamp01((0.5 - 0.05 - d) / 0.13);
    },
  },
  // scales pointing up, each row on top of the next one up: the free edges face up (no ramps needed)
  scales: {
    name: { en: "Scales", de: "Schuppen" }, aspect: 1,
    h(u, v) {
      const R = 0.62, j0 = Math.floor(2 * v) - 1;
      for (let j = j0; j <= j0 + 3; j++) { // lowest row first: it lies on top
        const cy = j / 2, off = (j & 1) / 2;
        for (const i of [Math.floor(u - off), Math.floor(u - off) + 1]) {
          const cx = i + off, dx = u - cx, dy = v - cy;
          if (dx * dx + dy * dy >= R * R) continue;
          const up = clamp01((dy + 0.55 * R) / (1.55 * R)), side = Math.sqrt(1 - Math.min(1, (dx * dx) / (R * R)));
          return 0.25 + 0.75 * up * (0.55 + 0.45 * side);
        }
      }
      return 0.25;
    },
  },
  // basket weave: 2 x 2 blocks of three strands, horizontal and vertical in turn
  basket: {
    name: { en: "Basket", de: "Korbgeflecht" }, aspect: 1,
    h(u, v) {
      const qx = Math.floor(2 * frac(u)), qy = Math.floor(2 * frac(v));
      const x = frac(2 * u), y = frac(2 * v), across = (qx + qy) % 2 === 0 ? y : x, along = (qx + qy) % 2 === 0 ? x : y;
      const strand = Math.pow(Math.sin(Math.PI * frac(3 * across)), 0.6);
      return strand * (0.7 + 0.3 * Math.sin(Math.PI * along));
    },
  },
  // bricks: two courses per cell, offset by half a brick, mortar grooves with bevelled edges
  bricks: {
    name: { en: "Bricks", de: "Ziegel" }, aspect: 1,
    h(u, v) {
      const row = Math.floor(2 * v), x = frac(u + (row & 1) / 2), y = frac(2 * v);
      const e = Math.min(Math.min(x, 1 - x), Math.min(y, 1 - y) / 2);
      return clamp01((e - 0.03) / 0.07);
    },
  },
};

export const TEXTURE_IDS = Object.keys(TEXTURES);
