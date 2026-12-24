import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import locals from "../generated/home-local.json";
import places from "../generated/home.json";
import groups from "./breakdown-groups.json";
import { change, timeRows } from "../components/reader/time";
import { share } from "../components/reader/parts";
import {
  optionsFor,
  partsOf,
  pooled,
  type Breakdown,
  type Context,
} from "../components/reader/views";
import {
  census,
  censusStory,
  fiscalStories,
  povertyStory,
  type Place,
} from "./place-stories";
import { wardFigures, wardMeasures, type WardRow } from "./wards";

const dir = path.join(process.cwd(), "generated", "breakdowns");
const parts: Record<string, Breakdown> = Object.assign(
  {},
  ...fs
    .readdirSync(dir)
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")))
    .map(({ nearby: _, ...tables }) => tables),
);
const all: Place[] = [...places, ...locals];
const nepal = places[0];
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
const total = (cells: number[][], i = 0) => sum(cells.map((c) => c[i]));

describe("chart breakdowns", () => {
  it("covers every place with every member", () => {
    expect(Object.keys(parts)).toHaveLength(838);
    for (const p of all)
      for (const [name, g] of Object.entries(groups))
        expect(parts[p.id][name as keyof typeof groups]).toHaveLength(g.members.length);
  });

  it("agrees with the headline figures drawn beside it", () => {
    for (const p of all) {
      const d = parts[p.id];
      expect(total(d.destinations)).toBe(p.values[2]);
      expect(total(d.reasons)).toBe(p.values[2]);
      expect(total(d.disability)).toBe(p.values[5]);
      expect(sum(d.ages.flat())).toBe(p.values[5]);
      expect(total(d.education)).toBe(p.education);
      expect((100 * d.water[0]) / sum(d.water)).toBeCloseTo(p.values[8], 5);
      expect(100 - (100 * d.toilet[4]) / sum(d.toilet)).toBeCloseTo(p.values[11], 5);
      const none = total(d.disability.slice(12, 13)) + d.disability[13][0];
      expect(100 - (100 * none) / p.values[5]).toBeCloseTo(p.values[13], 1);
      const grants = p.finance.filter(
        (f) => f.id === "federal_transfers_to_local_governments",
      );
      expect(d.grants.map((g) => g.year)).toEqual(grants.map((g) => g.year));
      d.grants.forEach((g, i) => expect(sum(g.types)).toBeCloseTo(grants[i].value, 0));
    }
  });

  it("carries 165 seats at each level that has them, and no names", () => {
    for (const level of [0, 1, 2])
      expect(
        sum(all.filter((p) => p.level === level).map((p) => parts[p.id].seats!.length)),
      ).toBe(165);
    expect(all.filter((p) => p.level === 3 && parts[p.id].seats)).toEqual([]);
    // Elected members' names are published in Devanagari. None belongs here.
    expect(JSON.stringify(parts)).not.toMatch(/[\u0900-\u097f]/);
  });

  it("keeps the projection apart from the census", () => {
    expect(sum(parts[nepal.id].ages.flat())).toBe(29164578);
    expect(sum(parts[nepal.id].projection!.flat())).not.toBe(29164578);
    expect(all.filter((p) => p.level === 3 && parts[p.id].projection)).toEqual([]);
  });
});

