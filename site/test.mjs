// Site checks, run by CI before every release (npm test):
//   geometry  smallest, default and largest case, boxes and baseplates build with watertight parts
//             (Gridfinity/web/node/sweep.mjs --one, bin_build.mjs, plate_build.mjs); tool inserts from fixture tools
//             (insert_build.mjs), battery boxes (battery_build.mjs: Jan's parts and page boxes), boxes stack on each
//             other (stack_fit.mjs); the Christmas generators, the Easter
//             egg and the bunnies (Christmas/web/node/*_build.mjs, Easter/web/node/egg_build.mjs, bunny_build.mjs); the printer table (PrinterTable/web/node/table_test.mjs)
//   tracing   tools on synthetic photos of a sheet are traced to within the limits of trace_check.mjs
//   layout    baseplate fitting and splitting (pieces fit the bed and add up, rotations dedupe)
//   registry  models.json and sections.json fit together; download models list existing, valid, unique files
//             (STL/3MF/STEP/PNG/JPG without EXIF, at most 10 MB) and every file in their files/ folder; copies of
//             shared modules (paint3mf.js) match their original; the texture module writes paint3mf.js's files
//   i18n      every text in English and German with the same placeholders; every key used exists and every key is
//             used; build sheets render in both languages; Accept-Language of the server's waiting page
//   build     the site builds; every relative URL in the pages and modules points at a file that exists; the files
//             of download pages are there with the listed sizes
//   cloud     the build fits the Cloudflare Worker (at most 25 MiB per file, 20,000 files) that wrangler.json deploys
//             with real 404s and no unprotected preview hostnames (CLOUD.md)
//   server   static serving: MIME types, redirects, ETag/304, gzip, no path traversal or dot files
//   untar     archives made by the system tar unpack byte for byte; unsafe paths are refused
//   updater   server.mjs against a fake GitHub API: first install, update, bad checksum, pruning, restart
// Usage: node test.mjs [--skip-geometry] [--keep]
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { createSiteServer, untar, acceptLanguage } from "./server/server.mjs";

const site = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(site);
const args = process.argv.slice(2);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cad-site-test-"));
const dist = path.join(tmp, "dist");
let failures = 0;

