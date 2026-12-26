import { iconPicture } from "@/lib/mark";

/*
  The tab icon: the outline of Nepal in the square beside the name, drawn from
  the same file, and the same picture as the Facebook Page. 96 pixels, because
  a sharp screen draws a tab icon at 32 or more and Google asks for a multiple
  of 48.
*/

export const size = { width: 96, height: 96 };
export const contentType = "image/png";
export const dynamic = "force-static";

export default function Icon() {
  return iconPicture(size.width, { corner: 0.16, width: 0.92 });
}
