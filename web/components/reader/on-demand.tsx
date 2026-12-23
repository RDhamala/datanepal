import { useEffect, useState, type ComponentType } from "react";

type Loaded<P> = { chart?: ComponentType<P>; failed?: boolean };

/**
 * A chart whose code arrives with the first view that needs it.
 *
 * Not React.lazy: React holds every Suspense reveal back for about 300 ms, even
 * once the code is here, so each tab flashed "Loading" for no reason. This
 * draws at once from the second use on, and as soon as the file lands on the
 * first.
 */
export function onDemand<M, K extends keyof M>(load: () => Promise<M>, name: K) {
  type Props = M[K] extends ComponentType<infer P> ? P : never;
  let chart: ComponentType<Props> | undefined;
  return function OnDemand(props: Props & object) {
    const [state, setState] = useState<Loaded<Props>>({ chart });
    useEffect(() => {
      if (state.chart) return;
      let live = true;
      load()
        .then((m) => {
          chart = m[name] as ComponentType<Props>;
          if (live) setState({ chart });
        })
        .catch(() => live && setState({ failed: true }));
      return () => {
        live = false;
      };
    }, [state.chart]);
    const Chart = state.chart;
    if (Chart) return <Chart {...props} />;
    return (
      <p role="status">
        {state.failed
          ? "This chart could not load. Reload the page to try again."
          : "Loading the chart…"}
      </p>
    );
  };
}
