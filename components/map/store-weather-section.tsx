"use client";

import { useCallback, useEffect, useState } from "react";
import { Calendar, Droplets, RefreshCw, Sun, Wind } from "lucide-react";
import type { WeatherResponse } from "@/types/weather";
import { withAppBasePath } from "@/lib/app-base-path";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface StoreWeatherSectionProps {
  latitude: number;
  longitude: number;
  storeId?: string;
  storeName?: string;
}

const WEATHER_TIMEOUT_MS = 10_000;

type WeatherState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: WeatherResponse };

export function StoreWeatherSection({ latitude, longitude, storeId, storeName }: StoreWeatherSectionProps) {
  const [state, setState] = useState<WeatherState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      setState({ status: "error" });
      return;
    }
    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => controller.abort(), WEATHER_TIMEOUT_MS);
    const onTimeout = () => {
      timedOut = true;
    };
    controller.signal.addEventListener("abort", onTimeout);
    setState({ status: "loading" });
    const params = new URLSearchParams({ lat: String(latitude), lon: String(longitude) });
    if (storeId) params.set("id", storeId);
    if (storeName) params.set("name", storeName);

    fetch(withAppBasePath(`/api/weather?${params.toString()}`), { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`Weather request failed (${res.status})`);
        return res.json();
      })
      .then((data: WeatherResponse) => {
        // The service answers 200 with placeholder values when Open-Meteo is down; never show those as a forecast.
        if (data?.current && Array.isArray(data.daily) && !data.isFallback) setState({ status: "ready", data });
        else setState({ status: "error" });
      })
      .catch(() => {
        if (controller.signal.aborted && !timedOut) return;
        setState({ status: "error" });
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      controller.signal.removeEventListener("abort", onTimeout);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [latitude, longitude, storeId, storeName, attempt]);

  return (
    <Card>
      <CardHeader className="p-3 pb-2 flex-row items-center justify-between space-y-0">
        <div className="flex items-center gap-1.5">
          <Sun className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
          <CardTitle className="text-xs">Prakiraan Cuaca</CardTitle>
        </div>
        <span className="text-[10px] text-muted-foreground">Open-Meteo</span>
      </CardHeader>
      <CardContent className="p-3 pt-0 space-y-2 text-xs">
        {state.status === "loading" && (
          <div className="space-y-2" role="status" aria-label="Memuat data cuaca">
            <Skeleton className="h-12 w-full motion-reduce:animate-none" />
            <Skeleton className="h-20 w-full motion-reduce:animate-none" />
          </div>
        )}

        {state.status === "error" && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/40 p-2.5">
            <span className="text-muted-foreground">Data cuaca belum bisa dimuat</span>
            <Button variant="outline" size="sm" onClick={retry} className="h-11 lg:h-7 gap-1 text-xs">
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              Coba lagi
            </Button>
          </div>
        )}

        {state.status === "ready" && <WeatherDetails data={state.data} />}
      </CardContent>
    </Card>
  );
}

function WeatherDetails({ data }: { data: WeatherResponse }) {
  const { current, daily } = data;
  return (
    <>
      <div className="flex items-center justify-between rounded-md border border-border bg-background p-2.5">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-lg font-semibold text-foreground">{current.temperature ?? "--"}°C</span>
          <div>
            <p className="font-medium text-foreground">{current.weatherDescription || "-"}</p>
            <p className="text-[10px] text-muted-foreground">Terasa seperti {current.apparentTemperature ?? "--"}°C</p>
          </div>
        </div>
        <div className="space-y-0.5 text-right text-[11px] text-muted-foreground">
          <div className="flex items-center justify-end gap-1">
            <Droplets className="w-3 h-3" aria-hidden="true" />
            <span>
              {current.humidity ?? 0}%{current.precipitation ? ` (${current.precipitation} mm)` : ""}
            </span>
          </div>
          <div className="flex items-center justify-end gap-1">
            <Wind className="w-3 h-3" aria-hidden="true" />
            <span>{current.windSpeed ?? 0} km/h</span>
          </div>
        </div>
      </div>

      {current.floodWarning && (
        <div className="flex items-start gap-2 rounded-md border border-sky-500/30 bg-sky-500/10 p-2.5 text-sky-900 dark:text-sky-200">
          <Droplets className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">Waspada potensi banjir atau hujan lebat</p>
            <p className="text-[11px] mt-0.5">Curah hujan {current.precipitation ?? 0} mm/jam.</p>
          </div>
        </div>
      )}

      {daily.length > 0 && (
        <div className="space-y-1 pt-1">
          <div className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
            <Calendar className="w-3 h-3" aria-hidden="true" />
            <span>7 hari ke depan</span>
          </div>
          <ul className="max-h-48 space-y-1 overflow-y-auto pr-0.5">
            {daily.map((day) => (
              <li
                key={day.date}
                className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1.5"
              >
                <span className="w-20 truncate text-muted-foreground">
                  {new Date(day.date).toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" })}
                </span>
                <span className="flex-1 truncate text-foreground">{day.weatherDescription}</span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {day.tempMax}° / {day.tempMin}° · {day.precipitationProbability}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
