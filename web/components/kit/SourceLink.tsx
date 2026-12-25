import type { ReactNode } from "react";
import Link from "./Link";

/**
 * A figure's source, linked to its own entry on the Sources page. That entry says
 * which dataset was used and carries the publisher's address, so a reader can
 * check a figure without being sent to the front page of a slow website.
 *
 * Maps, place pages and Compare use this. Indicator, topic and Sources pages,
 * where people come to check, link straight to the publisher with `OutLink`.
 */
export function SourceLink({
  dataset,
  className,
  children,
}: {
  dataset: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link className={className} href={`/datasets/#${dataset}`}>
      {children}
    </Link>
  );
}
