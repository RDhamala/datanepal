import { describe, expect, it } from "vitest";
import { districtsOf, indicators, liveTopics, localUnitsOf, provinces } from "./data";
import { nepalTitle, placeMetadata, topicDescription } from "./seo";

describe("what a search result says", () => {
  it("names Nepal once in every indicator and topic title", async () => {
    const names = [...(await indicators()), ...(await liveTopics())].map(
      (x) => x.name_en,
    );
    expect(names.length).toBeGreaterThan(100);
    for (const name of names)
      expect(nepalTitle(name).match(/\bNepal\b/g)).toHaveLength(1);
  });

  it("gives all 837 places below Nepal a title of their own and a whole description", async () => {
    const titles = new Set<unknown>();
    let count = 0;
    const check = async (...args: Parameters<typeof placeMetadata>) => {
      const { title, description } = await placeMetadata(...args);
      titles.add(title);
      count++;
      expect(description, String(title)).toMatch(
        /: population [\d,]+, literacy \d+\.\d% \(2021 census\)\.$/,
      );
      expect(description!.length, description!).toBeLessThanOrEqual(160);
    };
    for (const prov of await provinces()) {
      await check(prov, [], "/np/x/");
      for (const dist of await districtsOf(prov.place_id)) {
        await check(dist, [prov], "/np/x/y/");
        for (const local of await localUnitsOf(dist.place_id))
          await check(local, [dist, prov], "/np/x/y/z/");
      }
    }
    expect(count).toBe(7 + 77 + 753);
    expect(titles.size).toBe(count);
  });

  it("describes each topic in a line a search result shows whole", async () => {
    for (const topic of await liveTopics()) {
      const text = topicDescription(topic);
      expect(text, topic.topic_id).toContain("Nepal");
      expect(text.length, topic.topic_id).toBeLessThanOrEqual(160);
    }
  });
});
