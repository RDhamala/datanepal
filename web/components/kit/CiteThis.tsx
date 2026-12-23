"use client";

import { copied, type Citation } from "@/lib/cite";
import { CopyLink } from "./CopyLink";

/** One quiet line at the end of a page, for quoting it. */
export function CiteThis({ citation }: { citation: Citation }) {
  return (
    <aside className="cite-line" aria-label="Cite this page">
      <p>
        <b>Cite this</b> {citation.text} <span>{citation.url}</span>
      </p>
      <CopyLink label="Copy citation" text={() => copied(citation, new Date())} />
    </aside>
  );
}
