import Link from "next/link";
import { ROLE } from "@/components/editorial/system";

/**
 * A page section: a heavy rule, the heading, an optional finding under it and
 * at most one link out. The same opening on the homepage, place pages,
 * indicator pages and topic hubs, so a reader learns it once.
 */
export function Section({
  id,
  title,
  sub,
  link,
  children,
}: {
  id?: string;
  title: string;
  sub?: React.ReactNode;
  link?: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="sec">
      <div className="sec-head">
        <div>
          <h2 className="sec-title" style={ROLE.section}>
            {title}
          </h2>
          {sub && <p className="text-ink-soft mt-1 max-w-prose text-[14px]">{sub}</p>}
        </div>
        {link && (
          <Link href={link.href} className="sec-link">
            {link.label} <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