async function step(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    console.log(`ok    ${name} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (e) {
    failures++;
    console.log(`FAIL  ${name}\n      ${String(e.stack ?? e).split("\n").slice(0, 4).join("\n      ")}`);
  }
}

const walk = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name)).replace(/\\/g, "/")]));
const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 20_000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(100)) {
    const v = await fn();
    if (v) return v;
  }
  throw new Error(`timed out waiting for ${what}`);
}
const tarGz = (dir) => { // system tar, as in CI; relative paths keep GNU tar from reading "D:" as a host name
  execFileSync("tar", ["-czf", "pack.tar.gz", "-C", path.relative(tmp, dir) || ".", "."], { cwd: tmp });
  return fs.readFileSync(path.join(tmp, "pack.tar.gz"));
};

// ---------------------------------------------------------------- geometry
if (!args.includes("--skip-geometry")) {
  const P = JSON.parse(fs.readFileSync(path.join(root, "Gridfinity/spec/case_params.json"), "utf8")).parameters;
  const configs = ["min", "default", "max"].map((k) => [P.x_count[k], P.y_count[k], P.z_count[k]]);
  for (const cfg of configs) {
    await step(`geometry ${cfg.join("x")}`, () => {
      const out = execFileSync(process.execPath, [path.join(root, "Gridfinity/web/node/sweep.mjs"), "--one", ...cfg.map(String)],
        { encoding: "utf8", maxBuffer: 1 << 26 });
      const row = out.split("\n").find((l) => l.startsWith("|"));
      assert.ok(row?.endsWith("| ok |"), row ?? out);
    });
  }
  const bins = JSON.parse(fs.readFileSync(path.join(root, "Gridfinity/spec/bin_params.json"), "utf8")).variants;
  for (const [variant, { parameters: B }] of Object.entries(bins).filter(([v]) => !["insert", "jig"].includes(v))) {
    for (const k of ["min", "default", "max"]) {
      const cfg = [B.x_count[k], B.y_count[k], B.z_count[k]];
      await step(`geometry ${variant} box ${cfg.join("x")}`, () => {
        const out = execFileSync(process.execPath, [path.join(root, "Gridfinity/web/node/bin_build.mjs"), variant, ...cfg.map(String)],
          { encoding: "utf8", maxBuffer: 1 << 26 });
        const row = out.split("\n").find((l) => l.startsWith("|"));
        assert.ok(row?.endsWith("| ok |"), row ?? out);
      });
    }
  }
  const plates = JSON.parse(fs.readFileSync(path.join(root, "Gridfinity/spec/baseplate_params.json"), "utf8")).variants;
  for (const [variant, { parameters: B }] of Object.entries(plates)) {
    for (const k of ["min", "default", "max"]) {
      // min / max: smallest and largest size; max also with the thickest bottom plate and magnet holes
      const pairs = variant === "grid" ? [`x_count=${B.x_count[k]}`, `y_count=${B.y_count[k]}`] : [`width=${B.width[k]}`, `depth=${B.depth[k]}`];
      if (k === "max") pairs.push("bottom=1", `bottom_h=${B.bottom_h.max}`, "magnets=1");
      await step(`geometry ${variant} baseplate ${pairs.join(" ")}`, () => {
        const out = execFileSync(process.execPath, [path.join(root, "Gridfinity/web/node/plate_build.mjs"), variant, ...pairs],
          { encoding: "utf8", maxBuffer: 1 << 26 });
        const row = out.split("\n").find((l) => l.startsWith("|"));
        assert.ok(row?.endsWith("| ok |"), row ?? out);
      });
    }
  }
  // tool inserts: smallest (1 x 1 x 2), several tools with the automatic size, the tallest box
  const B = bins.insert.parameters;
  for (const cfg of [["coin", "--x", "1", "--y", "1", "--z", String(B.z_count.min)], ["mixed"], ["bit", "--z", String(B.z_count.max)]]) {
    await step(`geometry tool insert ${cfg.join(" ")}`, () => {
      const out = execFileSync(process.execPath, [path.join(root, "Gridfinity/web/node/insert_build.mjs"), ...cfg],
        { encoding: "utf8", maxBuffer: 1 << 26 });
      const row = out.split("\n").find((l) => l.startsWith("|"));
      assert.ok(row?.endsWith("| ok |"), row ?? out);
    });
  }
  // label jigs: smallest, default and largest box width; watertight, the plates fit flush (jig_build.mjs)
  const J = bins.jig.parameters;
  for (const k of ["min", "default", "max"]) {
    await step(`geometry label jig ${J.x_count[k]} units`, () => {
      const out = execFileSync(process.execPath, [path.join(root, "Gridfinity/web/node/jig_build.mjs"), String(J.x_count[k])],
        { encoding: "utf8", maxBuffer: 1 << 26 });
      const row = out.split("\n").find((l) => l.startsWith("|"));
      assert.ok(row?.endsWith("| ok |"), row ?? out);
    });
  }
  // battery boxes: the named parts of battery_params.json (Jan's printed boxes), then page boxes: default, smallest, the
  // largest 9 V and lying boxes, the smallest lying box, the widest clearance and web, densely packed: the smallest, AA
  // and the largest 9 V; closed meshes (battery_build.mjs)
  const BP = JSON.parse(fs.readFileSync(path.join(root, "Gridfinity/spec/battery_params.json"), "utf8")).parameters;
  await step("geometry battery parts", () => {
    const out = execFileSync(process.execPath, [path.join(root, "Gridfinity/web/node/battery_build.mjs"), "--out", fs.mkdtempSync(path.join(os.tmpdir(), "battery-"))],
      { encoding: "utf8", maxBuffer: 1 << 26 });
    const rows = out.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| Part"));
    assert.ok(rows.length > 0 && rows.every((r) => r.endsWith("| ok |")), out);
  });
  const big = [`x_count=${BP.x_count.max}`, `y_count=${BP.y_count.max}`];
  for (const cfg of [[], [`x_count=${BP.x_count.min}`, `y_count=${BP.y_count.min}`, `z_count=${BP.z_count.min}`],
    ["cell=9V", "per_cell=1", ...big, "z_count=5"], ["layout=lie", "cell=AA", ...big], ["layout=lie", "cell=AA", "x_count=1", "y_count=2"],
    ["per_cell=2", `clearance=${BP.clearance.max}`, `web=${BP.web.max}`], ["packing=dense", "x_count=1", "y_count=1", "z_count=2"],
    ["packing=dense", "cell=AA", "x_count=3", "y_count=2"], ["packing=dense", "cell=9V", ...big]]) {
    await step(`geometry battery box ${cfg.join(" ") || "default"}`, () => {
      const out = execFileSync(process.execPath, [path.join(root, "Gridfinity/web/node/battery_build.mjs"), "--page", ...cfg],
        { encoding: "utf8", maxBuffer: 1 << 26 });
      const row = out.split("\n").find((l) => l.startsWith("|"));
      assert.ok(row?.endsWith("| ok |"), row ?? out);
    });
  }
  // Christmas tree: smallest, default and largest tree, one without bands, and the sharp and star tops at the smallest,
  // default and largest size; closed mesh before and after the band split, no triangle across a band plane, every 3MF
  // flavour reads back; the star clears the tree on its tab, its slot walls hold (Christmas/web/node/tree_build.mjs)
  const T = JSON.parse(fs.readFileSync(path.join(root, "Christmas/spec/tree_params.json"), "utf8")).parameters;
  const treeKeys = ["height", "fins", "fin_t", "angle", "band_share", "star_share"];
  const treeSizes = ["min", "default", "max"].map((k) => treeKeys.map((p) => `${p}=${T[p][k]}`));
  for (const cfg of [...treeSizes, ["bands=0"], ...treeSizes.map((c) => [...c, "top=sharp"]), ...treeSizes.map((c) => [...c, "top=star"]),
    ["top=star", "star_filament=1"]]) {
    await step(`geometry Christmas tree ${cfg.join(" ")}`, () => {
      const out = execFileSync(process.execPath, [path.join(root, "Christmas/web/node/tree_build.mjs"), ...cfg], { encoding: "utf8", maxBuffer: 1 << 26 });
      const row = out.split("\n").find((l) => l.startsWith("|"));
      assert.ok(row?.endsWith("| ok |"), row ?? out);
    });
  }
  // Christmas star: the default star, every lamp at its smallest star and the largest star; the lamp fits, every part
  // is closed, stands on z = 0 and is as tall as computed, the 3MF reads back (Christmas/web/node/star_build.mjs)
  {
    const starSpec = JSON.parse(fs.readFileSync(path.join(root, "Christmas/spec/star_params.json"), "utf8"));
    const { minDiameter } = await import("../Christmas/web/src/star.js");
    const SP = starSpec.parameters, starDefaults = Object.fromEntries(Object.entries(SP).map(([k, p]) => [k, p.default]));
    const cfgs = [[], ...SP.lamp.options.map(([lamp]) => [`lamp=${lamp}`, `diameter=${minDiameter(starSpec, starDefaults, lamp)}`]),
      [`diameter=${SP.diameter.max}`, `slenderness=${SP.slenderness.min}`, `wall=${SP.wall.max}`, `fit=${SP.fit.min}`],
      [`lamp=e10_sleeve`, `diameter=${SP.diameter.min}`, `slenderness=${SP.slenderness.min}`, `wall=${SP.wall.min}`, `fit=${SP.fit.max}`]];
    for (const cfg of cfgs) {
      await step(`geometry Christmas star ${cfg.join(" ") || "default"}`, () => {
        const out = execFileSync(process.execPath, [path.join(root, "Christmas/web/node/star_build.mjs"), ...cfg], { encoding: "utf8", maxBuffer: 1 << 26 });
        const row = out.split("\n").find((l) => l.startsWith("|"));
        assert.ok(row?.endsWith("| ok |"), row ?? out);
      });
    }
  }
  // Christmas star with core: the default star, every lamp at its smallest star, the largest star and the smallest
  // star with the long points; the lamp fits, every part is closed, stands on z = 0 and is as tall as computed, the 3MF
  // reads back (Christmas/web/node/corestar_build.mjs)
  {
    const coreSpec = JSON.parse(fs.readFileSync(path.join(root, "Christmas/spec/corestar_params.json"), "utf8"));
    const { minDiameter: coreMin } = await import("../Christmas/web/src/corestar.js");
    const CP = coreSpec.parameters, coreDefaults = Object.fromEntries(Object.entries(CP).map(([k, p]) => [k, p.default]));
    const cfgs = [[], ...CP.lamp.options.map(([lamp]) => [`lamp=${lamp}`, `diameter=${coreMin(coreSpec, coreDefaults, lamp)}`]),
      [`diameter=${CP.diameter.max}`, `slenderness=${CP.slenderness.min}`, `wall=${CP.wall.max}`, `fit=${CP.fit.min}`, `snap=${CP.snap.max}`, "lamp=e27_a60"],
      ["lamp=e10_sleeve", `slenderness=${CP.slenderness.max}`, `diameter=${coreMin(coreSpec, { ...coreDefaults, slenderness: CP.slenderness.max }, "e10_sleeve")}`,
        `wall=${CP.wall.min}`, `fit=${CP.fit.max}`, `snap=${CP.snap.min}`]];
    for (const cfg of cfgs) {
      await step(`geometry Christmas star with core ${cfg.join(" ") || "default"}`, () => {
        const out = execFileSync(process.execPath, [path.join(root, "Christmas/web/node/corestar_build.mjs"), ...cfg], { encoding: "utf8", maxBuffer: 1 << 26 });
        const row = out.split("\n").find((l) => l.startsWith("|"));
        assert.ok(row?.endsWith("| ok |"), row ?? out);
      });
    }
  }
  // Plug-together star: the default star, the corners of points x tip angle x thickness at their smallest buildable
  // diameter, the largest star without the hanging hole; every part closed and on z = 0, the painted 3MF reads back
  // (Christmas/web/node/plugstar_build.mjs)
  {
    const plugSpec = JSON.parse(fs.readFileSync(path.join(root, "Christmas/spec/plugstar_params.json"), "utf8"));
    const { minDiameter: plugMin } = await import("../Christmas/web/src/plugstar.js");
    const PP = plugSpec.parameters, plugDefaults = Object.fromEntries(Object.entries(PP).map(([k, p]) => [k, p.default]));
    const fits = PP.fit.options.map(([f]) => f), fitMax = Math.max(...fits), fitMin = Math.min(...fits);
    const corner = (points, tip_angle, depth) => {
      const d = plugMin(plugSpec, { ...plugDefaults, points, tip_angle, depth, fit: fitMax });
      return [`points=${points}`, `tip_angle=${tip_angle}`, `depth=${depth}`, `diameter=${d}`, `fit=${fitMax}`];
    };
    const cfgs = [[], corner(PP.points.min, PP.tip_angle.max, PP.depth.min), corner(PP.points.max, PP.tip_angle.min, PP.depth.min),
      [`diameter=${PP.diameter.max}`, `points=${PP.points.max}`, `depth=${PP.depth.max}`, `fit=${fitMin}`, "hanger=0"]];
    for (const cfg of cfgs) {
      await step(`geometry plug-together star ${cfg.join(" ") || "default"}`, () => {
        const out = execFileSync(process.execPath, [path.join(root, "Christmas/web/node/plugstar_build.mjs"), ...cfg], { encoding: "utf8", maxBuffer: 1 << 26 });
        const row = out.split("\n").find((l) => l.startsWith("|"));
        assert.ok(row?.endsWith("| ok |"), row ?? out);
      });
    }
  }
  // Easter egg: the default egg (fins), the smallest egg at the widest shape with every fin input at its end (fin count
  // and twist get lowered), the largest smooth egg; both halves and both fit rings closed, on z = 0 and as tall as
  // computed, no overhang beyond 45° but the detent bumps, no fin edge beyond 48°, the 3MF reads back, both halves fit
  // a 256 mm bed (Easter/web/node/egg_build.mjs)
  {
    const EP = JSON.parse(fs.readFileSync(path.join(root, "Easter/spec/egg_params.json"), "utf8")).parameters;
    const top = (k) => (EP[k].type === "choice" ? EP[k].options.at(-1)[0] : EP[k].max);
    const cfgs = [[], [`height=${EP.height.min}`, `width=${EP.width.max}`, `split=${EP.split.max}`, `fins=${EP.fins.max}`, `twist=${EP.twist.min}`,
      `fin_width=${EP.fin_width.options[0][0]}`, `depth=${top("depth")}`],
    [`height=${EP.height.max}`, `width=${EP.width.max}`, `split=${EP.split.max}`, `wall=${top("wall")}`, "pattern=smooth"]];
    for (const cfg of cfgs) {
      await step(`geometry Easter egg ${cfg.join(" ") || "default"}`, () => {
        const out = execFileSync(process.execPath, [path.join(root, "Easter/web/node/egg_build.mjs"), ...cfg], { encoding: "utf8", maxBuffer: 1 << 26 });
        const row = out.split("\n").find((l) => l.startsWith("|"));
        assert.ok(row?.endsWith("| ok |"), row ?? out);
      });
    }
    // with a texture (site/shared/texture): the smallest egg, three textures slanted; the skin against the exact solid of
    // revolution, both halves closed with the same seam rows, no fold, no overhang beyond 44.5°, as wide as computed, on
    // the bed (Easter/web/node/egg_texture_check.mjs; the PrusaSlicer support check, --slice, runs locally)
    await step(`geometry Easter egg texture height=${EP.height.min}`, () => {
      const out = execFileSync(process.execPath, [path.join(root, "Easter/web/node/egg_texture_check.mjs"), `height=${EP.height.min}`,
        "texture=hexagons,scales,basket", "tex_slant=-40"], { encoding: "utf8", maxBuffer: 1 << 26 });
      assert.ok(out.trim().endsWith("ok"), out);
    });
    // with facets (facets.js): the smallest egg, sunk, raised and plain; also no ridge leading outwards across the
    // layers, every facet outside the smooth egg, the size within eggEnv's bound
    await step(`geometry Easter egg facets height=${EP.height.min}`, () => {
      const out = execFileSync(process.execPath, [path.join(root, "Easter/web/node/egg_texture_check.mjs"), `height=${EP.height.min}`,
        "pattern=facets", "facets=5:2,8:1.5r,16:0"], { encoding: "utf8", maxBuffer: 1 << 26 });
      assert.ok(out.trim().endsWith("ok"), out);
    });
    // with grey-scale maps (raster.js, maps.js): the smallest egg, wicker and bark
    await step(`geometry Easter egg maps height=${EP.height.min}`, () => {
      const out = execFileSync(process.execPath, [path.join(root, "Easter/web/node/egg_texture_check.mjs"), `height=${EP.height.min}`, "texture=wicker,bark"],
        { encoding: "utf8", maxBuffer: 1 << 26 });
      assert.ok(out.trim().endsWith("ok"), out);
    });
    // with text and motifs (stamp.js) and zones: the smallest egg, inverted, a second texture on the lower half, three
    // chicks around and petals on the tip, then the stamps on a smooth egg's lower half; no stamp on the seam row
    // (and in colours: cut along the relief's and the stamps' edges, closed, the same volume, each triangle on its side)
    for (const cfg of [["texture=diamonds", "tex_invert=1", "tex_zone=two", "texture2=ribs", "text=Frohe Ostern\\nAnna", "text_font=pacifico",
      "motif=chick", "motif_count=3", "tip=petals", "relief_filament=2", "stamp_filament=3", "lid_filament=4"],
    ["pattern=smooth", "text=Max", "motif=heart", "stamp_place=lower", "stamp_pos=50", "stamp_filament=2"]]) {
      await step(`geometry Easter egg stamps height=${EP.height.min} ${cfg[0]}`, () => {
        const out = execFileSync(process.execPath, [path.join(root, "Easter/web/node/egg_texture_check.mjs"), `height=${EP.height.min}`, ...cfg],
          { encoding: "utf8", maxBuffer: 1 << 26 });
        assert.ok(out.trim().endsWith("ok"), out);
      });
    }
  }
  // Easter bunnies: both default bunnies, the smallest egg bunny with both ears folded at the lowest angle, the largest
  // round bunny with legs; every part and fit part closed, mesh volume = B-rep volume, on z = 0 and as tall as computed, no
  // overhang beyond 47° and no ridge leading outwards, the inner ears painted, the 3MF reads back, the plate fits its
  // bed (Easter/web/node/bunny_build.mjs; the whole range: --sweep)
  {
    const BP = JSON.parse(fs.readFileSync(path.join(root, "Easter/spec/bunny_params.json"), "utf8")).parameters;
    const cfgs = [["variant=egg"], ["variant=round"],
      ["variant=egg", `height=${BP.height.min}`, `width=${BP.width.min}`, `split=${BP.split.min}`, "fold=both", `fold_angle=${BP.fold_angle.min}`],
      ["variant=round", `height=${BP.height.max}`, `belly=${BP.belly.max}`, `belly_at=${BP.belly_at.max}`, `neck=${BP.neck.max}`, `head=${BP.head.max}`,
        `head_top=${BP.head_top.max}`, `chin=${BP.chin.max}`, "fold=right", "feet=legs"]];
    for (const cfg of cfgs) {
      await step(`geometry Easter bunny ${cfg.join(" ")}`, () => {
        const out = execFileSync(process.execPath, [path.join(root, "Easter/web/node/bunny_build.mjs"), ...cfg], { encoding: "utf8", maxBuffer: 1 << 26 });
        const row = out.split("\n").find((l) => l.startsWith("|"));
        assert.ok(row?.endsWith("| ok |"), row ?? out);
      });
    }
    // surfaces: both default bunnies with their textures, the round one with legs, text, face and colours (the pads
    // too); closed, the keep-outs flat, the ears clear of the relief, no overhang, the colours on their sides of the edges
    // (Easter/web/node/bunny_texture_check.mjs; with --slice and --slice-colours: PrusaSlicer)
    for (const cfg of [["variant=egg"], ["variant=round", "feet=legs", "text=Anna", "face=face_mouth", "relief_filament=2", "stamp_filament=3", "pad_filament=4"]]) {
      await step(`geometry Easter bunny surface ${cfg.join(" ")}`, () => {
        const out = execFileSync(process.execPath, [path.join(root, "Easter/web/node/bunny_texture_check.mjs"), ...cfg], { encoding: "utf8", maxBuffer: 1 << 26 });
        assert.ok(out.trim().endsWith("ok"), out);
      });
    }
  }
  // printer table: every preset and 600 random tables (no overlaps, lists add up, both languages), the STEP file's
  // volumes (PrinterTable/web/node/table_test.mjs; against the SolidCraft master: table_check.mjs, runs locally)
  await step("geometry printer table", () => {
    const out = execFileSync(process.execPath, [path.join(root, "PrinterTable/web/node/table_test.mjs"), "--step"], { encoding: "utf8", maxBuffer: 1 << 26 });
    const rows = out.split("\n").filter((l) => l.startsWith("|"));
    assert.ok(rows.length >= 8 && rows.every((r) => r.trim().endsWith("| ok |")), rows.join("\n"));
  });
  await step("geometry boxes stack (standard, label, tool inserts)", () => {
    const out = execFileSync(process.execPath, [path.join(root, "Gridfinity/web/node/stack_fit.mjs")], { encoding: "utf8", maxBuffer: 1 << 26 });
    assert.ok(out.includes("all ok"), out.split("\n").filter((l) => /WRONG|problem/.test(l)).join("\n"));
  });
}

// ---------------------------------------------------------------- tracing (OpenCV, synthetic photos)
if (!args.includes("--skip-geometry")) {
  await step("tracing synthetic photos", () => {
    const out = execFileSync(process.execPath, [path.join(root, "Gridfinity/web/node/trace_check.mjs")], { encoding: "utf8", maxBuffer: 1 << 26 });
    assert.ok(out.includes("all ok"), out.split("\n").filter((l) => /WRONG|NOT|problem/.test(l)).join("\n"));
  });
}

// ---------------------------------------------------------------- baseplate layout (no geometry kernel)
await step("baseplate layout", async () => {
  const { plateEnv } = await import("../Gridfinity/web/src/baseplate.js");
  const spec = JSON.parse(fs.readFileSync(path.join(root, "Gridfinity/spec/baseplate_params.json"), "utf8"));
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} != ${b}`);
  const drawer = (width, depth, spare_x = "center", spare_y = "front", clearance = 0.5) =>
    plateEnv(spec, { variant: "drawer", width, depth, clearance, spare_x, spare_y, bottom: false, bottom_h: 4, magnets: false, drawer_h: 0 });
  const grid = (x_count, y_count) => plateEnv(spec, { variant: "grid", x_count, y_count, bottom: true, bottom_h: 4, magnets: true });
  const check = (env, what) => {
    for (const q of env.pieces) assert.ok(q.w <= spec.bed[0] + 1e-9 && q.d <= spec.bed[1] + 1e-9, `${what}: piece ${q.id} ${q.w} x ${q.d}`);
    const cols = [...new Set(env.pieces.map((q) => q.col))], rows = [...new Set(env.pieces.map((q) => q.row))];
    near(cols.reduce((s, c) => s + env.pieces.find((q) => q.col === c).w, 0), env.W, `${what}: piece widths`);
    near(rows.reduce((s, r) => s + env.pieces.find((q) => q.row === r).d, 0), env.D, `${what}: piece depths`);
    assert.equal(env.unique.reduce((s, u) => s + u.count, 0), env.pieces.length, `${what}: unique counts`);
    assert.equal(env.unique.reduce((s, u) => s + u.count * u.cells, 0), env.nx * env.ny, `${what}: cells`);
    // every placed piece is its unique piece turned by its quarter turns (same footprint)
    for (const q of env.pieces) {
      const u = env.unique.find((v) => v.id === q.id), [w, d] = q.quarter % 2 ? [u.d, u.w] : [u.w, u.d];
      near(w, q.w, `${what}: piece ${q.id} width`);
      near(d, q.d, `${what}: piece ${q.id} depth`);
    }
  };
  let env = drawer(350, 250);
  assert.deepEqual([env.nx, env.ny, env.pieces.length], [8, 5, 1]);
  near(env.W, 349, "350 drawer width");
  near(env.pad.left, 6.5, "left strip");
  near(env.pad.right, 6.5, "right strip");
  near(env.pad.front, 39, "front strip");
  near(env.pad.back, 0, "back strip");
  env = drawer(350, 250, "right", "back");
  near(env.pad.right, 13, "right strip");
  near(env.pad.back, 39, "back strip");
  env = drawer(127.3, 85.3); // 0.3 mm spare: too narrow for a strip, left free
  assert.deepEqual([env.nx, env.ny, env.pad.left, env.pad.front], [3, 2, 0, 0]);
  near(env.dropped, 0.6, "dropped spare");
  check(drawer(1000, 1000), "drawer 1000");
  check(drawer(600, 380, "left", "back"), "drawer 600");
  env = grid(24, 24);
  check(env, "grid 24");
  assert.deepEqual([env.pieces.length, env.unique.length, env.H], [9, 2, 9]); // 4 corners, 5 plain 8 x 8 pieces
  env = grid(9, 9);
  check(env, "grid 9");
  assert.equal(env.unique.length, 4); // 5x5 corner, two mirrored 5x4 corners, 4x4 corner
  env = grid(8, 8);
  assert.deepEqual([env.pieces.length, env.magnetCount], [1, 256]);
});

