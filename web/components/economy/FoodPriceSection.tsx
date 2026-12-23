import type { Place } from "@/lib/data";
import { foodPrices, townsIn, type Town } from "@/lib/food-prices";
import { monthName } from "@/lib/months";
import { LOCAL_TYPES } from "@/lib/place";
import { Section } from "@/components/kit/Section";
import { PriceHistory, TownBasket, TownPrices, type TownRow } from "./FoodPriceCharts";
import "@/app/(en)/charts.css";

/*
  Food prices, shared by the Economy page, the indicator page and place pages.

  A place with one priced town shows that town's basket and history. A place
  with several, or Nepal, shows one food across its towns. A place with none has
  no section: the nearest town's price is not that place's price.
*/

const About = ({ towns }: { towns: number }) => (
  <>
    Shop prices collected each month by the World Food Programme with government
    agencies and traders, in {towns} market towns since April 2019. The towns were
    chosen for the survey, so their middle price (half pay more, half pay less) is not a
    national average. Prices are not adjusted for inflation. A single month that jumps
    and returns may be a recording error; figures are shown as published.
  </>
);

type Prices = Awaited<ReturnType<typeof foodPrices>>;
const newest = (s: Record<string, (number | null)[]>) =>
  Object.fromEntries(Object.entries(s).map(([id, v]) => [id, v.at(-1) ?? null]));
const rowsOf = (towns: Town[]): TownRow[] =>
  towns.map((t) => ({
    name: t.name,
    within: t.local.name_en === t.name ? "" : t.local.name_en,
    href: t.href,
    latest: newest(t.prices),
  }));

const ByTown = ({
  all,
  towns,
  where,
}: {
  all: Prices;
  towns: Town[];
  where?: string;
}) => (
  <TownPrices
    foods={all.foods}
    towns={rowsOf(towns)}
    middle={newest(all.middle)}
    month={all.months.at(-1)!}
    where={where}
    about={<About towns={all.towns.length} />}
  />
);
const Everywhere = ({ all }: { all: Prices }) => (
  <PriceHistory
    foods={all.foods}
    months={all.months}
    middle={all.middle}
    low={all.low}
    high={all.high}
    about={<About towns={all.towns.length} />}
  />
);

/** The national view. */
export async function FoodPriceSection({ title = "Food prices" }: { title?: string }) {
  const all = await foodPrices();
  return (
    <Section
      id="prices"
      title={title}
      sub={`What shoppers paid for ${all.foods.length} foods in ${all.towns.length} market towns, to ${monthName(all.months.at(-1)!)}.`}
    >
      <div className="grid gap-16">
        <ByTown all={all} towns={all.towns} />
        <Everywhere all={all} />
      </div>
    </Section>
  );
}

/** The place-page section, or nothing where no town is priced. */
export async function PlaceFoodPrices({ place }: { place: Place }) {
  const [all, towns] = await Promise.all([foodPrices(), townsIn(place)]);
  if (!towns.length) return null;
  const month = monthName(all.months.at(-1)!);
  const link = { href: "/indicators/retail-food-price/", label: "Food prices by town" };
  const nepal = place.place_type === "country";

  if (nepal || towns.length > 1)
    return (
      <Section
        id="prices"
        title="Food prices"
        preview={{
          text: `The World Food Programme collects food prices in ${towns.length} market towns in ${place.name_en}. The newest are for ${month}.`,
        }}
        link={link}
      >
        <ByTown all={all} towns={towns} where={nepal ? undefined : place.name_en} />
        {nepal && <Everywhere all={all} />}
      </Section>
    );

  const [town] = towns;
  // A town whose local government has another name says where it is.
  const within = LOCAL_TYPES.includes(place.place_type)
    ? town.name === place.name_en
      ? ""
      : `, a market town in ${place.name_en}`
    : town.local.name_en === town.name
      ? ""
      : `, in ${town.local.name_en}`;
  const about = <About towns={all.towns.length} />;
  return (
    <Section
      id="prices"
      title="Food prices"
      preview={{
        text: `The World Food Programme collects food prices each month in ${town.name}${within}. The newest are for ${month}.`,
      }}
      link={link}
    >
      <TownBasket
        town={town.name}
        foods={all.foods}
        prices={town.prices}
        low={newest(all.low)}
        middle={newest(all.middle)}
        high={newest(all.high)}
        months={all.months}
        about={about}
      />
      <PriceHistory
        foods={all.foods.filter((f) => town.prices[f.id].some((v) => v != null))}
        months={all.months}
        town={town.name}
        prices={town.prices}
        middle={all.middle}
        about={about}
      />
    </Section>
  );
}
