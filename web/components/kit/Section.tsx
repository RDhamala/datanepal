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
    <section id={id} className="border-ink scroll-mt-32 border-t-2 pt-4">
      <div className="mb-8 flex items-baseline justify-between gap-6">
        <div>
          <h2
            className="text-ink text-[clamp(1.5rem,1.25rem+0.8vw,1.9rem)] leading-tight font-semibold tracking-[-0.015em]"
            style={ROLE.section}
          >
            {title}
          </h2>
          {sub && <p className="text-ink-soft mt-1 max-w-prose text-[14px]">{sub}</p>}
        </div>
        {link && (
          <Link
            href={link.href}
            className="shrink-0 text-[13px] no-underline hover:underline"
          >
            {link.label} <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
