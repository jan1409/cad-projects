// Where to buy the lines of the shopping list: one dealer each, whose page was read on 2026-12-11 and whose part fits
// ours (slot 8 I type, 100 mm castor, slide 45 x 12.7 mm ...). No advertising links. {shop, url, hint?}; {diy: true}:
// any DIY store; null: we know none.
const motedis = (page) => ({ shop: "Motedis", url: `https://www.motedis.com/de/${page}` });
const panels = (page) => ({ shop: "Plattenzuschnitt24", url: `https://www.plattenzuschnitt24.de/${page}` });
const hornbach = (page) => ({ shop: "Hornbach", url: `https://www.hornbach.de/conf/${page}/`, hint: "cut" });
const button = (size) => motedis(`Schraube-DIN-EN-ISO-7380-Linsenkopfschraube/${size}`);
const DIY = { diy: true };

const board = (t) => ({
  6: panels("Sperrholzplatten-Zuschnitt/Sperrholzplatte-Pappel/"), 12: panels("Multiplexplatte-Zuschnitt-12mm.html"), 15: panels("Multiplexplatte-Zuschnitt-15mm.html"),
  18: panels("Multiplexplatte-Zuschnitt-18mm.html"), 19: panels("Beschichtete-Spanplatten/"), 21: panels("Multiplexplatte-Zuschnitt-21mm.html"),
})[t] ?? DIY;

// whole sheets of 2440 x 1220 mm for the wooden walls
const WALLS = {
  3: hornbach("duenn-mdf-platte-einseitig-weiss-2440-x-1220-x-3-mm-zuschnitt-online-reservierbar/3424484"),
  4: hornbach("sperrholz-pappel-b-bb-2440-x-1220-x-4-mm-zuschnitt-online-reservierbar/5190648"),
  6: hornbach("sperrholz-pappel-b-bb-2440-x-1220-x-6-mm-zuschnitt-online-reservierbar/5190651"),
  8: hornbach("sperrholz-pappel-b-bb-2440-x-1220-x-8-mm-zuschnitt-online-reservierbar/5190653"),
};

// id: a row's id in shoppingList; a sheet's ends with its thickness
export function source(id, env) {
  const [key, ...size] = id.split(" ");
  switch (key) {
    case "profile": return motedis("Aluprofil-40x40L-I-Typ-Nut-8");
    case "bracket": return { ...motedis("Winkel-40-I-Typ-Nut-8"), hint: "set" };
    case "jointScrew": return button("M8x25");
    case "cap": return motedis("Profilabdeckkappe-40x40-I-Typ-Nut-8");
    case "castor": return Math.abs(env.hb - 100) <= 1 ? motedis("Rolle-75-Rueckenloch-mit-Bremse") : null; // 100 mm high, hole 11 mm, 60 kg
    case "castorScrew": return motedis("Zylinderschraube-mit-Innensechskant-nach-DIN-912/M8x25");
    case "foot": return env.hb <= 35 ? motedis("Justierfuesse-D40-M8-L50") : null; // higher, too little thread is left in the post
    case "plate": case "plateNotched": case "drawerFront": case "drawerBottom": case "drawerSide": case "drawerEnd": case "cheek": case "strip":
      return board(Number(size.at(-1)));
    case "wallboard": return WALLS[size[0]] ?? DIY;
    case "paneSide": case "paneBack": case "paneRoof": case "door": return panels(`Acrylglas-XT-${size.at(-1)}mm-transparent.html`);
    case "tape": return { shop: "Planenscout", hint: "roll",
      url: "https://www.planenscout.de/artikel/EPDM-Zellkautschuk-Dichtungsband-einseitig-selbstklebend-Laenge-10-Meter-Dicke-4mm-Breite-15mm-xart_11916_32604.html" };
    case "slides": return { shop: "Junker", url: "https://www.junker-slides.com/vollauszuge/belastbar-bis-45-kg/vollauszug-45-kg-250-750-mm-kv2-45-h45-nf.html" };
    case "rod": return { shop: "Alu-Verkauf", url: "https://alu-verkauf.de/products/aluminium-profile-rund" };
    case "m6cs": return env.tp >= 18 ? motedis("Senkschraube-mit-Innensechskant-nach-DIN-7991/M6x30") : motedis("Senkschraube-mit-Innensechskant-nach-DIN-7991/M6x25");
    case "m6x16": return button("M6x16");
    case "m6x20": return button("M6x20");
    case "m6x20p": case "m6x20w": return button("M6x20");
    case "m6mag": return size[0] === "35" ? button("M6x35") : motedis("Zylinderschraube-mit-Innensechskant-nach-DIN-912/M6x40");
    case "m5x10": return button("M5x10");
    case "m5x16": return button("M5x16");
    case "m5x20": return button("M5x20");
    case "m5insert": return { shop: "CNC Kitchen", url: "https://cnckitchen.store/de/products/heat-set-insert-m5-x-9-5-50-pieces", hint: "pack50" };
    case "m5x40": return motedis("Zylinderschraube-mit-Innensechskant-nach-DIN-912/M5x40");
    case "m6nut": return motedis("Nutenstein-mit-Steg-I-Typ-Nut-8-M6");
    case "m5nut": return motedis("Nutenstein-mit-Steg-I-Typ-Nut-8-M5");
    case "m5x70": case "m5lock": case "m5w": case "washer18": case "w35x12": case "w4x40": case "w4x25": case "w3x16": case "w4pan": return DIY;
    default: return null; // the printed parts, the magnets
  }
}
export const sourceName = (t, src) => (src.diy ? t("table.shopDiy") : src.shop);
export const sourceHint = (t, src) => ({ set: () => t("table.hintSet"), roll: () => t("table.hintRoll"), cut: () => t("table.hintCut"), pack50: () => t("table.hintPack50") })[src.hint]?.() ?? "";
