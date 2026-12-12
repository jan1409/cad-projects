// The SolidCraft master's check cases (Easter/solidcraft/bunny_gen/check_print.py CASES: rows Ei-Hase / Kugelkopf and
// their legs rows with geom.py's names) and their page inputs, for bunny_check.mjs and bunny_check_case.mjs.
import fs from "node:fs";

export const spec = JSON.parse(fs.readFileSync(new URL("../../spec/bunny_params.json", import.meta.url)));
const P = spec.parameters;

export const CASES = {
  egg: ["egg", {}],
  egg_H100: ["egg", { H: 100 }],
  egg_H220: ["egg", { H: 220 }],
  egg_fold60: ["egg", { fold_ang: 60, fold_at: 0.4 }],
  egg_fold90_75: ["egg", { fold_ang: 90, fold_at: 0.75 }],
  round: ["round", {}],
  round_H100: ["round", { H: 100 }],
  round_H220: ["round", { H: 220 }],
  round_steep: ["round", { kb: 0.65, sr: 0.4, kn: 0.35 }],
  egg_base40: ["egg", { base: 0.4 }],
  round_base80: ["round", { base: 0.8 }],
  egg_tailsup: ["egg", { tail_support: true }],
  egg_legs: ["egg", { feet: "legs" }],
  egg_legs_H100: ["egg", { feet: "legs", H: 100 }],
  egg_legs_H220: ["egg", { feet: "legs", H: 220 }],
  round_legs: ["round", { feet: "legs" }],
  round_legs_base40: ["round", { feet: "legs", base: 0.4, tail_support: true }],
};

// geom.py's names -> the page's inputs [name, factor] (the page has percentages)
const NAMES = { H: ["height", 1], t: ["wall", 1], k: ["width", 100], s: ["split", 100], kb: ["belly", 100], sr: ["belly_at", 100],
  kn: ["neck", 100], kh: ["head", 100], eh: ["head_top", 100], aon: ["chin", 1], ear_len: ["ear_length", 100], ear_w: ["ear_width", 100],
  ear_at: ["ear_spacing", 1], ear_splay: ["ear_splay", 1], fold: ["fold", 1], fold_at: ["fold_at", 100],
  fold_ang: ["fold_angle", 1], ear_dish: ["inner_ear", 1], ear_fit: ["ear_fit", 1], feet: ["feet", 1], leg_c: ["leg_play", 1], tail: ["tail", 1],
  base: ["base", 100], tail_support: ["tail_support", 1] };

// the page's inputs of a variant ("egg" / "round") with geom.py-named changes p
export function caseInputs(variant, p = {}) {
  const inputs = Object.fromEntries(Object.entries(P).map(([k, d]) => [k, d.default]));
  Object.assign(inputs, spec.variants[variant].defaults);
  for (const [k, v] of Object.entries(p)) {
    const [name, f] = NAMES[k];
    inputs[name] = typeof v === "number" ? Math.round(v * f * 1e9) / 1e9 : v;
  }
  return inputs;
}

// a spec and page inputs for geom.py-named values p (with style): page parameters through caseInputs, shape constants
// (ear_lean, ear_turn, lp, ...) in a copy of the spec
export function geomInputs(p) {
  const { style, ...rest } = p, sp = structuredClone(spec), page = {};
  for (const [k, v] of Object.entries(rest)) {
    if (NAMES[k]) page[k] = v;
    else if (k in sp.shape) sp.shape[k] = v;
    else throw new Error(`no input or shape constant ${k}`);
  }
  return [sp, caseInputs(style === "egg" ? "egg" : "round", page)];
}
