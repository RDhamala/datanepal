"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/kit/Link";
import { usePathname } from "next/navigation";
import { Pilot } from "@/components/Pilot";
import { Search } from "@/components/Search";
import { ROLE } from "@/components/editorial/system";

const NAV = [
  { href: "/indicators/", label: "Indicators" },
  { href: "/compare/", label: "Compare" },
  { href: "/datasets/", label: "Sources" },
];

function Wordmark({ onClick }: { onClick?: () => void }) {
  return (
    <Link href="/" className="wordmark" onClick={onClick}>
      <svg width="33" height="38" viewBox="0 0 38 38" aria-hidden="true">
        <g transform="translate(2 1) scale(1.12)">
          <path fill="#bb2440" d="M2 1v29h26L11 16h13Z" />
          <circle fill="#fff" cx="8" cy="11" r="2" />
          <path fill="#fff" d="m9 19 1 2 2 1-2 1-1 2-1-2-2-1 2-1z" />
        </g>
      </svg>
      <span style={ROLE.masthead}>DataNepal</span>
      <span lang="ne" className="ne">
        तथ्याङ्क नेपाल
      </span>
    </Link>
  );
}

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
      className="masthead"
      ref={header}
      data-panel={panel}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !panel || event.defaultPrevented) return;
        header.current?.querySelector<HTMLButtonElement>(`#open-${panel}`)?.focus();
        setPanel(null);
      }}
    >
      <div className="masthead-inner">
        <Wordmark onClick={() => setPanel(null)} />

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
            <span>Search</span>
          </button>
        )}
        <button
          id="open-menu"
          type="button"
          aria-controls="main-nav"
          aria-expanded={panel === "menu"}
          onClick={() => setPanel(panel === "menu" ? null : "menu")}
        >
          {panel === "menu" ? "Close" : "Menu"}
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
            <Search placeholder="Places or topics" />
          </div>
        )}
      </div>
    </header>
  );
}

export function SiteFooter() {
  const path = usePathname();

  useEffect(() => {
    function reveal() {
      const target = document.getElementById(location.hash.slice(1));
      if (target instanceof HTMLDetailsElement && target.closest(".about-page")) {
        target.open = true;
      }
    }
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, [path]);

  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <Wordmark />
        <Pilot key={path} />
        <nav aria-label="Explore">
          <Link href="/places/">Places</Link>
          <Link href="/indicators/">Indicators</Link>
          <Link href="/compare/">Compare</Link>
          <Link href="/datasets/">Sources</Link>
        </nav>
        <nav aria-label="About DataNepal">
          <Link href="/about/">About</Link>
          <Link href="/about/#corrections">Corrections</Link>
          <Link href="/about/#maps">Map credits</Link>
          <Link href="/about/#privacy">Privacy</Link>
        </nav>
      </div>
    </footer>
  );
}
