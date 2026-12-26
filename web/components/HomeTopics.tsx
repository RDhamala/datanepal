"use client";

import Link from "@/components/kit/Link";
import { useId, useState } from "react";

const icons: Record<string, string> = {
  population:
    "M2 20v-2a6 5 0 0112 0v2M8 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7M16 4a3 3 0 010 6m1 3q5 1 5 6",
  education: "M1 9l11-5 11 5-11 5zM5 11v6q7 5 14 0v-6m3-1v7",
  economy: "M3 4v16h18M6 15l5-6 4 3 6-8m-6 0h6v6",
  government: "M2 8l10-6 10 6zM5 11v6m5-6v6m4-6v6m5-6v6M2 21h20",
  health: "M12 21L3 12C-2 4 7 0 12 7c5-7 14-3 9 5zM8 12h2l1-2 2 5 1-3h2",
  elections: "M4 4h16v16H4zM8 12l3 3 6-7",
  agriculture: "M4 21h16m-8 0v-8Q3 13 3 5q9 0 9 8 0-10 10-10 0 9-10 10",
  infrastructure: "M14 2L4 14h7l-1 8 10-12h-7z",
  environment: "M12 2l-7 9h3l-5 7h18l-5-7h3zM12 18v4",
  labour: "M3 7h18v13H3zM8 7V3h8v4M3 12q9 4 18 0m-9 1v3",
};

const labels: Record<string, string> = {
  population: "Population",
  government: "Budgets",
  environment: "Environment",
  labour: "Labour & migration",
};

export function TopicList({
  topics,
}: {
  topics: { slug: string; name: string; nameNe: string | null }[];
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  return (
    <>
      <ul className="home-topics" id={id} data-expanded={expanded}>
        {topics.map(({ slug, name, nameNe }) => (
          <li key={slug}>
            <Link href={`/topics/${slug}/`}>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={icons[slug] ?? "M4 20v-6m8 6V4m8 16V9"} />
              </svg>
              <span>
                {labels[slug] ?? name}
                {nameNe && (
                  <span className="ne" lang="ne">
                    {nameNe}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {topics.length > 4 && (
        <button
          className="home-all"
          type="button"
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show fewer topics" : `Show all ${topics.length} topics`}
        </button>
      )}
    </>
  );
}
