/**
 * Pass 1 regression tests: every figure is credited to the dataset that
 * produced it, licences are not overstated, fiscal-year ratios use one year's
 * amounts, and district populations reconcile with their local governments.
 *
 * Fixed fixtures pin the cases the review found; data-driven assertions keep
 * holding as new releases are published.
 */

import { asyncBufferFromFile, parquetReadObjects } from "hyparquet";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALLOCATION_DISAGREEMENTS,
  grantsToSpending,
  releaseCaveat,
  shareOf,
} from "./budget";
import {
  budgetFor,
  comparisonFor,
  country,
  datasetsOf,
  distributionsFor,
  gdpFor,
  indicators,
  licences,
  localUnitsOf,
  manifest,
  nationalHeadline,
  placeBySlug,
  placeProfile,
  places,
  populationOf,
  producerOf,
  residenceReconciliation,
  seriesFor,
  units,
  type BudgetYear,
} from "./data";
import {
  NO_OPEN_LICENCE,
  OPEN_LICENCES,
  commercialText,
  grantsReuse,
  isOpenLicence,
  licenceText,
} from "./licence";

async function nationalCtx() {
  const np = (await country())!;
  const [pop, series, profile, us, distributions, budget, gdp] = await Promise.all([
    populationOf(np),
    seriesFor(np),
    placeProfile(np),
    units(),
    distributionsFor(np.place_id),
    budgetFor(np.place_id),
    gdpFor(np.place_id),
  ]);
  return { pop, series, profile, units: us, distributions, budget, gdp };
}

const publisherOf = (id: string | null | undefined) => producerOf(id)?.publisher;

describe("attribution follows the observation that supplied the figure", () => {
  it("credits NSO for the 2021 census count, with the held 2023 projection nowhere on the page", async () => {
    const np = (await country())!;
    const pop = (await populationOf(np))!;
    expect(pop.status).toBe("actual");
    expect(pop.period).toBe(2021);
    expect(publisherOf(pop.datasetId)).toBe("National Statistics Office");
    // UNFPA's 2023 projection is held from pages (HELD_DATASETS, audit F1).
    expect(pop.laterEstimate).toBeNull();
    // The indicator row names UNFPA's dataset. Attribution must not follow it.
    const ind = (await indicators()).find((i) => i.indicator_id === "population")!;
    expect(ind.dataset_id).toBe("cod-ps-npl");
    const h = nationalHeadline("population", await nationalCtx())!;
    expect(publisherOf(h.datasetId)).toBe("National Statistics Office");
    expect(await datasetsOf(["population"])).not.toContain("cod-ps-npl");
  });

  it("credits the census for a district's count and shows no later estimate", async () => {
    const bagmati = await placeBySlug("province", "bagmati");
    const ktm = (await placeBySlug("district", "kathmandu", bagmati!.place_id))!;
    const pop = (await populationOf(ktm))!;
    expect(pop.datasetId).toBe("nso-nphc-2021");
    expect(pop.laterEstimate).toBeNull();
  });

  it("credits a rate to its own publisher: literacy to NSO, GDP per capita to the World Bank", async () => {
    const ctx = await nationalCtx();
    expect(publisherOf(nationalHeadline("literacy_rate", ctx)?.datasetId)).toBe(
      "National Statistics Office",
    );
    expect(publisherOf(nationalHeadline("gdp_per_capita_usd", ctx)?.datasetId)).toBe(
      "World Bank",
    );
  });

  it("credits the Election Commission for both constituency results, which have no national value", async () => {
    const ctx = await nationalCtx();
    for (const id of ["hor_fptp_elected_member", "hor_fptp_votes_received"]) {
      // A name has no aggregate, and votes are published seat by seat.
      expect(nationalHeadline(id, ctx), id).toBeNull();
      const from = await datasetsOf([id]);
      expect(from, id).toEqual(["ecn-hor-2026"]);
      expect(publisherOf(from[0])).toBe("Election Commission Nepal");
    }
  });

  it("resolves the producer of every national headline, for every indicator", async () => {
    const ctx = await nationalCtx();
    const unresolved: string[] = [];
    for (const ind of await indicators()) {
      const h = nationalHeadline(ind.indicator_id, ctx);
      if (h && !producerOf(h.datasetId)) unresolved.push(ind.indicator_id);
    }
    // If this fails, a page is printing "Attribution unavailable".
    expect(unresolved).toEqual([]);
  });

  it("gives the same answer whatever order the source metadata is in", async () => {
    const ctx = await nationalCtx();
    const ids = (await indicators()).map((i) => i.indicator_id);
    const before = ids.map((id) => publisherOf(nationalHeadline(id, ctx)?.datasetId));
    const sources = manifest().sources;
    const original = [...sources];
    try {
      sources.reverse();
      const reversed = ids.map((id) =>
        publisherOf(nationalHeadline(id, ctx)?.datasetId),
      );
      // A deterministic shuffle as well as a reversal.
      sources.sort((a, b) => (a.dataset_id.length % 3) - (b.dataset_id.length % 3));
      const shuffled = ids.map((id) =>
        publisherOf(nationalHeadline(id, ctx)?.datasetId),
      );
      expect(reversed).toEqual(before);
      expect(shuffled).toEqual(before);
    } finally {
      sources.splice(0, sources.length, ...original);
    }
  });

  it("returns no producer for a missing or unknown dataset, rather than a neighbour's", () => {
    expect(producerOf(null)).toBeNull();
    expect(producerOf(undefined)).toBeNull();
    expect(producerOf("")).toBeNull();
    expect(producerOf("not-a-dataset")).toBeNull();
  });

  it("credits the rows a district comparison draws on, the census where it exists", async () => {
    const pop = await comparisonFor("population", "district");
    expect(pop.datasetIds).toEqual(["nso-nphc-2021"]);
    expect(await comparisonFor("gdp_per_capita_usd", "district")).toMatchObject({
      datasetIds: [],
    });
  });
});

