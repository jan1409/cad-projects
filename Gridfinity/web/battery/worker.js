// Geometry worker for the battery box page: loads OpenCascade (gzipped WASM in the shared vendor folder), builds the box
// with src/battery.js (pageEnv + makePart) and returns its preview mesh and STL, then the batteries at their maximum size
// as a preview mesh only. Messages: in {type: "build", inputs}; out ready / progress / part / done / error.
import opencascade from "./vendor/replicad_single.js";
import * as R from "./vendor/replicad.js";
import { pageEnv, makePart, cellSolids } from "./src/battery.js";

const post = (msg, transfer = []) => self.postMessage(msg, transfer);
// code "kernel" lets the page say it in its language; other errors come from OpenCascade and pass through as text
const fail = (err) => post({ type: "error", message: String(err?.message ?? err), code: err?.code, status: err?.status });

async function loadKernel() {
  const res = await fetch(new URL("./vendor/opencascade-gz.wasm", import.meta.url));
  if (!res.ok) throw Object.assign(new Error(`could not load the geometry kernel (${res.status})`), { code: "kernel", status: res.status });
  let buf = await res.arrayBuffer();
  const head = new Uint8Array(buf, 0, 2);
  if (head[0] === 0x1f && head[1] === 0x8b) { // still gzipped (a server may already have decoded it)
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }
  R.setOC(await opencascade({ wasmBinary: buf }));
  const json = (f) => fetch(new URL(`./${f}`, import.meta.url)).then((r) => r.json());
  const [spec, binSpec] = await Promise.all([json("battery_params.json"), json("bin_params.json")]);
  return { spec, binSpec };
}
const ready = loadKernel();
ready.then(() => post({ type: "ready" }), fail);

const STL = { tolerance: 0.01, angularTolerance: 0.1, binary: true };
const meshOf = (shape) => {
  const m = shape.mesh({ tolerance: 0.05, angularTolerance: 0.25 });
  return { positions: new Float32Array(m.vertices), normals: new Float32Array(m.normals), indices: new Uint32Array(m.triangles) };
};

self.onmessage = async ({ data }) => {
  if (data.type !== "build") return;
  try {
    const { spec, binSpec } = await ready;
    const env = pageEnv(spec, binSpec, data.inputs);
    if (!env.ok) throw new Error(env.problems.map((p) => p.text).join("; "));
    post({ type: "progress", part: "Box" });
    const box = makePart(R, spec, binSpec, env).box();
    const m = meshOf(box);
    const stl = await box.blobSTL(STL).arrayBuffer();
    const volume = R.measureVolume(box) / 1000;
    box.delete();
    post({ type: "part", part: "Box", ...m, stl, volume }, [m.positions.buffer, m.normals.buffer, m.indices.buffer, stl]);
    post({ type: "progress", part: "Cells" });
    const cells = R.makeCompound(cellSolids(R, env));
    const c = meshOf(cells);
    cells.delete();
    post({ type: "part", part: "Cells", ...c }, [c.positions.buffer, c.normals.buffer, c.indices.buffer]);
    post({ type: "done" });
  } catch (err) {
    fail(err);
  }
};
