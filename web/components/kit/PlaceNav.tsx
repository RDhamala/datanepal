"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { langOf } from "@/lib/lang";
import { ScrollHint } from "@/components/kit/ScrollHint";

export type SwitchLevel = {
  label: string;
  /** The current selection's href, or "" when nothing at this level is chosen. */
  current: string;
  options: { name: string; href: string }[];
};

/**
 * Province › District › Local government, as three selects that navigate.
 *
 * Each option is a real page URL, so the selects are a shortcut over links
 * that already exist, not a replacement for them. Choosing a province goes to
 * that province's page, where the next select fills with its districts.
 */
export function PlaceSwitcher({ levels }: { levels: SwitchLevel[] }) {
  const router = useRouter();
  return (
    <div
      className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:flex md:flex-wrap"
      role="group"
      aria-label={"Switch place"}
    >
      {levels.map((lv) => (
        <label key={lv.label} className="flex min-w-0 flex-col gap-1">
          <span className="text-ink-faint text-[11px]">{lv.label}</span>
          <select
            value={lv.current}
            onChange={(e) => e.target.value && router.push(e.target.value)}
            className="border-line-strong bg-surface text-ink focus-visible:outline-ink min-h-11 w-full rounded-[2px] border px-2 py-1.5 text-[16px] focus-visible:outline-2 focus-visible:outline-offset-2 md:min-h-0 md:w-auto md:min-w-[10rem] md:text-[13px]"
          >
            {!lv.current && <option value="">{"Choose…"}</option>}
            {lv.options.map((o) => (
              <option key={o.href} value={o.href} lang={langOf(o.name)}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}

// Sources is the only topic without a lead chart. Its hash points to the
// section around the disclosure, while a chart hash can point inside one.
function revealDetails(target: HTMLElement) {
  const details =
    target.closest<HTMLDetailsElement>("details.profile-more") ??
    (target.id === "sources"
      ? target.querySelector<HTMLDetailsElement>(":scope > details.profile-more")
      : null);
  if (!details || details.open) return false;
  details.open = true;
  return true;
}

export function useProfileLinks(profile: boolean) {
  // Search and shared URLs must reveal the chart as well as its topic title.
  useEffect(() => {
    if (!profile) return;
    // A topic's first chart is always shown; a target in the rest opens it.
    const reveal = (hash: string) => {
      const target = hash.length > 1 ? document.getElementById(hash.slice(1)) : null;
      if (target && revealDetails(target)) target.scrollIntoView();
    };
    let origin: HTMLAnchorElement | null = null;
    let returning = false;
    const onHash = () => {
      reveal(location.hash);
      if (returning && origin?.isConnected && location.hash === "#profile-metrics") {
        origin.focus({ preventScroll: true });
        origin.scrollIntoView({ block: "center" });
      }
      returning = false;
    };
    const onLink = (event: MouseEvent) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      )
        return;
      const link = event.target instanceof Element && event.target.closest("a");
      if (!link || link.pathname !== location.pathname || !link.hash) return;
      returning = link.classList.contains("lp-return");
      if (
        link.closest(".lp") &&
        document.getElementById(link.hash.slice(1))?.closest(".lp-panels")
      ) {
        origin = link;
      }
      reveal(link.hash);
    };
    let closed: HTMLDetailsElement[] = [];
    const beforePrint = () => {
      closed = Array.from(
        document.querySelectorAll<HTMLDetailsElement>(".profile-more:not([open])"),
      );
      closed.forEach((el) => {
        el.open = true;
      });
    };
    const afterPrint = () =>
      closed.forEach((el) => {
        el.open = false;
      });
    onHash();
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onLink);
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("click", onLink);
      window.removeEventListener("beforeprint", beforePrint);
      window.removeEventListener("afterprint", afterPrint);
    };
  }, [profile]);
}

/**
 * In-page section links that stay at the top of the window while scrolling,
 * with the section in view underlined. The site header scrolls away, so there
 * is nothing above the strip to clear.
 */
export function SectionTabs({
  sections,
  profile = false,
}: {
  profile?: boolean;
  sections: { id: string; label: string }[];
}) {
  const [current, setCurrent] = useState(sections[0]?.id);
  useProfileLinks(profile);

  useEffect(() => {
    // Re-land on the hash target once the page has finished loading. The
    // browser scrolls to it before charts mount; several of them grow when
    // their text rescales to the container (DotStrip's k factor), which
    // shifts the section down and leaves its heading under the strip.
    // Skipped if the reader has scrolled in the meantime.
    const id = window.location.hash.slice(1);
    if (!id || !sections.some((s) => s.id === id)) return;
    const startY = window.scrollY;
    let timer = 0;
    const go = () => {
      if (Math.abs(window.scrollY - startY) > 40) return;
      document.getElementById(id)?.scrollIntoView();
    };
    const arm = () => {
      timer = window.setTimeout(go, 150);
    };
    if (document.readyState === "complete") arm();
    else window.addEventListener("load", arm, { once: true });
    return () => {
      window.removeEventListener("load", arm);
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // The current section is the last one whose top has passed under the
    // strip. Scroll position rather than an IntersectionObserver,
    // which picked the previous section whenever its tail was still visible.
    let frame = 0;
    const update = () => {
      frame = 0;
      let at = sections[0]?.id;
      for (const s of sections) {
        const el = document.getElementById(s.id);
        // 96 is the strip's own height plus a heading's breathing room. It
        // must stay above the 72px scroll margin a section lands with, or
        // choosing a section marks the one before it.
        if (el && el.getBoundingClientRect().top <= 96) at = s.id;
      }
      // The last sections are too short to reach the strip. At the foot of the
      // page, mark the one the reader chose if it is still below the strip,
      // and otherwise the last.
      const page = document.documentElement;
      if (
        window.scrollY > 0 &&
        window.innerHeight + window.scrollY >= page.scrollHeight - 2
      ) {
        const chosen = document.getElementById(window.location.hash.slice(1));
        const last = sections[sections.length - 1]?.id ?? at;
        at =
          chosen &&
          sections.some((s) => s.id === chosen.id) &&
          chosen.getBoundingClientRect().top > 0
            ? chosen.id
            : last;
      }
      setCurrent(at);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("hashchange", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("hashchange", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [sections]);

  // On a phone the strip scrolls and holds about four sections. Keep the
  // current one in view, or a reader who jumps to the tenth topic sees the
  // first three still underlined-or-not and no sign of where they are.
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const link = list?.querySelector<HTMLElement>('[aria-current="location"]');
    const strip = list?.parentElement;
    if (!link || !strip || strip.scrollWidth <= strip.clientWidth) return;
    const a = link.getBoundingClientRect();
    const box = strip.getBoundingClientRect();
    if (a.left < box.left + 16 || a.right > box.right - 16)
      strip.scrollLeft += a.left - box.left - (box.width - a.width) / 2;
  }, [current]);

  return (
    <nav
      aria-label={"Sections"}
      className="border-line bg-surface/95 sticky top-0 z-30 -mx-4 mb-12 border-b backdrop-blur sm:-mx-6"
    >
      {profile && (
        <label className="profile-jump">
          Jump to
          <select
            value=""
            onChange={(e) => {
              const target = document.getElementById(e.target.value);
              if (!target) return;
              revealDetails(target);
              location.hash = target.id;
              target.scrollIntoView();
              const focus =
                target instanceof HTMLDetailsElement
                  ? target.querySelector<HTMLElement>("summary")
                  : target.querySelector<HTMLElement>("h1,h2");
              if (focus) {
                if (focus.tagName !== "SUMMARY") focus.tabIndex = -1;
                focus.focus({ preventScroll: true });
              }
            }}
          >
            <option value="" disabled>
              Choose a topic
            </option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {/* The strip scrolls on a phone, where only the first four sections
          fit; the edge fade is what says the rest exist. */}
      <ScrollHint className="px-4 sm:px-6">
        <ul ref={listRef} className="m-0 flex list-none gap-6 p-0 text-[13px]">
          {sections.map((s) => {
            const on = s.id === current;
            return (
              <li key={s.id} className="shrink-0">
                <a
                  href={`#${s.id}`}
                  aria-current={on ? "location" : undefined}
                  className={`-mb-px block border-b-2 py-3 no-underline transition-colors ${
                    on
                      ? "text-ink border-ink font-semibold"
                      : "text-ink-faint hover:text-ink border-transparent"
                  }`}
                >
                  {s.label}
                </a>
              </li>
            );
          })}
        </ul>
      </ScrollHint>
    </nav>
  );
}
