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
