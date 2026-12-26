import { answers } from "../../lib/pilot";
import { directory } from "../../lib/profile-directory";

const pages = new Set([
  "home",
  "country",
  "province",
  "district",
  "local",
  "index",
  "indicator",
  "datasets",
  "compare",
  "other",
]);

const events = new Set([
  ...Object.keys(answers).map((key) => "feedback." + key),
  ...directory.map((item) => "indicator." + item.id),
  "search.place",
  "search.indicator",
  "search.topic",
  "search.dataset",
  "search.section",
  "search.compare",
  "search.elsewhere",
  "search.unavailable",
  "search.empty",
  "view.Map",
  "view.Indicators",
  "view.Overview",
  "view.Compare",
]);

type Context = {
  request: Request;
  env: {
    PILOT_DB?: {
      prepare(sql: string): {
        bind(...values: string[]): { run(): Promise<{ success: boolean }> };
        first(): Promise<unknown>;
      };
    };
  };
};

function reply(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

// A read-only probe for the watchdog (scripts/watchdog.py). A missing
// binding or table used to show up only as a 503 on a reader's POST, which
// nobody sees; reading the table answers the same question without adding a
// count. Nothing is written and nothing about the request is kept.
async function health(env: Context["env"]) {
  if (!env.PILOT_DB) return reply(503);
  try {
    await env.PILOT_DB.prepare("SELECT 1 FROM pilot_counts LIMIT 1").first();
    return reply(204);
  } catch {
    return reply(503);
  }
}

export async function onRequest({ request, env }: Context) {
  if (request.method === "GET") return health(env);
  if (request.method !== "POST") return reply(405);
  const url = new URL(request.url);
  if (url.search || request.headers.get("Origin") !== url.origin) return reply(403);
  if (request.headers.get("Content-Type") !== "text/plain") return reply(415);
  const length = Number(request.headers.get("Content-Length"));
  if (!length || length > 96) return reply(413);
  const body = await request.text();
  const [page, event] = body.split(":");
  if (!pages.has(page) || !events.has(event) || body !== page + ":" + event) {
    return reply(400);
  }
  if (!env.PILOT_DB) return reply(503);
  try {
    const result = await env.PILOT_DB.prepare(
      "INSERT INTO pilot_counts (page, event, total) VALUES (?, ?, 1) " +
        "ON CONFLICT(page, event) DO UPDATE SET total = total + 1",
    )
      .bind(page, event)
      .run();
    return reply(result.success ? 204 : 503);
  } catch {
    return reply(503);
  }
}
