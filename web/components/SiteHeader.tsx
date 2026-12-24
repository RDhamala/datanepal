"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import Link from "@/components/kit/Link";
import { usePathname } from "next/navigation";
import { Search } from "@/components/Search";
import { ROLE } from "@/components/editorial/system";

const NAV = [
  { href: "/indicators/", label: "Indicators" },
  { href: "/compare/", label: "Compare" },
  { href: "/rankings/", label: "Rankings" },
  { href: "/datasets/", label: "Sources" },
];

const ICONS: Record<string, string> = {
  Home: "M3 10l9-8 9 8v11h-6v-8H9v8H3Z",
  Indicators: "M12 2a10 10 0 1 0 .01 0M16 8l-2.7 5.3L8 16l2.7-5.3Z",
  Compare: "M3 21h18M5 17V9h5v8M14 17V3h5v14",
  Rankings: "M3 5h18M3 12h12M3 19h7",
  Sources: "M5 2h10l4 4v16H5ZM14 2v5h5M9 11h6M9 15h6",
};

/** The same five places to go, at the foot of every page on a phone. */
export function PhoneTabs() {
  const path = usePathname();
  return (
    <nav className="site-tabs" aria-label="Pages">
      {[{ href: "/", label: "Home" }, ...NAV].map(({ href, label }) => {
        const current =
          href === "/"
            ? path === "/" || path.startsWith("/np/")
            : path.startsWith(href) ||
              (href === "/indicators/" && path.startsWith("/topics/"));
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            onClick={(e) => {
              if (href !== "/" || path !== "/") return;
              e.preventDefault();
              window.dispatchEvent(new Event("dn-home"));
            }}
          >
            <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d={ICONS[label]}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              />
            </svg>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Wordmark({ onClick }: { onClick?: () => void }) {
  const path = usePathname();
  return (
    <Link
      href="/"
      className="wordmark"
      onClick={(e) => {
        onClick?.();
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        // A mouse click leaves focus here, and the next key pressed would draw
        // the keyboard outline round the name.
        if (e.detail) e.currentTarget.blur();
        // Already on the homepage, the link changes the address and nothing
        // else, so the explorer is told to start again.
        if (path === "/") {
          e.preventDefault();
          window.dispatchEvent(new Event("dn-home"));
        }
      }}
    >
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
  const hasSearch =
    !path.startsWith("/np/") && !["/", "/places/", "/not-found-render/"].includes(path);

  useEffect(() => setPanel(null), [path]);
  // Browsers bring the focus outline back on a control clicked with a mouse as
  // soon as any key is pressed, a screenshot shortcut included. Keep it for
  // people moving with the keyboard.
  useEffect(() => {
    const root = document.documentElement;
    const mark = (e: Event) => {
      if (e.type === "pointerdown") root.dataset.pointer = "";
      else if (
        ["Tab", "Enter", " "].includes((e as KeyboardEvent).key) ||
        /^Arrow/.test((e as KeyboardEvent).key)
      )
        delete root.dataset.pointer;
    };
    document.addEventListener("pointerdown", mark, true);
    document.addEventListener("keydown", mark, true);
    return () => {
      document.removeEventListener("pointerdown", mark, true);
      document.removeEventListener("keydown", mark, true);
    };
  }, []);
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

  // Already on the About page, a client-side link changes the address without a
  // hashchange, and that event is what opens the section or the form.
  function openHere(e: MouseEvent<HTMLAnchorElement>) {
    if (!/^\/about\/?$/.test(path)) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    location.hash = e.currentTarget.hash;
    window.dispatchEvent(new Event("hashchange"));
  }

  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <Wordmark />
        <nav aria-label="About DataNepal">
          <Link href="/about/">About</Link>
          <Link href="/datasets/">Sources</Link>
          <Link href="/about/#maps" onClick={openHere}>
            Map credits
          </Link>
          <Link href="/about/#pilot" onClick={openHere}>
            Feedback
          </Link>
        </nav>
        <a
          className="dn-top"
          href="#main"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo(0, 0);
            document.getElementById("main")?.focus({ preventScroll: true });
          }}
        >
          Back to top ↑
        </a>
      </div>
    </footer>
  );
}
