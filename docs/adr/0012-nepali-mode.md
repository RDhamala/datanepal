# ADR-0012: Nepali is a parallel static site under `/ne/`, and nothing in it is guessed

**Status:** Superseded by [ADR-0014](0014-english-only.md) · Accepted 2026-12-15 · Extends [ADR-0001](0001-static-first-deployment.md)

## Context

Every Nepal publisher that readers of this site trust has a full Nepali
edition: the National Statistics Office, the Election Commission, Kantipur.
DataNepal is English with Nepali names beside the English ones. A reader who
reads Nepali first meets English headings, English findings and Latin digits
grouped in thousands (29,164,578) where every Nepali source writes Devanagari
digits grouped in lakhs and crores (२,९१,६४,५७८).

What exists to build on, measured on 2026-12-15:

- **Names are nearly complete.** 836 of the 837 places in the spine carry
  `name_ne`; the one gap is a rural municipality, and the 22 protected areas
  are outside the spine. All 36 indicators, 12 topics and 87 dimension members
  (parties, sexes, literacy categories) have Nepali names. 10 of 24
  organisations do not, and the 20 units have no `name_ne` column at all.
- **The interface has none.** Headings, labels, tab names, chart captions and
  the computed finding sentences ("13.2 points between men and women in
  Nilkhantha") are English literals and template strings spread through about
  thirty components.
- **The site is already heavy.** `out/` is 661 MB in 1,866 files. A
  local-government page is 563 KB of HTML plus a 223 KB RSC payload, mostly
  boundary geometry and the 753 peer values its dot strips need.
- **The runtime can do the numerals.** `Intl.NumberFormat("ne-NP")` in Node 26
  and current browsers gives `२,९१,६४,५७८`, `७६.२` and `२.९ करोड` with no
  library.

Leaving it undecided has three costs, in increasing order. Nepali readers keep
getting a second-class site. Every component built in the meantime adds more
English literals that will have to be found and moved. And the tempting
shortcut, machine translation at build time, would publish guessed Nepali on a
site whose first rule about names is never to guess.

## Decision

1. **A parallel route tree under `/ne/`.** Every public page exists twice:
   `/np/bagmati/kathmandu/` and `/ne/np/bagmati/kathmandu/`. English stays at
   the root. Both are static files; there is no language negotiation, cookie
   or redirect, because a static export has no server to negotiate with and a
   crawler must reach both editions by link.

2. **Slugs stay Latin in both editions.** A URL is an identifier, and the
   slugs are already unique within their parent. A Devanagari path
   percent-encodes into an unreadable string when shared, and two spellings of
   one place would be two URLs for one page.

3. **Every page declares its pair.** `<html lang>` is `ne` on the Nepali tree.
   Each page carries `hreflang` alternates for `en`, `ne` and `x-default`
   (English), and the sitemap lists both URLs with the same `lastmod` and
   `xhtml:link` alternates. `check-sitemap` asserts the pairing in both
   directions, as it already does for the page set.

4. **Interface text comes from a reviewed dictionary, never from a
   translator at build time.** One module holds every interface string in
   both languages, keyed. Computed findings become small functions per
   language, not concatenated English. A key with no Nepali entry **fails the
   build**; there is no silent fallback to English, because a page that
   switches language mid-sentence is worse than a build that stops.

   Claude drafts the Nepali strings; a fluent reader reviews them. Each entry
   carries a `reviewed` flag. **Until every flag is set, the Nepali tree is a
   preview:** built and deployed, but `noindex`, absent from the sitemap and
   not linked from the English site. Flipping the last flag is the launch.

5. **Names come from the data, and a missing name is shown as missing.**
   Where `name_ne` is null, the Nepali page shows the English name with a
   visible note that no Nepali name is published. It never transliterates.
   Units, which are not proper names, get a `name_ne` column in the catalog,
   reviewed like the interface strings.

6. **Numbers in Devanagari digits with lakh and crore grouping, through
   `Intl`.** One formatter takes the locale; chart ticks, tooltips, tables and
   findings all go through it. Years are Gregorian in both editions, written
   in Devanagari digits on the Nepali tree. Bikram Sambat appears only where
   the source itself states it, as the Election Commission does for 2082 BS.

7. **Downloads do not change.** CSV, Parquet and JSON keep English column
   names and Latin digits in both editions. They are read by programs, and a
   file whose format depends on the page it was fetched from cannot be
   documented once.

## Alternatives considered

**A client-side language toggle.** One set of pages that re-renders on a
switch. Rejected: crawlers index only the default language, the switch needs
every string shipped to every reader, and it breaks ADR-0001's rule that the
HTML is the content.

**A subdomain, `ne.datanepal.org`.** Equivalent to a path prefix for readers
and crawlers, but it needs DNS and a second Pages project or routing rule.
Rejected for that cost, with nothing gained.

**Nepali names only, English interface.** What the site does now, with
Devanagari digits added. Cheap, but a Nepali reader still navigates in
English, which is the problem this record exists to fix.

**Machine translation at build time.** Rejected for the same reason
transliteration is rejected: a guessed string in a reference publication that
others build on is worse than a visible gap. A translation service is fine as
a drafting aid for the reviewed dictionary; its output is never published
unreviewed.

## Consequences

**Good.** A Nepali reader gets the whole site in Nepali, with numbers written
the way every Nepali source writes them. Search engines can serve the Nepali
edition to Nepali queries. Moving strings into a dictionary also removes
English literals that the next new component would otherwise copy.

**Costs.** The site doubles: about 1,780 pages, about 1.3 GB and 3,700 files.
That is inside Cloudflare Pages' limits (20,000 files, 25 MiB a file), but
build and deploy time roughly double, and the page weight noted above doubles
with it. Every interface change now needs two languages and a review, and the
build enforces it. `check-place-pages` must count exactly 753
local-government pages in each tree, and `check-lang` inverts on the Nepali
tree: there, English runs are the exception that needs `lang="en"`.

The new failure mode is a stale Nepali string: an English label changes
meaning and its Nepali key is not updated. The build cannot catch that. Keys
named for meaning, not for wording, and a review step on any change to the
English side, are the mitigation.

**Not verified.** No Nepali interface text exists yet, so none has been
reviewed. The 836 place names are taken as published by Wikidata
and the census and have not been checked against each other here.

**Reversal cost.** Moderate. Dropping the Nepali tree is deleting a route
group, but its URLs will have been indexed and need a 301 or 410. The
dictionary refactor is the bulk of the work and is worth keeping either way.

## Order of work

Page weight is cut before the Nepali tree is built, so the doubling applies
to lighter pages: boundary geometry and peer values move out of each page's
HTML into shared static files first. Then the dictionary and the locale-aware
formatter, then the `/ne/` routes in preview, then review and launch.

## Triggers for revisiting

Page weight. If the doubled output approaches the Pages file or size limits,
or the build passes thirty minutes, the geometry and peer values should move
out of each page's HTML into shared static files before anything else is
added.
