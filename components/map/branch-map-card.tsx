import { Building2 } from "lucide-react";
import type { QuakeCardStatus, QuakeCardTone } from "@/lib/earthquake-dashboard-status";
import type { BranchAggregationData } from "./map-marker-icons";
import { MapCardFrame, MapCardRow } from "./map-card-frame";
import { branchRegionLabel } from "@/lib/map/branch-regions";

export type BranchCardMode = "event" | "store" | "aho";

const TONE_TEXT: Record<QuakeCardTone, string> = {
  red: "text-incident-red",
  amber: "text-incident-amber",
  green: "text-incident-green",
};

const TONE_DOT: Record<QuakeCardTone, string> = {
  red: "bg-incident-red",
  amber: "bg-incident-amber",
  green: "bg-incident-green",
};

export function BranchMapCard({
  branch,
  status,
  mode,
  onFocus,
  onClose,
}: {
  branch: BranchAggregationData;
  status: QuakeCardStatus | null;
  mode: BranchCardMode;
  onFocus: () => void;
  onClose?: () => void;
}) {
  return (
    <MapCardFrame
      icon={<Building2 className="size-4" />}
      eyebrow="Cabang"
      title={branchRegionLabel(branch)}
      onClose={onClose}
      action={{ label: "Fokus ke Cabang Ini", onClick: onFocus }}
    >
      {mode === "event" && status && (
        <p className={`flex items-center gap-2 font-medium ${TONE_TEXT[status.tone]}`}>
          <span className={`size-2 shrink-0 rounded-full ${TONE_DOT[status.tone]}`} aria-hidden="true" />
          {status.label}
        </p>
      )}

      <MapCardRow label={branch.region ? "Toko di wilayah ini" : "Total toko"} value={branch.totalStores.toLocaleString("id-ID")} />
      {branch.region && (
        <MapCardRow label="Total toko cabang" value={branch.region.branchTotal.toLocaleString("id-ID")} />
      )}

      {mode === "event" && (
        <>
          <MapCardRow label="Prioritas pantau" value={branch.dangerCount ?? 0} />
          <MapCardRow label="Perlu perhatian" value={branch.warningCount ?? 0} />
        </>
      )}

      {mode === "aho" && (
        <>
          <MapCardRow
            label="Toko bertiket AHO"
            value={`${(branch.storesWithTickets ?? 0).toLocaleString("id-ID")} (${(branch.percentage ?? 0).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%)`}
          />
          <MapCardRow label="Total tiket aktif" value={(branch.totalTickets ?? 0).toLocaleString("id-ID")} />
        </>
      )}
    </MapCardFrame>
  );
}
