# ADR-0010: An elected member's name is a public-office fact; nothing else about a candidate is published

**Status:** Accepted · 2026-12-15 · Refines the personal-data constraint in [CLAUDE.md](../../CLAUDE.md)

## Context

The 2026 House of Representatives results are published today as 121
national party totals. The obvious next step is results by constituency, so
that each district page can say who won its seats. The Election Commission
serves those results for all 165 first-past-the-post constituencies, one file
each (`HOR/FPTP/HOR-{district}-{constituency}.json`, through the same handler
`ingestion/sources/ecn_hor.py` already uses).

Each of those files is one row per **candidate**. Alongside the party, the
votes and the `Elected` marker, every row carries the candidate's name,
father's name, spouse's name, home address, date of birth, age, citizenship
district, education, experience and community. A sample constituency has 13
such rows; across the country there are roughly 2,000.

That is the class of data this project was founded against. The predecessor
served an unauthenticated endpoint returning names and parents' and spouses'
names for any municipality, and CLAUDE.md's first hard constraint exists
because of it: never ingest, store or publish personal data, and aggregate
before storage rather than after. `catalog/source.schema.json` makes
`contains_personal_data` a `const: false`.

The constraint as written is absolute and does not distinguish a voter from
the person who won the seat. Read literally, it forbids naming any MP, which
would make constituency results a table of party symbols in which the one fact
everyone looks up -- who represents this place -- is missing. Read loosely, it
admits "election data" as a category and the family and address fields come
with it. Neither reading is acceptable, and the line between them needs to be
written down before a connector is, because the connector is where the rows
are either kept or dropped.

## Decision

1. **The name of the candidate who won a seat is published, as the official
   result.** It is a fact about who holds a public office, declared by the
   Election Commission, and published by the Federal Parliament for as long as
   the member sits. It is recorded in the form ECN publishes it, in Devanagari.
   `name_en` stays NULL: no romanisation is guessed, per CLAUDE.md, and an
   English name enters only from a source that publishes one.

2. **Nothing else about any candidate is published or stored.** Not the
   winner's father's or spouse's name, address, date of birth, age,
   citizenship district, education, experience or community, and not the name
   of any candidate who lost. A losing candidate holds no office; they are a
   private individual who stood for one, and their party's votes in that
   constituency carry everything the results need to say about them.

3. **The filter runs inside the connector, before dlt sees a row.** The
   resource builds each output row from an explicit **allowlist** of source
   keys -- district, constituency, symbol, party name, votes, elected flag, and
   the candidate name only on the elected row -- rather than deleting known
   personal fields. A field ECN adds next year is then dropped by default
   instead of published by default. The raw schema in the warehouse never
   holds a candidate row, so there is nothing to leak from `warehouse/`,
   `publish/dist` or history.

4. **`contains_personal_data: false` keeps its meaning, with this record as
   its boundary.** The flag asserts that a dataset holds no information about
   private individuals. An elected member's name, attached to the seat and the
   election in which it was won, is treated as public-office data and does not
   make the flag false. The schema's `const: false` is unchanged: a source that
   needs anything beyond item 1 is still rejected outright.

## Alternatives considered

**Party-level only.** The safest option, and the recommendation before this
decision was taken. Rejected because the platform would then be unable to
answer "who represents Kathmandu-1", which the Election Commission, Parliament
and every newspaper answer openly. Withholding a public officeholder's name
protects no one and makes the dataset less useful than its own source.

**All candidates' names, nothing else.** Candidate lists are public during an
election. Rejected because a name tied to a constituency and a vote count is a
durable record about a private person once the election is over, and nothing
the platform publishes needs it: the losing side of every contest is fully
described by party and votes.

**Strip the personal fields in staging.** The usual dbt habit, and exactly
what CLAUDE.md forbids: the raw rows would sit in the warehouse, in every CI
runner's disk and in any artefact that copies it. Aggregation belongs before
storage.

**A denylist of known personal fields.** Rejected for the reason in item 3: it
fails open when the source adds a field.

## Consequences

**Good.** Constituency results become complete in the sense a reader expects:
party votes for every contest and the member each one elected. The personal
data line is now stated in terms of roles rather than tables, which also
answers the next question before it is asked (local-election ward chairs and
mayors fall under item 1; their families and addresses under item 2).

**Costs.** For the first time the platform publishes named individuals. A name
is the one published field that can be wrong about a person, so it is taken
from ECN verbatim and never edited, and a correction comes only from ECN. The
allowlist is a piece of code whose failure would be serious; it needs its own
test, not just review.

**New failure mode.** The connector yielding a field outside the allowlist, or
a name on a row that is not elected. Mitigated by a pytest asserting the exact
key set of every yielded row and that names appear only where `elected` is
true, and by a dbt test asserting exactly 165 named members -- one per
constituency, none elsewhere.

**Not verified.** That every ECN `Elected` row's name matches Parliament's
member list. A by-election or a declared result later overturned would make
the published name stale; the dataset is one-off and states its vintage, and
ADR-0004's revision history records any change ECN makes.

**Reversal cost.** Low in data, high in trust. Removing the names is one
connector change and a re-export, and the revision history keeps the record
that they were published. Widening the line later -- losing candidates, or any
field in item 2 -- requires superseding this record, and should.

## Triggers for revisiting

- Parliament or ECN begins publishing members' names in an official English
  form: adopt it for `name_en`.
- Any request to publish candidate attributes, even aggregated (gender
  balance of winners, say): aggregates over winners are permissible in
  principle, but each needs its own argument here first, because a small
  constituency-level aggregate can identify a person.
