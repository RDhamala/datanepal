"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search } from "@/components/Search";
import { ROLE } from "@/components/editorial/system";

const NAV = [
  { href: "/places/", label: "Places" },
  { href: "/indicators/", label: "Topics" },
  { href: "/compare/", label: "Compare" },
  { href: "/datasets/", label: "Data" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  const header = useRef<HTMLElement>(null);
  const [panel, setPanel] = useState<"menu" | "search" | null>(null);
  const hasSearch = !["/", "/places/", "/not-found-render/"].includes(path);

  useEffect(() => setPanel(null), [path]);
  useEffect(() => {
    if (!panel) return;
    if (panel === "search") header.current?.querySelector("input")?.focus();
    const close = (event: Event) => {
      if (!header.current?.contains(event.target as Node)) setPanel(null);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
    };
  }, [panel]);

  return (
    <header
      className="masthead sticky"
      ref={header}
      data-panel={panel}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !panel || event.defaultPrevented) return;
        header.current?.querySelector<HTMLButtonElement>(`#open-${panel}`)?.focus();
        setPanel(null);
      }}
    >
      <div className="masthead-inner">
        <Link href="/" className="wordmark" onClick={() => setPanel(null)}>
          <span style={ROLE.masthead}>DataNepal</span>
          <span lang="ne" className="ne">
            तथ्याङ्क नेपाल
          </span>
        </Link>

        {hasSearch && (
          <button
            id="open-search"
            type="button"
            aria-label="Search DataNepal"
            aria-controls="global-search"
            aria-expanded={panel === "search"}
            onClick={() => setPanel(panel === "search" ? null : "search")}
          >
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="8" cy="8" r="6" />
              <path d="M13 13l5 5" />
            </svg>
          </button>
        )}
        <button
          id="open-menu"
          type="button"
          aria-controls="main-nav"
          aria-expanded={panel === "menu"}
          onClick={() => setPanel(panel === "menu" ? null : "menu")}
        >
          Menu <span aria-hidden="true">{panel === "menu" ? "×" : "☰"}</span>
        </button>

        <nav id="main-nav" aria-label="Main">
          {NAV.map((item) => {
            const current =
              path.startsWith(item.href) ||
              (item.href === "/places/" && path.startsWith("/np/")) ||
              (item.href === "/indicators/" && path.startsWith("/topics/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current ? "page" : undefined}
                onClick={() => setPanel(null)}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {hasSearch && (
          <div id="global-search">
            <Search placeholder="Search places or topics" />
          </div>
        )}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="max-w-page mx-auto px-5 py-10 sm:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-baseline gap-2">
              <span
                className="text-ink text-[16px] font-semibold"
                style={ROLE.masthead}
              >
                DataNepal
              </span>
              <span lang="ne" className="text-ink-soft ne text-[15px]">
                तथ्याङ्क नेपाल
              </span>
            </div>
            <p className="text-ink-faint mt-2 max-w-xs text-[13px]">
              Open public data for Nepal. We publish aggregate statistics and protect
              personal privacy.
            </p>
          </div>

          <div>
            <h2 className="text-label text-ink-faint mb-2 uppercase">Explore</h2>
            <ul className="space-y-1 text-[13px]">
              <li>
                <Link href="/places/">Places</Link>
              </li>
              <li>
                <Link href="/compare/">Compare places</Link>
              </li>
              <li>
                <Link href="/indicators/">Topics and indicators</Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-label text-ink-faint mb-2 uppercase">Data</h2>
            <ul className="space-y-1 text-[13px]">
              <li>
                <Link href="/datasets/">Data catalogue</Link>
              </li>
              <li>
                <Link href="/datasets/#exports">Download CSVs</Link>
              </li>
              <li>
                <Link href="/datasets/#sources">Source datasets</Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-label text-ink-faint mb-2 uppercase">About</h2>
            <ul className="space-y-1 text-[13px]">
              <li>
                <Link href="/about/">About DataNepal</Link>
              </li>
              <li>
                <Link href="/about/#maps">Map boundaries and credits</Link>
              </li>
              <li>
                <Link href="/about/#corrections">Report a wrong figure</Link>
              </li>
              <li>
                <a
                  href="https://github.com/RDhamala/datanepal"
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  Source code
                </a>
              </li>
            </ul>
          </div>
        </div>

        <p className="border-line text-ink-faint mt-8 border-t pt-6 text-[12px]">
          Code is MIT-licensed. Each dataset carries its own licence and attribution,
          listed on every page that uses it and in the dataset catalogue.
        </p>
      </div>
    </footer>
  );
}