// ---------------------------------------------------------------- registry (no geometry kernel)
const SAFE_FILE = /^(files|images)\/[A-Za-z0-9][\w.-]*$/; // same rule as build.mjs (the server refuses dot segments)
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(site, rel), "utf8"));
const downloadModels = () => readJson("models.json").filter((m) => m.kind === "download")
  .map((m) => ({ ...m, ...readJson(path.join(m.source, "model.json")), src: path.resolve(site, m.source) }));
// a download file by its extension: the right format, not empty, at most 10 MB (the server keeps served files in RAM)
function fileProblem(rel, buf) {
  const ext = path.extname(rel).toLowerCase();
  if (!buf.length) return `${rel}: empty`;
  if (buf.length > 10 * 1048576) return `${rel}: ${(buf.length / 1048576).toFixed(1)} MB, more than 10 MB`;
  if (ext === ".stl") {
    const ascii = buf.subarray(0, 6).toString("latin1") === "solid " && buf.includes("endsolid");
    const n = buf.length >= 84 ? buf.readUInt32LE(80) : 0;
    if (!ascii && !(n > 0 && buf.length === 84 + 50 * n)) return `${rel}: not a valid STL`;
  } else if (ext === ".3mf") {
    if (buf.readUInt32LE(0) !== 0x04034b50) return `${rel}: not a 3MF (ZIP) file`;
  } else if (ext === ".step" || ext === ".stp") {
    if (!buf.subarray(0, 13).toString("latin1").startsWith("ISO-10303-21;")) return `${rel}: not a STEP file`;
  } else if (ext === ".png") {
    if (buf.readUInt32BE(0) !== 0x89504e47) return `${rel}: not a PNG`;
  } else if (ext === ".jpg") {
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return `${rel}: not a JPEG`;
    if (buf.includes(Buffer.from("Exif\0\0", "latin1"))) return `${rel}: has EXIF data (photos can carry GPS positions; strip it)`;
  } else return `${rel}: unexpected file type`;
  return null;
}
await step("model registry", () => {
  const sections = readJson("sections.json"), registry = readJson("models.json");
  const problems = [], ids = new Set();
  for (const m of registry) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.id) || ids.has(m.id)) problems.push(`${m.id}: not a unique slug`);
    ids.add(m.id);
    if (!sections.some((s) => s.id === m.section)) problems.push(`${m.id}: unknown section "${m.section}"`);
    const kind = m.kind ?? "generator";
    if (kind === "generator" && !(m.app && m.spec)) problems.push(`${m.id}: a generator needs app and spec`);
    if (!["generator", "download"].includes(kind)) problems.push(`${m.id}: unknown kind "${kind}"`);
  }
  for (const s of sections) if (!registry.some((m) => m.section === s.id)) problems.push(`section ${s.id}: no models`);
  for (const m of downloadModels()) {
    if (!m.images?.length || !m.parts?.length || !m.steps?.length || !m.print) problems.push(`${m.id}: needs images, parts, print and steps`);
    for (const p of m.parts) {
      if (!Number.isInteger(p.qty) || p.qty < 1) problems.push(`${m.id}: ${p.name.en}: qty must be a whole number >= 1`);
      if (!p.files?.length) problems.push(`${m.id}: ${p.name.en}: no files`);
    }
    const listed = [...new Set([...m.images.map((i) => i.file), ...m.parts.flatMap((p) => p.files), ...(m.files ?? []).map((f) => f.file)])];
    for (const rel of listed) {
      if (!SAFE_FILE.test(rel)) { problems.push(`${m.id}: unsafe file name "${rel}"`); continue; }
      if (!fs.existsSync(path.join(m.src, rel))) { problems.push(`${m.id}: ${rel} is missing`); continue; }
      const p = fileProblem(rel, fs.readFileSync(path.join(m.src, rel)));
      if (p) problems.push(`${m.id}: ${p}`);
    }
    if (m.images.some((i) => !i.file.startsWith("images/"))) problems.push(`${m.id}: pictures belong in images/`);
    const downloads = listed.filter((r) => !m.images.some((i) => i.file === r));
    if (downloads.some((r) => !r.startsWith("files/"))) problems.push(`${m.id}: downloads belong in files/`);
    if (new Set(downloads.map((r) => path.basename(r))).size !== downloads.length) problems.push(`${m.id}: two downloads share a file name`);
    if (fs.existsSync(path.join(m.src, "files"))) // a forgotten or stale export
      for (const f of fs.readdirSync(path.join(m.src, "files"))) if (!listed.includes(`files/${f}`)) problems.push(`${m.id}: files/${f} is not listed`);
  }
  assert.deepEqual(problems, [], `registry problems:\n${problems.join("\n")}`);
});
// the site copies one modules folder per model, so a shared module lives on as a copy: it must stay the same
await step("shared module copies", () => {
  for (const [original, copy] of [["Christmas/web/src/paint3mf.js", "Easter/web/src/paint3mf.js"]]) {
    assert.ok(fs.readFileSync(path.join(root, original)).equals(fs.readFileSync(path.join(root, copy))), `${copy} differs from ${original}: copy it again`);
  }
});
// the texture module (site/shared/texture): its streaming writers write paint3mf.js's files byte for byte, in pieces of
// any size; a streamed ZIP reads back; its textures and patterns stay in 0..1 and repeat every cell; the egg offers
// exactly them; vector shapes, motifs and fonts
await step("texture module", async () => {
  const io = await import("./shared/texture/io.js");
  const { threemfEntries, stlBytes } = await import("../Easter/web/src/paint3mf.js");
  const { TEXTURES, TEXTURE_IDS } = await import("./shared/texture/procedural.js");
  const fflate = await import("fflate");
  const mesh = { pos: [0, 0, 0, 10.5, 0, 0, 0, 10.25, 0, 0, 0, 7.125], tri: [0, 2, 1, 0, 1, 3, 1, 2, 3, 0, 3, 2] };
  const objects = [{ mesh, name: "A & <B>", offset: [100, 100, 0] }, { mesh, states: [1, 2, 3, 4], name: "C", offset: [150.123456789, 90, 0] }];
  for (const flavour of ["bambu", "orca", "prusa"]) {
    const ref = threemfEntries({ objects, flavour });
    for (const chunk of [7, 1 << 20]) for (const f of io.threemfFiles(objects, flavour, chunk)) {
      assert.ok(Buffer.from(io.joinChunks([...f.chunks])).equals(Buffer.from(ref[f.path])), `3MF ${flavour}: ${f.path} differs (pieces of ${chunk})`);
    }
  }
  assert.ok(Buffer.from(io.joinChunks([...io.stlChunks(mesh, "Egg", 3)])).equals(Buffer.from(stlBytes(mesh, "Egg"))), "streamed STL differs");
  const zip = io.joinChunks(io.zipChunks(fflate, [{ path: "a.stl", chunks: io.stlChunks(mesh) }, { path: "b.3mf", chunks: [new Uint8Array([1, 2, 3])], store: true }]));
  const back = fflate.unzipSync(zip);
  assert.ok(Buffer.from(back["a.stl"]).equals(Buffer.from(stlBytes(mesh))) && back["b.3mf"].length === 3, "the streamed ZIP does not read back");
  for (const id of TEXTURE_IDS) {
    const h = TEXTURES[id].h;
    for (let k = 0; k < 400; k++) {
      const u = 7 * Math.random() - 3, v = 7 * Math.random() - 3, x = h(u, v);
      assert.ok(x >= 0 && x <= 1, `texture ${id}: h(${u}, ${v}) = ${x}`);
      assert.ok(Math.abs(h(u + 1, v) - x) < 1e-6 && Math.abs(h(u, v + 1) - x) < 1e-6, `texture ${id} does not repeat at (${u}, ${v})`);
    }
  }
  // vector patterns (patterns.js, Hero Patterns): the same rules; the egg offers procedural textures and patterns, both
  // as its texture and its lower half's, under the same names, with the patterns' scales
  const { PATTERNS, PATTERN_IDS, PATTERN_CREDIT } = await import("./shared/texture/patterns.js");
  assert.ok(PATTERN_CREDIT.includes("CC BY 4.0") && PATTERN_CREDIT.includes("Steve Schoger"), "patterns.js: the credit");
  for (const id of PATTERN_IDS) {
    const h = PATTERNS[id].h;
    for (let k = 0; k < 400; k++) {
      const u = 7 * Math.random() - 3, v = 7 * Math.random() - 3, x = h(u, v);
      assert.ok(x >= 0 && x <= 1, `pattern ${id}: h(${u}, ${v}) = ${x}`);
      assert.ok(Math.abs(h(u + 1, v) - x) < 1e-6 && Math.abs(h(u, v + 1) - x) < 1e-6, `pattern ${id} does not repeat at (${u}, ${v})`);
    }
    let raised = 0;
    for (let k = 0; k < 2000; k++) raised += h(Math.random(), Math.random()) > 0.5;
    assert.ok(raised > 100 && raised < 1900, `pattern ${id}: ${raised / 20} % raised`);
  }
  const ALL = { ...TEXTURES, ...PATTERNS }, EPt = JSON.parse(fs.readFileSync(path.join(root, "Easter/spec/egg_params.json"), "utf8")).parameters;
  // grey-scale maps (raster.js, maps.js): the PNG reader against PNGs written here with every colour type, several bit
  // depths and every filter; the maps decode, fill 0..1 and tile; the egg offers them and "image" with their scales
  const { readPNG, greyTexture } = await import("./shared/texture/raster.js");
  const { MAPS, MAP_IDS, UPLOAD, mapTexture } = await import("./shared/texture/maps.js");
  const zlib = await import("node:zlib");
  const pngOf = (w, h, type, depth, rows, { palette, trns } = {}) => { // rows: per row the samples (integers)
    const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const chunk = (kind, data) => { const td = Buffer.concat([Buffer.from(kind), data]), o = Buffer.alloc(8 + data.length + 4); o.writeUInt32BE(data.length); td.copy(o, 4); o.writeUInt32BE(crc(td), 8 + data.length); return o; };
    const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], stride = Math.ceil((w * ch * depth) / 8), bpp = Math.max(1, (ch * depth) >> 3);
    const packed = rows.map((r) => { const b = Buffer.alloc(stride); r.forEach((v, i) => {
      if (depth === 16) b.writeUInt16BE(v, 2 * i); else if (depth === 8) b[i] = v; else b[(i * depth) >> 3] |= v << (8 - depth - ((i * depth) & 7));
    }); return b; });
    const raw = Buffer.concat(packed.map((b, y) => { // filter = y % 5
      const f = y % 5, up = y ? packed[y - 1] : Buffer.alloc(stride), out = Buffer.alloc(stride + 1); out[0] = f;
      for (let x = 0; x < stride; x++) {
        const a = x >= bpp ? b[x - bpp] : 0, c = x >= bpp ? up[x - bpp] : 0, p = a + up[x] - c;
        const pred = [0, a, up[x], (a + up[x]) >> 1, Math.abs(p - a) <= Math.abs(p - up[x]) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - up[x]) <= Math.abs(p - c) ? up[x] : c][f];
        out[x + 1] = (b[x] - pred) & 255;
      }
      return out;
    }));
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr[8] = depth; ihdr[9] = type;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), ...(palette ? [chunk("PLTE", Buffer.from(palette))] : []),
      ...(trns ? [chunk("tRNS", Buffer.from(trns))] : []), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
  };
  const W = 7, H = 6, unz = (b) => new Uint8Array(zlib.inflateSync(b));
  const grid = (f) => Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => f(x, y)));
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const cases = [
    ["grey 8", 0, 8, grid((x, y) => [(37 * x + 91 * y) % 256]), (v) => v[0] / 255],
    ["grey 16", 0, 16, grid((x, y) => [(9973 * x + 4111 * y) % 65536]), (v) => v[0] / 65535],
    ["grey 4", 0, 4, grid((x, y) => [(3 * x + 5 * y) % 16]), (v) => v[0] / 15],
    ["grey 1", 0, 1, grid((x, y) => [(x + y) % 2]), (v) => v[0]],
    ["RGB 8", 2, 8, grid((x, y) => [(40 * x) % 256, (70 * y) % 256, (13 * x * y) % 256]), (v) => lum(...v) / 255],
    ["RGB 16", 2, 16, grid((x, y) => [(9000 * x) % 65536, (7000 * y) % 65536, 300 * x * y]), (v) => lum(...v) / 65535],
    ["grey+alpha 8", 4, 8, grid((x, y) => [(50 * x) % 256, (60 * y + 30) % 256]), (v) => (v[0] / 255) * (v[1] / 255)],
    ["RGBA 8", 6, 8, grid((x, y) => [(40 * x) % 256, (70 * y) % 256, 99, (35 * x + 20 * y) % 256]), (v) => (lum(v[0], v[1], v[2]) / 255) * (v[3] / 255)],
  ];
  for (const [label, type, depth, px, expect] of cases) {
    const img = readPNG(pngOf(W, H, type, depth, px.map((r) => r.flat())), unz);
    assert.ok(img.w === W && img.h === H, `readPNG ${label}: size`);
    px.forEach((r, y) => r.forEach((v, x) => assert.ok(Math.abs(img.data[y * W + x] - expect(v)) < 1e-6, `readPNG ${label}: (${x}, ${y}) = ${img.data[y * W + x]}, not ${expect(v)}`)));
  }
  const pal = [0, 0, 0, 255, 255, 255, 255, 0, 0, 10, 200, 30];
  const pimg = readPNG(pngOf(W, H, 3, 8, grid((x, y) => [(x + 2 * y) % 4]).map((r) => r.flat()), { palette: pal, trns: [255, 128] }), unz);
  grid((x, y) => (x + 2 * y) % 4).forEach((r, y) => r.forEach((k, x) => {
    const want = (lum(pal[3 * k], pal[3 * k + 1], pal[3 * k + 2]) / 255) * (k === 1 ? 128 / 255 : 1);
    assert.ok(Math.abs(pimg.data[y * W + x] - want) < 1e-6, `readPNG palette: (${x}, ${y})`);
  }));
  const mirrored = greyTexture({ w: 3, h: 2, data: Float32Array.from([0, 0.2, 1, 0.4, 0.6, 0.8]) }, { mirror: true, blur: 0 });
  for (let k = 0; k < 200; k++) { // mirrored: no step at the cell's edges
    const v = Math.random();
    assert.ok(Math.abs(mirrored.h(0.0001, v) - mirrored.h(0.9999, v)) < 0.01, "greyTexture mirror: a step across the cell's edge");
  }
  for (const id of MAP_IDS) {
    const tex = mapTexture(id, fs.readFileSync(path.join(root, `site/shared/texture/maps/${id}.png`)), unz);
    for (let k = 0; k < 2000; k++) {
      const u = 5 * Math.random() - 2, v = 5 * Math.random() - 2, x = tex.h(u, v);
      assert.ok(x >= 0 && x <= 1, `map ${id}: height ${x} at (${u}, ${v})`);
      assert.ok(Math.abs(tex.h(u + 1, v) - x) < 1e-6 && Math.abs(tex.h(u, v + 1) - x) < 1e-6, `map ${id} does not repeat at (${u}, ${v})`);
    }
    let lo = 1, hi = 0; // the full range 0..1, at the pixels' centres
    const [pw, ph] = tex.pixels;
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
      const z = tex.h((x + 0.5) / pw, 1 - (y + 0.5) / ph);
      lo = Math.min(lo, z); hi = Math.max(hi, z);
    }
    assert.ok(lo >= 0 && lo < 1e-6 && hi <= 1 && hi > 1 - 1e-6, `map ${id}: heights ${lo}..${hi}`);
    assert.ok(fs.statSync(path.join(root, `site/shared/texture/maps/${id}.png`)).size < 300e3, `map ${id}: larger than 300 kB`);
  }
  const ALLm = { ...ALL, ...MAPS, image: { name: { en: "Your image", de: "Eigenes Bild" } } };
  for (const key of ["texture", "texture2"]) {
    assert.deepEqual(EPt[key].options.map(([id]) => id).sort(), [...TEXTURE_IDS, ...PATTERN_IDS, ...MAP_IDS, "image"].sort(), `egg_params.json's ${key} choices differ from procedural.js + patterns.js + maps.js + image`);
    for (const [id, label] of EPt[key].options) assert.deepEqual(label, ALLm[id].name, `texture ${id}: egg_params.json names it differently`);
  }
  assert.deepEqual(EPt.texture.scale, { ...Object.fromEntries(PATTERN_IDS.map((id) => [id, PATTERNS[id].scale])), ...Object.fromEntries(MAP_IDS.map((id) => [id, MAPS[id].scale])), image: UPLOAD.scale },
    "egg_params.json's texture scales differ from patterns.js / maps.js");
  const BPt = JSON.parse(fs.readFileSync(path.join(root, "Easter/spec/bunny_params.json"), "utf8")).parameters;
  for (const key of ["texture", "texture2"]) assert.deepEqual(BPt[key].options, EPt[key].options, `bunny_params.json's ${key} choices differ from the egg's`);
  assert.deepEqual(BPt.texture.scale, EPt.texture.scale, "bunny_params.json's texture scales differ from the egg's");
  // vector shapes (vector.js): a circle's distance field is the distance to its rim; two overlapping circles (nonzero)
  // leave no groove where they overlap; a periodic tile wraps
  const V = await import("./shared/texture/vector.js");
  const circle = V.parsePath(V.circlePath(0, 0, 5), 0.001);
  assert.ok(Math.abs(Math.abs(V.polyArea(circle[0])) - 25 * Math.PI) < 0.05, "vector.js: the circle's area");
  const R1 = V.distanceRaster(circle, { res: 0.05, band: 6 });
  for (const [x, y, d] of [[0, 0, -5], [2, 1, Math.hypot(2, 1) - 5], [7, 0, 2], [0, -5, 0]]) {
    assert.ok(Math.abs(V.sampleDistance(R1, x, y) - d) < 0.06, `vector.js: distance at (${x}, ${y}) is ${V.sampleDistance(R1, x, y)}, not ${d}`);
  }
  const two = V.parsePath(V.circlePath(0, 0, 5) + V.circlePath(6, 0, 5), 0.001), R2 = V.distanceRaster(two, { res: 0.05, band: 3 });
  for (let x = 1; x <= 5; x += 0.25) assert.ok(V.sampleDistance(R2, x, 0) < -0.9, `vector.js: a groove at (${x}, 0) between two overlapping circles`);
  const R3 = V.distanceRaster(V.parsePath(V.circlePath(5, 5, 2)), { res: 0.05, band: 3, period: [10, 10] });
  assert.ok(Math.abs(V.sampleDistance(R3, 15, 25) - V.sampleDistance(R3, 5, 5)) < 1e-9 && V.sampleDistance(R3, 5, 5) < -1.9, "vector.js: the periodic tile does not wrap");
  // motifs (motifs.js): the egg offers exactly them, side motifs and tip motifs apart, under the same names; every layer
  // closed, inside the 0..1 levels
  const { MOTIFS, MOTIF_IDS, motifLayers } = await import("./shared/texture/motifs.js");
  const EPm = JSON.parse(fs.readFileSync(path.join(root, "Easter/spec/egg_params.json"), "utf8")).parameters;
  const BPm = JSON.parse(fs.readFileSync(path.join(root, "Easter/spec/bunny_params.json"), "utf8")).parameters;
  for (const [file, params, key, kind] of [["egg_params.json", EPm, "motif", "side"], ["egg_params.json", EPm, "tip", "tip"], ["bunny_params.json", BPm, "face", "face"]]) {
    const ids = params[key].options.map(([id]) => id).filter((id) => id !== "none");
    const of = (id) => (MOTIFS[id].tip ? "tip" : MOTIFS[id].face ? "face" : "side");
    assert.deepEqual(ids.sort(), MOTIF_IDS.filter((id) => of(id) === kind).sort(), `${file}'s ${key} choices differ from motifs.js`);
    for (const [id, label] of params[key].options) if (id !== "none") assert.deepEqual(label, MOTIFS[id].name, `motif ${id}: ${file} names it differently`);
  }
  for (const id of MOTIF_IDS) for (const l of motifLayers(id)) {
    assert.ok(l.level > 0 && l.level <= 1 && l.polys.length > 0 && l.polys.every((p) => p.length >= 6 && p.every(Number.isFinite)), `motif ${id}: a broken layer`);
  }
  // fonts (fonts/): the egg offers exactly them under the same names; each one OFL with its licence shipped, every
  // character of the set present, a capital about as tall as asked; kerning pulls "AV" together
  const { FONTS, FONT_IDS, CHARSET } = await import("./shared/texture/fonts/fonts.js");
  const { textShape } = await import("./shared/texture/text.js");
  assert.deepEqual(EPm.text_font.options.map(([id]) => id).sort(), [...FONT_IDS].sort(), "egg_params.json's fonts differ from fonts.js");
  for (const [id, label] of EPm.text_font.options) assert.deepEqual(label, FONTS[id].name, `font ${id}: egg_params.json names it differently`);
  assert.deepEqual(BPm.text_font.options, EPm.text_font.options, "bunny_params.json's fonts differ from the egg's");
  assert.ok(fs.readFileSync(path.join(root, "site/shared/texture/fonts/OFL.txt"), "utf8").includes("SIL OPEN FONT LICENSE"), "fonts/OFL.txt is missing");
  for (const id of FONT_IDS) {
    const font = JSON.parse(fs.readFileSync(path.join(root, `site/shared/texture/fonts/${id}.json`), "utf8"));
    assert.ok(/OFL|Open Font License/i.test(font.license), `font ${id}: not under the OFL`);
    const absent = [...CHARSET].filter((c) => c !== " " && !font.glyphs[c]);
    assert.deepEqual(absent, [], `font ${id} lacks ${absent.join("")}`);
    const H = textShape(font, "H", { size: 10 }), [, y0, , y1] = V.polysBox(H.polys);
    assert.ok(Math.abs(y1 - y0 - 10) < 0.6, `font ${id}: "H" at size 10 is ${y1 - y0} mm tall`); // the script font's swashes overshoot
    const kerned = textShape(font, "AV", { size: 10 }).width, apart = textShape(font, "A", { size: 10 }).width + textShape(font, "V", { size: 10 }).width;
    if (id !== "pacifico") assert.ok(kerned < apart - 0.1, `font ${id}: no kerning for "AV" (${kerned} vs ${apart})`);
  }
  // colours (paint.js): a cut along a field's level line keeps the mesh closed with the same volume, puts every
  // triangle on its side (a vertex on the line may lie up to a fifth of its edge off it) and the new points on the
  // line; regions paint in order of priority; colour changes per layer
  const Pt = await import("./shared/texture/paint.js"), J = await import("./shared/texture/join.js");
  const sphere = (nu, nvs) => { // a UV sphere, radius 10, standing on z = 0
    const pos = [0, 0, 0], tri = [], id = (i, j) => 1 + (i - 1) * nu + (j % nu);
    for (let i = 1; i < nvs; i++) for (let j = 0; j < nu; j++) {
      const th = (Math.PI * i) / nvs, ph = (2 * Math.PI * j) / nu;
      pos.push(10 * Math.sin(th) * Math.cos(ph), 10 * Math.sin(th) * Math.sin(ph), 10 - 10 * Math.cos(th));
    }
    pos.push(0, 0, 20);
    const top = pos.length / 3 - 1;
    for (let j = 0; j < nu; j++) tri.push(0, id(1, j + 1), id(1, j), id(nvs - 1, j), id(nvs - 1, j + 1), top);
    for (let i = 1; i < nvs - 1; i++) for (let j = 0; j < nu; j++) tri.push(id(i, j), id(i, j + 1), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i + 1, j));
    return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri) };
  };
  const ball = sphere(48, 24), nb = ball.pos.length / 3, wavy = new Float32Array(nb), disc = new Float32Array(nb);
  for (let v = 0; v < nb; v++) {
    const [x, y, z] = [ball.pos[3 * v], ball.pos[3 * v + 1], ball.pos[3 * v + 2]];
    wavy[v] = Math.sin(x / 2) * Math.cos(y / 3) + z / 20;
    disc[v] = Math.hypot(x - 10, y, z - 10) < 5 ? 1 : 0;
  }
  const c0 = J.meshCheck(ball), cut = Pt.isoSplit(ball, wavy, 0.5), c1 = J.meshCheck(cut);
  assert.ok(c0.open === 0 && c1.open === 0 && cut.tri.length > ball.tri.length + 100, `isoSplit: ${c1.open} open edges, ${cut.tri.length / 3} triangles`);
  assert.ok(Math.abs(c1.volume - c0.volume) < 1e-9 * c0.volume, "isoSplit: the volume changed");
  for (let v = nb; v < cut.c.length; v++) assert.equal(cut.c[v], 0.5, "isoSplit: a new point off the line");
  for (let f = 0; f < cut.tri.length / 3; f++) {
    const m = (cut.c[cut.tri[3 * f]] + cut.c[cut.tri[3 * f + 1]] + cut.c[cut.tri[3 * f + 2]]) / 3;
    assert.ok(cut.side[f] ? m >= 0.5 - 0.07 : m <= 0.5 + 0.07, `isoSplit: triangle ${f} on the wrong side (mean ${m})`);
  }
  const reg = Pt.paintRegions(ball, 1, [{ c: disc, tau: 0.5, state: 3 }, { c: wavy, tau: 0.5, state: 2 }]);
  assert.equal(J.meshCheck(reg).open, 0, "paintRegions: open edges");
  for (let f = 0; f < reg.states.length; f++) {
    assert.equal(reg.states[f], [1, 3, 2][reg.taken[f]], `paintRegions: triangle ${f} has state ${reg.states[f]}, taken by ${reg.taken[f]}`);
    const m = (reg.fields[0][reg.tri[3 * f]] + reg.fields[0][reg.tri[3 * f + 1]] + reg.fields[0][reg.tri[3 * f + 2]]) / 3;
    if (m >= 0.57) assert.equal(reg.taken[f], 1, "paintRegions: the first layer does not win");
  }
  // colour specks: a relief (speck 3 mm²) with a tiny dot, a large dot and a tiny hole in it; a stamp's tiny dot stays
  const near = (x, y, z) => { let b = 0, d = Infinity; for (let v = 0; v < nb; v++) { const e = Math.hypot(ball.pos[3 * v] - x, ball.pos[3 * v + 1] - y, ball.pos[3 * v + 2] - z); if (e < d) { d = e; b = v; } } return b; };
  const dot = (v, w, r) => Math.max(0, 1 - Math.hypot(ball.pos[3 * v] - ball.pos[3 * w], ball.pos[3 * v + 1] - ball.pos[3 * w + 1], ball.pos[3 * v + 2] - ball.pos[3 * w + 2]) / (2 * r));
  const [small, big, hole, ink] = [near(10, 0, 10), near(0, 10, 10), near(0, 10 * Math.cos(0.15), 10 + 10 * Math.sin(0.15)), near(-10, 0, 10)];
  const relief = new Float32Array(nb), stampInk = new Float32Array(nb);
  for (let v = 0; v < nb; v++) { relief[v] = v === hole ? 0 : Math.max(dot(v, small, 0.5), dot(v, big, 4)); stampInk[v] = dot(v, ink, 0.5); }
  const raw = Pt.paintRegions(ball, 1, [{ c: stampInk, tau: 0.5, state: 3 }, { c: relief, tau: 0.5, state: 2 }]);
  const count = (r) => { const isl = Pt.colourIslands(r, r.taken); return [0, 1, 2].map((l) => isl.layer.filter((x) => x === l).length); };
  assert.deepEqual(count(raw), [2, 1, 2], "colourIslands: ground, stamp and relief islands before dropSpecks");
  const sp = Pt.paintRegions(ball, 1, [{ c: stampInk, tau: 0.5, state: 3 }, { c: relief, tau: 0.5, state: 2, speck: 3 }]);
  assert.deepEqual(count(sp), [1, 1, 1], "dropSpecks: the relief's tiny dot and hole stay, or the stamp's dot went");
  assert.ok(sp.specks && sp.specks.some((x) => x) && raw.specks === null, "dropSpecks: no triangles repainted");
  for (let f = 0; f < sp.states.length; f++) assert.equal(sp.states[f], [1, 3, 2][sp.taken[f]], `dropSpecks: triangle ${f} has state ${sp.states[f]}, taken by ${sp.taken[f]}`);
  const big1 = Pt.colourIslands(sp, sp.taken);
  assert.ok(big1.area.every((a, i) => big1.layer[i] !== 2 || a >= 3), "dropSpecks: a relief island smaller than its speck");
  const lidLike = Pt.colourChanges(Pt.filamentLayers([{ ...ball, states: null }, { ...ball, states: new Uint8Array(ball.tri.length / 3).fill(2), dz: 0 }]));
  assert.deepEqual([lidLike.layers, lidLike.multi, lidLike.changes, lidLike.used], [100, 100, 100, 3], "colourChanges: two parts side by side");
  assert.deepEqual(Pt.colourChanges(Uint32Array.from([1, 3, 3, 2, 2, 1])), { layers: 6, multi: 2, changes: 4, used: 3 }, "colourChanges: a layer starts with the last filament");
  const lifted = Pt.filamentLayers([{ ...ball, states: null, dz: 5 }]);
  assert.ok(lifted.length === 125 && !lifted[0] && lifted[30] === 1, "filamentLayers: dz");
  // preview groups (preview.js): the triangles grouped per filament, all of them
  const { previewBuffers } = await import("./shared/texture/preview.js");
  const view = previewBuffers({ pos: reg.pos, tri: reg.tri, skin: { t0: 0, t1: reg.states.length } }, 30, reg.states);
  assert.equal(view.smooth.groups.reduce((n, g) => n + g.count, 0), reg.tri.length, "preview: groups miss triangles");
  assert.deepEqual(view.smooth.groups.map((g) => g.filament), [1, 2, 3], "preview: the groups' filaments");
});