describe("licences are not overstated", () => {
  it("treats exactly the licences with an SPDX id as open grants", async () => {
    const granted = (await licences())
      .filter((l) => l.spdx_id)
      .map((l) => l.licence_id)
      .sort();
    expect([...OPEN_LICENCES].sort()).toEqual(granted);
  });

  it("says 'No open licence stated' for every source without a grant", () => {
    for (const id of ["gov-open", "nso-official-statistics", "unknown"]) {
      expect(licenceText(id)).toBe(NO_OPEN_LICENCE);
      expect(isOpenLicence(id)).toBe(false);
      expect(commercialText(id)).toBe("Not stated by the publisher");
    }
    expect(licenceText("gov-open")).not.toMatch(/open data/i);
  });

  it("keeps the established Creative Commons wording", () => {
    expect(licenceText("cc-by-4.0")).toBe("CC BY 4.0");
    expect(licenceText("cc-by-igo-3.0")).toBe("CC BY IGO 3.0");
    expect(licenceText("cc0-1.0")).toBe("CC0 1.0");
    expect(licenceText("odbl-1.0")).toBe("ODbL 1.0");
  });

  it("names a publisher's stated terms instead of calling them no licence", () => {
    expect(licenceText("adb-kidb-terms")).toBe("ADB KIDB terms of use");
    expect(isOpenLicence("adb-kidb-terms")).toBe(false);
    expect(commercialText("adb-kidb-terms")).toBe(
      "Permitted under ADB KIDB terms of use, with attribution",
    );
  });

  it("states commercial permission only where a licence or stated terms grant it", () => {
    const affirmative = manifest()
      .sources.filter((s) => /^Permitted/.test(commercialText(s.licence)))
      .map((s) => s.licence);
    for (const id of affirmative) expect(grantsReuse(id)).toBe(true);
  });

  it("marks no source commercially permitted that its publisher did not grant", () => {
    const ungranted = manifest().sources.filter((s) => !grantsReuse(s.licence));
    expect(ungranted.length).toBeGreaterThan(0);
    for (const s of ungranted) {
      expect(s.commercial_reuse, s.dataset_id).toBe("not_stated");
    }
  });
});

describe("share released uses one fiscal year's amounts", () => {
  const year = (o: Partial<BudgetYear>): BudgetYear => ({
    label: "FY 2081/82",
    periodStart: "2024-07-16",
    datasetId: "mof-intergovernmental-transfers",
    allocated: 0,
    byGrant: { equalization: 0, conditional: 0, special: 0, complementary: 0 },
    current: 0,
    capital: 0,
    released: null,
    releaseDatasetId: null,
    spent: null,
    ...o,
  });

  it("gives Simkot 94.0% for FY 2081/82 from the fixed reviewed amounts", () => {
    // The amounts the review read for Simkot, pinned so the arithmetic is
    // checked independently of the published data.
    const y8182 = year({ allocated: 320_900_000, released: 301_673_974.6 });
    expect(shareOf({ releasedYear: y8182 })!.toFixed(1)).toBe("94.0");
  });

  it("never caps a valid ratio at 100%, and never divides by a zero or missing allocation", () => {
    const over = year({ allocated: 328_500_000, released: 339_962_414.42 });
    expect(shareOf({ releasedYear: over })!).toBeCloseTo(103.49, 2);
    expect(shareOf({ releasedYear: year({ allocated: 0, released: 5 }) })).toBeNull();
    expect(
      shareOf({ releasedYear: year({ allocated: 10, released: null }) }),
    ).toBeNull();
    expect(shareOf({ releasedYear: null })).toBeNull();
    expect(grantsToSpending({ spentYear: year({ spent: 0, released: 5 }) })).toBeNull();
  });

  it("keeps the FY 2082/83 allocation out of Simkot's FY 2081/82 share", async () => {
    const humla = (await places()).find(
      (p) => p.place_type === "district" && p.slug === "humla",
    )!;
    const simkot = (await localUnitsOf(humla.place_id)).find(
      (p) => p.slug === "simkot",
    )!;
    const b = (await budgetFor(simkot.place_id))!;
    const rel = b.releasedYear!;
    // Data-driven: the released year is the latest with a release, every
    // later year is an allocation only, and the share is that year's ratio.
    const later = b.years.filter((y) => y.periodStart > rel.periodStart);
    for (const y of later) expect(y.released).toBeNull();
    expect(shareOf(b)).toBeCloseTo((rel.released! / rel.allocated) * 100, 10);
    expect(rel.datasetId).toBe("mof-intergovernmental-transfers");
    expect(rel.releaseDatasetId).toBe("fcgo-consolidated-financial-statements");
    // Fixed fixture for the reviewed release.
    if (rel.label === "FY 2081/82") expect(shareOf(b)!.toFixed(1)).toBe("94.0");
    expect(b.years.at(-1)!.label).not.toBe(rel.label);
  });
});

