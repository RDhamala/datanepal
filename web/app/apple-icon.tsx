import { iconPicture } from "@/lib/mark";

/** For a phone's home screen, which rounds the corners itself. */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";
export const dynamic = "force-static";

export default function AppleIcon() {
  return iconPicture(size.width, { width: 0.8 });
}
