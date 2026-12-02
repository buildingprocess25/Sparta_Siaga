import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LocationDetailPanel } from "../components/map/location-detail-panel";
import { fetchStoreWeather } from "../lib/weather-service";
import type { Store } from "../types/store";

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

const baseStore: Store = {
  id: "s1",
  kode_toko: "T001",
  nama_toko: "Toko uji",
  cabang: "LAMPUNG",
  alamat: "Jl. Uji",
  latitude: -5.2,
  longitude: 104.4,
  status: "MONITOR",
};

const quake = { latitude: -8.4, longitude: 116.1, magnitude: 4.1, title: "Gempa uji" };

test("mobile panel close button meets the 44px tap target", () => {
  const html = renderToStaticMarkup(<LocationDetailPanel location={baseStore} onClose={() => {}} isMobile />);
  const closeButton = html.match(/<button[^>]*aria-label="Tutup panel detail"[^>]*>/)?.[0] ?? "";
  assert.match(closeButton, /class="[^"]*\bsize-11\b/);
});

test("mobile map controls close button meets the 44px tap target", () => {
  assert.match(read("components/map/map-controls.tsx"), /className="size-11[^"]*"\s+aria-label="Tutup Kontrol Peta"/);
});

test("weather fallback is flagged so the UI never shows it as real data", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error("upstream down");
  }) as typeof fetch;
  try {
    const result = await fetchStoreWeather("s-fallback", "Toko", -1.234, 101.234);
    assert.equal(result.isFallback, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("weather section treats fallback data and slow responses as a failure", () => {
  const source = read("components/map/store-weather-section.tsx");
  assert.match(source, /data\.isFallback/);
  assert.match(source, /setTimeout\(\(\) => controller\.abort\(\)/);
});

test("Terapkan button uses the primary foreground token", () => {
  assert.doesNotMatch(read("app/(siaga)/monitoring/page.tsx"), /bg-primary[^"]*text-white/);
});

test("no epicentre distance for a store without coordinates", () => {
  const store = { ...baseStore, latitude: null as unknown as number, longitude: Number.NaN };
  const html = renderToStaticMarkup(
    <LocationDetailPanel location={store} onClose={() => {}} locationMode="event" currentEarthquake={quake} />
  );
  assert.doesNotMatch(html, /Jarak dari Episentrum/);
  assert.doesNotMatch(html, /NaN/);
});

test("ownership shows Belum diketahui when fr_type is empty", () => {
  const html = renderToStaticMarkup(<LocationDetailPanel location={{ ...baseStore, fr_type: undefined }} onClose={() => {}} />);
  assert.match(html, />Belum diketahui</);
});

test("mobile store panel backdrop matches the controls sheet (no blur, navy tint)", () => {
  const html = renderToStaticMarkup(<LocationDetailPanel location={baseStore} onClose={() => {}} isMobile />);
  assert.doesNotMatch(html, /backdrop-blur/);
  assert.match(html, /fixed inset-0 bg-sidebar\/60/);
});

test("monitoring page has no misindented lines left from the cluster removal", () => {
  const page = read("app/(siaga)/monitoring/page.tsx");
  assert.doesNotMatch(page, /\n {24}const fac = facilityByStoreId\.get\(store\.id\);/);
  assert.doesNotMatch(page, /\n {24}setSelectedBranch\(branch\);/);
});

test("store panel offers a copy-coordinates button when coordinates exist", () => {
  const withCoords = renderToStaticMarkup(<LocationDetailPanel location={baseStore} onClose={() => {}} />);
  assert.match(withCoords, /aria-label="Salin koordinat"/);
  const noCoords = renderToStaticMarkup(
    <LocationDetailPanel location={{ ...baseStore, latitude: Number.NaN }} onClose={() => {}} />
  );
  assert.doesNotMatch(noCoords, /aria-label="Salin koordinat"/);
});

test("weather retry button is a 44px target below the desktop breakpoint", () => {
  assert.match(read("components/map/store-weather-section.tsx"), /className="h-11 lg:h-7[^"]*"/);
});

test("map fly-to respects prefers-reduced-motion", () => {
  const source = read("components/map/map-inner.tsx");
  const flyController = source.slice(source.indexOf("function MapFlyController"), source.indexOf("function ClusterZoomController"));
  assert.match(flyController, /prefers-reduced-motion: reduce/);
});

test("unused legacy colour aliases are removed", () => {
  assert.doesNotMatch(read("app/globals.css"), /--color-(sparta-navy|sparta-blue|sparta-blue-soft|alfamart-red|alfamart-yellow):/);
});
