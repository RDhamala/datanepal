"use client";

import { OutLink } from "@/components/kit/OutLink";
import { useEffect, useState } from "react";
import Link from "@/components/kit/Link";
import { CopyLink } from "@/components/kit/CopyLink";

export type Dataset = {
  id: string;
  name: string;
  title: string;
  publisher: string;
  homepage: string | null;
  provider: string | null;
  url: string;
  vintage: string;
  coverage: string | null;
  geography: string | null;
  frequency: string | null;
  retrieved: string | null;
  licence: string;
  terms: string;
  credit: string | null;
  method: string | null;
  notes: string[];
  indicators: { id: string; name: string }[];
};

function Citation({ source: s }: { source: Dataset }) {
  const [message, setMessage] = useState("");
  async function copy() {
    const citation = [s.publisher, s.title, s.vintage, s.credit, s.url, "via DataNepal"]
      .filter(Boolean)
      .join(" · ");
    try {
      await navigator.clipboard.writeText(citation);
      setMessage("Citation copied");
    } catch {
      setMessage(citation);
    }
  }
  return (
    <>
      <button onClick={copy}>Copy citation</button>
      <span role="status">{message}</span>
    </>
  );
}

export function SourceDirectory({ sources }: { sources: Dataset[] }) {
  const [term, setTerm] = useState("");
  const [publisher, setPublisher] = useState("");
  const publishers = Array.from(new Set(sources.map((s) => s.publisher))).sort();
  function clear() {
    setTerm("");
    setPublisher("");
  }
  useEffect(() => {
    function reveal() {
      const id = window.location.hash.slice(1);
      if (!sources.some((s) => s.id === id)) return;
      clear();
      requestAnimationFrame(() => {
        const item = document.getElementById(id);
        const detail = item?.querySelector("details");
        if (detail) detail.open = true;
        item?.scrollIntoView();
      });
    }
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, [sources]);
  const needle = term.trim().toLowerCase();
  const shown = sources.filter((s) => {
    if (publisher && s.publisher !== publisher) return false;
    return [
      s.name,
      s.title,
      s.publisher,
      s.provider,
      s.vintage,
      ...s.indicators.map((i) => i.name),
    ].some((field) => field?.toLowerCase().includes(needle));
  });
  return (
    <>
      <details className="dn-source-filter">
        <summary>Filter sources</summary>
        <div className="source-tools">
          <label>
            Find a source
            <input
              type="search"
              placeholder="Dataset, publisher or indicator"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </label>
          <label>
            Publisher
            <select value={publisher} onChange={(e) => setPublisher(e.target.value)}>
              <option value="">All publishers</option>
              {publishers.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="source-count">
          <span role="status">
            {shown.length} of {sources.length} datasets
          </span>
          {(publisher || term) && <button onClick={clear}>Clear filters</button>}
        </div>
      </details>
      {!shown.length && <p>No matching sources. Try another indicator or publisher.</p>}
      <ul id="sources" aria-label="Data sources">
        {shown.map((s) => (
          <li key={s.id} id={s.id}>
            <details>
              <summary>
                <span>
                  <strong>{s.name}</strong>
                  <small>
                    {s.publisher} · {s.vintage}
                  </small>
                </span>
              </summary>
              <div className="source-details">
                <dl>
                  <dt>Publisher</dt>
                  <dd>
                    {s.homepage ? (
                      <OutLink href={s.homepage}>{s.publisher} ↗</OutLink>
                    ) : (
                      s.publisher
                    )}
                  </dd>
                  {s.provider && (
                    <>
                      <dt>Accessed through</dt>
                      <dd>{s.provider}</dd>
                    </>
                  )}
                  <dt>Vintage</dt>
                  <dd>{s.vintage}</dd>
                  {s.coverage && (
                    <>
                      <dt>Coverage</dt>
                      <dd>{s.coverage}</dd>
                    </>
                  )}
                  {s.geography && (
                    <>
                      <dt>Geography</dt>
                      <dd>{s.geography.replaceAll("_", " ")}</dd>
                    </>
                  )}
                  <dt>Updates</dt>
                  <dd>{s.frequency ?? "Not specified"}</dd>
                  {s.retrieved && (
                    <>
                      <dt>Retrieved</dt>
                      <dd>{s.retrieved}</dd>
                    </>
                  )}
                  <dt>Licence</dt>
                  <dd>
                    <OutLink href={s.terms}>{s.licence} ↗</OutLink>
                  </dd>
                </dl>
                <div>
                  <h2>{s.title}</h2>
                  <OutLink href={s.url}>Visit original source ↗</OutLink>
                  {s.method && <OutLink href={s.method}>Methodology ↗</OutLink>}
                  {s.credit && <p>{s.credit}</p>}
                  {s.notes.length > 0 && <h3>What to know</h3>}
                  {s.notes.map((note, i) => (
                    <p key={i}>{note}</p>
                  ))}
                  {s.indicators.length > 0 && (
                    <>
                      <h3>Related indicators</h3>
                      {s.indicators.map((i) => (
                        <Link
                          key={i.id}
                          href={"/indicators/" + i.id.replaceAll("_", "-") + "/"}
                        >
                          {i.name} →
                        </Link>
                      ))}
                    </>
                  )}
                  <footer>
                    <CopyLink href={"#" + s.id} />
                    <Citation source={s} />
                  </footer>
                </div>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
