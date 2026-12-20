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
  preview,
  children,
}: {
  id?: string;
  title: string;
  sub?: React.ReactNode;
  link?: { href: string; label: string };
  preview?: { topic: string; text: string };
  children: React.ReactNode;
}) {
  if (preview) {
    return (
      <details
        id={id}
        className="profile-topic"
        style={
          { "--topic": `var(--color-topic-${preview.topic})` } as React.CSSProperties
        }
      >
        <summary className="profile-summary">
          <h2 style={ROLE.section}>
            <span>{title}</span>
            <span>{preview.text}</span>
          </h2>
        </summary>
        <div className="profile-body">
          {sub && <p className="profile-note">{sub}</p>}
          {children}
          {link && (
            <Link className="profile-link" href={link.href}>
              {link.label} <span aria-hidden="true">→</span>
            </Link>
          )}
        </div>
      </details>
    );
  }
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
