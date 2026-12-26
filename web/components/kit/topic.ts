/** The colour every chart uses for its main series, and the marker beside it. */
export const readerBlue = "#185596";
/** Map shades, low to high. Checked by `npm run palette`. */
export const readerRamp = [
  "#e4eff8",
  "#c3dbef",
  "#98c1e2",
  "#659fd0",
  "#3b7bb9",
  "#215a9a",
  "#143c70",
];
/** Five shades of the same ramp, for drawings that sort into fifths. */
export const fiveShades = [0, 2, 3, 4, 6].map((i) => readerRamp[i]);
/** Change on a map, from the largest falls to the largest rises, with a neutral
 *  middle. For a measure with a real zero only. Checked by `npm run palette`. */
export const fallToRise = ["#b3541e", "#efb58c", "#eceef0", "#98c1e2", "#215a9a"];

/** The one mark a chart is about: the year or province being read, or a gain. */
export const gold = "#cc7a0a";

/** Different groups, never a ranking, and none in the gold above. Neighbours stay
 *  apart without full colour vision (npm run palette). Every use prints the names. */
export const hues = [
  "#205c9f",
  "#2d9a7f",
  "#8f7db3",
  "#864427",
  "#37525c",
  "#5a97c4",
  "#a8577e",
  "#7d7a35",
  "#8a919e",
];