describe("district population reconciles with its local governments", () => {
  it("explains Kathmandu's district total by its institutional row", async () => {
    const bagmati = await placeBySlug("province", "bagmati");
    const ktm = (await placeBySlug("district", "kathmandu", bagmati!.place_id))!;
    const r = (await residenceReconciliation(ktm.place_id))!;
    expect(r).toMatchObject({
      total: 2_041_587,
      localSum: 1_994_555,
      institutional: 47_032,
      localCount: 11,
      unexplained: 0,
      datasetId: "nso-nphc-2021",
    });
  });

  it("leaves no unexplained difference in any district, and 239,098 institutional nationally", async () => {
    const districts = (await places()).filter((p) => p.place_type === "district");
    expect(districts).toHaveLength(77);
    const unexplained: string[] = [];
    for (const d of districts) {
      const r = await residenceReconciliation(d.place_id);
      expect(r, d.name_en).not.toBeNull();
      if (r!.unexplained !== 0) unexplained.push(`${d.name_en}: ${r!.unexplained}`);
    }
    expect(unexplained).toEqual([]);
    const np = (await residenceReconciliation((await country())!.place_id))!;
    expect(np.institutional).toBe(239_098);
    expect(np.localCount).toBe(753);
    expect(np.unexplained).toBe(0);
  });

  it("has no reconciliation for a local government, which has no institutional row", async () => {
    const humla = (await places()).find(
      (p) => p.place_type === "district" && p.slug === "humla",
    )!;
    const [first] = await localUnitsOf(humla.place_id);
    expect(await residenceReconciliation(first.place_id)).toBeNull();
  });

  it("matches the institutional rows in the published Parquet", async () => {
    const file = path.join(
      process.cwd(),
      "..",
      "publish",
      "dist",
      "observations.parquet",
    );
    const rows = (await parquetReadObjects({
      file: await asyncBufferFromFile(file),
      columns: ["indicator_id", "dimension_key", "value_numeric", "status"],
    })) as {
      indicator_id: string;
      dimension_key: string;
      value_numeric: number;
      status: string;
    }[];
    const total = rows
      .filter(
        (r) =>
          r.indicator_id === "population" &&
          r.status === "actual" &&
          r.dimension_key === "residence_type=institutional|sex=all",
      )
      .reduce((s, r) => s + r.value_numeric, 0);
    const np = (await residenceReconciliation((await country())!.place_id))!;
    expect(np.institutional).toBe(total);
  });
});

describe("release caveats (audit F2, F3)", () => {
  const PHUNGLING = "pl_300c8d7544de";
  const y = (label: string, allocated: number, released: number | null) => ({
    label,
    allocated,
    released,
  });

  it("shows Phungling's FY 2081/82 share against both publishers' budgets", () => {
    // MoF: 10,038 lakh. FCGO original budget: 4,802.55 lakh. Release 4,198 lakh.
    const c = releaseCaveat(PHUNGLING, y("FY 2081/82", 1_003_800_000, 419_846_740.72))!;
    expect(c.kind).toBe("publishers-disagree");
    expect(c.shareOfFcgoBudget!.toFixed(1)).toBe("87.4");
    expect(c.text).toContain("Rs 1.0 billion");
    expect(c.text).toContain("Rs 480.3 million");
  });

  it("explains a release above the original allocation, and nothing else", () => {
    expect(
      releaseCaveat(PHUNGLING, y("FY 2079/80", 508_800_000, 515_490_481.24))!.kind,
    ).toBe("over-allocation");
    expect(releaseCaveat("pl_other", y("FY 2081/82", 100, 94))).toBeNull();
    expect(releaseCaveat("pl_other", y("FY 2082/83", 100, null))).toBeNull();
    expect(releaseCaveat("pl_other", y("FY 2081/82", 0, 5))).toBeNull();
  });

  it("names a real Phungling on the spine", async () => {
    for (const d of ALLOCATION_DISAGREEMENTS) {
      const p = (await places()).find((p) => p.place_id === d.placeId);
      expect(p?.name_en).toBe("Phungling");
    }
  });
});
