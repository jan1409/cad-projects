// Geometry worker for the Easter egg page: loads OpenCascade (gzipped WASM in the shared vendor folder), builds one half
// of the egg with src/egg.js (the page runs two workers, one per half, in parallel) and then that half's fit-test ring,
// meshes them and returns welded meshes (frame of the egg) with their volumes and areas; the page places them and
// writes the files. A smooth half also goes out as its remainder (egg.js eggRemainder: everything but the outer
// surface), which texture_worker.js covers with a texture skin.
// Messages: in {type: "build", inputs, half: "lower" | "lid"}; out ready / part {key, mesh} / base {half, kept, loop} /
// done / error.
import opencascade from "./vendor/replicad_single.js";
import * as R from "./vendor/replicad.js";
import { eggEnv, makeHalf, fitRing, meshArea, eggRemainder } from "./src/egg.js";
import { weld } from "./src/paint3mf.js";
import * as join from "./vendor/texture/join.js";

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
  return (await fetch(new URL("./egg_params.json", import.meta.url))).json();
}
const ready = loadKernel();
ready.then(() => post({ type: "ready" }), fail);

// the same mesh settings as node/egg_build.mjs (the checked print files)
const MESH = { tolerance: 0.01, angularTolerance: 0.1 };

self.onmessage = async ({ data }) => {
  if (data.type !== "build") return;
  try {
    const spec = await ready;
    const env = eggEnv(spec, data.inputs), half = data.half;
    const send = (key, solid, m = solid.mesh(MESH)) => {
      const w = weld(m.vertices, m.triangles);
      const pos = new Float64Array(w.pos), tri = new Uint32Array(w.tri);
      post({ type: "part", key, mesh: { pos, tri, volume: R.measureVolume(solid), area: meshArea({ pos, tri }) } }, [pos.buffer, tri.buffer]);
    };
    const solid = makeHalf(R, env, half), m = solid.mesh(MESH);
    send(half, solid, m);
    if (!env.finned) { // smooth: the remainder for a texture (a smooth egg can take one without building again)
      try {
        const { kept, loop } = eggRemainder(join, env, m, half), ids = Uint32Array.from(loop);
        post({ type: "base", half, kept, loop: ids }, [kept.pos.buffer, kept.tri.buffer, ids.buffer]);
      } catch (err) {
        if (env.textured) throw err; // a smooth egg still prints without it
      }
    }
    const ring = fitRing(R, env, half, solid);
    solid.delete();
    send(`fit_${half}`, ring);
    post({ type: "done" });
  } catch (err) {
    fail(err);
  }
};
