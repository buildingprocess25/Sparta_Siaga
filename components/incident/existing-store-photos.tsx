"use client";

import React, { useEffect, useState } from "react";
import { Store, Maximize2 } from "lucide-react";
import { withAppBasePath } from "@/lib/app-base-path";
import { EXISTING_PHOTOS_COMING_SOON } from "@/lib/store-existing-photos/naming";

interface ExistingPhoto {
  id: string;
  label: string;
  url: string;
}

interface ExistingPhotosResponse {
  applicable: boolean;
  storeCode: string | null;
  photos: ExistingPhoto[];
}

/**
 * General documentation of the store in its normal state, from the STORE PHOTOS archive in Drive.
 * Not a before/after pair for the damage: the damaged part may have no existing photo at all.
 */
export function ExistingStorePhotos({
  reportId,
  onPreview,
  compact = false,
}: {
  reportId: string;
  /** Without it, a photo opens in a new tab, like the inspection evidence in the review modals. */
  onPreview?: (photo: { url: string; title: string }) => void;
  /** Small thumbnails for review windows, where the decision buttons sit below the photos. */
  compact?: boolean;
}) {
  const [data, setData] = useState<ExistingPhotosResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setFailed(false);
    fetch(withAppBasePath(`/api/incidents/${encodeURIComponent(reportId)}/existing-photos`))
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((json: ExistingPhotosResponse) => !cancelled && setData(json))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [reportId]);

  // DC and other facilities have no store photo folder.
  if (data && !data.applicable) return null;

  return (
    <div
      className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 ${
        compact ? "p-4 space-y-3" : "p-5 space-y-4"
      }`}
    >
      <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-2">
            <Store className="w-4 h-4 text-slate-500" />
            Foto Existing Toko{data?.storeCode ? ` (${data.storeCode})` : ""}
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Dokumentasi kondisi normal toko dari arsip STORE PHOTOS.
          </p>
        </div>
        {data && data.photos.length > 0 && (
          <span className="shrink-0 whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {data.photos.length} Foto
          </span>
        )}
      </div>

      {!data && !failed && <p className="text-xs text-slate-500">Memuat foto existing...</p>}
      {failed && <p className="text-xs text-slate-500">Foto existing toko tidak dapat dimuat.</p>}
      {data && data.photos.length === 0 && (
        <p className="text-xs text-slate-500">{EXISTING_PHOTOS_COMING_SOON}</p>
      )}

      {data && data.photos.length > 0 && (
        <div className={compact ? "grid grid-cols-3 sm:grid-cols-5 gap-2" : "grid grid-cols-2 md:grid-cols-4 gap-3.5"}>
          {data.photos.map((photo) => (
            <PhotoTile
              key={photo.id}
              compact={compact}
              href={onPreview ? undefined : photo.url}
              onClick={onPreview ? () => onPreview({ url: photo.url, title: photo.label }) : undefined}
            >
              <div className={`relative aspect-4/3 rounded-lg overflow-hidden bg-slate-200 dark:bg-slate-800 ${compact ? "mb-1" : "mb-2"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.url} alt={photo.label} loading="lazy" className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-slate-950/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                  <Maximize2 className="w-5 h-5" />
                </div>
              </div>
              <span
                className={`block font-bold text-slate-800 dark:text-slate-200 ${
                  compact ? "text-[11px] leading-tight line-clamp-1" : "text-xs line-clamp-2"
                }`}
                title={photo.label}
              >
                {photo.label}
              </span>
            </PhotoTile>
          ))}
        </div>
      )}
    </div>
  );
}

function PhotoTile({
  href,
  onClick,
  compact,
  children,
}: {
  href?: string;
  onClick?: () => void;
  compact: boolean;
  children: React.ReactNode;
}) {
  const className = `group block text-left bg-slate-50 dark:bg-slate-950/40 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-400 focus-visible:outline-2 focus-visible:outline-blue-500 transition-colors ${
    compact ? "p-1.5" : "p-2.5"
  }`;
  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={className}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className={className}>
      {children}
    </button>
  );
}
