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

/**
 * The fixed readout under a chart. Pointing and focus write here instead of
 * into a cursor-following tooltip, which covered the shapes beside the one
 * being read (docs/visualization.md). It is always rendered at its reserved
 * height, so reading a chart never shifts the layout below it, and it is a
 * live region, so what the pointer finds is also announced.
 */
export function Readout({
  children,
  lines = 1,
}: {
  children?: React.ReactNode;
  /** Reserved height in lines, for a readout that runs to two. */
  lines?: number;
}) {
  return (
    <p
      aria-live="polite"
      className="text-ink-soft mt-2 text-[12.5px] leading-[1.35rem]"
      style={{ minHeight: `${lines * 1.35}rem` }}
    >
      {children}
    </p>
  );
}
