# Fonts for link preview pictures

Read by `lib/outline.ts` at build time and never sent to a browser. HarfBuzz
reads TrueType, not WOFF2, so these are fixed weights cut from the site's own
variable files in `public/fonts/`, or from Gelasio, with a new family name so they cannot be
mistaken for them. Same upstream and licence (SIL OFL 1.1, `OFL.txt`).

| File | Cut from | Weight |
|---|---|---|
| `card-regular.ttf` | `noto-sans-devanagari-latin.woff2` | 400 |
| `card-bold.ttf` | `noto-sans-devanagari-latin.woff2` | 700 |
| `card-serif.ttf` | Gelasio 400 (`gelasio-latin-400-normal.woff2` from npm `@fontsource/gelasio`) | 400 |
| `card-nepali.ttf` | `noto-sans-devanagari-devanagari.woff2` | 500 |

Gelasio has the widths of Georgia, the site's own title face, which may not be
redistributed. It is under the same licence, copyright 2022 The Gelasio Project
Authors (https://github.com/SorkinType/Gelasio).

Cut with fontTools: `varLib.instancer <file> wght=<weight>`, then the name
table set to `DataNepal Card` or `DataNepal Card Nepali`. If the Devanagari
file in `public/fonts/` is recut, recut this one too.
