// Earlier builds copied the full warehouse export here. Clear stale copies
// on developer machines and cached runners before Next serves public/.
import { rmSync } from "node:fs";

rmSync(new URL("../public/data/", import.meta.url), { recursive: true, force: true });
rmSync(new URL("../public/compare-index.json", import.meta.url), { force: true });
