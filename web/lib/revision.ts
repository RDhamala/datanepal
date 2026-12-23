import fs from "node:fs";
import path from "node:path";

/**
 * The main commit this site was built from.
 *
 * On the `live` branch the commit Cloudflare builds is a generated one that
 * main never holds, so scripts/publish_live.sh records the real one in a
 * file. Anywhere else there is no file and the build's own commit is it.
 */
export function siteRevision(): string | undefined {
  const recorded = path.join(process.cwd(), "source-revision.txt");
  if (fs.existsSync(recorded)) return fs.readFileSync(recorded, "utf8").trim();
  return process.env.CF_PAGES_COMMIT_SHA ?? process.env.GITHUB_SHA;
}
