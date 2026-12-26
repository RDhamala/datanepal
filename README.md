# DataNepal

Nepal's public statistics in one place: population, poverty, schools, budgets,
health, prices, elections and more, for the country, its 7 provinces, 77 districts and
753 local governments.

**[datanepal.org](https://datanepal.org)** · Questions and corrections: info@datanepal.org

The figures are published across many government and international sites, each
with its own place codes, formats and timetable, so a question that spans two
of them is far harder to answer than it should be. DataNepal joins them to one
list of places and shows each figure with its source. The site offers no file
downloads: figures are read on its pages, and each source links to its
publisher.

## What it covers

| Subject | Source | Detail |
|---|---|---|
| Census 2021: people, households, housing, literacy, work, migration, birth registration | National Statistics Office (NSO) | Local government; some tables by ward |
| Population projections | NSO | District to 2051, local government to 2036 |
| Poverty estimates | NSO | Local government |
| Agriculture census 2021/22: farms and farm land | NSO | District; land by local government |
| Schools, students and teachers | Center for Education and Human Resource Development | Local government |
| Federal grants to local governments | Ministry of Finance | Local government |
| Local spending and transfers received | Financial Comptroller General Office | Local government |
| Province spending by function | Financial Comptroller General Office | Province |
| Health facilities | Ministry of Health and Population | Local government |
| Disaster records | BIPAD Portal | Local government |
| House of Representatives election 2026 | Election Commission | Constituency |
| Rainfall | World Food Programme (WFP) | District |
| Food prices | WFP | 25 market towns |
| Provincial GDP | Nepal Rastra Bank | Province |
| Prices, trade, remittances and reserves, some monthly | Nepal Rastra Bank | National |
| Trade by partner country and kind of goods | Department of Customs | National |
| Tourism | Ministry of Culture, Tourism and Civil Aviation | National |
| National accounts and current account | NSO and Nepal Rastra Bank, through the Asian Development Bank | National |
| World Development Indicators | World Bank | National |
| Boundaries and place codes | OCHA | Local government |
| Nepali place names | NSO, Wikidata | Local government |

The full list, with licences and limits, is on the
[sources page](https://datanepal.org/datasets/) and in
[`catalog/sources/`](catalog/sources/).

## How it works

```
sources → ingestion (dlt) → warehouse (DuckDB) → transform (dbt) → publish (Parquet) → web (Next.js)
```

- **Places come first.** Every dataset joins one table of places by its code,
  or through a crosswalk tested to be complete and one to one. Names are never
  matched by similarity.
- **Provenance is mandatory.** The export refuses a table with no catalog entry
  stating its source, licence and caveats.
- **Old values are kept.** When a publisher revises a figure, the earlier one
  stays in `history/`.
- **The site is static.** Every page is built ahead of time, with no application
  server. The one exception is the small endpoint behind the feedback form.

[Architecture](docs/architecture.md) has the detail, and the
[decision records](docs/adr/README.md) say why.

## Run it

You need Python 3.12, [uv](https://docs.astral.sh/uv/) and Node 22.

```bash
make setup    # Python and dbt packages
make data     # build publish/dist from the committed source copies, offline

cd web
npm ci
npm run dev   # http://localhost:3000
```

The site reads `publish/dist`, which is not in git, so run `make data` before
anything in `web/`. `make help` lists the other commands, and `make check` runs
the linters and tests.

## Where things are

| Folder | What it holds |
|---|---|
| `ingestion/` | One connector per source, and a copy of what each source last sent |
| `transform/` | The dbt project: staging, intermediate, marts, and the data tests |
| `catalog/` | Each dataset's source, licence, caveats and indicators |
| `history/` | Every published value and when it changed |
| `publish/` | The export the site is built from |
| `quality/` | Checks on the export, and the 2011 census comparison |
| `web/` | The website ([guide](web/README.md)) |
| `docs/` | [All documentation](docs/README.md) |

## How it deploys

```
GitHub Actions    main → make data → tests and site checks → live branch
Cloudflare Pages  live → npm run build in web/ → datanepal.org
```

`main` holds what cannot be derived: the code, the source copies and the
history. CI builds the export from those and puts it on `live`, one generated
commit that nobody edits by hand. Sources are refreshed monthly. No deploy
credentials are kept here. See [releasing and rolling back](docs/production-release.md).

## Adding a dataset

1. Check the source: its terms, its `robots.txt`, and whether a file already
   fetched contains it.
2. Write a connector in `ingestion/sources/<name>.py`.
3. Declare its raw tables in `transform/models/staging/sources/raw_<name>.yml`
   and add a staging model that only renames, types and trims.
4. Join it to the places by code or by a tested crosswalk. A dataset that does
   not join cannot be compared with anything, so this is the step that matters.
5. Write its figures in `transform/models/intermediate/observations/obs_<name>.sql`,
   and its indicators, dimensions and units in `catalog/registry/<folder>/`.
6. Add tests, and `catalog/sources/<dataset>.yml`.
7. Tell the site about it in `web/datasets/<name>/`.

A dataset adds files and edits no shared list
([ADR-0022](docs/adr/0022-a-dataset-owns-its-files.md)). [`CLAUDE.md`](CLAUDE.md)
holds the full rules and what each one was learned from.

## Personal data

DataNepal publishes totals, never records about people. The one exception is
the name of an elected member, which is a public-office fact
([ADR-0010](docs/adr/0010-elected-members-names-are-public-office-facts.md)).

- If a source offers only rows about people, add them up at ingestion and
  discard the rows before anything is stored.
- Never commit source files that hold personal data, even briefly. Git history
  is permanent.
- Every catalog entry must state `contains_personal_data: false`.
- The Election Commission's voter list is not used. Its `robots.txt` closes it
  to automated clients, and the Privacy Act 2075 (2018) protects voter identity
  details.

## Licence

The code is MIT ([`LICENSE`](LICENSE)). The data is not covered by it: each
source keeps its own terms, recorded in its catalog entry. Where a publisher
states no licence, the entry says so. Check it before reusing a figure.
