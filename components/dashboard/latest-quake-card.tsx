import { Activity, CircleCheck, Clock, TriangleAlert } from "lucide-react";
import type { QuakeCardStatus, QuakeCardTone } from "@/lib/earthquake-dashboard-status";

export interface LatestQuakeSummary {
  magnitude: number;
  title?: string | null;
  time?: string | null;
  depth?: string | number | null;
}

const TONE_STYLES: Record<QuakeCardTone, { surface: string; accent: string; icon: typeof Activity }> = {
  red: { surface: "border-incident-red/30 bg-incident-red/5", accent: "text-incident-red", icon: TriangleAlert },
  amber: { surface: "border-incident-amber/30 bg-incident-amber/5", accent: "text-incident-amber", icon: Clock },
  green: { surface: "border-incident-green/30 bg-incident-green/5", accent: "text-incident-green", icon: CircleCheck },
};

/** Latest earthquake on the dashboard; colour comes from the V1 + MMI decision, never from magnitude alone. */
export function LatestQuakeCard({ quake, status }: { quake: LatestQuakeSummary; status: QuakeCardStatus }) {
  const tone = TONE_STYLES[status.tone];
  const StatusIcon = tone.icon;
  const depth = typeof quake.depth === "number" ? `${quake.depth} km` : quake.depth;

  return (
    <div className={`h-full rounded-lg border p-4 ${tone.surface}`} data-tone={status.tone}>
      <div className="mb-2 flex items-center gap-2 text-label font-medium text-muted-foreground">
        <Activity className="size-4" aria-hidden="true" />
        Gempa terkini
      </div>
      <div className="mb-1 font-mono text-display text-foreground">M {quake.magnitude}</div>
      {quake.title && <p className="mb-1 text-body text-foreground">{quake.title}</p>}
      <p className="mb-4 text-label text-muted-foreground">
        {[quake.time, depth ? `Kedalaman ${depth}` : null].filter(Boolean).join(" · ")}
      </p>

      <div className="rounded-md border border-border bg-card p-3">
        <div className={`flex items-center gap-2 text-title font-semibold ${tone.accent}`}>
          <StatusIcon className="size-4 shrink-0" aria-hidden="true" />
          <span>{status.label}</span>
        </div>
        <p className="mt-1 text-label text-muted-foreground">{status.detail}</p>
      </div>
    </div>
  );
}
