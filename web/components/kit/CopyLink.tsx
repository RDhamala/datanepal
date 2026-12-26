"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Copy a stable link to the current view.
 *
 * `href` is a path or a hash; it is resolved against the page's own address
 * when clicked, so the same markup works on any host the site is served from.
 * Leave it out to copy the address as it is now, query string included -- a
 * comparison's `?p=` selection is the view. `text` copies a sentence instead,
 * written when clicked so it can carry the day's date.
 *
 * When the clipboard is refused (an insecure origin, a browser setting, an
 * embedded frame) the link is shown in a selected text field instead, so it
 * can still be copied by hand. Without JavaScript the button is never drawn:
 * the address bar already holds the link.
 */
export function CopyLink({
  href,
  text,
  label = "Copy link",
  className = "",
}: {
  href?: string;
  text?: () => string;
  label?: string;
  className?: string;
}) {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const [url, setUrl] = useState("");
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (state === "manual") field.current?.select();
    if (state !== "copied") return;
    const t = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(t);
  }, [state]);

  if (!ready) return null;

  const copy = async () => {
    const full =
      text?.() ??
      (href ? new URL(href, window.location.href).href : window.location.href);
    setUrl(full);
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(full);
      setState("copied");
    } catch {
      setState("manual");
    }
  };

  return (
    <span className={`inline-flex flex-wrap items-baseline gap-x-2 ${className}`}>
      <button
        type="button"
        onClick={copy}
        className="text-ink-soft hover:text-ink decoration-line-strong cursor-pointer underline underline-offset-2"
      >
        {label}
      </button>
      <span role="status" className="text-ink-faint text-[12px]">
        {state === "copied" ? "Copied" : ""}
      </span>
      {state === "manual" && (
        <label className="text-ink-faint block w-full text-[12px]">
          {`Copying was blocked. Select the ${text ? "citation" : "link"} and copy it:`}
          <input
            ref={field}
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            className="border-line-strong text-ink mt-1 block w-full max-w-md border px-2 py-1 font-mono text-[12px]"
          />
        </label>
      )}
    </span>
  );
}
