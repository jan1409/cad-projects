// Grey-scale height maps: a PNG reader (pure JavaScript; the zlib decompressor is passed in: fflate's unzlibSync in a
// page and in Node), and textures made from grey images: h(u, v) in [0, 1], period 1 in u and v, bilinear.
//   readPNG(bytes, unzlib) -> {w, h, data: Float32Array (0..1, rows top to bottom)}: colour types grey, grey + alpha,
//     RGB, RGBA and palette, 1-16 bit, every filter; not interlaced. Colour becomes luminance (Rec. 709); transparent
//     pixels count as black (low).
//   greyTexture(img, {scale, blur, mirror, invert, name}) -> a texture like procedural.js's. The image's top lies at the
//     top of the cell (v = 1). blur: a periodic box blur of that radius in pixels, twice (about Gaussian), which
//     keeps details the mesh cannot carry from turning into noise. mirror: the cell is the image and its mirror
//     images (2 x 2), so any image tiles without a seam. scale: the cell's width in texture sizes (as patterns.js).
const PNG_SIG = [137, 80, 78, 71, 13, 10, 26, 10];

export function readPNG(bytes, unzlib) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < 8; i++) if (b[i] !== PNG_SIG[i]) throw new Error("not a PNG file");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let w = 0, h = 0, depth = 0, type = 0, interlace = 0, palette = null, trns = null, p = 8;
  const idat = [];
  while (p + 8 <= b.length) {
    const len = dv.getUint32(p), kind = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]), d = p + 8;
    if (kind === "IHDR") { w = dv.getUint32(d); h = dv.getUint32(d + 4); depth = b[d + 8]; type = b[d + 9]; interlace = b[d + 12]; }
    else if (kind === "PLTE") palette = b.subarray(d, d + len);
    else if (kind === "tRNS") trns = b.subarray(d, d + len);
    else if (kind === "IDAT") idat.push(b.subarray(d, d + len));
    else if (kind === "IEND") break;
    p = d + len + 4;
  }
  if (!w || !h) throw new Error("PNG without a header");
  if (interlace) throw new Error("interlaced PNGs are not supported");
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!channels) throw new Error(`PNG colour type ${type}`);
  let n = 0;
  for (const c of idat) n += c.length;
  const z = new Uint8Array(n);
  n = 0;
  for (const c of idat) { z.set(c, n); n += c.length; }
  const raw = unzlib(z), bpp = Math.max(1, (channels * depth) >> 3), stride = (w * channels * depth + 7) >> 3;
  if (raw.length < h * (stride + 1)) throw new Error("PNG data too short");
  // unfilter in place, row by row (filters 0-4)
  const rows = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, o = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? rows[o + x - bpp] : 0, up = y ? rows[o - stride + x] : 0, c = y && x >= bpp ? rows[o - stride + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += up;
      else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) {
        const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      } else if (f !== 0) throw new Error(`PNG filter ${f}`);
      rows[o + x] = v;
    }
  }
  // samples -> 0..1
  const max = (1 << depth) - 1, sample = (y, i) => { // the i-th sample of row y
    if (depth === 8) return rows[y * stride + i];
    if (depth === 16) return (rows[y * stride + 2 * i] << 8) | rows[y * stride + 2 * i + 1];
    const bit = i * depth;
    return (rows[y * stride + (bit >> 3)] >> (8 - depth - (bit & 7))) & max;
  };
  const data = new Float32Array(w * h), lum = (r, g, bl) => 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v, alpha = 1;
    if (type === 0) v = sample(y, x) / max;
    else if (type === 4) { v = sample(y, 2 * x) / max; alpha = sample(y, 2 * x + 1) / max; }
    else if (type === 2) v = lum(sample(y, 3 * x), sample(y, 3 * x + 1), sample(y, 3 * x + 2)) / max;
    else if (type === 6) { v = lum(sample(y, 4 * x), sample(y, 4 * x + 1), sample(y, 4 * x + 2)) / max; alpha = sample(y, 4 * x + 3) / max; }
    else {
      const k = sample(y, x);
      if (!palette || 3 * k + 2 >= palette.length) throw new Error("PNG palette index out of range");
      v = lum(palette[3 * k], palette[3 * k + 1], palette[3 * k + 2]) / 255;
      if (trns && k < trns.length) alpha = trns[k] / 255;
    }
    data[y * w + x] = v * alpha;
  }
  return { w, h, data };
}

// periodic box blur of radius r (pixels) along x and y, applied twice
function blurPeriodic(data, w, h, r) {
  if (!(r >= 1)) return data;
  let a = Float32Array.from(data), t = new Float32Array(w * h);
  const n = 2 * r + 1;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[y * w + (((k % w) + w) % w)];
      for (let x = 0; x < w; x++) {
        t[y * w + x] = s / n;
        s += a[y * w + ((x + r + 1) % w)] - a[y * w + (((x - r) % w) + w) % w];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += t[(((k % h) + h) % h) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = s / n;
        s += t[((y + r + 1) % h) * w + x] - t[((((y - r) % h) + h) % h) * w + x];
      }
    }
  }
  return a;
}

// the image and its mirror images, 2 x 2 (seamless for any image)
function mirrored({ w, h, data }) {
  const W = 2 * w, H = 2 * h, out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[y * W + x] = data[(y < h ? y : H - 1 - y) * w + (x < w ? x : W - 1 - x)];
  return { w: W, h: H, data: out };
}

export function greyTexture(img, { scale = 4, blur = 1, mirror = false, invert = false, name = { en: "Image", de: "Bild" }, source = null } = {}) {
  let t = mirror ? mirrored(img) : img;
  const data = blurPeriodic(t.data, t.w, t.h, Math.round(blur));
  let lo = Infinity, hi = -Infinity;
  for (const v of data) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = hi - lo > 1e-6 ? hi - lo : 1;
  for (let i = 0; i < data.length; i++) data[i] = invert ? (hi - data[i]) / span : (data[i] - lo) / span; // full range 0..1
  const { w, h } = t;
  return {
    name, source, scale, aspect: h / w, raster: true, pixels: [w, h],
    h(u, v) {
      const x = (u - Math.floor(u)) * w - 0.5, y = (1 - (v - Math.floor(v))) * h - 0.5;
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      const xa = ((x0 % w) + w) % w, xb = (xa + 1) % w, ya = ((y0 % h) + h) % h, yb = (ya + 1) % h;
      return (data[ya * w + xa] * (1 - fx) + data[ya * w + xb] * fx) * (1 - fy) + (data[yb * w + xa] * (1 - fx) + data[yb * w + xb] * fx) * fy;
    },
  };
}
