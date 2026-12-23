const NAMES =
  "January February March April May June July August September October November December".split(
    " ",
  );

/** "October 2026", or "Oct 2026" where room is short. */
export const monthName = (m: string, short = false) => {
  const name = NAMES[Number(m.slice(5)) - 1];
  return `${short ? name.slice(0, 3) : name} ${m.slice(0, 4)}`;
};
