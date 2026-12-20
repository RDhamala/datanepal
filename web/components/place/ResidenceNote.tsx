import {
  residenceReconciliation,
  type Place,
  type ResidenceReconciliation,
} from "@/lib/data";
import { formatNumber } from "@/lib/format";

/*
  Why a district's population is more than its local governments add up to.

  The census counts people living in institutions (barracks, hostels,
  prisons, hospitals) at district level only. A district ranking therefore
  includes them, and the local governments beneath it do not. Without a
  sentence saying so, Kathmandu's 2,041,587 beside its eleven local
  governments' 1,994,555 reads as 47,032 people lost. Every figure here comes
  from residenceReconciliation; a residual the source's institutional row
  does not explain is flagged, not hidden.
*/

/** The sentence, for callers that need it as a string (a map caveat). */
export function residenceSentence(
  r: ResidenceReconciliation,
  place: Pick<Place, "place_type" | "name_en">,
  mode: "children" | "districts",
): string {
  const name = place.place_type === "country" ? "Nepal" : place.name_en;
  const lg = r.localCount === 1 ? "local government" : "local governments";
  const residual =
    r.unexplained !== 0
      ? ` A further ${formatNumber(Math.abs(r.unexplained))} ${r.unexplained > 0 ? "are" : "too many are"} not explained by the source's institutional row.`
      : "";
  return mode === "children"
    ? `${name} includes ${formatNumber(r.institutional)} residents of institutions counted only at district level. Its ${formatNumber(r.localCount)} ${lg} total ${formatNumber(r.localSum)} people.${residual}`
    : `District totals include ${formatNumber(r.institutional)} people in institutions across ${name}. Local totals exclude them.${residual}`;
}

export async function ResidenceNote({
  place,
  mode,
  className = "",
}: {
  place: Place;
  /** "children": this place's own local governments are listed beside it.
      "districts": a ranking of districts within this place. */
  mode: "children" | "districts";
  className?: string;
}) {
  const r = await residenceReconciliation(place.place_id);
  if (!r || r.institutional <= 0) return null;
  return (
    <p
      className={`text-ink-faint max-w-prose text-[12px] leading-relaxed ${className}`}
    >
      {residenceSentence(r, place, mode)}
    </p>
  );
}
