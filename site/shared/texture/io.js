// Streaming print files for large meshes (a textured egg has around a million triangles): binary STL and painted 3MF
// written in chunks into a streaming ZIP, so no file exists as one string or one huge buffer. The 3MF is the same
// format as paint3mf.js's threemfEntries (Easter/web/src/paint3mf.js, see its header for the slicers' rules), byte for
// byte; site/test.mjs compares them. fflate is passed in (the page's ./vendor/fflate.js, Node's "fflate").
// Meshes: {pos: Float64Array | number[] (xyz), tri: Uint32Array | number[]}; states: paint state per triangle or null.

export const FLAVOURS = {
  bambu: { attrs: ["paint_color"], ns: "", meta: [] },
  orca: { attrs: ["paint_color"], ns: "", meta: [] },
  prusa: {
    attrs: ["slic3rpe:mmu_segmentation", "paint_color"],
    ns: ' xmlns:slic3rpe="http://schemas.slic3r.org/3mf/2017/06"',
    meta: [["slic3rpe:Version3mf", "1"], ["slic3rpe:MmPaintingVersion", "1"]],
  },
};

export function paintCode(state) {
  if (!state) return "";
  if (state < 3) return (state << 2).toString(16).toUpperCase();
  if (state > 16) throw new Error(`paint state ${state} > 16`);
  return (state - 3).toString(16).toUpperCase() + "C";
}

const num = (v) => {
  const s = (Math.round(v * 1e6) / 1e6).toFixed(6).replace(/\.?0+$/, "");
  return s === "-0" ? "0" : s;
};
const xmlEsc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>
`;
export const RELS = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>
`;

const CHUNK = 1 << 20; // characters per encoded piece

// the 3MF's model XML in encoded pieces. objects: [{mesh, states?, name, offset?: [x, y, z]}]
export function* modelChunks(objects, flavour = "bambu", chunk = CHUNK) {
  const F = FLAVOURS[flavour];
  if (!F) throw new Error(`unknown 3MF flavour "${flavour}"`);
  const enc = new TextEncoder();
  let buf = [], size = 0;
  const put = (s) => { buf.push(s); size += s.length + 1; };
  const flush = function* (last = false) {
    if (!buf.length) return;
    const text = buf.join("\n") + (last ? "" : "\n");
    buf = [];
    size = 0;
    yield enc.encode(text);
  };
  put('<?xml version="1.0" encoding="UTF-8"?>');
  put(`<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"${F.ns}>`);
  for (const [k, v] of F.meta) put(` <metadata name="${k}">${v}</metadata>`);
  put(" <resources>");
  const codes = new Map(), items = [];
  for (let j = 0; j < objects.length; j++) {
    const o = objects[j], { pos, tri } = o.mesh, st = o.states ?? null, id = j + 1;
    put(`  <object id="${id}" type="model" name="${xmlEsc(o.name ?? "Model")}">`);
    put("   <mesh>");
    put("    <vertices>");
    for (let i = 0; i < pos.length; i += 3) {
      put(`     <vertex x="${num(pos[i])}" y="${num(pos[i + 1])}" z="${num(pos[i + 2])}"/>`);
      if (size > chunk) yield* flush();
    }
    put("    </vertices>");
    put("    <triangles>");
    for (let i = 0; i < tri.length; i += 3) {
      const s = st ? st[i / 3] : 0;
      if (s && !codes.has(s)) codes.set(s, paintCode(s));
      const paint = s ? F.attrs.map((a) => ` ${a}="${codes.get(s)}"`).join("") : "";
      put(`     <triangle v1="${tri[i]}" v2="${tri[i + 1]}" v3="${tri[i + 2]}"${paint}/>`);
      if (size > chunk) yield* flush();
    }
    put("    </triangles>");
    put("   </mesh>");
    put("  </object>");
    const off = o.offset;
    items.push(off ? `  <item objectid="${id}" transform="1 0 0 0 1 0 0 0 1 ${num(off[0])} ${num(off[1])} ${num(off[2])}"/>` : `  <item objectid="${id}"/>`);
  }
  put(" </resources>");
  put(" <build>");
  for (const it of items) put(it);
  put(" </build>");
  put("</model>");
  put("");
  yield* flush(true);
}

// binary STL in pieces of `per` triangles (the header first)
export function* stlChunks(mesh, header = "binary STL", per = 20000) {
  const { pos, tri } = mesh, n = tri.length / 3;
  const head = new Uint8Array(84);
  head.set(new TextEncoder().encode(header.slice(0, 79)));
  new DataView(head.buffer).setUint32(80, n, true);
  yield head;
  for (let t0 = 0; t0 < n; t0 += per) {
    const m = Math.min(per, n - t0), buf = new ArrayBuffer(50 * m), dv = new DataView(buf);
    for (let k = 0; k < m; k++) {
      const i = t0 + k, o = 50 * k, a = 3 * tri[3 * i], b = 3 * tri[3 * i + 1], c = 3 * tri[3 * i + 2];
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      dv.setFloat32(o, nx, true); dv.setFloat32(o + 4, ny, true); dv.setFloat32(o + 8, nz, true);
      dv.setFloat32(o + 12, pos[a], true); dv.setFloat32(o + 16, pos[a + 1], true); dv.setFloat32(o + 20, pos[a + 2], true);
      dv.setFloat32(o + 24, pos[b], true); dv.setFloat32(o + 28, pos[b + 1], true); dv.setFloat32(o + 32, pos[b + 2], true);
      dv.setFloat32(o + 36, pos[c], true); dv.setFloat32(o + 40, pos[c + 1], true); dv.setFloat32(o + 44, pos[c + 2], true);
    }
    yield new Uint8Array(buf);
  }
}

const enc1 = (s) => [new TextEncoder().encode(s)];

// the files of a 3MF container, for zipChunks
export const threemfFiles = (objects, flavour = "bambu", chunk = CHUNK) => [
  { path: "[Content_Types].xml", chunks: enc1(CONTENT_TYPES) },
  { path: "_rels/.rels", chunks: enc1(RELS) },
  { path: "3D/3dmodel.model", chunks: modelChunks(objects, flavour, chunk) },
];

// a ZIP written in pieces: files [{path, chunks: iterable of Uint8Array, store?: true (already compressed)}] -> array
// of Uint8Array (new Blob(result) in a page, Buffer.concat in Node)
export function zipChunks(fflate, files, level = 6) {
  const out = [];
  let error = null;
  const zip = new fflate.Zip((err, data) => { if (err) error = err; else out.push(data); });
  for (const f of files) {
    const entry = f.store ? new fflate.ZipPassThrough(f.path) : new fflate.ZipDeflate(f.path, { level });
    zip.add(entry);
    for (const c of f.chunks) entry.push(c, false);
    entry.push(new Uint8Array(0), true);
    if (error) throw error;
  }
  zip.end();
  if (error) throw error;
  return out;
}

export const joinChunks = (chunks) => {
  let n = 0;
  for (const c of chunks) n += c.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
};
