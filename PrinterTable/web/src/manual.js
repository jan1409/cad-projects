// The build sheet: one HTML file to read on a screen or print on A4, complete in itself (pictures inside, no files
// beside it). Written at download time in the page's language; the page passes the pictures it takes of its 3-D view.
import { barRest, buildSteps, cutLists, flatPart, groupName, itemUrl, levelRows, mm, priceSum, printNotes, profileName, rowCount, rowName, sheetName, sheetSize, shoppingList,
  warningText, workList } from "./shopping.js";
import { sourceHint, sourceName } from "./sources.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const f = (v) => String(Math.round(v * 100) / 100);

const CSS = `
:root { --ink: #17202a; --muted: #5a6571; --line: #cdd4db; --accent: #2357c6; --tint: #eef3fc; }
* { box-sizing: border-box; }
body { margin: 0; color: var(--ink); background: #fff; font: 15px/1.5 "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; }
main { max-width: 900px; margin: 0 auto; padding: 28px 20px 60px; }
h1, h2, h3 { font-family: "Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif; line-height: 1.1; margin: 0; }
h1 { font-size: 2.6rem; text-transform: uppercase; }
h2 { font-size: 1.9rem; text-transform: uppercase; border-bottom: 2px solid var(--ink); padding-bottom: 4px; margin: 44px 0 14px; }
h3 { font-size: 1.3rem; margin: 24px 0 8px; }
p { margin: 8px 0; }
a { color: var(--accent); }
small, .muted { color: var(--muted); }
small { font-size: .85rem; }
.cover { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 28px; align-items: center; }
.cover img { width: 100%; max-height: 520px; object-fit: contain; }
.kicker { color: var(--accent); font-weight: 600; margin: 0 0 4px; }
.links { display: flex; flex-wrap: wrap; gap: 8px 18px; margin-top: 18px; align-items: center; }
.links button { font: inherit; font-size: .9rem; font-weight: 600; padding: 7px 14px; border: 1px solid var(--accent); border-radius: 6px; background: var(--accent); color: #fff; cursor: pointer; }
.warn { border-left: 4px solid #95570a; background: #fdf4e7; padding: 8px 12px; margin: 12px 0; }
table { width: 100%; border-collapse: collapse; font-size: .93rem; }
th { text-align: left; font-size: .8rem; color: var(--muted); border-bottom: 1px solid var(--ink); padding: 4px 10px 4px 0; vertical-align: bottom; }
td { border-bottom: 1px solid var(--line); padding: 6px 10px 6px 0; vertical-align: top; }
.r { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
th.r { white-space: normal; }
.heights th.r { width: 6.5em; }
.tick { width: 26px; }
.qty { width: 4.2em; }
input[type="checkbox"] { width: 16px; height: 16px; margin: 3px 0 0; accent-color: var(--accent); }
tfoot td { border: 0; font-weight: 600; }
.bars { display: grid; grid-template-columns: auto 1fr auto; gap: 5px 12px; align-items: center; font-size: .88rem; }
.track { display: flex; gap: 2px; height: 24px; background: #eef1f3; }
.track span { background: var(--accent); color: #fff; font-size: .78rem; font-weight: 600; line-height: 24px; text-align: center; overflow: hidden; white-space: nowrap; }
.heights { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); gap: 24px; align-items: start; }
svg { display: block; width: 100%; height: auto; }
svg text { font: 13px "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; fill: var(--ink); }
.drawings { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 18px; align-items: start; }
.drawing { border: 1px solid var(--line); border-radius: 8px; padding: 12px; font-size: .88rem; }
.drawing svg { max-height: 230px; margin: 6px 0; }
.drawing strong { display: block; }
ul { margin: 6px 0; padding-left: 1.2em; }
.step { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 24px; padding: 18px 0; border-top: 1px solid var(--line); align-items: start; }
.step.plain { grid-template-columns: 1fr; }
.step:first-of-type { border-top: 0; }
.step img { width: 100%; max-height: 430px; object-fit: contain; }
.step h3 { margin: 0 0 6px; display: flex; gap: 10px; align-items: baseline; }
.step h3 b { color: #fff; background: var(--accent); border-radius: 50%; min-width: 1.7em; height: 1.7em; display: inline-grid; place-items: center; font-size: .95em; }
.need { list-style: none; padding: 10px 12px; margin: 12px 0 0; background: var(--tint); border-radius: 8px; font-size: .9rem; }
.need li { display: grid; grid-template-columns: 22px 1fr; gap: 4px; margin: 3px 0; }
.need label { display: contents; }
footer { margin-top: 40px; color: var(--muted); font-size: .85rem; }
@media (max-width: 640px) { .cover, .heights, .step { grid-template-columns: 1fr; } h1 { font-size: 2rem; } }
@page { size: A4; margin: 13mm 12mm; }
@media print {
  body { font-size: 10pt; }
  main { max-width: none; padding: 0; }
  .links { display: none; }
  a { color: inherit; text-decoration: none; }
  h2 { margin-top: 24px; }
  #cut, #build { break-before: page; margin-top: 0; }
  td { padding: 4px 10px 4px 0; }
  .cover img { max-height: 95mm; }
  .drawings { grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .drawing { padding: 8px; font-size: .82rem; }
  .drawing svg { max-height: 44mm; }
  .step { padding: 10px 0; }
  h2, h3 { break-after: avoid; }
  tr, .step, .drawing, .warn, .need, .bars > *, .heights { break-inside: avoid; }
  .step img { max-height: 84mm; }
  .track, .track span, .step h3 b, .need, .warn { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
}`;

