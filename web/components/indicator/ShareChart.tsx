import { CopyLink } from "@/components/kit/CopyLink";

export type GraphicRow = { label: string; value: number; text: string };

export function ShareChart() {
  return (
    <div className="share-strip">
      <CopyLink label="Copy page link" />
    </div>
  );
}
