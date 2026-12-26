import { describe, expect, it } from "vitest";
import type { MetricMapFeature } from "../components/MetricMap";
import { visibleLabels } from "./visible-labels";

function district(name: string, x: number): MetricMapFeature {
  return {
    placeId: name,
    name,
    href: null,
    path: "",
    dot: null,
    label: { lines: [name], x, y: 100, fontSize: 10 },
  };
}

const districts = [
  district("Kaski", 240),
  district("Tanahu", 300),
  district("Ilam", 710),
];

describe("district map labels", () => {
  it("preserves the cartographic layout at full size", () => {
    const labels = visibleLabels(districts, 840, 460, 840);
    expect(labels).toHaveLength(3);
    expect(labels[1]).toMatchObject(districts[1].label!);
  });

  it("keeps readable, separated names on a phone", () => {
    const labels = visibleLabels(districts, 840, 460, 350);
    expect(labels.map((l) => l.placeId)).toEqual(["Kaski", "Ilam"]);
    expect((labels[0].fontSize * 350) / 840).toBeCloseTo(11);
  });

  it("prioritises a selected district when its label would collide", () => {
    const labels = visibleLabels(districts, 840, 460, 350, "Tanahu");
    expect(labels.map((l) => l.placeId)).toEqual(["Tanahu", "Ilam"]);
  });

  it("shows the full selected name on a compact map", () => {
    const city = { ...district("KTM", 460), name: "Kathmandu" };
    const labels = visibleLabels([city], 840, 460, 350, "KTM");
    expect(labels[0].lines).toEqual(["Kathmandu"]);
  });

  it("keeps names near the edge inside the view box and skips dots", () => {
    const edge = district("Taplejung", 838);
    const dot = { ...district("Small", 40), label: null, dot: { x: 40, y: 100 } };
    const labels = visibleLabels([edge, dot], 840, 460, 320);
    expect(labels).toHaveLength(1);
    expect(labels[0].x).toBeLessThan(800);
  });
});

it("creates more space for the selected label on a crowded phone map", () => {
  const close = [district("A", 180), district("B", 220)];
  expect(visibleLabels(close, 840, 460, 350)).toHaveLength(2);
  expect(visibleLabels(close, 840, 460, 350, "B", true).map((l) => l.placeId)).toEqual([
    "B",
  ]);
  expect(visibleLabels(close, 840, 460, 840, "B", true)).toHaveLength(2);
});
