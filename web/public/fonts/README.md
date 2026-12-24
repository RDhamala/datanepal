# Noto Sans Devanagari, self-hosted

Three WOFF2 subsets of the Noto Sans Devanagari **variable** font. One file
covers the whole weight range the site declares (400–600), which is why each
subset is a single `@font-face` with `font-weight: 400 600`.

| File | Subset | Bytes | Unicode ranges |
|---|---|---|---|
| `noto-sans-devanagari-nepali.woff2` | devanagari, cut to the Nepali alphabet (below) | 57,232 | U+0900–0903, U+0905–0939, U+093C–094D, U+0950, U+0964–096F, U+097F, U+200C–200D, U+20B9, U+25CC |
| `noto-sans-devanagari-latin.woff2` | latin | 25,316 | U+0000–00FF, U+0131, U+0152–0153, … |
| `noto-sans-devanagari-latin-ext.woff2` | latin-ext | 13,816 | U+0100–02BA, U+02BD–02C5, … |

## Provenance

- **Source:** Google Fonts, retrieved by `next/font/google` during a production
  build on 2026-10-03 and lifted verbatim out of `.next`/`out`. The two Latin
  files are still those bytes. The Devanagari file was cut from them on
  2026-12-21 (next section).
- **Upstream project:** https://github.com/notofonts/devanagari
- **Licence:** SIL Open Font License 1.1 — `OFL.txt` in this directory.
  Copyright 2022 The Noto Project Authors. OFL permits redistribution and
  embedding; it requires the licence to travel with the files, which is what
  `OFL.txt` is for. It is **not** copyleft over the site that uses the font, so
  it does not interact with the CC BY-IGO / CC0 licensing of the published data.

## Why the Devanagari file is cut

It is preloaded on every page, so its weight is paid before anything draws:
121 KB of the 316–355 KB each template made a phone download, a third of the
total, to print place names. Google's file covers the whole script and the
whole 100–900 weight axis. The site prints 71 distinct Devanagari characters
and declares weights 400–600, so most of the file was Vedic accents, Sanskrit
and Marathi letters, and weight masters no page could reach.

The cut keeps the **complete Nepali alphabet** -- every independent vowel,
consonant, vowel sign, nukta, virama, digit, danda and the candrabindu,
anusvara, visarga and om -- rather than only the 71 characters in today's data.
The data-exact cut was 52.7 KB; the alphabet costs 4.5 KB more and means a new
place name needs no new font. Every conjunct those letters form survives,
because the subsetter keeps every glyph the shaping rules can reach from them.
The weight axis was narrowed to the declared 400–600, which changes nothing
visible: the browser already clamped every weight to that range.

`lib/fonts.test.ts` reads every string column in `publish/dist` and every web
source file, and fails naming the character and where it appears if any
Devanagari character falls outside the range. If it fails, recut the file
with the missing character added rather than widening the CSS alone -- the
range must stay the file's cmap exactly.

Recut from the original Google file (the 121,188-byte one in git history
before this change) with fontTools 4.69:

```bash
fonttools varLib.instancer original.woff2 wght=400:600 -o ranged.ttf
pyftsubset ranged.ttf --layout-features='*' --flavor=woff2 \
  --output-file=noto-sans-devanagari-nepali.woff2 \
  --unicodes="U+0900-0903,U+0905-0939,U+093C-094D,U+0950,U+0964-096F,U+097F,U+200C-200D,U+20B9,U+25CC"
```

The file has a name of its own, and a recut needs another. Fonts are cached for a
year as unchangeable. The first cut kept the original's name, so on 24 December
2026 the CDN was still giving browsers the 121 KB file.

## Why the Latin subsets are here

They look droppable and are not. 539 published Nepali strings contain
parentheses, full stops, hyphens, a comma and two Latin capitals. Dropping the
Latin faces would render those characters from the fallback stack in the middle
of a Devanagari string — a visible mismatch inside a single place name.
`latin-ext` matches nothing in the current data, and is kept because the data
grows and 13 KB is not worth a future bug.

## Updating

Fonts have no refresh cadence and this one should not be touched casually. To
take a newer release, temporarily restore `next/font/google` in
`app/(en)/layout.tsx`, run a production build, and copy the WOFF2 files back out of
`out/_next/static/media/`, matching each to its subset by the `unicode-range` in
the generated CSS. Then recut the Devanagari file as above, and update the
byte counts.