// ---------------------------------------------------------------- translations (no geometry kernel)
await step("translations", async () => {
  const { LANGS, translator, siteStrings } = await import("./shared/i18n.js");
  const gridStrings = (await import("../Gridfinity/web/src/strings.js")).default;
  const portalStrings = (await import("./portal/strings.js")).default;
  const dlStrings = (await import("./download/strings.js")).default;
  const treeStrings = (await import("../Christmas/web/src/strings.js")).default;
  const eggStrings = (await import("../Easter/web/src/strings.js")).default;
  const tableStrings = (await import("../PrinterTable/web/src/strings.js")).default;
  const { buildSheet: downloadSheet } = await import("./download/sheet.js");
  const problems = [];
  const holes = (s) => [...s.matchAll(/\{(\w+(?::\d)?)\}/g)].map((m) => m[1]);
  const forms = (v) => (v && typeof v === "object" ? Object.values(v) : [v]);
  // a text is {en, de}: both non-empty, the same placeholders, and a plural ({one, other}) in both or in neither
  const text = (v, where) => {
    if (!v || typeof v !== "object" || LANGS.some((l) => !(l in v))) return problems.push(`${where}: not {${LANGS.join(", ")}}`);
    const plural = LANGS.map((l) => typeof v[l] === "object");
    if (plural.some((p) => p !== plural[0])) return problems.push(`${where}: plural in one language only`);
    for (const l of LANGS) {
      if (forms(v[l]).some((f) => typeof f !== "string" || !f.trim())) problems.push(`${where}.${l}: empty`);
      if (plural[0] && !("other" in v[l])) problems.push(`${where}.${l}: no "other" form`);
    }
    const sets = LANGS.map((l) => [...new Set(forms(v[l]).flatMap(holes))].sort().join(" "));
    if (sets.some((s) => s !== sets[0])) problems.push(`${where}: placeholders ${LANGS.map((l, i) => `${l} {${sets[i]}}`).join(" vs ")}`);
  };
  const dicts = { site: siteStrings, grid: gridStrings, portal: portalStrings, dl: dlStrings, tree: treeStrings, egg: eggStrings, table: tableStrings };
  for (const [name, dict] of Object.entries(dicts)) for (const [k, v] of Object.entries(dict)) text(v, `${name} ${k}`);
  for (const m of readJson("models.json")) {
    text(m.title, `models.json ${m.id} title`);
    text(m.summary, `models.json ${m.id} summary`);
    m.facts.forEach((f, i) => text(f, `models.json ${m.id} fact ${i}`));
  }
  for (const s of readJson("sections.json")) {
    text(s.title, `sections.json ${s.id} title`);
    if (s.lede) text(s.lede, `sections.json ${s.id} lede`);
  }
  const dls = downloadModels();
  for (const m of dls) {
    m.images.forEach((im, i) => text(im.alt, `${m.id} image ${i} alt`));
    m.parts.forEach((p, i) => { text(p.name, `${m.id} part ${i} name`); text(p.orient, `${m.id} part ${i} orient`); });
    (m.files ?? []).forEach((f, i) => text(f.label, `${m.id} file ${i} label`));
    text(m.print.material, `${m.id} print material`);
    (m.print.notes ?? []).forEach((n, i) => text(n, `${m.id} print note ${i}`));
    m.steps.forEach((s, i) => text(s, `${m.id} step ${i}`));
  }
  for (const f of ["bin_params.json", "baseplate_params.json"]) {
    for (const [name, v] of Object.entries(JSON.parse(fs.readFileSync(path.join(root, "Gridfinity/spec", f), "utf8")).variants)) {
      text(v.title, `${f} ${name} title`);
      for (const [k, p] of Object.entries(v.parameters)) {
        text(p.label, `${f} ${name}.${k} label`);
        text(p.help, `${f} ${name}.${k} help`);
        for (const [o, label] of p.options ?? []) text(label, `${f} ${name}.${k} option ${o}`);
      }
    }
  }
  for (const [k, p] of Object.entries(JSON.parse(fs.readFileSync(path.join(root, "Gridfinity/spec/battery_params.json"), "utf8")).parameters)) {
    if (k.startsWith("_")) continue;
    text(p.label, `battery_params.json ${k} label`);
    text(p.help, `battery_params.json ${k} help`);
    for (const [o, label] of p.options ?? []) text(label, `battery_params.json ${k} option ${o}`);
  }
  const treeSpec = JSON.parse(fs.readFileSync(path.join(root, "Christmas/spec/tree_params.json"), "utf8"));
  text(treeSpec.title, "tree_params.json title");
  for (const [k, p] of Object.entries(treeSpec.parameters)) {
    text(p.label, `tree_params.json ${k} label`);
    text(p.help, `tree_params.json ${k} help`);
    for (const [o, label] of p.options ?? []) text(label, `tree_params.json ${k} option ${o}`);
  }
  const starSpec = JSON.parse(fs.readFileSync(path.join(root, "Christmas/spec/star_params.json"), "utf8"));
  text(starSpec.title, "star_params.json title");
  for (const [k, p] of Object.entries(starSpec.parameters)) {
    text(p.label, `star_params.json ${k} label`);
    text(p.help, `star_params.json ${k} help`);
    for (const [o, label] of p.options ?? []) text(label, `star_params.json ${k} option ${o}`);
  }
  for (const [k, lamp] of Object.entries(starSpec.lamps)) {
    if (k.startsWith("_")) continue;
    text(lamp.label, `star_params.json lamp ${k} label`);
    text(lamp.help, `star_params.json lamp ${k} help`);
  }
  const coreSpec = JSON.parse(fs.readFileSync(path.join(root, "Christmas/spec/corestar_params.json"), "utf8"));
  text(coreSpec.title, "corestar_params.json title");
  for (const [k, p] of Object.entries(coreSpec.parameters)) {
    text(p.label, `corestar_params.json ${k} label`);
    text(p.help, `corestar_params.json ${k} help`);
    for (const [o, label] of p.options ?? []) text(label, `corestar_params.json ${k} option ${o}`);
  }
  for (const [k, lamp] of Object.entries(coreSpec.lamps)) {
    if (k.startsWith("_")) continue;
    text(lamp.label, `corestar_params.json lamp ${k} label`);
    text(lamp.help, `corestar_params.json lamp ${k} help`);
  }
  const plugSpec = JSON.parse(fs.readFileSync(path.join(root, "Christmas/spec/plugstar_params.json"), "utf8"));
  text(plugSpec.title, "plugstar_params.json title");
  for (const [k, p] of Object.entries(plugSpec.parameters)) {
    text(p.label, `plugstar_params.json ${k} label`);
    text(p.help, `plugstar_params.json ${k} help`);
    for (const [o, label] of p.options ?? []) text(label, `plugstar_params.json ${k} option ${o}`);
  }
  const eggSpec = JSON.parse(fs.readFileSync(path.join(root, "Easter/spec/egg_params.json"), "utf8"));
  text(eggSpec.title, "egg_params.json title");
  for (const [k, p] of Object.entries(eggSpec.parameters)) {
    text(p.label, `egg_params.json ${k} label`);
    text(p.help, `egg_params.json ${k} help`);
    for (const [o, label] of p.options ?? []) text(label, `egg_params.json ${k} option ${o}`);
  }
  const bunnySpec = JSON.parse(fs.readFileSync(path.join(root, "Easter/spec/bunny_params.json"), "utf8"));
  text(bunnySpec.title, "bunny_params.json title");
  for (const [k, v] of Object.entries(bunnySpec.variants)) text(v.title, `bunny_params.json variant ${k} title`);
  for (const [k, p] of Object.entries(bunnySpec.parameters)) {
    text(p.label, `bunny_params.json ${k} label`);
    text(p.help, `bunny_params.json ${k} help`);
    for (const [o, label] of p.options ?? []) text(label, `bunny_params.json ${k} option ${o}`);
  }
  const tableSpec = JSON.parse(fs.readFileSync(path.join(root, "PrinterTable/spec/table_params.json"), "utf8"));
  text(tableSpec.title, "table_params.json title");
  for (const g of tableSpec.groups) text(g.label, `table_params.json group ${g.id}`);
  for (const p of tableSpec.presets) text(p.label, `table_params.json preset ${p.id}`);
  for (const [k, p] of Object.entries(tableSpec.parameters)) {
    text(p.label, `table_params.json ${k} label`);
    text(p.help, `table_params.json ${k} help`);
    for (const [o, label] of p.options ?? []) text(label, `table_params.json ${k} option ${o}`);
    if (!tableSpec.groups.some((g) => g.id === p.group)) problems.push(`table_params.json ${k}: unknown group "${p.group}"`);
  }
  // keys are only written as literals: "ns.key" in the code, data-i18n="key" and data-i18n-attr="attr:key;…" in pages
  const keysIn = (rel) => {
    const s = fs.readFileSync(path.join(root, rel), "utf8"), keys = new Set();
    for (const m of s.matchAll(/["'](?:site|portal|update|common|case|box|battery|plate|tool|jig|sheet|dl|tree|star|plugstar|corestar|egg|bunny|table)\.[A-Za-z]\w*["']/g)) keys.add(m[0].slice(1, -1));
    for (const [, attr] of s.matchAll(/data-i18n-attr="([^"]+)"/g)) for (const pair of attr.split(";")) keys.add(pair.split(":")[1].trim());
    return [...keys].filter((k) => !/\.(m?js|json|html|css|md|png)$/.test(k)); // not file names like "portal.js"
  };
  const files = (dir, re) => fs.readdirSync(path.join(root, dir)).filter((f) => re.test(f)).map((f) => `${dir}/${f}`);
  const users = {
    grid: [...["app", "bin", "baseplate", "insert", "jig", "battery"].flatMap((d) => files(`Gridfinity/web/${d}`, /^(index\.html|.*\.js)$/)),
      ...files("Gridfinity/web/src", /\.js$/).filter((f) => !f.endsWith("strings.js"))],
    portal: ["site/portal/index.html", "site/portal/portal.js"],
    dl: files("site/download", /^(index\.html|.*\.js)$/).filter((f) => !f.endsWith("strings.js")),
    tree: [...files("Christmas/web/tree", /^(index\.html|.*\.js)$/), ...files("Christmas/web/star", /^(index\.html|.*\.js)$/), ...files("Christmas/web/plugstar", /^(index\.html|.*\.js)$/), ...files("Christmas/web/corestar", /^(index\.html|.*\.js)$/),
      ...files("Christmas/web/src", /\.js$/).filter((f) => !f.endsWith("strings.js"))], // the Christmas pages' texts
    egg: [...files("Easter/web/egg", /^(index\.html|.*\.js)$/), ...files("Easter/web/bunny", /^(index\.html|.*\.js)$/),
      ...files("Easter/web/src", /\.js$/).filter((f) => !f.endsWith("strings.js"))], // the egg's and the bunnies' texts
    table: [...files("PrinterTable/web/table", /^(index\.html|.*\.js)$/), ...files("PrinterTable/web/src", /\.js$/).filter((f) => !f.endsWith("strings.js"))],
    site: ["site/build.mjs"], // the nav bar
  };
  const used = new Set();
  for (const [name, list] of Object.entries(users)) {
    for (const rel of list) for (const k of keysIn(rel)) {
      used.add(k);
      if (!(k in dicts[name]) && !(k in siteStrings)) problems.push(`${rel}: unknown key ${k}`);
    }
  }
  for (const [name, dict] of Object.entries(dicts)) for (const k of Object.keys(dict)) if (!used.has(k)) problems.push(`${name}: unused key ${k}`);
  // build sheets and the window SVG in both languages: everything filled in, and German differs from English
  const { caseEnv } = await import("../Gridfinity/web/src/expr.js");
  const { buildSheet, windowSVG } = await import("../Gridfinity/web/src/case.js");
  const { binEnv, binBuildSheet } = await import("../Gridfinity/web/src/bin.js");
  const { plateEnv, plateBuildSheet } = await import("../Gridfinity/web/src/baseplate.js");
  const { setClipper, rect } = await import("../Gridfinity/web/src/outline.js");
  const { insertEnv, insertBuildSheet, insertSvg } = await import("../Gridfinity/web/src/insert.js");
  const { jigEnv, jigBuildSheet, jigSvg } = await import("../Gridfinity/web/src/jig.js");
  const { pageEnv, batteryBuildSheet, footHalf } = await import("../Gridfinity/web/src/battery.js");
  setClipper((await import("node:module")).createRequire(import.meta.url)("clipper-lib"));
  const spec = (f) => JSON.parse(fs.readFileSync(path.join(root, "Gridfinity/spec", f), "utf8"));
  const cs = spec("case_params.json"), bs = spec("bin_params.json"), ps = spec("baseplate_params.json"), bat = spec("battery_params.json");
  const batIn = Object.fromEntries(Object.entries(bat.parameters).filter(([k]) => !k.startsWith("_")).map(([k, p]) => [k, p.default]));
  const batEnvs = [batIn, { ...batIn, cell: "9V", per_cell: 1, x_count: 1, y_count: 5 }, { ...batIn, cell: "AA", layout: "lie", x_count: 5, y_count: 3 },
    { ...batIn, cell: "9V", packing: "dense", x_count: 2, y_count: 2 }].map((i) => pageEnv(bat, bs, i));
  batEnvs.forEach((e, i) => assert.ok(e.ok, `battery page env ${i}: ${e.problems.map((p) => p.code)}`));
  // dense packing: never fewer than per cell, webs never thinner than set, pockets 1.0 inside the lip, and a pocket
  // floor is either sunk into its cell's foot (with foot_wall left) or on the bridge
  {
    const half = bs.official.pitch / 2, near = (v, n) => 42 * Math.min(n - 1, Math.max(0, Math.round(v / 42 + (n - 1) / 2))) - 21 * (n - 1);
    for (const cell of ["AA", "AAA", "9V"]) for (const [x, y] of [[1, 1], [1, 5], [2, 2], [3, 4], [6, 5]]) for (const web of [0.4, 1.5]) {
      const io = { ...batIn, cell, x_count: x, y_count: y, web, per_cell: 1 };
      const d = pageEnv(bat, bs, { ...io, packing: "dense" }), c = pageEnv(bat, bs, io), tag = `${cell} ${x}x${y} web ${web}`;
      assert.ok(d.count >= c.count, `battery dense ${tag}: ${d.count} < ${c.count}`);
      const P = d.pockets, ax = d.W / 2 - bs.official.lip.depth - bat.stand.rim, ay = d.D / 2 - bs.official.lip.depth - bat.stand.rim;
      for (const q of P) {
        assert.ok(Math.abs(q.x) + q.hx <= ax + 1e-6 && Math.abs(q.y) + q.hy <= ay + 1e-6, `battery dense ${tag}: pocket past the rim`);
        const dx = Math.abs(q.x - near(q.x, x)) + q.hx, dy = Math.abs(q.y - near(q.y, y)) + q.hy;
        const onBridge = Math.abs(q.floorZ - (bs.design.bridge_z + bat.stand.bridge_floor)) < 1e-9;
        assert.ok(onBridge || (Math.max(dx, dy) <= half && Math.max(dx, dy) <= footHalf(bs, q.floorZ) - bat.stand.foot_wall + 1e-6),
          `battery dense ${tag}: floor ${q.floorZ} at reach ${Math.max(dx, dy).toFixed(2)}`);
      }
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        const a = P[i], b = P[j];
        const g = a.d ? Math.hypot(a.x - b.x, a.y - b.y) - a.hx - b.hx : Math.max(Math.abs(a.x - b.x) - a.hx - b.hx, Math.abs(a.y - b.y) - a.hy - b.hy);
        assert.ok(g >= web - 1e-6, `battery dense ${tag}: web ${g.toFixed(3)}`);
      }
    }
  }
  const caseIn = Object.fromEntries(Object.entries(cs.parameters).map(([k, p]) => [k, p.default]));
  const sizes = { Base: [1, 2, 3], Lid: [1, 2, 3], Latch: [1, 2, 3], Seal: [1, 2, 3] };
  const toolIn = { ...Object.fromEntries(Object.entries(bs.variants.insert.parameters).map(([k, p]) => [k, p.default])), auto_size: true, auto_height: true };
  const toolEnv = insertEnv(bs, toolIn, [{ name: "Caliper", outline: rect(-60, -10, 60, 10), height: 16, depth: null, x: 0, y: 0, rot: 0, fingers: "auto" }]);
  assert.ok(toolEnv.ok, `tool insert env: ${toolEnv.problems.map((p) => p.code)}`);
  const sheets = (t) => [
    buildSheet(caseEnv(cs, caseIn), "5x4x6", sizes, t), windowSVG(caseEnv(cs, caseIn), t),
    binBuildSheet(binEnv(bs, { variant: "label", x_count: 3, y_count: 2, z_count: 6, magnets: true, plate_gap: 0 }), "3x2x6", "Box", "fit", t),
    plateBuildSheet(plateEnv(ps, { variant: "drawer", width: 600, depth: 380, clearance: 0.5, spare_x: "left", spare_y: "back", bottom: true,
      bottom_h: 4, magnets: true, drawer_h: 60 }), "600x380mm", "Plate", t),
    plateBuildSheet(plateEnv(ps, { variant: "grid", x_count: 4, y_count: 4, bottom: false, bottom_h: 4, magnets: false }), "4x4", "Plate", t),
    insertBuildSheet(toolEnv, "3x2x4", "Tool Insert", t),
    insertSvg(toolEnv, { title: t("sheet.toolSvgTitle", { tag: "3x2x4" }), scale: t("sheet.toolSvgScale") }),
    jigBuildSheet(jigEnv(bs, { x_count: 3, layout: "auto", plate_gap: 0, clearance: 0.15, base: 2.5 }), "3u_2col", "Label Jig", "UV", t),
    jigBuildSheet(jigEnv(bs, { x_count: 10, layout: "auto", plate_gap: 0, clearance: 0.15, base: 2.5 }), "10u_1col", "Label Jig", "UV", t),
    ...batEnvs.map((e) => batteryBuildSheet(e, "tag", t("battery.title"), t("box.fitOk", { x: e.caseSize[0], y: e.caseSize[1], z: e.caseNeed }), t)),
  ];
  const out = Object.fromEntries(LANGS.map((l) => [l, sheets(translator(gridStrings, l))]));
  for (const l of LANGS) out[l].forEach((s, i) => {
    const bad = /undefined|NaN|\{\w+(?::\d)?\}|\b(?:sheet|common|plate|box|battery|case)\.[a-z]\w*/.exec(s);
    if (bad) problems.push(`sheet ${i} (${l}): "${bad[0]}"`);
  });
  out.de.forEach((s, i) => { if (s === out.en[i]) problems.push(`sheet ${i}: German = English`); });
  { // Christmas tree build sheets: each slicer, and without bands
    const { treeEnv, treeBuildSheet } = await import("../Christmas/web/src/tree.js");
    const defaults = Object.fromEntries(Object.entries(treeSpec.parameters).map(([k, p]) => [k, p.default]));
    const cases = [...treeSpec.parameters.slicer.options.map(([s]) => [defaults, s]), [{ ...defaults, bands: false }, "prusa"],
      [{ ...defaults, top: "sharp" }, "bambu"], [{ ...defaults, top: "star" }, "prusa"], [{ ...defaults, top: "star", star_filament: "1", bands: false }, "orca"]];
    const tsheets = (l) => cases.map(([inp, s]) => treeBuildSheet(treeEnv(treeSpec, inp), "Tree", s, treeSpec.colors, translator(treeStrings, l)));
    const tout = Object.fromEntries(LANGS.map((l) => [l, tsheets(l)]));
    for (const l of LANGS) tout[l].forEach((s, i) => {
      const bad = /undefined|NaN|\{\w+(?::\d)?\}|\btree\.[a-z]\w*/.exec(s);
      if (bad) problems.push(`tree sheet ${i} (${l}): "${bad[0]}"`);
    });
    tout.de.forEach((s, i) => { if (s === tout.en[i]) problems.push(`tree sheet ${i}: German = English`); });
  }
  { // Christmas star build sheets: every lamp at its smallest star
    const { starEnv, starBuildSheet, minDiameter } = await import("../Christmas/web/src/star.js");
    const defaults = Object.fromEntries(Object.entries(starSpec.parameters).map(([k, p]) => [k, p.default]));
    const cases = starSpec.parameters.lamp.options.map(([lamp]) => ({ ...defaults, lamp, diameter: minDiameter(starSpec, defaults, lamp) }));
    const ssheets = (l) => cases.map((inp) => starBuildSheet(starEnv(starSpec, inp), "Star", starSpec.printers, translator(treeStrings, l), (part) => `${part}.stl`));
    const sout = Object.fromEntries(LANGS.map((l) => [l, ssheets(l)]));
    for (const l of LANGS) sout[l].forEach((s, i) => {
      const bad = /undefined|NaN|\[object|\{\w+(?::\d)?\}|\bstar\.[a-z]\w*/.exec(s);
      if (bad) problems.push(`star sheet ${i} (${l}): "${bad[0]}"`);
    });
    sout.de.forEach((s, i) => { if (s === sout.en[i]) problems.push(`star sheet ${i}: German = English`); });
  }
  { // Christmas star with core build sheets: every lamp at its smallest star
    const { coreEnv, coreBuildSheet, minDiameter } = await import("../Christmas/web/src/corestar.js");
    const defaults = Object.fromEntries(Object.entries(coreSpec.parameters).map(([k, p]) => [k, p.default]));
    const cases = coreSpec.parameters.lamp.options.map(([lamp]) => ({ ...defaults, lamp, diameter: minDiameter(coreSpec, defaults, lamp) }));
    const csheets = (l) => cases.map((inp) => coreBuildSheet(coreEnv(coreSpec, inp), "Star", coreSpec.printers, translator(treeStrings, l), (part) => `${part}.stl`));
    const cout = Object.fromEntries(LANGS.map((l) => [l, csheets(l)]));
    for (const l of LANGS) cout[l].forEach((s, i) => {
      const bad = /undefined|NaN|\[object|\{\w+(?::\d)?\}|\bcorestar\.[a-z]\w*/.exec(s);
      if (bad) problems.push(`core star sheet ${i} (${l}): "${bad[0]}"`);
    });
    cout.de.forEach((s, i) => { if (s === cout.en[i]) problems.push(`core star sheet ${i}: German = English`); });
  }
  { // plug-together star build sheets: with and without the hanging hole, every slicer
    const { plugEnv, plugBuildSheet, defaultAssign } = await import("../Christmas/web/src/plugstar.js");
    const defaults = Object.fromEntries(Object.entries(plugSpec.parameters).map(([k, p]) => [k, p.default]));
    const cases = [[defaults, "Bambu Studio"], [{ ...defaults, hanger: false, points: 7, fit: 0.2 }, "PrusaSlicer"], [{ ...defaults, points: 4, diameter: 400 }, "OrcaSlicer"]];
    const psheets = (l) => cases.map(([inp, slicer]) => plugBuildSheet(plugEnv(plugSpec, inp), "Star", plugSpec.printers, defaultAssign(inp.points), slicer, translator(treeStrings, l), (part) => `${part}.stl`));
    const pout = Object.fromEntries(LANGS.map((l) => [l, psheets(l)]));
    for (const l of LANGS) pout[l].forEach((s, i) => {
      const bad = /undefined|NaN|\[object|\{\w+(?::\d)?\}|\bplugstar\.[a-z]\w*/.exec(s);
      if (bad) problems.push(`plug star sheet ${i} (${l}): "${bad[0]}"`);
    });
    pout.de.forEach((s, i) => { if (s === pout.en[i]) problems.push(`plug star sheet ${i}: German = English`); });
  }
  { // Easter egg build sheets: default (fins, lid in filament 2), smooth, the largest egg and the smallest one with every
    // fin input lowered; text and motifs, zones; colours (lid, relief, text and motifs, with the colour changes)
    const { eggEnv, eggBuildSheet } = await import("../Easter/web/src/egg.js");
    const defaults = Object.fromEntries(Object.entries(eggSpec.parameters).map(([k, p]) => [k, p.default]));
    const changes = { layers: 206, multi: 189, changes: 286, used: 7 };
    const cases = [[{ ...defaults, lid_filament: 2 }, "Bambu Studio", { layers: 187, multi: 187, changes: 187, used: 3 }], [{ ...defaults, pattern: "smooth" }, "PrusaSlicer", null],
      [{ ...defaults, height: 160, width: 82, fins: 60, twist: -140 }, "OrcaSlicer", null], [{ ...defaults, height: 60, fins: 60, twist: 140, lid_filament: 3 }, "Bambu Studio", null],
      [{ ...defaults, pattern: "smooth", text: "Anna\nMax", motif: "bunny", motif_count: 2, tip: "rosette", stamp_filament: 2 }, "PrusaSlicer", changes],
      [{ ...defaults, pattern: "texture", tex_zone: "two", texture2: "waves", text: "Ostern", text_font: "zilla", stamp_place: "lower", motif: "chick", relief_filament: 2, stamp_filament: 3, colour_edge: 35 }, "Bambu Studio", changes],
      [{ ...defaults, pattern: "texture", tex_zone: "lid", tip: "petals", lid_filament: 2, relief_filament: 1 }, "OrcaSlicer", changes],
      [{ ...defaults, pattern: "texture", texture: "blossoms", tex_zone: "two", texture2: "wicker" }, "PrusaSlicer", null],
      [{ ...defaults, pattern: "texture", texture: "image" }, "Bambu Studio", null]];
    const option = (l, key, id) => eggSpec.parameters[key].options.find(([v]) => v === id)?.[1][l] ?? id;
    const sheetNames = (l) => ({ motif: (id) => option(l, eggSpec.parameters.motif.options.some(([v]) => v === id) ? "motif" : "tip", id),
      font: (id) => option(l, "text_font", id), credit: (id) => FONTS[id].credit,
      kind: (id) => (PATTERNS[id] ? "pattern" : MAPS[id] ? "map" : id === "image" ? "image" : "procedural"), source: (id) => MAPS[id]?.source ?? id });
    const { FONTS } = await import("./shared/texture/fonts/fonts.js");
    const { PATTERNS } = await import("./shared/texture/patterns.js"), { MAPS } = await import("./shared/texture/maps.js");
    const esheets = (l) => cases.map(([inp, slicer, count]) => eggBuildSheet(eggEnv(eggSpec, inp), "Egg", eggSpec.printers, slicer, count, translator(eggStrings, l),
      (part) => `${part}.stl`, (id) => option(l, "texture", id), sheetNames(l)));
    const eout = Object.fromEntries(LANGS.map((l) => [l, esheets(l)]));
    for (const l of LANGS) eout[l].forEach((s, i) => {
      const bad = /undefined|NaN|\[object|\{\w+(?::\d)?\}|\begg\.[a-z]\w*/.exec(s);
      if (bad) problems.push(`egg sheet ${i} (${l}): "${bad[0]}"`);
    });
    eout.de.forEach((s, i) => { if (s === eout.en[i]) problems.push(`egg sheet ${i}: German = English`); });
  }
  { // Easter bunny build sheets: both default bunnies (one colour), the smallest egg bunny with both ears folded and
    // every colour set (lid, ears, inner ears), a flat round bunny whose tail moves to the head, the largest one (plate
    // on the 360 mm bed, too big for the smaller printers), the ears moved up, legs (pads in their own filament or not)
    const { bunnyEnv, bunnyBuildSheet, bunnyPaint, bunnySizes } = await import("../Easter/web/src/bunny.js");
    const P = bunnySpec.parameters, base = Object.fromEntries(Object.entries(P).map(([k, p]) => [k, p.default]));
    const of = (v, extra = {}) => ({ ...base, ...bunnySpec.variants[v].defaults, ...extra });
    const cases = [[of("egg"), "Bambu Studio", 256], [of("round"), "PrusaSlicer", 256],
      [of("egg", { height: P.height.min, width: P.width.min, split: P.split.min, fold: "both", fold_angle: P.fold_angle.min, lid_filament: 2, ear_filament: 3, inner_filament: 4 }), "OrcaSlicer", 256],
      [of("round", { belly_at: P.belly_at.min, height: P.height.min, tail: true }), "Bambu Studio", 256],
      [of("round", { height: P.height.max, belly: P.belly.max, head: P.head.max, fold: "right", ear_filament: 2 }), "PrusaSlicer", 360],
      [of("egg", { height: P.height.min, ear_spacing: P.ear_spacing.max, ear_splay: P.ear_splay.max, fold: "none" }), "OrcaSlicer", 256],
      [of("egg", { feet: "legs", pad_filament: 3, lid_filament: 2 }), "PrusaSlicer", 256],
      [of("round", { feet: "legs", tail: false, pad_filament: 0, text: "Anna" }), "OrcaSlicer", 256],
      // surfaces: smooth with text and face in their own filament, textures in every zone, a pattern, a map, an image
      [of("round", { pattern: "smooth", text: "Anna\nMax", face: "face_mouth", stamp_filament: 2 }), "PrusaSlicer", 256],
      [of("egg", { text: "Ostern", text_font: "zilla", face: "face_sleepy", relief_filament: 2, stamp_filament: 3, colour_edge: 35 }), "Bambu Studio", 256],
      [of("round", { tex_zone: "lid", lid_filament: 2, relief_filament: 1, tex_ramp: 0 }), "OrcaSlicer", 256],
      [of("round", { texture: "blossoms", tex_zone: "two", texture2: "wicker" }), "PrusaSlicer", 256],
      [of("egg", { texture: "image", tex_zone: "lower" }), "Bambu Studio", 256]];
    const { bunnySheetSurface, PAINT_SPECK } = await import("../Easter/web/src/bunny_skin.js");
    const { FONTS } = await import("./shared/texture/fonts/fonts.js");
    const { PATTERNS } = await import("./shared/texture/patterns.js"), { MAPS } = await import("./shared/texture/maps.js");
    const option = (l, key, id) => P[key].options.find(([v]) => v === id)?.[1][l] ?? id;
    const sheetNames = (l) => ({ font: (id) => option(l, "text_font", id), credit: (id) => FONTS[id].credit, face: (id) => option(l, "face", id),
      kind: (id) => (PATTERNS[id] ? "pattern" : MAPS[id] ? "map" : id === "image" ? "image" : "procedural"), source: (id) => MAPS[id]?.source ?? id });
    const changes = { layers: 206, multi: 189, changes: 286, used: 7 };
    const bsheets = (l) => cases.map(([inp, slicer, bed]) => {
      const env = bunnyEnv(bunnySpec, inp), sz = bunnySizes(env), paint = bunnyPaint(env, inp), tr = translator(eggStrings, l);
      const sizes = { lower: sz.lower, lid: sz.lid, ear_right: sz.ear, ear_left: sz.ear };
      const extra = { ...bunnySheetSurface(env, tr, (id) => option(l, "texture", id), sheetNames(l)), changes: paint.filaments.length > 1 ? changes : null, speck: PAINT_SPECK };
      return bunnyBuildSheet(env, paint, "Bunny", bunnySpec.printers, slicer, sizes, bed, tr, (part) => `${part}.stl`, extra);
    });
    const bout = Object.fromEntries(LANGS.map((l) => [l, bsheets(l)]));
    for (const l of LANGS) bout[l].forEach((s, i) => {
      const bad = /undefined|NaN|\[object|\{\w+(?::\d)?\}|\bbunny\.[a-z]\w*/.exec(s);
      if (bad) problems.push(`bunny sheet ${i} (${l}): "${bad[0]}"`);
    });
    bout.de.forEach((s, i) => { if (s === bout.en[i]) problems.push(`bunny sheet ${i}: German = English`); });
  }
  for (const m of dls) { // build sheets of the download pages
    const sh = Object.fromEntries(LANGS.map((l) => [l, downloadSheet(m, translator(dlStrings, l))]));
    for (const l of LANGS) {
      const bad = /undefined|NaN|\[object|\{\w+(?::\d)?\}|\bdl\.[a-z]\w*/.exec(sh[l]);
      if (bad) problems.push(`${m.id} build sheet (${l}): "${bad[0]}"`);
    }
    if (sh.de === sh.en) problems.push(`${m.id} build sheet: German = English`);
  }
  assert.deepEqual(problems, [], `translation problems:\n${problems.join("\n")}`);
  assert.equal(translator(gridStrings, "de")("plate.valBoxes", { n: 1, h: 10.55 }), "bis 1 Einheit (10,6 mm)"); // plural, decimal comma
  assert.equal(translator(gridStrings, "en")("plate.valBoxes", { n: 2, h: 17.5 }), "up to 2 units (17.5 mm)");
  for (const [header, want] of [["de-DE,de;q=0.9,en;q=0.8", "de"], ["en-US,de;q=0.5", "en"], ["fr-FR,de;q=0.7", "de"], ["", "en"], ["de;q=0, en;q=0.1", "en"]])
    assert.equal(acceptLanguage(header), want, `Accept-Language: ${header}`);
});

// ---------------------------------------------------------------- build
await step("site build", () => {
  execFileSync(process.execPath, [path.join(site, "build.mjs"), "--version", "test-1", "--out", dist], { stdio: "pipe" });
  const read = (rel) => fs.readFileSync(path.join(dist, rel), "utf8");
  assert.equal(JSON.parse(read("version.json")).version, "test-1");
  assert.ok(!read("index.html").includes("<!--site:"), "portal placeholder left");
  const reg = JSON.parse(read("models.json"));
  assert.ok(Array.isArray(reg.sections) && reg.sections.length >= 1, "no sections");
  for (const s of reg.sections) assert.ok(s.title?.en && s.title?.de && s.models.length, `section ${s.id}: no title or no models`);
  const models = reg.sections.flatMap((s) => s.models);
  assert.ok(models.length >= 1, "no models");
  for (const m of models) {
    const html = read(`${m.href}index.html`);
    assert.match(html, /^<!doctype html>/i, `${m.id}: not a full document`);
    assert.ok(html.includes('class="site-nav"') && !html.includes("<!--site:nav-->"), `${m.id}: nav missing`);
    assert.ok(!m.facts.some((f) => Object.values(f).some((s) => /\{\w+\.\w+\}/.test(s))), `${m.id}: unfilled fact`);
    if (m.image) assert.ok(fs.existsSync(path.join(dist, m.image)), `${m.id}: image missing`);
    if (m.kind === "download") { // the page builds its links from model.json, out of reach of the URL check below
      const content = JSON.parse(read(`${m.href}model.json`));
      for (const [rel, n] of Object.entries(content.sizes)) {
        const f = path.join(dist, m.href, rel);
        assert.ok(fs.existsSync(f) && fs.statSync(f).size === n, `${m.id}: ${rel} missing or not ${n} bytes`);
      }
    }
  }
  const wasm = fs.readFileSync(path.join(dist, "vendor/opencascade-gz.wasm"));
  assert.ok(wasm[0] === 0x1f && wasm[1] === 0x8b, "kernel is not gzipped");
  // every relative URL in pages and modules must resolve inside the site
  const broken = [];
  for (const rel of walk(dist).filter((f) => /\.(html|js)$/.test(f) && !f.startsWith("vendor/"))) {
    for (const [, ref] of read(rel).matchAll(/["'`](\.{1,2}\/[^"'`\s$?#]*)["'`]/g)) {
      const target = path.join(dist, path.dirname(rel), ref);
      if (!fs.existsSync(target)) broken.push(`${rel} -> ${ref}`);
    }
  }
  assert.deepEqual(broken, [], "broken relative URLs");
});

// ---------------------------------------------------------------- cloud (Cloudflare Worker, CLOUD.md)
await step("cloud: Cloudflare limits and wrangler.json", () => {
  const files = walk(dist);
  assert.ok(files.length <= 20_000, `${files.length} files: a free Worker takes at most 20,000`);
  const big = files.filter((f) => fs.statSync(path.join(dist, f)).size > 25 * 1048576);
  assert.deepEqual(big, [], "files over 25 MiB (the Worker's limit per file)");
  const cfg = JSON.parse(fs.readFileSync(path.join(site, "wrangler.json"), "utf8"));
  assert.equal(cfg.assets?.directory, "./dist", "wrangler.json must deploy site/dist");
  // the overview hides its update panel only on a real 404 from api/status (no SPA fallback page)
  assert.equal(cfg.assets?.not_found_handling, "none", "wrangler.json: not_found_handling must be none");
  // Access protects the workers.dev hostname; preview URLs would be further hostnames
  assert.equal(cfg.preview_urls, false, "wrangler.json: preview_urls must be false");
  assert.equal(cfg.main, undefined, "wrangler.json: static files only, no Worker script");
});

// ---------------------------------------------------------------- server (static)
await step("server: static serving", async () => {
  fs.writeFileSync(path.join(tmp, "secret.txt"), "outside the site");
  fs.writeFileSync(path.join(dist, ".hidden"), "dot file");
  const server = createSiteServer({ dir: dist });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port, base = `http://127.0.0.1:${port}`;
  const raw = (p) => new Promise((resolve, reject) => http.get({ host: "127.0.0.1", port, path: p }, (res) => { res.resume(); resolve(res.statusCode); }).on("error", reject));
  try {
    let r = await fetch(`${base}/`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /^text\/html/);
    r = await fetch(`${base}/models/gridfinity-rugged-case`, { redirect: "manual" });
    assert.equal(r.status, 301);
    assert.equal(r.headers.get("location"), "/models/gridfinity-rugged-case/");
    r = await fetch(`${base}/vendor/opencascade-gz.wasm`);
    assert.equal(r.headers.get("content-type"), "application/wasm");
    assert.equal(r.headers.get("content-encoding"), null, "kernel must not be compressed twice");
    const etag = r.headers.get("etag");
    assert.equal(Buffer.from(await r.arrayBuffer())[0], 0x1f);
    r = await fetch(`${base}/vendor/opencascade-gz.wasm`, { headers: { "If-None-Match": etag } });
    assert.equal(r.status, 304);
    r = await fetch(`${base}/vendor/three.module.js`, { headers: { "Accept-Encoding": "gzip" } });
    assert.equal(r.headers.get("content-encoding"), "gzip");
    assert.match(await r.text(), /REVISION/);
    for (const p of ["/..%2fsecret.txt", "/%2e%2e/secret.txt", "/models/../../secret.txt", "/.hidden", "/nothing.js"]) {
      assert.equal(await raw(p), 404, p);
    }
    const dl = JSON.parse(fs.readFileSync(path.join(dist, "models.json"), "utf8")).sections.flatMap((x) => x.models).find((m) => m.kind === "download");
    if (dl) { // download files (STL, 3MF, STEP) come back byte for byte
      const rel = JSON.parse(fs.readFileSync(path.join(dist, dl.href, "model.json"), "utf8")).parts[0].files[0];
      r = await fetch(`${base}/${dl.href}${rel}`);
      assert.equal(r.status, 200, rel);
      assert.ok(Buffer.from(await r.arrayBuffer()).equals(fs.readFileSync(path.join(dist, dl.href, rel))), `${rel} differs`);
    }
    r = await fetch(`${base}/api/status`);
    const s = await r.json();
    assert.equal(s.mode, "static");
    assert.equal(s.current.version, "test-1");
    r = await fetch(`${base}/api/update`, { method: "POST" });
    assert.equal(r.status, 409);
  } finally {
    server.close();
    fs.rmSync(path.join(dist, ".hidden"));
  }
});

// ---------------------------------------------------------------- untar
function tarOf(entries) { // hand-made ustar archive
  const blocks = [];
  for (const [name, content] of entries) {
    const data = Buffer.from(content), h = Buffer.alloc(512);
    h.write(name, 0, 100);
    h.write("0000644\0", 100);
    h.write(`${data.length.toString(8).padStart(11, "0")}\0`, 124);
    h.write("        ", 148);
    h.write("0", 156);
    h.write("ustar\u000000", 257);
    let sum = 0;
    for (const b of h) sum += b;
    h.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
    blocks.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  return Buffer.concat([...blocks, Buffer.alloc(1024)]);
}

await step("untar", () => {
  const files = untar(zlib.gunzipSync(tarGz(dist)));
  const expected = walk(dist);
  for (const f of expected) assert.ok(files.get(f)?.equals(fs.readFileSync(path.join(dist, f))), f);
  assert.equal([...files.values()].filter(Boolean).length, expected.length);
  assert.equal(untar(tarOf([["a/b.txt", "hi"]])).get("a/b.txt").toString(), "hi");
  for (const bad of ["../evil.txt", "a/../../evil.txt", "/etc/evil", "C:/evil"]) assert.throws(() => untar(tarOf([[bad, "x"]])), /unsafe/, bad);
});

// ---------------------------------------------------------------- updater
await step("updater against a fake GitHub", async () => {
  const releases = [], blobs = new Map();
  let tokenLeaks = 0, dropDownloads = 0;
  const gh = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    const json = (code, d) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(d)); };
    if (u.pathname.startsWith("/storage/")) { // signed download URL: must arrive without the token
      if (req.headers.authorization) { tokenLeaks++; res.writeHead(400); return res.end(); }
      if (dropDownloads > 0) { dropDownloads--; return req.socket.destroy(); } // network failure mid-request
      res.writeHead(200, { "Content-Type": "application/octet-stream" });
      return res.end(blobs.get(u.pathname.slice(9)));
    }
    if (req.headers.authorization !== "Bearer test-token") return json(401, { message: "Bad credentials" });
    if (u.pathname === "/repos/me/cad/releases") return json(200, [...releases].reverse());
    const m = /^\/repos\/me\/cad\/releases\/assets\/(\d+)$/.exec(u.pathname);
    if (m && req.headers.accept === "application/octet-stream") {
      res.writeHead(302, { Location: `http://127.0.0.1:${gh.address().port}/storage/${m[1]}` });
      return res.end();
    }
    json(404, { message: "Not Found" });
  });
  await new Promise((r) => gh.listen(0, "127.0.0.1", r));
  // tarGz blocks this process for seconds (the site is large): afterwards let the event loop see that the server closed
  // its idle keep-alive connections (after 5 s), or the next fetch reuses a dead socket and fails with ECONNRESET
  const publish = async (version, { corrupt = false } = {}) => {
    const dir = path.join(tmp, `release-${version}`);
    fs.cpSync(dist, dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "version.json"), JSON.stringify({ version, commit: "test", builtAt: new Date().toISOString() }));
    const buf = tarGz(dir), id = String(releases.length + 1);
    blobs.set(id, buf);
    releases.push({
      tag_name: `site-${version}`, draft: false, prerelease: false, html_url: `https://example.invalid/${version}`,
      published_at: new Date(Date.UTC(2026, 0, 1, 0, Number(id))).toISOString(),
      assets: [{ id: Number(id), name: "site.tar.gz", size: buf.length, digest: `sha256:${corrupt ? sha256(Buffer.from("x")) : sha256(buf)}` }],
    });
    await sleep(200);
  };

  const data = path.join(tmp, "data");
  let child, out = "", base;
  const start = async () => {
    out = "";
    child = spawn(process.execPath, [path.join(site, "server", "server.mjs")], {
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env, PORT: "0", DATA_DIR: data, GITHUB_REPO: "me/cad", GITHUB_TOKEN: "test-token",
        GITHUB_API_URL: `http://127.0.0.1:${gh.address().port}`, UPDATE_INTERVAL_MIN: "0", KEEP_VERSIONS: "2", RETRY_DELAYS_S: "0.5,0.5",
      },
    });
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    base = `http://127.0.0.1:${await until(() => /listening on port (\d+)/.exec(out)?.[1], "server start")}`;
  };
  const stop = () => new Promise((r) => { child.once("exit", r); child.kill(); });
  const state = async () => (await fetch(`${base}/api/status`)).json();
  const update = async () => (await fetch(`${base}/api/update`, { method: "POST" })).json();

  try {
    await start();
    let s = await until(async () => { const v = await state(); return v.lastCheck && v; }, "first check");
    assert.match(s.lastError, /no site-\* release/);
    assert.equal((await fetch(`${base}/`)).status, 503, "waiting page while nothing is installed");
    assert.match(await (await fetch(`${base}/`, { headers: { "Accept-Language": "de-DE,de;q=0.9" } })).text(), /lang="de".*Die Website wird installiert/s);

    await publish("v1");
    s = await update();
    assert.equal(s.current?.version, "v1", s.lastError ?? "v1 not installed");
    assert.equal((await (await fetch(`${base}/version.json`)).json()).version, "v1");
    assert.equal((await fetch(`${base}/models/gridfinity-rugged-case/`)).status, 200);

    await publish("v2");
    dropDownloads = 1;
    s = await update();
    assert.equal(s.current.version, "v2", s.lastError ?? "v2 not installed after a dropped connection");
    assert.match(out, /download: fetch failed .* - retrying in/, "the dropped download was not retried");

    await publish("v3", { corrupt: true });
    s = await update();
    assert.match(s.lastError, /checksum/);
    assert.equal(s.current.version, "v2", "a bad download must not replace the site");
    assert.equal(s.updateAvailable, true);

    await publish("v4");
    s = await update();
    assert.equal(s.current.version, "v4");
    assert.equal(s.lastError, null);
    assert.deepEqual(s.installed, ["v2", "v4"], "KEEP_VERSIONS=2 keeps the current and one previous version");
    assert.equal(tokenLeaks, 0, "the token was sent to the storage URL");

    await stop();
    await start();
    s = await state();
    assert.equal(s.current?.version, "v4", "the installed version survives a restart");
    assert.equal((await fetch(`${base}/`)).status, 200);
  } catch (e) {
    e.message += `\n--- server log ---\n${out}`;
    throw e;
  } finally {
    if (child?.exitCode === null) await stop();
    gh.close();
  }
});

if (args.includes("--keep")) console.log(`test files kept in ${tmp}`);
else fs.rmSync(tmp, { recursive: true, force: true });
console.log(failures ? `${failures} check(s) failed` : "all checks passed");
process.exitCode = failures ? 1 : 0;
