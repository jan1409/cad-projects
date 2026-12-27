// The "Lists" tab (Jan, 2026-12-27): saved tables, lists of them with a count each, and for the active list the combined
// shopping list, the bar plan, the sawing plan and the stock (bar lengths, sheet sizes, saw blade, trim, rests in store).
// Data and plans: src/collect.js and src/nest.js. The store lives in localStorage and travels as a JSON file.
import { cleanStore, collect, configInputs, letter, listCsv, listSum, material, materialName, mergeStores, newId, planHtml, rowKey, rowPrice, sheetSvg,
  takePlan } from "./src/collect.js";
import { partNames } from "./src/guide.js";
import { groupName, mm, rowName } from "./src/shopping.js";
import { tableEnv, tableParts } from "./src/table.js";

const STORE = "printer-table-lists";

export function mountLists(ctx) {
  const { el, t, spec, pane, grid, h2, note, button, rowSource, give, openHtml, state, apply, prices, savePrices, title } = ctx;
  const load = () => { try { return JSON.parse(localStorage.getItem(STORE) || "{}"); } catch { return {}; } };
  let store = cleanStore(load()), section = "tables", message = null, cache = null, adding = null; // adding: the saved table chosen to add
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch { /* storage unavailable */ } };
  const change = (f) => { f(); save(); render(); };

  // ---------- the active list, computed ----------
  const active = () => store.lists.find((l) => l.id === store.active) ?? null;
  const envOf = (c) => tableEnv(spec, configInputs(spec, c.inputs));
  const sizeOf = (env) => t("table.valSize", { l: env.LA, b: env.B, h: env.top ? env.H + env.hu + env.p + env.ta : env.H });
  function compute() {
    const list = active();
    const sig = JSON.stringify([t.lang, list?.items.map((i) => [i.n, store.configs.find((c) => c.id === i.config)?.inputs]), store.bars, store.sheets, store.rests, store.reserve, store.packs]);
    if (cache?.sig === sig) return cache;
    const entries = [], broken = [];
    for (const [k, item] of (list?.items ?? []).entries()) {
      const c = store.configs.find((q) => q.id === item.config), env = envOf(c);
      if (!env.ok) { broken.push(c.name); continue; }
      const parts = tableParts(env);
      entries.push({ letter: letter(k), name: c.name, n: item.n, env, parts, names: partNames(t, env, parts), size: sizeOf(env), config: c.id });
    }
    cache = { sig, entries, broken, res: entries.length ? collect(entries, store) : null };
    return cache;
  }

  // ---------- small controls ----------
  const numInput = (id, value, set, { min = 0, max = 99999, step = 1, label, width } = {}) => {
    const i = el("input", { type: "number", id, min, max, step, inputMode: "decimal", value: value ?? "" });
    i.setAttribute("aria-label", label);
    if (width) i.style.width = width;
    i.addEventListener("change", () => {
      const v = i.value === "" ? null : Number(i.value);
      change(() => set(v !== null && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null));
    });
    return i;
  };
  const textInput = (id, value, set, label, placeholder = "") => {
    const i = el("input", { type: "text", id, value, placeholder, maxLength: 80, className: "text" });
    i.setAttribute("aria-label", label);
    if (set) i.addEventListener("change", () => change(() => set(i.value.trim())));
    return i;
  };
  const small = (text, click, label = text, id = "") => {
    const b = button(text, click);
    b.className = "small";
    if (id) b.id = id;
    b.setAttribute("aria-label", label);
    return b;
  };
  const field = (labelText, control) => el("label", { className: "field" }, el("span", { textContent: labelText }), control);
  const row = (...children) => el("div", { className: "row" }, ...children);
  const narrow = (table) => { table.classList.add("narrow"); return table; };

  // ---------- sections ----------
  function tablesSection() {
    const out = [h2(t("table.hSaved")), note(t("table.savedNote"))];
    const now = state(), name = textInput("ls-name", "", null, t("table.saveName"), t("table.saveName"));
    const saveBtn = small(t("table.saveBtn"), () => change(() => {
      store.configs.push({ id: newId(), name: name.value.trim() || t("table.saveDefault", { n: store.configs.length + 1 }), inputs: { ...state().inputs }, saved: new Date().toISOString() });
    }), t("table.saveBtn"), "ls-save");
    saveBtn.disabled = !now.ok;
    out.push(row(name, saveBtn));
    if (!now.ok) out.push(note(t("table.saveBad")));
    const same = (c) => JSON.stringify(configInputs(spec, c.inputs)) === JSON.stringify(configInputs(spec, now.inputs));
    if (!store.configs.length) out.push(note(t("table.noSaved")));
    else out.push(grid([t("table.thName"), t("table.thSize"), ""], store.configs.map((c, i) => {
      const env = envOf(c), cur = same(c);
      const nameIn = textInput(`ls-cfg-${i}`, c.name, (v) => { c.name = v || c.name; }, t("table.nameFor", { name: c.name }));
      const acts = el("div", { className: "acts" },
        small(t("table.lsLoad"), () => apply(configInputs(spec, c.inputs)), t("table.lsLoadFor", { name: c.name })),
        small(t("table.lsOverwrite"), () => {
          if (!state().ok || !confirm(t("table.confirmOverwrite", { name: c.name }))) return;
          change(() => { c.inputs = { ...state().inputs }; c.saved = new Date().toISOString(); });
        }, t("table.lsOverwriteFor", { name: c.name })),
        small(t("table.lsDelete"), () => {
          if (!confirm(t("table.confirmDelete", { name: c.name }))) return;
          change(() => {
            store.configs = store.configs.filter((q) => q !== c);
            for (const l of store.lists) l.items = l.items.filter((q) => q.config !== c.id);
          });
        }, t("table.lsDeleteFor", { name: c.name })));
      return [[el("span", {}, nameIn, ...(cur ? [el("span", { className: "chip mini", textContent: t("table.lsCurrent") })] : [])), "part"],
        env.ok ? sizeOf(env) : [t("table.statusBad"), "bad"], [acts, "acts-cell"]];
    })));

    // lists
    out.push(h2(t("table.hLists")));
    const list = active();
    const chooser = el("select", { id: "ls-list" }, ...store.lists.map((l) => el("option", { value: l.id, textContent: l.name, selected: l.id === store.active })));
    chooser.setAttribute("aria-label", t("table.listChoose"));
    chooser.addEventListener("change", () => change(() => { store.active = chooser.value; }));
    const add = small(t("table.listNew"), () => change(() => {
      const l = { id: newId(), name: t("table.listDefault", { n: store.lists.length + 1 }), items: [] };
      store.lists.push(l);
      store.active = l.id;
    }), t("table.listNew"), "ls-newlist");
    out.push(row(...(store.lists.length ? [chooser] : []), add, ...(list ? [
      textInput("ls-listname", list.name, (v) => { list.name = v || list.name; }, t("table.listName")),
      small(t("table.listDelete"), () => {
        if (!confirm(t("table.confirmListDelete", { name: list.name }))) return;
        change(() => { store.lists = store.lists.filter((l) => l !== list); store.active = store.lists[0]?.id ?? null; });
      })] : [])));
    if (!list) { out.push(note(t("table.noLists"))); return out; }
    if (!list.items.length) out.push(note(t("table.listEmpty")));
    else out.push(grid([t("table.thCode"), t("table.thTable"), [t("table.thCount"), "r"], ""], list.items.map((item, k) => {
      const c = store.configs.find((q) => q.id === item.config), env = envOf(c);
      const minus = small("−", () => change(() => { item.n = Math.max(1, item.n - 1); }), t("table.decrease", { name: t("table.countFor", { name: c.name }) }));
      const plus = small("+", () => change(() => { item.n = Math.min(99, item.n + 1); }), t("table.increase", { name: t("table.countFor", { name: c.name }) }));
      minus.disabled = item.n <= 1;
      return [[letter(k), "code"], [el("span", {}, c.name, el("small", { textContent: env.ok ? sizeOf(env) : t("table.statusBad") })), "part"],
        [el("div", { className: "stepper mini" }, minus, el("output", { textContent: item.n }), plus), "r"],
        small(t("table.listRemove"), () => change(() => { list.items.splice(k, 1); }), t("table.listRemoveFor", { name: c.name }))];
    })));
    if (store.configs.length) {
      const which = el("select", { id: "ls-addwhich" }, ...store.configs.map((c) => el("option", { value: c.id, textContent: c.name, selected: c.id === adding })));
      which.setAttribute("aria-label", t("table.listAddWhich"));
      which.addEventListener("change", () => { adding = which.value; });
      out.push(row(which, small(t("table.listAdd"), () => change(() => {
        adding = which.value;
        const have = list.items.find((i) => i.config === which.value);
        if (have) have.n = Math.min(99, have.n + 1);
        else list.items.push({ config: which.value, n: 1 });
      }), t("table.listAdd"), "ls-add")));
    }
    const { entries, broken, res } = compute();
    for (const b of broken) out.push(el("p", { className: "notice signal", textContent: t("table.listBroken", { name: b }) }));
    if (res) out.push(note(t("table.listSummary", { tables: entries.reduce((s, e) => s + e.n, 0), profiles: res.pieces.bars, boards: res.pieces.sheets })), note(t("table.listCodesNote")));
    out.push(...filesBlock());
    return out;
  }

  function filesBlock() {
    const { entries, res } = compute(), list = active();
    const file = (label, sub, buttons) => el("div", { className: "file" }, el("strong", { textContent: label }), el("div", { className: "buttons" }, ...buttons), el("small", { textContent: sub }));
    const picker = el("input", { type: "file", accept: ".json,application/json", hidden: true });
    picker.addEventListener("change", async () => {
      const f = picker.files[0];
      picker.value = "";
      if (!f) return;
      try {
        const raw = JSON.parse(await f.text());
        if (!raw || typeof raw !== "object" || (!Array.isArray(raw.configs) && !Array.isArray(raw.lists))) throw new Error("no lists");
        const theirs = cleanStore(raw);
        change(() => { store = mergeStores(store, theirs); message = ["ok", t("table.lsImportOk", { configs: theirs.configs.length, lists: theirs.lists.length })]; });
      } catch {
        message = ["err", t("table.lsImportBad")];
        render();
      }
    });
    const planPage = () => planHtml(t, res, { title: title(), list: list.name, tables: entries, prices, store });
    const dl = (f) => { const b = small(t("table.download"), f, t("table.download")); return b; };
    const out = [h2(t("table.hListFiles")), el("div", { className: "files" },
      file(t("table.lsExport"), t("table.lsExportSub"), [dl(() => give(JSON.stringify(store, null, 1), "Printer_Table_lists.json"))]),
      file(t("table.lsImport"), t("table.lsImportSub"), [small(t("table.lsImport"), () => picker.click()), picker]),
      ...(res ? [
        file(t("table.lsCsv"), t("table.lsCsvSub"), [dl(() => give(listCsv(t, res.groups, prices), "Printer_Table_list_shopping.csv"))]),
        file(t("table.lsPlan"), t("table.lsPlanSub"), [small(t("table.open"), () => openHtml(planPage())), dl(() => give(planPage(), "Printer_Table_list_CUTTING_PLAN.html"))]),
      ] : []))];
    if (message) out.push(el("p", { className: `notice ${message[0] === "err" ? "err" : ""}`, textContent: message[1] }));
    return out;
  }

  function buySection() {
    const { res } = compute();
    if (!res) return [note(active() ? t("table.listEmpty") : t("table.noLists"))];
    const out = [note(t("table.buyNote", { pct: store.reserve.pct, min: store.reserve.min })),
      row(field(t("table.reservePct"), numInput("ls-pct", store.reserve.pct, (v) => { store.reserve.pct = v ?? 5; }, { max: 100, label: t("table.reservePct") })),
        field(t("table.reserveMin"), numInput("ls-min", store.reserve.min, (v) => { store.reserve.min = Math.round(v ?? 2); }, { max: 100, label: t("table.reserveMin") })))];
    const setStockPrice = (r, v) => {
      if (r.stock.kind === "bar") { const s = store.bars.stock.find((q) => q.len === r.stock.len); if (s) s.price = v; return; }
      const m = material(store, r.stock.key), sizes = m.sizes.map((s) => ({ ...s }));
      const s = sizes.find((q) => q.w === r.stock.w && q.h === r.stock.h);
      if (s) s.price = v;
      store.sheets.materials[r.stock.key] = { grain: m.grain, sizes };
    };
    let k = 0;
    for (const g of res.groups) out.push(h2(groupName(t, g.id)), grid([[t("table.thCount"), "r n"], t("table.thPart"), [t("table.thPack"), "r price"], [t("table.thPrice"), "r price"], [t("table.thSum"), "r sum"]],
      g.rows.map((r) => {
        const i = k++, p = rowPrice(r, prices), name = rowName(t, r);
        const price = numInput(`ls-price-${i}`, p, (v) => {
          if (r.stock) setStockPrice(r, v);
          else { for (const id of r.ids) { if (v > 0) prices[id] = v; else delete prices[id]; } savePrices(); }
        }, { step: 0.01, label: t("table.priceOf", { name }) });
        const pack = r.small ? numInput(`ls-pack-${i}`, r.pack, (v) => { if (v > 0) store.packs[rowKey(r)] = Math.round(v); else delete store.packs[rowKey(r)]; }, { min: 0, max: 10000, label: t("table.packFor", { name }) }) : "";
        const need = r.small && r.need !== r.n ? [el("small", { textContent: t("table.needNote", { need: r.need }) })] : [];
        return [[r.unit === "m" ? t("table.metres", { v: r.n }) : t.num(r.n), "r n"], [el("span", {}, name, ...need, ...rowSource(r)), "part"], [pack, "r price"], [price, "r price"],
          [p > 0 ? t("table.valPrice", { v: p * r.n }) : "", "r sum"]];
      })));
    const { sum, missing } = listSum(res.groups, prices);
    out.push(h2(t("table.total")), el("p", {}, el("strong", { textContent: t("table.valPrice", { v: sum }) }), " ", missing ? t("table.missing", { n: missing }) : ""));
    return out;
  }

  function barsSection() {
    const { res } = compute();
    if (!res) return [note(active() ? t("table.listEmpty") : t("table.noLists"))];
    const b = res.bars, out = [h2(t("table.hListBars", { k: store.bars.kerf })), note(t("table.barsNote"))];
    out.push(el("p", { textContent: b.bought.length ? t("table.barsBought", { list: b.bought.map((q) => t("table.barsItem", { n: q.n, l: q.len / 1000 })).join(", ") }) : t("table.barsNone") }));
    if (b.unplaced.length) out.push(el("p", { className: "notice err", textContent: t("table.unplacedBars", { n: b.unplaced.length, list: b.unplaced.map((p) => p.code).join(", ") }) }));
    out.push(el("div", { className: "bars" }, ...b.bars.map((bar, i) => {
      const track = el("div", { className: `track${bar.rest ? " rest" : ""}` }, ...bar.pieces.map((p) => {
        const s = el("span", { textContent: `${p.code} · ${mm(t, p.len)}`, title: `${p.code} · ${mm(t, p.len)} mm` });
        s.style.flexBasis = `${(100 * p.len) / bar.len}%`;
        return s;
      }));
      return el("div", { className: "bar" }, el("span", { textContent: t(bar.rest ? "table.barFromRest" : "table.barNew", { n: i + 1, l: mm(t, bar.len) }) }), track,
        el("small", { textContent: t("table.barRest", { v: bar.left }) }));
    })));
    return out;
  }

  function sheetsSection() {
    const { res } = compute();
    if (!res) return [note(active() ? t("table.listEmpty") : t("table.noLists"))];
    if (!res.sheets.length) return [note(t("table.sheetsNone"))];
    const out = [note(t("table.sheetsNote"))];
    for (const s of res.sheets) {
      out.push(h2(t("table.hListSheets", { name: materialName(t, s.mat), k: store.sheets.kerf, m: store.sheets.trim })));
      if (s.plan.bought.length) out.push(el("p", { textContent: t("table.sheetsBought", { list: s.plan.bought.map((q) => t("table.sheetsItem", { n: q.n, w: q.w, h: q.h })).join(", ") }) }));
      if (s.plan.unplaced.length) out.push(el("p", { className: "notice err", textContent: t("table.unplaced", { n: s.plan.unplaced.length, list: s.plan.unplaced.map((p) => p.code).join(", ") }) }));
      for (const [i, sh] of s.plan.sheets.entries()) {
        const box = el("figure", { className: "plan-sheet" });
        box.append(el("figcaption", { textContent: t(sh.rest ? "table.sheetFromRest" : "table.sheetNew", { n: i + 1, of: s.plan.sheets.length, w: sh.w, h: sh.h }) }));
        const svg = el("div");
        svg.innerHTML = sheetSvg(t, sh, { grain: s.mat.grain }); // our own markup; every text in it is escaped
        box.append(svg);
        out.push(box);
      }
    }
    return out;
  }

  function stockSection() {
    const { res } = compute(), out = [h2(t("table.hStockBars"))];
    out.push(row(field(t("table.kerf"), numInput("ls-bkerf", store.bars.kerf, (v) => { store.bars.kerf = v ?? 3; }, { max: 10, step: 0.1, label: t("table.kerf") })),
      field(t("table.trimBar"), numInput("ls-btrim", store.bars.trim, (v) => { store.bars.trim = v ?? 0; }, { max: 200, label: t("table.trimBar") }))));
    out.push(narrow(grid([[t("table.thLength"), "r"], [t("table.thPrice"), "r price"], ""], store.bars.stock.map((s, i) => [
      [numInput(`ls-blen-${i}`, s.len, (v) => { if (v >= 100) s.len = Math.round(v); }, { min: 100, max: 12000, label: t("table.valueOf", { what: t("table.thLength"), n: i + 1 }) }), "r"],
      [numInput(`ls-bprice-${i}`, s.price, (v) => { s.price = v > 0 ? v : null; }, { step: 0.01, label: t("table.valueOf", { what: t("table.thPrice"), n: i + 1 }) }), "r price"],
      store.bars.stock.length > 1 ? small(t("table.listRemove"), () => change(() => { store.bars.stock.splice(i, 1); })) : "",
    ]))), row(small(t("table.addLength"), () => change(() => { store.bars.stock.push({ len: 3000, price: null }); }))));

    out.push(h2(t("table.hStockSheets")), note(t("table.stockNote")));
    out.push(row(field(t("table.kerf"), numInput("ls-skerf", store.sheets.kerf, (v) => { store.sheets.kerf = v ?? 4; }, { max: 10, step: 0.1, label: t("table.kerf") })),
      field(t("table.trimSheet"), numInput("ls-strim", store.sheets.trim, (v) => { store.sheets.trim = v ?? 10; }, { max: 100, label: t("table.trimSheet") }))));
    const keys = [...new Set([...(res?.sheets.map((s) => s.key) ?? []), ...Object.keys(store.sheets.materials)])];
    for (const key of keys) {
      const m = material(store, key), own = () => (store.sheets.materials[key] ??= { grain: m.grain, sizes: m.sizes.map((s) => ({ ...s })) });
      const grain = el("input", { type: "checkbox", id: `ls-grain-${key}`, checked: m.grain });
      grain.addEventListener("change", () => change(() => { own().grain = grain.checked; }));
      out.push(el("h3", { textContent: materialName(t, m) }), el("label", { className: "check" }, grain, el("span", { textContent: t("table.grainOn") })));
      out.push(narrow(grid([[t("table.thW"), "r"], [t("table.thH"), "r"], [t("table.thPrice"), "r price"], ""], m.sizes.map((s, i) => [
        [numInput(`ls-sw-${key}-${i}`, s.w, (v) => { if (v >= 100) own().sizes[i].w = Math.round(v); }, { min: 100, max: 6000, label: t("table.valueOf", { what: t("table.thW"), n: i + 1 }) }), "r"],
        [numInput(`ls-sh-${key}-${i}`, s.h, (v) => { if (v >= 100) own().sizes[i].h = Math.round(v); }, { min: 100, max: 6000, label: t("table.valueOf", { what: t("table.thH"), n: i + 1 }) }), "r"],
        [numInput(`ls-sp-${key}-${i}`, s.price, (v) => { own().sizes[i].price = v > 0 ? v : null; }, { step: 0.01, label: t("table.valueOf", { what: t("table.thPrice"), n: i + 1 }) }), "r price"],
        m.sizes.length > 1 ? small(t("table.listRemove"), () => change(() => { own().sizes.splice(i, 1); })) : "",
      ]))), row(small(t("table.addSize"), () => change(() => { own().sizes.push({ w: 1250, h: 1250, price: null }); }))));
    }

    out.push(h2(t("table.hRests")), el("h3", { textContent: t("table.restBars") }));
    if (store.rests.bars.length) out.push(narrow(grid([[t("table.thLength"), "r"], [t("table.thCount"), "r"], ""], store.rests.bars.map((r, i) => [
      [numInput(`ls-rl-${i}`, r.len, (v) => { if (v >= 1) r.len = Math.round(v); }, { min: 1, max: 12000, label: t("table.valueOf", { what: t("table.thLength"), n: i + 1 }) }), "r"],
      [numInput(`ls-rn-${i}`, r.n, (v) => { r.n = Math.max(1, Math.round(v ?? 1)); }, { min: 1, max: 999, label: t("table.valueOf", { what: t("table.thCount"), n: i + 1 }) }), "r"],
      small(t("table.listRemove"), () => change(() => { store.rests.bars.splice(i, 1); })),
    ]))));
    else out.push(note(t("table.noRests")));
    out.push(row(small(t("table.addRest"), () => change(() => { store.rests.bars.push({ len: 1000, n: 1 }); }), t("table.addRest"), "ls-addbar")));
    out.push(el("h3", { textContent: t("table.restSheets") }));
    const allKeys = [...new Set([...keys, ...store.rests.sheets.map((r) => r.key)])];
    if (store.rests.sheets.length) out.push(narrow(grid([t("table.thMaterial"), [t("table.thW"), "r"], [t("table.thH"), "r"], [t("table.thCount"), "r"], ""], store.rests.sheets.map((r, i) => {
      const sel = el("select", { id: `ls-rk-${i}` }, ...allKeys.map((k) => el("option", { value: k, textContent: materialName(t, material(store, k)), selected: k === r.key })));
      sel.setAttribute("aria-label", t("table.valueOf", { what: t("table.thMaterial"), n: i + 1 }));
      sel.addEventListener("change", () => change(() => { r.key = sel.value; }));
      return [sel,
        [numInput(`ls-rw-${i}`, r.w, (v) => { if (v >= 1) r.w = Math.round(v); }, { min: 1, max: 6000, label: t("table.valueOf", { what: t("table.thW"), n: i + 1 }) }), "r"],
        [numInput(`ls-rh-${i}`, r.h, (v) => { if (v >= 1) r.h = Math.round(v); }, { min: 1, max: 6000, label: t("table.valueOf", { what: t("table.thH"), n: i + 1 }) }), "r"],
        [numInput(`ls-rc-${i}`, r.n, (v) => { r.n = Math.max(1, Math.round(v ?? 1)); }, { min: 1, max: 999, label: t("table.valueOf", { what: t("table.thCount"), n: i + 1 }) }), "r"],
        small(t("table.listRemove"), () => change(() => { store.rests.sheets.splice(i, 1); }))];
    }))));
    else out.push(note(t("table.noRests")));
    if (allKeys.length) out.push(row(small(t("table.addRest"), () => change(() => { store.rests.sheets.push({ key: allKeys[0], w: 600, h: 400, n: 1 }); }), t("table.addRest"), "ls-addsheet")));
    if (res) {
      out.push(h2(t("table.takeRests")), note(t("table.takeNote")),
        row(small(t("table.takeRests"), () => { if (confirm(t("table.confirmTake"))) change(() => { store = takePlan(store, res); }); }, t("table.takeRests"), "ls-take")));
    }
    return out;
  }

  // ---------- page ----------
  const SECTIONS = () => [["tables", t("table.lsSecTables")], ["buy", t("table.lsSecBuy")], ["bars", t("table.lsSecBars")], ["sheets", t("table.lsSecSheets")], ["stock", t("table.lsSecStock")]];
  function render() {
    const focus = document.activeElement?.id;
    const nav = el("div", { className: "seg ls-nav" }, ...SECTIONS().map(([id, text]) => {
      const b = button(text, () => { section = id; message = null; render(); });
      b.setAttribute("aria-pressed", String(id === section));
      b.id = `ls-sec-${id}`;
      return b;
    }));
    nav.setAttribute("role", "group");
    nav.setAttribute("aria-label", t("table.lsSections"));
    const body = { tables: tablesSection, buy: buySection, bars: barsSection, sheets: sheetsSection, stock: stockSection }[section]();
    pane.replaceChildren(nav, ...body);
    if (focus) document.getElementById(focus)?.focus();
  }
  return { render };
}
