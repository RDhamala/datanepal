import { describe, expect, it } from "vitest";
import { country, places } from "./data";
import { farmsFor } from "./farms";
import { LOCAL_TYPES } from "./place";

/*
  The agriculture census against what NSO's reports print, not against what
  loaded: a partial load would otherwise pass every internal check.
*/
describe("farms — NSO agriculture census 2021/22", () => {
  it("gives Nepal the national report's table 1", async () => {
    const np = (await farmsFor((await country())!.place_id))!;
    expect(np.label).toBe("2022");
    expect(np.holdings).toBe(4_130_789);
    expect(np.parcels).toBe(11_583_950);
    expect(np.land.value).toBeCloseTo(2_218_409.9, 1);
    expect(np.wet! + np.dry!).toBeCloseTo(np.land.value, 0);
    expect(np.ranged).toBe(false);
  });

  it("gives every local government its land with NSO's range around it", async () => {
    const locals = (await places()).filter((p) => LOCAL_TYPES.includes(p.place_type));
    expect(locals).toHaveLength(753);
    const farms = await Promise.all(locals.map((p) => farmsFor(p.place_id)));
    for (const f of farms) {
      expect(f?.ranged).toBe(true);
      expect(f!.land.low).toBeLessThanOrEqual(f!.land.value);
      expect(f!.land.high).toBeGreaterThanOrEqual(f!.land.value);
      expect(f!.holdings).toBeNull();
    }
    const sum = farms.reduce((n, f) => n + f!.land.value, 0);
    expect(sum).toBe(2_218_416);
  });

  it("carries NSO's printed relative standard errors, not ones derived here", async () => {
    // Derived from the rounded limits, two places at 10.0% fall below 10% and
    // the bands read 549/195/9 instead of NSO's 547/197/9.
    const locals = (await places()).filter((p) => LOCAL_TYPES.includes(p.place_type));
    const rse = (await Promise.all(locals.map((p) => farmsFor(p.place_id)))).map(
      (f) => f!.rse!,
    );
    expect(rse.filter((r) => r < 0.1)).toHaveLength(547);
    expect(rse.filter((r) => r >= 0.1 && r <= 0.25)).toHaveLength(197);
    expect(rse.filter((r) => r > 0.25)).toHaveLength(9);
  });
});
