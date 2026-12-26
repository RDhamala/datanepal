import { afterEach, expect, it, vi } from "vitest";
import { onRequest } from "../functions/api/pilot";
import { countPilot, pageGroup, setSharing } from "./pilot";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("groups pages without sending places, paths or search terms", () => {
  expect(pageGroup("/np/")).toBe("country");
  expect(pageGroup("/np/bagmati/")).toBe("province");
  expect(pageGroup("/np/bagmati/dhading/")).toBe("district");
  expect(pageGroup("/np/bagmati/dhading/nilkhantha/")).toBe("local");
  expect(pageGroup("/indicators/literacy-rate/")).toBe("indicator");
});

it("counts only after opt-in and respects browser privacy signals", () => {
  const post = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  const store = new Map<string, string>();
  vi.stubGlobal("fetch", post);
  vi.stubGlobal("location", { pathname: "/np/bagmati/" });
  vi.stubGlobal("navigator", {});
  vi.stubGlobal("sessionStorage", {
    getItem: store.get.bind(store),
    setItem: store.set.bind(store),
    removeItem: store.delete.bind(store),
  });
  countPilot("search.empty");
  expect(post).not.toHaveBeenCalled();
  expect(setSharing(true)).toBe(true);
  countPilot("search.empty");
  expect(post).toHaveBeenCalledWith(
    "/api/pilot",
    expect.objectContaining({
      credentials: "omit",
      referrerPolicy: "origin",
      body: "province:search.empty",
    }),
  );
  setSharing(false);
  countPilot("search.empty");
  vi.stubGlobal("navigator", { globalPrivacyControl: true });
  expect(setSharing(true)).toBe(false);
  vi.stubGlobal("navigator", { doNotTrack: "1" });
  expect(setSharing(true)).toBe(false);
  expect(post).toHaveBeenCalledTimes(1);
});

const origin = "https://datanepal.org";
function request(body: string, from = origin) {
  return new Request(origin + "/api/pilot", {
    method: "POST",
    body,
    headers: {
      Origin: from,
      "Content-Type": "text/plain",
      "Content-Length": String(body.length),
    },
  });
}

it("limits counters and rejects a missing database", async () => {
  const bind = vi.fn(() => ({ run: async () => ({ success: true }) }));
  const env = { PILOT_DB: { prepare: () => ({ bind, first: async () => null }) } };
  const send = (body: string, from?: string) =>
    onRequest({ request: request(body, from), env }).then((r) => r.status);
  expect(await send("district:feedback.helpful")).toBe(204);
  expect(bind).toHaveBeenCalledWith("district", "feedback.helpful");
  expect(await send("home:search.empty", "https://other.example")).toBe(403);
  expect(await send("home:search.raw words")).toBe(400);
  expect(await send("local:feedback.missing:extra")).toBe(400);
  expect(await send("a".repeat(97))).toBe(413);
  expect(bind).toHaveBeenCalledTimes(1);
  const req = request("local:indicator.literacy_rate");
  expect((await onRequest({ request: req, env: {} })).status).toBe(503);
});

it("answers a read-only health probe without counting anything", async () => {
  const bind = vi.fn();
  const probe = (env: Parameters<typeof onRequest>[0]["env"]) =>
    onRequest({ request: new Request("https://datanepal.org/api/pilot"), env }).then(
      (r) => r.status,
    );
  const table = { prepare: () => ({ bind, first: async () => null }) };
  const noTable = {
    prepare: () => ({
      bind,
      first: async () => {
        throw new Error("no such table: pilot_counts");
      },
    }),
  };
  expect(await probe({ PILOT_DB: table })).toBe(204);
  expect(await probe({ PILOT_DB: noTable })).toBe(503);
  expect(await probe({})).toBe(503);
  expect(bind).not.toHaveBeenCalled();
});
