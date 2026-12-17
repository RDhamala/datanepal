/**
 * Put the site's own 404 page where Cloudflare Pages looks for it.
 *
 * See app/(en)/not-found-render/page.tsx for why this exists. Runs first in
 * postbuild, so the sitemap check never sees the helper route.
 */
import { existsSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";

const out = join(process.cwd(), "out");
const dir = join(out, "not-found-render");
const page = join(dir, "index.html");

if (!existsSync(page)) {
  console.error("place-404: out/not-found-render/index.html is missing");
  process.exit(1);
}
// Served for every missing URL, so it must not claim one as canonical.
if (/rel="canonical"/.test(readFileSync(page, "utf8"))) {
  console.error("place-404: the 404 page carries a canonical tag");
  process.exit(1);
}
renameSync(page, join(out, "404.html"));
rmSync(dir, { recursive: true, force: true });
rmSync(join(out, "not-found-render.txt"), { force: true });
console.log("place-404 ok — the site's own 404 is out/404.html");