describe("chart views", () => {
  const siblings = new Map<string | null, Place[]>();
  for (const p of all) siblings.set(p.parent, [...(siblings.get(p.parent) ?? []), p]);
  function context(place: Place, story = censusStory(place, 0), index = 0): Context {
    return {
      story,
      place,
      index,
      nepal,
      parent: places.find((p) => p.id === place.parent),
      provinces: places.filter((p) => p.level === 1),
      districts: places.filter((p) => p.level === 2),
      siblings: siblings.get(place.parent)!,
      pick: () => {},
      colors: {},
      table: false,
    };
  }

  it("gives each chart in every place a complete table", () => {
    const bad: string[] = [];
    for (const place of all) {
      const stories = [
        ...census.map((_, i) => context(place, censusStory(place, i), i)),
        ...fiscalStories(place).map((s) => context(place, s, -1)),
      ];
      for (const c of stories) {
        const options = optionsFor(c);
        if (
          !options.length ||
          new Set(options.map((o) => o.id)).size !== options.length
        )
          bad.push(place.path + " options " + c.story.title);
        for (const o of options) {
          const view = o.view?.() ?? o.parts!(parts[place.id]);
          if (o.id === "age" || o.id === "wards") continue;
          const { head, rows } = view;
          if (
            !rows?.length ||
            rows.some(
              (row) =>
                row.length !== head!.length ||
                /NaN|undefined|Infinity/.test(row.join()),
            )
          )
            bad.push([place.path, c.story.title, o.name].join(" / "));
        }
      }
    }
    expect(bad).toEqual([]);
  }, 60_000);

  it("never states a poverty rate without its likely range", () => {
    for (const p of all) {
      const [rate, low, high] = p.poverty;
      expect(low).toBeLessThan(rate);
      expect(high).toBeGreaterThan(rate);
      expect(povertyStory(p).period).toMatch(/likely range \d+% to \d+%$/);
      // One drawing serves every view, and it has no way to leave the range out.
      const views = optionsFor(context(p, povertyStory(p), -1));
      expect(views).toHaveLength(p.level === 1 ? 3 : p.level ? 2 : 1);
    }
    expect(nepal.poverty[0]).toBe(20.27);
  });

  it("offers wards on local governments only, and they match the headline", () => {
    const dir = path.join(process.cwd(), "generated", "wards");
    const wards: Record<string, WardRow[]> = Object.assign(
      {},
      ...fs
        .readdirSync(dir)
        .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))),
    );
    expect(Object.keys(wards)).toHaveLength(753);
    expect(sum(Object.values(wards).map((w) => w.length))).toBe(6743);
    for (const p of all)
      for (const i of census.keys()) {
        const offered = optionsFor(context(p, censusStory(p, i), i)).some(
          (o) => o.id === "wards",
        );
        expect(offered).toBe(p.level === 3 && Boolean(wardMeasures[i]));
        if (!offered) continue;
        const rows = wardFigures(wards[p.id], i);
        const whole = wardMeasures[i]!.of
          ? sum(rows.map((w) => w.value * w.base)) / sum(rows.map((w) => w.base))
          : sum(rows.map((w) => w.value));
        expect(whole).toBeCloseTo(p.values[i], 5);
      }
  });

  it("derives men from everyone less women", () => {
    const cells = groups.reasons.members.map(() => [10, 4]);
    expect(partsOf("reasons", cells, "Men")[0].value).toBe(6);
  });

  it("pools small groups without losing anyone", () => {
    const rows = Array.from({ length: 13 }, (_, i) => ({ name: "g" + i, value: i }));
    const out = pooled(rows);
    expect(out).toHaveLength(7);
    expect(sum(out.map((r) => r.value))).toBe(78);
    expect(pooled(rows.slice(0, 7))).toHaveLength(7);
  });

  it("never shows a nonzero share as zero", () => {
    expect(share(3, 100000)).toBe("<0.1%");
    expect(share(0, 100)).toBe("0.0%");
    expect(share(1, 0)).toBe("—");
  });

  it("sets each pyramid against Nepal on the place's own basis", () => {
    for (const p of all) {
      const bands = parts[p.id].nepal;
      if (!p.level) expect(bands).toBeUndefined();
      else expect(sum(bands!.flat())).toBe(p.level === 3 ? 28925480 : 29164578);
    }
  });

  it("states change in the unit of the series", () => {
    const at = (value: number, text: string, i: number) => ({
      year: 2000 + i,
      value,
      text,
    });
    const rate = [at(10, "10%", 0), at(12.5, "12.5%", 1)];
    expect(change(rate, 0, 1)).toBe("+2.5 pp");
    expect(change([at(10, "10", 0), at(5, "5", 1)], 0, 1)).toBe("−50.0%");
    expect(change([at(10, "10", 0), at(300, "300", 1)], 0, 1)).toBe("30 times as much");
    expect(change([at(0, "0", 0), at(5, "5", 1)], 0, 1)).toBe("");
    expect(timeRows(rate, "estimate")[0]).toEqual(["2000", "10%", "Estimate", "—"]);
  });
});
