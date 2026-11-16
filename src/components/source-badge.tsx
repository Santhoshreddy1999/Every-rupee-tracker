import type { EntrySource } from "@/lib/types";

const LABELS: Record<EntrySource, string | null> = {
  manual: null,
  recurring: "Repeats",
  sms: "SMS",
  csv: "Statement",
};

export function SourceBadge({ source }: { source: EntrySource }) {
  const label = LABELS[source];
  if (!label) return null;
  return (
    <span className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
      {label}
    </span>
  );
}
