// Geometry worker for the Easter bunny page: loads OpenCascade (gzipped WASM in the shared vendor folder) and builds one
// group of parts with src/bunny.js (the page runs three workers in parallel): "lower" (the lower part and its fit-test
// ring), "lid" (the lid, its fit-test ring and the head cap with the pockets) or "ears" (both ears and their fit-test
// stubs). Each part goes out as a welded mesh in its print pose with its exact volume, its area and (ears) the inner
// ear's triangles; the page places the parts and writes the files. A bunny with a surface (texture, text, face:
// env.skinned) gets its plain parts (makeLower / makeLid with plain: without feet, tail and ear pockets), which go out
// as well as their remainders with the attachments as meshes (bunny_skin.js: bunnyRemainder, weldMesh, trimMesh) for
// texture_worker.js, which puts the skin on them and adds the attachments by mesh booleans.
// Messages: in {type: "build", inputs, group: "lower" | "lid" | "ears"}; out ready / part {key, mesh} /
// base {part, kept, loop, att: {add, sub, trim}} / done / error.
import opencascade from "./vendor/replicad_single.js";
import * as R from "./vendor/replicad.js";
import { bunnyEnv, makeLower, makeLid, makeEar, lidOuter, fitPart, printMesh, meshArea, bunnyAttachments } from "./src/bunny.js";
import { bunnyRemainder, weldMesh, trimMesh } from "./src/bunny_skin.js";
import { exactVolume, cut, group } from "./src/occ.js";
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
  return (await fetch(new URL("./bunny_params.json", import.meta.url))).json();
}
const ready = loadKernel();
ready.then(() => post({ type: "ready" }), fail);

// the same mesh settings as node/bunny_build.mjs (the checked print files)
const MESH = { tolerance: 0.01, angularTolerance: 0.1 };

self.onmessage = async ({ data }) => {
  if (data.type !== "build") return;
  try {
    const spec = await ready;
    const env = bunnyEnv(spec, data.inputs);
    const send = (key, solid, m = solid.mesh(MESH)) => {
      const { mesh, inner } = printMesh(env, key, m);
      const pos = new Float64Array(mesh.pos), tri = new Uint32Array(mesh.tri), transfer = [pos.buffer, tri.buffer];
      if (inner) transfer.push(inner.buffer);
      post({ type: "part", key, mesh: { pos, tri, inner, volume: exactVolume(R, solid), area: meshArea({ pos, tri }) } }, transfer);
    };
    // a plain part's remainder (the skin's base) and its attachments as meshes in the frame of the body
    const sendBase = (part, solid, m) => {
      const { kept, loop } = bunnyRemainder(join, env, m, part), ids = Uint32Array.from(loop), att = bunnyAttachments(R, env, part);
      const meshes = { add: att.add.map((s) => weldMesh(s.mesh(MESH))), sub: att.sub.map((s) => weldMesh(s.mesh(MESH))), trim: trimMesh(env, part) };
      const transfer = [kept.pos.buffer, kept.tri.buffer, ids.buffer, ...[...meshes.add, ...meshes.sub, meshes.trim].flatMap((x) => [x.pos.buffer, x.tri.buffer])];
      post({ type: "base", part, kept, loop: ids, att: meshes }, transfer);
      return att;
    };
    if (data.group === "lower") {
      const lower = makeLower(R, env, env.skinned), m = lower.mesh(MESH);
      send("lower", lower, m);
      if (env.skinned) sendBase("lower", lower, m);
      send("fit_lower", fitPart(R, env, "fit_lower", lower));
    } else if (data.group === "lid") {
      const lid = makeLid(R, env, env.skinned), m = lid.mesh(MESH);
      send("lid", lid, m);
      send("fit_lid", fitPart(R, env, "fit_lid", lid));
      if (env.skinned) { // the head cap of the plain lid, with the pockets
        const { sub } = sendBase("lid", lid, m);
        send("fit_head", cut(R, fitPart(R, env, "fit_head", lid), group(R, sub)));
      } else send("fit_head", fitPart(R, env, "fit_head", lid));
    } else {
      const hull = lidOuter(R, env);
      send("ear_right", makeEar(R, env, 1, hull));
      send("ear_left", makeEar(R, env, -1, hull));
      send("fit_ear_right", fitPart(R, env, "fit_ear_right", null, hull));
      send("fit_ear_left", fitPart(R, env, "fit_ear_left", null, hull));
    }
    post({ type: "done" });
  } catch (err) {
    fail(err);
  }
};
