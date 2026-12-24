import { useEffect, useRef, useState } from "react";
import { DataTable } from "./table";
import { optionsFor, type Breakdown, type Context, type View } from "./views";

type File = Record<string, Breakdown>;

/** A district's chart tables, and `nearby`: its local governments' map data. */
export const districtFile = (file: string) =>
  import(`@/generated/breakdowns/${file}.json`).then((m) => m.default);

function useBreakdown(place: Context["place"], wanted: boolean) {
  const file =
    place.level < 2 ? "nation" : place.level === 2 ? place.id : (place.parent ?? "");
  const [loaded, setLoaded] = useState<{ file: string; data?: File }>();
  useEffect(() => {
    if (!wanted || loaded?.file === file) return;
    let live = true;
    districtFile(file)
      .then((data: File) => live && setLoaded({ file, data }))
      .catch(() => live && setLoaded({ file }));
    return () => {
      live = false;
    };
  }, [file, wanted, loaded]);
  const ready = loaded?.file === file;
  return { data: ready ? loaded.data?.[place.id] : undefined, failed: ready };
}

type Props = Omit<Context, "table"> & {
  tab: string;
  setTab: (id: string) => void;
};

export function ReaderCharts({ tab, setTab, ...context }: Props) {
  const [table, setTable] = useState(false);
  const { place, story } = context;
  const options = optionsFor({ ...context, table });
  const active = options.find((o) => o.id === tab) ?? options[0];
  const { data, failed } = useBreakdown(place, Boolean(active?.parts));
  const tabs = useRef<HTMLDivElement>(null);
  if (!active) return <p>No comparable historical observations.</p>;
  const view: View | undefined = active.view?.() ?? (data && active.parts?.(data));
  return (
    <>
      {options.length > 1 && (
        <div
          className="dn-tools dn-views"
          ref={tabs}
          role="group"
          aria-label="Chart views"
        >
          {options.map((o) => (
            <button
              type="button"
              key={o.id}
              aria-pressed={o === active}
              onClick={() => setTab(o.id)}
            >
              {o.name}
            </button>
          ))}
        </div>
      )}
      <div className="dn-between dn-rule">
        <span>{view?.label ?? active.name}</span>
        <button type="button" onClick={() => setTable(!table)}>
          Show as {table ? "chart" : "table"}
        </button>
      </div>
      {!view ? (
        <p role="status">
          {failed ? (
            <>
              This breakdown could not load.{" "}
              <a href="#profile">See the census profile</a>
            </>
          ) : (
            "Loading the breakdown…"
          )}
        </p>
      ) : (
        // Picking a neighbour moves the ranking, not the reader's focus.
        <div
          className="dn-chart"
          key={(active.id.startsWith("peers") ? "" : place.id) + story.id + active.id}
        >
          {table && view.rows ? (
            <DataTable head={view.head!} rows={view.rows} />
          ) : (
            view.chart
          )}
          {view.note && <p className="dn-note">{view.note}</p>}
          {view.foot}
        </div>
      )}
    </>
  );
}
