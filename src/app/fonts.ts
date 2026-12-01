import localFont from "next/font/local";

// Polices dans le dépôt (licence OFL, voir src/app/fonts) : le build ne dépend
// plus de Google Fonts, qui l'a fait échouer deux fois.
//
// Design system « la preuve d'abord » : Space Grotesk pour le texte, IBM Plex
// Mono pour les chiffres ; IBM Plex Sans ne sert que sous `.pf-deck`. Les
// variables --font-geist-* et --font-plex-sans sont composées dans globals.css.
// Les fichiers « -ext » (latin étendu) ne sont chargés que si un caractère les
// demande. Les options doivent être des littéraux : next/font les lit au build.

const sans = localFont({
  src: [{ path: "./fonts/space-grotesk-variable.woff2", weight: "400 700", style: "normal" }],
  variable: "--font-sg",
});

const sansExt = localFont({
  src: [{ path: "./fonts/space-grotesk-variable-ext.woff2", weight: "400 700", style: "normal" }],
  variable: "--font-sg-ext",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-0130, U+0132-0151, U+0154-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

const mono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-pm",
});

const monoExt = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-400-ext.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-500-ext.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono-600-ext.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-pm-ext",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-0130, U+0132-0151, U+0154-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

const deck = localFont({
  src: [{ path: "./fonts/ibm-plex-sans-variable.woff2", weight: "300 600", style: "normal" }],
  variable: "--font-ps",
});

const deckExt = localFont({
  src: [{ path: "./fonts/ibm-plex-sans-variable-ext.woff2", weight: "300 600", style: "normal" }],
  variable: "--font-ps-ext",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-0130, U+0132-0151, U+0154-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

export const fontVariables = [sans, sansExt, mono, monoExt, deck, deckExt]
  .map((f) => f.variable)
  .join(" ");
