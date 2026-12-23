/** The colour every chart uses for its main series, and the marker beside it. */
export const readerBlue = "#185596";
/** Map shades, low to high. Checked by `npm run palette`. */
export const readerRamp = [
  "#e3eefe",
  "#b9d5ff",
  "#89b5f5",
  "#558ee0",
  "#3069c6",
  "#174ca5",
  "#0c2c68",
];
/** Five shades of the same ramp, for drawings that sort into fifths. */
export const fiveShades = [0, 2, 3, 4, 6].map((i) => readerRamp[i]);
/** Change on a map, from the largest falls to the largest rises, with a neutral
 *  middle. For a measure with a real zero only. Checked by `npm run palette`. */
export const fallToRise = ["#b3541e", "#efb58c", "#eceef0", "#89b5f5", "#174ca5"];
