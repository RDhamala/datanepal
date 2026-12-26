import Link from "@/components/kit/Link";
import { ROLE } from "@/components/editorial/system";
import { BreadcrumbLd } from "@/components/kit/StructuredData";

/**
 * The opening of an indicator or topic page: breadcrumb, a topic marker, the
 * serif title with its Nepali name, and at most one plain sentence under it.
 * Typographically the same as the place header, without the place controls.
 */
export function PageHead({
  crumbs,
  eyebrow,
  title,
  titleNe,
  lede,
}: {
  crumbs: { name: string; href: string }[];
  eyebrow?: { label: string; href?: string; accent?: string };
  title: string;
  titleNe?: string | null;
  lede?: string | null;
}) {
  return (
    <header className="page-head">
      <nav aria-label="Breadcrumb" className="text-ink-faint mb-4 text-[13px]">
        <ol className="m-0 flex list-none flex-wrap gap-x-2 p-0">
          {crumbs.map((c, i) => (
            <li key={c.href} className="flex gap-2">
              {i > 0 && <span aria-hidden>›</span>}
              <Link href={c.href} className="hover:text-ink no-underline">
                {c.href === "/" ? "Home" : c.name}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      <BreadcrumbLd trail={crumbs} current={title} />

      {eyebrow && eyebrow.href !== crumbs.at(-1)?.href && (
        <p className="text-ink-soft mb-2 flex items-center gap-2 text-[13px]">
          {eyebrow.accent && (
            <span
              aria-hidden
              className="h-3 w-[3px]"
              style={{ background: eyebrow.accent }}
            />
          )}
          {eyebrow.href ? (
            <Link
              href={eyebrow.href}
              className="text-ink-soft no-underline hover:underline"
            >
              {eyebrow.label}
            </Link>
          ) : (
            eyebrow.label
          )}
        </p>
      )}
      <h1
        className="text-ink text-[clamp(2rem,1.6rem+2vw,3.25rem)] leading-[1.02] font-semibold tracking-[-0.03em]"
        style={ROLE.display}
      >
        {title}
      </h1>
      {titleNe && (
        <p lang="ne" className="text-ink-soft ne mt-2 text-[17px]">
          {titleNe}
        </p>
      )}
      {lede && (
        <p className="text-ink-soft mt-4 max-w-prose text-[15px] leading-relaxed">
          {lede}
        </p>
      )}
    </header>
  );
}
