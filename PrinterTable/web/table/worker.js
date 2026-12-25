// STEP worker of the printer table page: loads OpenCascade (gzipped WASM in the shared vendor folder) and writes the
// table's parts as a STEP file, or the drill templates as STLs. One build per worker. Messages: in {parts} or {jigs, geo};
// out {type: "done", step} / {type: "jigs", files: [[name, ArrayBuffer]]} / error.
import opencascade from "./vendor/replicad_single.js";
import * as R from "./vendor/replicad.js";
import { stepShapes } from "./src/step.js";
import { jigSolid } from "./src/jigs.js";

async function loadKernel() {
  const res = await fetch(new URL("./vendor/opencascade-gz.wasm", import.meta.url));
  if (!res.ok) throw new Error(`geometry kernel: HTTP ${res.status}`);
  let buf = await res.arrayBuffer();
  const head = new Uint8Array(buf, 0, 2);
  if (head[0] === 0x1f && head[1] === 0x8b) { // still gzipped (a server may already have decoded it)
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }
  R.setOC(await opencascade({ wasmBinary: buf }));
}

self.onmessage = async ({ data }) => {
  try {
    await loadKernel();
    if (data.jigs) {
      const files = [];
      for (const j of data.jigs) files.push([j.name, await jigSolid(R, data.geo, j).blobSTL({ tolerance: 0.01, angularTolerance: 0.05, binary: true }).arrayBuffer()]);
      self.postMessage({ type: "jigs", files }, files.map((f) => f[1]));
      return;
    }
    const step = await R.exportSTEP(stepShapes(R, data.parts), { unit: "MM", modelUnit: "MM" }).arrayBuffer();
    self.postMessage({ type: "done", step }, [step]);
  } catch (err) {
    self.postMessage({ type: "error", message: String(err?.message ?? err) });
  }
};
