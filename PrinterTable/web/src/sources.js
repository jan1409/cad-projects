// Where to buy the lines of the shopping list: one dealer each, whose page was read on 2026-12-11 and whose part fits
// ours (slot 8 I type, 100 mm castor, slide 45 x 12.7 mm ...). No advertising links. {shop, url, hint?}; {diy: true}:
// any DIY store; null: we know none.
const motedis = (page) => ({ shop: "Motedis", url: `https://www.motedis.com/de/${page}` });
const panels = (page) => ({ shop: "Plattenzuschnitt24", url: `https://www.plattenzuschnitt24.de/${page}` });
const button = (size) => motedis(`Schraube-DIN-EN-ISO-7380-Linsenkopfschraube/${size}`);
const DIY = { diy: true };

const board = (t) => ({
  6: panels("Sperrholzplatten-Zuschnitt/Sperrholzplatte-Pappel/"), 12: panels("Multiplexplatte-Zuschnitt-12mm.html"), 15: panels("Multiplexplatte-Zuschnitt-15mm.html"),
  18: panels("Multiplexplatte-Zuschnitt-18mm.html"), 19: panels("Beschichtete-Spanplatten/"), 21: panels("Multiplexplatte-Zuschnitt-21mm.html"),
})[t] ?? DIY;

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
    case "paneSide": case "paneBack": case "paneRoof": case "door": return panels(`Acrylglas-XT-${size.at(-1)}mm-transparent.html`);
    case "tape": return { shop: "Planenscout", hint: "roll",
      url: "https://www.planenscout.de/artikel/EPDM-Zellkautschuk-Dichtungsband-einseitig-selbstklebend-Laenge-10-Meter-Dicke-4mm-Breite-15mm-xart_11916_32604.html" };
    case "slides": return { shop: "Junker", url: "https://www.junker-slides.com/vollauszuge/belastbar-bis-45-kg/vollauszug-45-kg-250-750-mm-kv2-45-h45-nf.html" };
    case "rod": return { shop: "Alu-Verkauf", url: "https://alu-verkauf.de/products/aluminium-profile-rund" };
    case "m6cs": return env.tp >= 18 ? motedis("Senkschraube-mit-Innensechskant-nach-DIN-7991/M6x30") : motedis("Senkschraube-mit-Innensechskant-nach-DIN-7991/M6x25");
    case "m6x16": return button("M6x16");
    case "m6x20": return button("M6x20");
    case "m5x10": return button("M5x10");
    case "m6nut": return motedis("Nutenstein-mit-Steg-I-Typ-Nut-8-M6");
    case "m5nut": return motedis("Nutenstein-mit-Steg-I-Typ-Nut-8-M5");
    case "w35x12": case "w4x40": case "w4x25": case "w3x16": return DIY;
    default: return null; // the printed parts
  }
}
export const sourceName = (t, src) => (src.diy ? t("table.shopDiy") : src.shop);
export const sourceHint = (t, src) => ({ set: () => t("table.hintSet"), roll: () => t("table.hintRoll") })[src.hint]?.() ?? "";
