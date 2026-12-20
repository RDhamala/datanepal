"use client";

import { useEffect, useState } from "react";

/**
 * The fallback for a "Get data" link that no longer resolves.
 *
 * Export ids are `<indicator>--<level>`, derived from published data. A
 * refresh that drops or renames an indicator leaves old links pointing at an
 * anchor that is not on the page, and a browser shows nothing: the reader is
 * dropped at the top of a long catalogue with no idea why. This says so, and
 * points at the list and the whole tables instead.
 *
 * It also opens a source's details when the hash names one, so a link to
 * `/datasets/#<dataset_id>` lands on the caveats rather than a closed row.
 */
export function ExportHashNotice() {
  const [missing, setMissing] = useState<string | null>(null);

  useEffect(() => {
    const check = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id) return setMissing(null);
      const el = document.getElementById(id);
      if (el) {
        const details = el.querySelector(":scope > details");
        if (details instanceof HTMLDetailsElement) details.open = true;
        setMissing(null);
        return;
      }
      setMissing(id.startsWith("export-") ? id.slice("export-".length) : null);
    };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, []);

  if (!missing) return null;
  return (
    <p
      role="status"
      className="border-line-strong bg-surface-sunken text-ink mb-6 border-l-2 px-4 py-3 text-[14px]"
    >
      {`There is no export called “${missing}”. It may have been renamed or withdrawn when the data was refreshed. Choose a measure below, or download the `}
      <a href="#tables">{"whole published tables"}</a>
      {"."}
    </p>
  );
}
