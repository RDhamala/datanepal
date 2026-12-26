import { expect, it } from "vitest";
import home from "../generated/home.json";
import { breakdowns } from "./breakdowns";
import { indicators } from "./data";
import { groupTopics } from "./group-topics";
import { introductionOf, LONGEST_INTRODUCTION } from "./introductions";
import { census, censusStory, fiscalStories, povertyStory } from "./place-stories";

const long = (lines: string[]) => lines.filter((t) => t.length > LONGEST_INTRODUCTION);

it("keeps the line under every indicator's title to one line", async () => {
  const lines = (await indicators()).map(
    (i) => breakdowns[i.indicator_id]?.intro ?? introductionOf(i) ?? "",
  );
  expect(long(lines)).toEqual([]);
});

it("keeps the line under every figure beside the map to one line", () => {
  const nepal = home.find((p) => p.level === 0)!;
  const stories = [
    ...census.map((_, i) => censusStory(nepal, i)),
    ...fiscalStories(nepal),
    povertyStory(nepal),
  ];
  expect(long([...stories, ...groupTopics].map((s) => s.note))).toEqual([]);
});
