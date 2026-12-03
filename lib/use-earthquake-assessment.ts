"use client";

import { useEffect, useState } from "react";
import { withAppBasePath } from "@/lib/app-base-path";
import {
  summarizeEarthquakeAssessment,
  type EarthquakeAssessmentSummary,
} from "@/lib/earthquake-dashboard-status";

const REFRESH_MS = 60_000;

/** V1 + MMI outcome for one earthquake, refreshed while the 10-minute decision window may still be open. */
export function useEarthquakeAssessment(quakeId: string | null | undefined): EarthquakeAssessmentSummary {
  const [summary, setSummary] = useState<EarthquakeAssessmentSummary>(() => summarizeEarthquakeAssessment(undefined));

  useEffect(() => {
    setSummary(summarizeEarthquakeAssessment(undefined));
    if (!quakeId) return;
    const controller = new AbortController();
    const load = () =>
      fetch(withAppBasePath(`/api/earthquakes/${encodeURIComponent(quakeId)}/assessment`), {
        cache: "no-store",
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((payload) => {
          if (payload?.data) setSummary(payload.data);
        })
        .catch(() => {});
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [quakeId]);

  return summary;
}
