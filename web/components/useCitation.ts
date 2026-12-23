import { useState } from "react";

/** Copy a source line ending in the address that reopens this comparison. */
export function useCitation() {
  const [notice, setNotice] = useState("");
  async function cite(
    parts: string[],
    measure: string,
    view: string,
    year?: string,
  ): Promise<void> {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("m", measure);
      url.searchParams.set("view", view);
      url.searchParams.delete("year");
      if (year) url.searchParams.set("year", year);
      await navigator.clipboard.writeText([...parts, url.href].join(" · "));
      setNotice("Citation copied");
    } catch {
      setNotice(parts.join(" · "));
    }
  }
  return { notice, cite };
}
