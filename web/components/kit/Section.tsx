import React from "react";
import Link from "@/components/kit/Link";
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
  collapsed = false,
  restClassName = "profile-rest",
  children,
}: {
  id?: string;
  title: string;
  sub?: React.ReactNode;
  link?: { href: string; label: string };
  preview?: { topic: string; text: string };
  /**
   * With `preview`, the first child is the topic's lead chart and is shown
   * under the heading; the others wait behind "More on …". A profile whose
   * topics were all closed read as six sentences and no data, on 838 of the
   * site's 902 pages. List charts as direct children, not inside one grid,
   * and give the grid to `restClassName`. `collapsed` keeps everything
   * behind the disclosure, for a topic with no chart to lead with.
   */
  collapsed?: boolean;
  restClassName?: string;
  children?: React.ReactNode;
}) {
  if (preview) {
    const items = React.Children.toArray(children);
    const lead = collapsed ? null : (items[0] ?? null);
    const rest = collapsed ? items : items.slice(1);
    const linkOut = link && (
      <Link className="profile-link" href={link.href}>
        {link.label} <span aria-hidden="true">→</span>
      </Link>
    );
    return (
      <section
        id={id}
        className="profile-topic"
        style={
          { "--topic": `var(--color-topic-${preview.topic})` } as React.CSSProperties
        }
      >
        <div className="profile-head">
          <h2 style={ROLE.section}>{title}</h2>
          <p>{preview.text}</p>
        </div>
        {lead && (
          <div className="profile-lead">
            {sub && <p className="profile-note">{sub}</p>}
            {lead}
          </div>
        )}
        {rest.length > 0 && (
          <details className="profile-more">
            <summary className="profile-summary">
              {lead ? `More on ${title}` : `Show ${title.toLowerCase()}`}
            </summary>
            <div className="profile-body">
              {!lead && sub && <p className="profile-note">{sub}</p>}
              <div className={restClassName}>{rest}</div>
              {linkOut}
            </div>
          </details>
        )}
        {rest.length === 0 && linkOut && <div className="profile-lead">{linkOut}</div>}
      </section>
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
