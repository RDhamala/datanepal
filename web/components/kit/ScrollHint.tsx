"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A horizontally scrollable region that fades its clipped edge, so a reader
 * on a phone can tell more columns or sections sit off-screen. The fade is
 * an overlay, not a background, so it stays visible over cells that paint
 * their own background, and it disappears once that edge has been reached.
 *
 * The fades are decoration over content that is reachable by scrolling, so
 * they are aria-hidden and ignore the pointer.
 */
export function ScrollHint({
  outerClassName = "",
  className = "",
  label,
  children,
}: {
  /** Classes for the positioning frame, e.g. a border or max-width. */
  outerClassName?: string;
  /** Classes for the scrolling element itself, e.g. horizontal padding. */
  className?: string;
  /**
   * Names the region and makes it keyboard-focusable, so arrow keys can
   * scroll it. Needed when nothing inside takes focus (a table of plain
   * text); redundant when every row holds a link or control, since tabbing
   * to one scrolls it into view natively.
   */
  label?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      setEdges((prev) => {
        const next = { left: el.scrollLeft > 8, right: el.scrollLeft < max - 8 };
        return prev.left === next.left && prev.right === next.right ? prev : next;
      });
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    // Width changes move the edges too: the viewport rotating, or a filter
    // above the table changing how many rows (and so how wide) it renders.
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, []);

  return (
    <div className={`relative ${outerClassName}`}>
      <div
        ref={ref}
        className={`overflow-x-auto ${label ? "focus-visible:outline-ink focus-visible:outline-2 focus-visible:-outline-offset-2" : ""} ${className}`}
        {...(label ? { tabIndex: 0, role: "region", "aria-label": label } : {})}
      >
        {children}
      </div>
      {/* A surface-coloured fade alone disappears into a white page, so a
          faint ink shadow rides on the clipped edge itself; ink keeps it
          visible on the dark theme too. */}
      {edges.left && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-8"
          style={{
            backgroundImage: `radial-gradient(farthest-side at 0% 50%, color-mix(in srgb, var(--color-ink) 13%, transparent), transparent), linear-gradient(to right, var(--color-surface), transparent)`,
            backgroundSize: "10px 100%, 100% 100%",
            backgroundPosition: "left, left",
            backgroundRepeat: "no-repeat",
          }}
        />
      )}
      {edges.right && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-8"
          style={{
            backgroundImage: `radial-gradient(farthest-side at 100% 50%, color-mix(in srgb, var(--color-ink) 13%, transparent), transparent), linear-gradient(to left, var(--color-surface), transparent)`,
            backgroundSize: "10px 100%, 100% 100%",
            backgroundPosition: "right, right",
            backgroundRepeat: "no-repeat",
          }}
        />
      )}
    </div>
  );
}
