import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BranchMapCard } from "../components/map/branch-map-card";
import { getBranchFlagIconOptions } from "../components/map/map-marker-icons";
import type { QuakeCardStatus } from "../lib/earthquake-dashboard-status";

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

const branch = {
  cabang: "LAMPUNG",
  latitude: -5.4,
  longitude: 105.2,
  totalStores: 898,
  dangerCount: 3,
  warningCount: 5,
  storesWithTickets: 42,
  totalTickets: 57,
  percentage: 4.68,
};
const red: QuakeCardStatus = { tone: "red", label: "3 toko perlu diperiksa", detail: "", count: 3 };
const noop = () => {};

test("event variant shows status text and counts", () => {
  const html = renderToStaticMarkup(<BranchMapCard branch={branch} status={red} mode="event" onFocus={noop} />);
  assert.match(html, /3 toko perlu diperiksa/);
  assert.match(html, /incident-red/);
  for (const label of ["Total toko", "Prioritas pantau", "Perlu perhatian"]) assert.match(html, new RegExp(label));
});

test("AHO variant shows tickets and percentage", () => {
  const html = renderToStaticMarkup(<BranchMapCard branch={branch} status={null} mode="aho" onFocus={noop} />);
  assert.match(html, /Toko bertiket AHO/);
  assert.match(html, /4,7%/);
  assert.match(html, /Total tiket aktif/);
  assert.doesNotMatch(html, /Prioritas pantau/);
});

test("store variant shows the total only", () => {
  const html = renderToStaticMarkup(<BranchMapCard branch={branch} status={null} mode="store" onFocus={noop} />);
  assert.match(html, /Total toko/);
  assert.doesNotMatch(html, /Prioritas pantau|Toko bertiket AHO/);
});

test("focus button text and theme tokens", () => {
  const html = renderToStaticMarkup(<BranchMapCard branch={branch} status={red} mode="event" onFocus={noop} onClose={noop} />);
  assert.match(html, />Fokus ke Cabang Ini</);
  assert.doesNotMatch(html, /Perbesar Peta/);
  assert.match(html, /bg-card/);
  assert.doesNotMatch(html, /bg-white/);
  assert.match(html, /aria-label="Tutup"/);
});

test("branch marker colour comes from status, dot variant has no label", () => {
  const pill = getBranchFlagIconOptions(branch, false, { tone: "red", variant: "pill" });
  assert.match(pill.html, /bg-incident-red/);
  assert.match(pill.html, /LAMPUNG/);
  const dot = getBranchFlagIconOptions(branch, false, { tone: "green", variant: "dot" });
  assert.match(dot.html, /sparta-branch-dot/);
  assert.doesNotMatch(dot.html, />LAMPUNG</);
  const neutral = getBranchFlagIconOptions(branch, false, { variant: "pill" });
  assert.doesNotMatch(neutral.html, /incident-red|incident-amber/, "radius counts alone must not colour the marker");
});

test("branch side panel is gone", () => {
  const panel = read("components/map/location-detail-panel.tsx");
  assert.doesNotMatch(panel, /Agregasi Cabang|Fokus ke Cabang Ini \(Perbesar Peta\)/);
  assert.doesNotMatch(read("app/(siaga)/monitoring/page.tsx"), /setSelectedBranch/);
});

test("map renders branch cards and one detail at a time", () => {
  const inner = read("components/map/map-inner.tsx");
  assert.match(inner, /<BranchPopupContent/);
  assert.match(inner, /getBranchMarkerVariant\(/);
  assert.doesNotMatch(inner, /Klik untuk ringkasan/);
  assert.match(inner, /map\.on\("popupopen"/);
  assert.match(inner, /if \(selectedStoreId\) map\.closePopup\(\)/);
});

test("quake and flood popups use the shared frame", () => {
  const inner = read("components/map/map-inner.tsx");
  assert.ok((inner.match(/<MapCardFrame/g) ?? []).length >= 2, "flood and quake cards use MapCardFrame");
  assert.match(inner, /Apa itu V1\?/);
  assert.match(inner, /<details[\s\S]{0,400}Radius V1 adalah batas pencarian awal/);
  assert.doesNotMatch(inner, /bg-blue-600 hover:bg-blue-700/);
});
