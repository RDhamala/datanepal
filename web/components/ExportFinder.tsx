"use client";

import { useEffect, useState } from "react";

type Group = {
  id: string;
  name: string;
  content: React.ReactNode;
};

export function ExportFinder({ groups }: { groups: Group[] }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const matches = groups.filter((g) => g.name.toLowerCase().includes(term));

  // A chart can link straight to an export. Keep the target visible even if
  // the reader has narrowed the catalogue since opening the page.
  useEffect(() => {
    const reveal = () => {
      const id = window.location.hash.slice(1);
      if (!id.startsWith("export-")) return;
      setQuery("");
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    };
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);

  return (
    <>
      <div className="export-filter">
        <label>
          Find a download
          <input
            type="search"
            placeholder="Search by measure"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <span role="status">
          {matches.length} of {groups.length} measures
        </span>
        {query && (
          <button type="button" onClick={() => setQuery("")}>
            Clear search
          </button>
        )}
      </div>
      {matches.length === 0 && <p>No matching measures. Try another name.</p>}
      <ul className="export-groups">
        {matches.map((group) => (
          <li key={group.id}>{group.content}</li>
        ))}
      </ul>
    </>
  );
}
