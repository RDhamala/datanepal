import { useEffect, useRef } from "react";
import { display, type Place } from "@/lib/place-stories";

type SheetProps = {
  place: Place;
  parent?: string;
  close: () => void;
  explore: () => void;
};

export function PlaceSheet({ place, parent, close, explore }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="dn-sheet dn-preview"
      aria-label="Place preview"
      onClose={close}
    >
      <div className="dn-between">
        <h2>{place.name}</h2>
        <button onClick={close}>Close</button>
      </div>
      <div className="dn-kicker">
        {parent} / {place.level === 2 ? "District" : "Local government"} · 2021 Census
      </div>
      <dl>
        <div>
          <dt>Population</dt>
          <dd>{display(place.values[5], 5)}</dd>
        </div>
        <div>
          <dt>Literacy rate · ages 5+</dt>
          <dd>{display(place.values[0], 0)}</dd>
        </div>
        <div>
          <dt>Households</dt>
          <dd>{display(place.values[1], 1)}</dd>
        </div>
      </dl>
      {place.level === 3 && <small>Local counts exclude institutions.</small>}
      <div className="dn-sheet-actions">
        <button onClick={explore}>Explore place</button>
        <a href={"/compare/?p=" + place.path}>Compare</a>
      </div>
    </dialog>
  );
}
