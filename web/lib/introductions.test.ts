import { expect, it } from "vitest";
import { breakdowns } from "./breakdowns";
import { indicators } from "./data";
import { introductionOf, LONGEST_INTRODUCTION } from "./introductions";

it("keeps the line under every indicator's title short", async () => {
  const long = (await indicators())
    .map((i) => breakdowns[i.indicator_id]?.intro ?? introductionOf(i) ?? "")
    .filter((text) => text.split(/\s+/).length > LONGEST_INTRODUCTION);
  expect(long).toEqual([]);
});
