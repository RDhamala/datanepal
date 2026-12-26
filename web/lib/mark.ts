import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";

/** The outline in the square beside the name, which the stylesheet draws. */
const MARK = fs.readFileSync(path.join(process.cwd(), "assets/mark.svg"), "utf8");
const { d } = MARK.match(/ d="(?<d>[^"]+)"/)!.groups!;

/** White Nepal on the brand blue, `size` pixels square. */
export function iconPicture(size: number, { corner = 0, width = 0.9 } = {}) {
  const scale = width / 200;
  const top = (1 - 115 * scale) / 2;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">` +
    `<rect width="1" height="1" rx="${corner}" fill="#185596"/>` +
    `<path transform="translate(${(1 - width) / 2} ${top}) scale(${scale})" fill="#fff" d="${d}"/></svg>`;
  const png = new Resvg(svg, { fitTo: { mode: "width", value: size } })
    .render()
    .asPng();
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png" },
  });
}
