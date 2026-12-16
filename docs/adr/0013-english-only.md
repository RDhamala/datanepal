# ADR-0013: The site is English, with Nepali names; the Nepali edition is withdrawn

**Status:** Accepted · 2026-12-16 · Supersedes [ADR-0012](0012-nepali-mode.md)

## Context

ADR-0012, accepted the day before this record, made Nepali a parallel static
site under `/ne/`. In one day it grew to 838 preview pages (Nepal, 7
provinces, 77 districts and 753 local governments), a 793-line dictionary of
102 interface strings and 49 sentence functions, a second number formatter
writing Devanagari digits in lakhs and crores, a `locale` prop threaded
through about thirty components, and a check script of its own. None of it
had been read by a fluent reader. The edition was `noindex`, absent from the
sitemap and unlinked, so no reader had seen it.

What it already cost, measured on the last build with it:

- **1,676 of the 3,587 files in `out/`, and 289 MB of its 741 MB.**
- **Every new section was built twice or left out.** The census household
  and work sections and the budget section all shipped English-only, behind
  `!ne` guards, because their Nepali had not been drafted. Each one added a
  branch to `PlaceProfile`, which had grown 190 references to the locale.
- **A section half done was the normal state,** and the plan to finish it
  was a review that had not been scheduled.

The question the record did not ask is who the site is for. Its readers are
people who already work with data: researchers, journalists, analysts,
officials and the organisations that fund and audit public spending. They
read English, and the sources they compare against (NSO's tables, the
Ministry of Finance's books, FCGO's statements, the World Bank) publish in
English or in both languages. Weighed against that audience, the edition
doubled the cost of every interface change to serve readers the site is not
built for.

## Decision

1. **The interface is English only.** The `/ne/` route group, the dictionary
   (`lib/i18n/`), the Nepali number formatter, the `locale` prop and
   `check-ne-pages` are removed. Numbers are Latin digits grouped in
   thousands, as they always were on the English site.

2. **Nepali names stay, on the page and in the data.** A place's Devanagari
   name still sits under its English one, a party with no roman name still
   shows in Devanagari, and every catalog `name_ne` is still published. The
   names cost almost nothing (one committed font and `check-lang`, which
   already existed), they let a reader match a place to a Nepali source, and
   `name_ne` is CC0 reference data that others build on. Withdrawing the
   edition is not withdrawing the names.

3. **Shared sentences stay functions.** The English half of the dictionary's
   sentence functions moves to `lib/phrases.ts` (27 kept, 22 that only the
   Nepali pages used dropped), and the formatter to `lib/numbers.ts`, because
   a chart, its tooltip and its accessible name should word a figure the same
   way. The 102 string lookups are inlined as the English literals they
   returned: with one language, a key is indirection with nothing behind it.

4. **No redirects.** The `/ne/` pages were never listed or linked and were
   `noindex`, so nothing should hold their URLs. They now 404.

## Alternatives considered

**Keep the edition frozen.** Keep `/ne/` at what it covered and ship new
sections English-only. Rejected: the cost is not only the pages but the
`locale` branches in every shared component, which a frozen edition still
makes every change carry, for an audience that does not need it.

**Keep the dictionary, drop the routes.** ADR-0012 called the dictionary
refactor "worth keeping either way". With one language it is a lookup table
of English strings: every heading becomes a key to grep for, and nothing is
gained. The part worth keeping, shared sentence functions, is kept.

**Strip Nepali from the pages too.** Removes the Devanagari font and
`check-lang`. Rejected by the user and on the merits: the names are data, not
interface, and dropping them would make the site worse at the one Nepali
thing its readers use.

## Consequences

**Good.** `out/` goes from 3,587 files and 741 MB to 1,898 files and 449 MB,
and the build loses the time it spent on the rest. A new section is written
once. `PlaceProfile` drops its locale branches, and the change is a net
removal of about 2,500 lines.

**Costs.** A reader who reads only Nepali has no edition, and the site makes
no claim to serve one. The drafted Nepali strings are gone from the tree;
they were unreviewed, and git keeps them.

**Verified.** The visible text of every English page in `out/` (903 HTML
files) was compared with the build before this change, and none differs.
The one page that did was the budget indicator page, by a wording fix made
in between.

**Reversal cost.** High, deliberately so. Reinstating an edition means
re-threading a locale through the components and writing the dictionary
again, and should happen only with a fluent reviewer committed and evidence
of Nepali-first readers, not as a default.

## Triggers for revisiting

Analytics or user research showing a meaningful Nepali-first readership, or
a partner who will own the translation and its review.
