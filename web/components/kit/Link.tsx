"use client";

import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { forwardRef, type ComponentProps } from "react";

/*
  next/link, with prefetching on intent rather than on sight.

  By default Next fetches the page data behind every link that scrolls into
  view, 15-25 KB each. On a page that is mostly links that is most of what a
  reader downloads: scrolling /indicators/ to the bottom fetched 1.3 MB for
  pages nobody opened, the homepage 227 KB. Much of Nepal reads this site on
  metered 3G.

  So nothing is fetched until a reader shows intent -- a pointer over the link,
  keyboard focus on it, or a finger on it -- and then only that one page. Touch
  start leads the click by roughly 100 ms, hover by more. A click without any of
  them still navigates client-side: Next fetches the one payload then, which is
  smaller than the HTML a full load would take.

  Every link in the app imports this rather than next/link; .eslintrc.json
  enforces it. Pass prefetch explicitly to opt one link back into Next's
  default.
*/

type Props = ComponentProps<typeof NextLink>;

const Link = forwardRef<HTMLAnchorElement, Props>(function Link(
  { prefetch, onPointerEnter, onFocus, onTouchStart, ...props },
  ref,
) {
  const router = useRouter();
  const href = typeof props.href === "string" ? props.href : undefined;
  const warm = () => {
    if (prefetch === undefined && href?.startsWith("/")) router.prefetch(href);
  };
  return (
    <NextLink
      ref={ref}
      prefetch={prefetch ?? false}
      onPointerEnter={(e) => {
        warm();
        onPointerEnter?.(e);
      }}
      onFocus={(e) => {
        warm();
        onFocus?.(e);
      }}
      onTouchStart={(e) => {
        warm();
        onTouchStart?.(e);
      }}
      {...props}
    />
  );
});

export default Link;
