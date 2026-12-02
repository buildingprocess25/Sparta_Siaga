"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Compass,
  Eye,
  EyeOff,
  CloudRain,
  ChevronLeft,
  ChevronRight,
  Layers,
  RotateCcw,
  Globe2,
  Activity,
  Waves,
  Store,
  Clock,
  Wrench,
  Maximize2,
  Minimize2,
  X,
  SlidersHorizontal,
} from "lucide-react";
import { Earthquake } from "@/types/disaster";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type BasemapId = "esri-dark" | "esri-light" | "osm";

const BASEMAP_OPTIONS: ReadonlyArray<{ id: BasemapId; label: string }> = [
  { id: "esri-dark", label: "Dark" },
  { id: "esri-light", label: "Light" },
  { id: "osm", label: "OSM" },
];

const SEGMENT_ITEM_CLASS =
  "h-9 flex-1 gap-1.5 px-2 text-xs text-muted-foreground hover:bg-background/70 hover:text-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:font-semibold aria-pressed:shadow-xs";

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
}

// Single-choice segmented control. Clicking the active item keeps it selected.
function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  stacked = false,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<SegmentedOption<T>>;
  onChange: (value: T) => void;
  stacked?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">{label}</span>
      <ToggleGroup
        aria-label={label}
        value={[value]}
        onValueChange={(next) => {
          if (next[0]) onChange(next[0] as T);
        }}
        spacing={1}
        className="w-full rounded-lg border border-border bg-muted/50 p-1"
      >
        {options.map((option) => {
          const Icon = option.icon;
          return (
            <ToggleGroupItem
              key={option.value}
              value={option.value}
              className={`${SEGMENT_ITEM_CLASS} ${stacked ? "h-auto min-h-11 flex-col py-1.5" : ""}`}
            >
              {Icon && <Icon className={stacked ? "size-4" : "size-3.5"} />}
              <span className={stacked ? "text-[10px] leading-tight" : undefined}>{option.label}</span>
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    </div>
  );
}

interface MapControlsProps {
  locationMode?: "event" | "store" | "dc";
  latestEarthquake?: Earthquake;
  incidentOnly: boolean;
  onToggleIncidentOnly: () => void;
  basemap: "esri-dark" | "esri-light" | "osm";
  onChangeBasemap: (basemap: "esri-dark" | "esri-light" | "osm") => void;
  onResetView: () => void;
  totalStoresCount: number;
  affectedStoresCount: number;
  showRadar?: boolean;
  onToggleRadar?: () => void;
  radarTimeString?: string;
  isOpen?: boolean;
  onToggleOpen?: () => void;
  hidden?: boolean;
  theme?: "dark" | "light";
  activeLayer?: "all" | "earthquake" | "stores" | "weather" | "flood" | "aho";
  onLayerChange?: (layer: "all" | "earthquake" | "stores" | "weather" | "flood" | "aho") => void;
  mapTimeFilter?: "24h" | "3d";
  onChangeMapTimeFilter?: (filter: "24h" | "3d") => void;
  selectedEarthquake?: Earthquake | null;
  onClearEventFocus?: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  lastStoreUpdate?: string | null;
  storeSyncSource?: "SPARTA_PORTAL" | "GOOGLE_SHEETS" | "LOCAL_MASTER" | string | null;
  storeSyncLabel?: string | null;
  isMobileSheetOpen?: boolean;
  onCloseMobileSheet?: () => void;
}

function formatIndonesianDateTime(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    return (
      d.toLocaleString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Jakarta",
      }) + " WIB"
    );
  } catch {
    return dateStr;
  }
}