// a flat part with its size and holes
function drawing(t, part) {
  const { pts, holes, w, h } = flatPart(part), k = 240 / Math.max(w, h * 1.15), W = w * k, H = h * k, x = (v) => f(26 + v * k), y = (v) => f(8 + H - v * k);
  return `<svg viewBox="0 0 ${f(W + 34)} ${f(H + 34)}" role="img" aria-label="${esc(`${mm(t, w)} × ${mm(t, h)} mm`)}">` +
    `<path d="M${pts.map(([a, b]) => `${x(a)} ${y(b)}`).join("L")}Z" fill="#eef3fc" stroke="#17202a"/>` +
    holes.map((q) => `<circle cx="${x(q.x)}" cy="${y(q.y)}" r="${f(Math.max(2.6, q.r * k))}" fill="#fff" stroke="#2357c6" stroke-width="1.5"/>`).join("") +
    `<text x="${f(26 + W / 2)}" y="${f(H + 26)}" text-anchor="middle">${esc(mm(t, w))}</text>` +
    `<text transform="translate(16 ${f(8 + H / 2)}) rotate(-90)" text-anchor="middle">${esc(mm(t, h))}</text></svg>`;
}
const holeText = (t, part) => {
  const { holes } = flatPart(part);
  return holes.length ? t("table.mnHoles", { d: 2 * holes[0].r, list: holes.map((q) => `${mm(t, q.x)}\u00a0/\u00a0${mm(t, q.y)}`).join("; ") }) : "";
};

// posts and frames from the front, with the frames' heights above the posts' lower ends
function heightsDrawing(t, env) {
  const rows = levelRows(t, env), k = 400 / env.post, W = 130, y = (v) => 412 - v * k, p = env.p * k;
  let last = Infinity;
  const marks = rows.map((r, i) => {
    const yb = y(r.post), at = Math.min(yb + 1, last - 17); // labels keep apart
    last = at;
    return `<rect x="${f(8 + p)}" y="${f(yb - p)}" width="${f(W - 2 * p)}" height="${f(p)}" fill="${env.levels[i].x ? "#9aa5b1" : "#dde2e7"}" stroke="#17202a" stroke-width=".7"/>` +
      `<path d="M${8 + W} ${f(yb)}H${W + 22}L${W + 32} ${f(at)}H${W + 40}" fill="none" stroke="#2357c6"/><text x="${W + 44}" y="${f(at + 4)}">${esc(`${mm(t, r.post)}: ${r.name}`)}</text>`;
  }).join("");
  const post = (x) => `<rect x="${f(x)}" y="12" width="${f(p)}" height="400" fill="#c8ccd1" stroke="#17202a" stroke-width=".7"/>`;
  return `<svg viewBox="0 0 400 424" role="img" aria-label="${esc(t("table.hLevels"))}">${post(8)}${post(8 + W - p)}${marks}</svg>`;
}

