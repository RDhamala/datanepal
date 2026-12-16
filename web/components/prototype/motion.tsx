"use client";

import { useEffect, useRef, useState } from "react";

/*
  Motion for the homepage prototype.

  Two rules. Nothing is hidden in the server HTML, so a reader without
  JavaScript sees every line and bar at full size. And a reader who has asked
  their system for reduced motion gets no animation at all: `seen` is true from
  the first effect and the CSS in globals.css skips the keyframes.
*/

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(q.matches);
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

/**
 * True once the element has scrolled into view. Used to start a draw-in when
 * the reader reaches a chart rather than while it is still off screen.
 */
export function useSeen<T extends Element>(threshold = 0.25) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, seen] as const;
}

/**
 * A tooltip that sits next to the pointer inside a `relative` container.
 *
 * It flips to the left of the pointer in the right-hand third of the
 * container and below it near the top, so it never runs off the chart. It is
 * aria-hidden: every chart that uses it also exposes the same value to
 * assistive technology another way (slider valuetext or a link label).
 */
/**
 * A drawing's viewBox width, following the width of the box it sits in.
 *
 * A chart with a fixed 560-unit viewBox scales its text with the drawing:
 * at full page width its axis labels came out at 25px, on a phone at 7px.
 * Matching the viewBox to the box keeps text at its stated size. It starts
 * at `initial` on the server and in the first client render, so hydration
 * matches, then settles on the measured width.
 */
export function useViewWidth(
  ref: React.RefObject<Element | null>,
  initial = 560,
  min = 320,
  max = 1200,
) {
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const width = e.contentRect.width;
      if (width) setW(Math.round(Math.max(min, Math.min(max, width))));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, min, max]);
  return w;
}

export function Tooltip({
  x,
  y,
  width,
  children,
}: {
  /** Pointer position in px, relative to the container. */
  x: number;
  y: number;
  /** Container width in px, for the flip. */
  width: number;
  children: React.ReactNode;
}) {
  const flipX = x > width * 0.62;
  const flipY = y < 70;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute z-20"
      style={{
        left: x,
        top: y,
        transform: `translate(${flipX ? "calc(-100% - 14px)" : "14px"}, ${
          flipY ? "14px" : "calc(-100% - 14px)"
        })`,
      }}
    >
      <div
        className="bg-surface border-ink/20 min-w-[9rem] rounded-[2px] border px-3 py-2 text-[12px] leading-snug whitespace-nowrap"
        style={{ boxShadow: "var(--shadow-raise)" }}
      >
        {children}
      </div>
    </div>
  );
}