export function MapControls({
  locationMode = "event",
  lastStoreUpdate,
  storeSyncSource,
  incidentOnly,
  onToggleIncidentOnly,
  basemap,
  onChangeBasemap,
  onResetView,
  totalStoresCount,
  affectedStoresCount,
  showRadar = false,
  onToggleRadar,
  isOpen = true,
  onToggleOpen,
  hidden = false,
  theme = "dark",
  activeLayer = "all",
  onLayerChange,
  mapTimeFilter = "3d",
  onChangeMapTimeFilter,
  selectedEarthquake,
  onClearEventFocus,
  isFullscreen = false,
  onToggleFullscreen,
  isMobileSheetOpen = false,
  onCloseMobileSheet,
}: MapControlsProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (hidden) return null;

  const isLocationMode = locationMode === "store" || locationMode === "dc";
  const basemapOptions = BASEMAP_OPTIONS.map((option) => ({ value: option.id, label: option.label }));

  // Reusable body of controls according to active mode
  const renderControlContent = () => (
    <div className="space-y-3.5 text-xs">
      {/* ------------------------------------------------------------- */}
      {/* MODE TOKO & DC CONTROLS                                       */}
      {/* ------------------------------------------------------------- */}
      {isLocationMode ? (
        <>
          {/* Mode Toko: Pilihan Sub-Layer (Standar vs Tiket AHO) */}
          {locationMode === "store" && (
            <SegmentedControl
              label="Pilihan Layer Toko"
              value={activeLayer === "aho" ? "aho" : "stores"}
              options={[
                { value: "stores", label: "Standar", icon: Store },
                { value: "aho", label: "Tiket AHO", icon: Wrench },
              ]}
              onChange={(layer) => onLayerChange?.(layer)}
            />
          )}

          <SegmentedControl label="Pilihan Basemap" value={basemap} options={basemapOptions} onChange={onChangeBasemap} />

          <Separator />

          {/* Reset Map Action */}
          <Button
            variant="outline"
            size="sm"
            onClick={onResetView}
            className="w-full justify-center gap-2 h-9 text-xs"
          >
            <Compass className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>Reset Tampilan Peta</span>
          </Button>

          {/* Timestamp Info */}
          <div className="pt-1 text-[11px] text-muted-foreground space-y-1">
            <div className="flex items-center gap-1.5">
              <Clock className="w-3 h-3 text-primary shrink-0" />
              <span className="truncate">
                Pembaruan:{" "}
                <strong className="text-foreground font-medium">
                  {lastStoreUpdate ? formatIndonesianDateTime(lastStoreUpdate) : "Sinkron"}
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5 pl-4.5">
              <span className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                storeSyncSource === "SPARTA_PORTAL" || storeSyncSource === "GOOGLE_SHEETS" ? "bg-emerald-500" : "bg-primary"
              }`} />
              <span className="text-[10px] truncate">
                {storeSyncSource === "SPARTA_PORTAL"
                  ? "Portal SPARTA (Terjadwal)"
                  : storeSyncSource === "GOOGLE_SHEETS"
                    ? "Google Sheets (Terjadwal)"
                    : "Master Toko Lokal"}
              </span>
            </div>
          </div>
        </>
      ) : (
        /* ------------------------------------------------------------- */
        /* MODE KEJADIAN CONTROLS                                        */
        /* ------------------------------------------------------------- */
        <>
          {/* Focused Earthquake Banner */}
          {selectedEarthquake && (
            <div className="p-2.5 rounded-lg border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300 text-xs flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-ping shrink-0" />
                <span className="text-xs font-semibold truncate">
                  Fokus M{selectedEarthquake.magnitude} • {selectedEarthquake.place || selectedEarthquake.title}
                </span>
              </div>
              {onClearEventFocus && (
                <Button
                  variant="destructive"
                  size="xs"
                  onClick={onClearEventFocus}
                  className="h-6 px-2 text-[10px] shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </Button>
              )}
            </div>
          )}

          {/* Layer Tampilan: Semua, Gempa, Banjir, Toko (AHO strictly removed) */}
          <SegmentedControl
            label="Layer Tampilan"
            value={(["all", "earthquake", "flood", "stores"] as const).find((id) => id === activeLayer) ?? "all"}
            options={[
              { value: "all", label: "Semua", icon: Globe2 },
              { value: "earthquake", label: "Gempa", icon: Activity },
              { value: "flood", label: "Banjir", icon: Waves },
              { value: "stores", label: "Toko", icon: Store },
            ]}
            onChange={(layer) => onLayerChange?.(layer)}
            stacked
          />

          {(activeLayer === "all" || activeLayer === "earthquake") && (
            <SegmentedControl
              label="Periode Gempa"
              value={mapTimeFilter}
              options={[
                { value: "24h", label: "24 Jam" },
                { value: "3d", label: "3 Hari" },
              ]}
              onChange={(filter) => onChangeMapTimeFilter?.(filter)}
            />
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <Toggle
              variant="outline"
              pressed={incidentOnly}
              onPressedChange={() => onToggleIncidentOnly()}
              title={incidentOnly ? "Zona krisis aktif: hanya toko di zona bencana" : "Tampilkan hanya toko di zona bencana"}
              className="h-9 gap-1.5 text-xs aria-pressed:border-incident-red/40 aria-pressed:bg-incident-red/10 aria-pressed:text-incident-red aria-pressed:font-semibold"
            >
              {incidentOnly ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5 opacity-70" />}
              <span>Zona Krisis</span>
            </Toggle>

            <Toggle
              variant="outline"
              pressed={showRadar}
              onPressedChange={() => onToggleRadar?.()}
              title={showRadar ? "Radar cuaca aktif" : "Tampilkan radar cuaca RainViewer"}
              className="h-9 gap-1.5 text-xs aria-pressed:border-primary/40 aria-pressed:bg-primary/10 aria-pressed:text-primary aria-pressed:font-semibold"
            >
              <CloudRain className="size-3.5" />
              <span>Radar Cuaca</span>
            </Toggle>
          </div>

          <SegmentedControl label="Pilihan Basemap" value={basemap} options={basemapOptions} onChange={onChangeBasemap} />

          <Separator />

          {/* Reset Map Action */}
          <Button
            variant="outline"
            size="sm"
            onClick={onResetView}
            className="w-full justify-center gap-2 h-9 text-xs"
          >
            <Compass className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>Reset Tampilan Peta</span>
          </Button>

          {/* Timestamp Info */}
          <div className="pt-1 text-[11px] text-muted-foreground space-y-1">
            <div className="flex items-center gap-1.5">
              <Clock className="w-3 h-3 text-primary shrink-0" />
              <span className="truncate">
                Data toko:{" "}
                <strong className="text-foreground font-medium">
                  {lastStoreUpdate ? formatIndonesianDateTime(lastStoreUpdate) : "Terbaru"}
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5 pl-4.5">
              <span className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                storeSyncSource === "SPARTA_PORTAL" || storeSyncSource === "GOOGLE_SHEETS" ? "bg-emerald-500" : "bg-primary"
              }`} />
              <span className="text-[10px] truncate">
                {storeSyncSource === "SPARTA_PORTAL"
                  ? "Portal SPARTA (Sinkron)"
                  : storeSyncSource === "GOOGLE_SHEETS"
                    ? "Google Sheets (Sinkron)"
                    : "Master Toko Lokal"}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );

  return (
    <>
      {/* ========================================================================= */}
      {/* 1. DESKTOP INTEGRATED CONTROL RAIL / PANEL                                */}
      {/* ========================================================================= */}
      {isOpen ? (
        <aside
          className="hidden lg:flex flex-col w-72 shrink-0 border-r border-border bg-card/95 z-20 transition-all duration-200 h-full overflow-hidden select-none"
          aria-label="Panel Kontrol Peta"
        >
          {/* Header */}
          <div className="h-11 px-3.5 border-b border-border flex items-center justify-between shrink-0 bg-muted/30">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-primary" />
              <h2 className="text-xs font-semibold text-foreground tracking-tight">Kontrol Peta</h2>
            </div>
            {onToggleOpen && (
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={onToggleOpen}
                className="h-6 w-6 text-muted-foreground hover:text-foreground"
                title="Sembunyikan Panel Kontrol"
                aria-label="Sembunyikan panel kontrol peta"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
            )}
          </div>

          {/* Scrollable Content */}
          <div className="flex-1 p-3.5 overflow-y-auto space-y-4">
            {renderControlContent()}
          </div>
        </aside>
      ) : null}

      {/* ========================================================================= */}
      {/* 2. MOBILE BOTTOM SHEET (Modal sheet for touch screens)                   */}
      {/* ========================================================================= */}
      {mounted && isMobileSheetOpen && typeof document !== "undefined" && createPortal(
        <div
          className="lg:hidden fixed inset-0 z-[9999] flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Kontrol Peta"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-sidebar/60 transition-opacity"
            onClick={onCloseMobileSheet}
          />

          {/* Bottom Sheet Card */}
          <div
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className="relative w-full rounded-t-2xl shadow-2xl p-4 sm:p-5 border-t border-border bg-card text-card-foreground max-h-[85vh] overflow-y-auto overscroll-y-contain pb-24 animate-in slide-in-from-bottom duration-200 z-10"
          >
            {/* Sheet Handle */}
            <div className="w-12 h-1 bg-muted-foreground/30 rounded-full mx-auto mb-3" />

            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-border mb-3.5">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-primary" />
                <div>
                  <h3 className="font-semibold text-xs text-foreground leading-tight">Kontrol Peta</h3>
                  <span className="text-[10px] text-muted-foreground leading-tight">
                    Layer, basemap, dan parameter monitoring
                  </span>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onCloseMobileSheet}
                className="size-11 text-muted-foreground hover:text-foreground"
                aria-label="Tutup Kontrol Peta"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            {/* Content */}
            {renderControlContent()}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