// a profile cut or a line of the shopping list, as one line of a step
function needLines(t, env, sub) {
  const cuts = cutLists(env, sub).profiles.map((c) => `${t.num(c.n)} × ${t("table.mnProfile", { name: profileName(t, c.kind), l: mm(t, c.len) })}`);
  const rows = shoppingList(env, sub).flatMap((g) => g.rows).filter((r) => r.id !== "profile");
  return [...cuts, ...rows.map((r) => (r.unit === "m" ? `${rowCount(t, r)} ${rowName(t, r)}` : `${rowCount(t, r)} × ${rowName(t, r)}`))];
}

// title: the table's name; prices: {row id: €}; pictures: {cover, steps: [url or null]}
export function manualHtml(t, env, parts, { title, prices = {}, pictures = null, date = new Date() }) {
  const groups = shoppingList(env, parts), cuts = cutLists(env, parts), steps = buildSteps(t, env, parts), { sum, any, missing } = priceSum(groups, prices);
  const head = (cells) => `<thead><tr>${cells.map(([s, c = ""]) => `<th scope="col"${c && ` class="${c}"`}>${esc(s)}</th>`).join("")}</tr></thead>`;
  const rows = (list) => `<tbody>${list.map((r) => `<tr>${r.map(([s, c = ""]) => `<td${c && ` class="${c}"`}>${s}</td>`).join("")}</tr>`).join("")}</tbody>`;
  const tick = (name) => [`<input type="checkbox" aria-label="${esc(name)}">`, "tick"];
  const euro = (v) => esc(t("table.valPrice", { v }));
  const links = (r) => [
    r.src && (r.src.url ? `<a href="${esc(r.src.url)}">${esc(sourceName(t, r.src))}</a>` : esc(sourceName(t, r.src))) + (sourceHint(t, r.src) && ` (${esc(sourceHint(t, r.src))})`),
    r.art && `<a href="${itemUrl(r.art)}">${esc(t("table.itemNo", { art: r.art }))}</a>`,
  ].filter(Boolean).join(" · ");

  const shopping = groups.map((g) => `<h3>${esc(groupName(t, g.id))}</h3><table>` +
    head([["", "tick"], [t("table.thCount"), "r qty"], [t("table.thPart")], ...(any ? [[t("table.thPrice"), "r"], [t("table.thSum"), "r"]] : [])]) +
    rows(g.rows.map((r) => {
      const price = prices[r.id], from = links(r);
      return [tick(rowName(t, r)), [esc(rowCount(t, r)), "r"], [esc(rowName(t, r)) + (from && `<br><small>${from}</small>`)],
        ...(any ? [[price > 0 ? euro(price) : "", "r"], [price > 0 ? euro(price * r.n) : "", "r"]] : [])];
    })) + `</table>${g.id === "printed" ? printNotes(t, parts).map((p) => `<p><small>${esc(p)}</small></p>`).join("") : ""}`).join("") +
    (any ? `<p><strong>${esc(t("table.total"))}: ${euro(sum)}</strong> ${missing ? `<span class="muted">${esc(t("table.missing", { n: missing }))}</span>` : ""}</p>` : "");

  const cutting = `<h3>${esc(t("table.hProfiles"))}</h3><table>${head([["", "tick"], [t("table.thCount"), "r qty"], [t("table.thPart")], [t("table.thLength"), "r"]])}` +
    rows(cuts.profiles.map((c) => [tick(profileName(t, c.kind)), [t.num(c.n), "r"], [esc(profileName(t, c.kind))], [mm(t, c.len), "r"]])) + "</table>" +
    `<h3>${esc(t("table.hBars", { l: env.bar / 1000 }))}</h3><div class="bars">` + cuts.bars.map((b, i) => `<span>${esc(t("table.bar", { n: i + 1 }))}</span><span class="track">` +
      b.map((l) => `<span style="flex-basis:${f((100 * l) / env.bar)}%">${mm(t, l)}</span>`).join("") +
      `</span><small class="r">${barRest(env, b) >= 0 ? esc(t("table.barRest", { v: barRest(env, b) })) : ""}</small>`).join("") + "</div>" +
    `<h3>${esc(t("table.hLevels"))}</h3><div class="heights">${heightsDrawing(t, env)}<div><table>` +
    head([[t("table.thFrame")], [t("table.thOverPost"), "r"], [t("table.thOverFloor"), "r"]]) +
    rows(levelRows(t, env).map((l) => [[`${esc(l.name)}<br><small>${esc(l.beams)}</small>`], [mm(t, l.post), "r"], [mm(t, l.floor), "r"]])) +
    `</table><p><small>${esc(t("table.levelNote"))}</small></p></div></div>` +
    `<h3>${esc(t("table.hWork"))}</h3><ul>${workList(t, env, parts).map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` +
    (cuts.sheets.length ? `<h3>${esc(t("table.hSheets"))}</h3><div class="drawings">` + cuts.sheets.map((s) => `<div class="drawing"><strong>${esc(sheetName(t, s))}</strong>` +
      `${esc(t("table.mnQty", { n: s.n }))}, ${esc(sheetSize(t, s))} mm${drawing(t, s.part)}<small>${esc(holeText(t, s.part))}</small></div>`).join("") + "</div>" : "");

  const building = (pictures ? `<p class="muted">${esc(t("table.mnColour"))}</p>` : "") + steps.map((s, i) => {
    const img = pictures?.steps[i], need = needLines(t, env, s.add);
    return `<section class="step${img ? "" : " plain"}">${img ? `<img src="${img}" alt="${esc(s.title)}">` : ""}<div><h3><b>${i + 1}</b>${esc(s.title)}</h3>` +
      s.text.map((p) => `<p>${esc(p)}</p>`).join("") +
      (need.length ? `<ul class="need"><li><span></span><strong>${esc(t("table.mnNeeded"))}</strong></li>${need.map((n) => `<li><label><input type="checkbox"><span>${esc(n)}</span></label></li>`).join("")}</ul>` : "") +
      "</div></section>";
  }).join("");

  const day = new Intl.DateTimeFormat(t.lang, { dateStyle: "long" }).format(date);
  return `<!DOCTYPE html>
<html lang="${t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(`${t("table.fileManual")}: ${title}`)}</title>
<style>${CSS}
</style>
</head>
<body>
<main>
<header class="cover">
<div>
<p class="kicker">${esc(t("table.fileManual"))}</p>
<h1>${esc(title)}</h1>
<p>${esc(t("table.mdSize", { l: env.LA, b: env.B, h: env.H }))} ${env.top ? esc(t("table.mdHood", { h: env.H + env.hu + env.p + env.ta })) : ""}</p>
<p>${esc(t("table.mdWeight", { m: env.mass }))}${env.tip === null ? "" : ` ${esc(t("table.mdTip", { f: env.tip, p: env.load, d: env.E.drawer_load, s: env.E.spool, b: env.E.drybox }))}`}</p>
${env.warnings.map((w) => `<p class="warn">${esc(warningText(t, w))}</p>`).join("")}
<nav class="links"><a href="#list">${esc(t("table.tabList"))}</a><a href="#cut">${esc(t("table.tabCut"))}</a><a href="#build">${esc(t("table.hSteps"))}</a><button type="button" onclick="print()">${esc(t("table.mnPrint"))}</button></nav>
</div>
${pictures ? `<img src="${pictures.cover}" alt="${esc(title)}">` : ""}
</header>
<h2 id="list">${esc(t("table.tabList"))}</h2>
<p><small>${esc(t("table.listNote"))}</small></p>
${shopping}
<h2 id="cut">${esc(t("table.tabCut"))}</h2>
${cutting}
<h2 id="build">${esc(t("table.hSteps"))}</h2>
${building}
<footer>${esc(t("table.mnDate", { date: day }))}</footer>
</main>
</body>
</html>
`;
}
