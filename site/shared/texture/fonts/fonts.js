// Fonts for text stamps: OFL fonts (SIL Open Font License 1.1, see OFL.txt here; no reserved font names), their glyph
// outlines extracted by build_fonts.mjs into <id>.json (the characters in CHARSET). text.js lays text out from those.
export const FONTS = {
  fredoka: {
    name: { en: "Rounded", de: "Rund" }, credit: "Fredoka SemiBold, © The Fredoka Project Authors, OFL 1.1",
    source: { package: "fontsource-fredoka-5.3.1", file: "fredoka-latin-600-normal.woff" },
  },
  pacifico: {
    name: { en: "Script", de: "Schreibschrift" }, credit: "Pacifico, © The Pacifico Project Authors, OFL 1.1",
    source: { package: "fontsource-pacifico-5.3.1", file: "pacifico-latin-400-normal.woff" },
  },
  zilla: {
    name: { en: "Serif", de: "Serifen" }, credit: "Zilla Slab Bold, © The Mozilla Foundation, OFL 1.1",
    source: { package: "fontsource-zilla-slab-5.3.1", file: "zilla-slab-latin-700-normal.woff" },
  },
};
export const FONT_IDS = Object.keys(FONTS);
// the characters a stamp may use (others are left out of the text)
export const CHARSET = [
  ...Array.from({ length: 95 }, (_, k) => String.fromCharCode(32 + k)),
  ..."ÄÖÜäöüßàáâãåæçèéêëìíîïñòóôõøùúûýÿÀÁÂÃÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÕØÙÚÛÝ€„“”‚‘’–—…·«»°",
];
