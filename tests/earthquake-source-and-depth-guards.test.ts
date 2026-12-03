import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getV1Coverage, getV1DepthGroup } from "../lib/earthquake-v1-parameters";
import { isSyntheticEarthquake } from "../lib/earthquake-source-guard";

// B-5: only explicit test/simulation markers count, not substrings inside real place names.
test("real place names that contain uji/demo/test/simul are not treated as synthetic", () => {
  for (const title of [
    "M 5.1 - 12 km SW of Pujiharjo, Indonesia",
    "Pusat gempa di darat 8 km barat daya Demota",
    "M 4.6 - 30 km E of Pantestanu, Indonesia",
    "Gempa dirasakan di Simulue Barat",
  ]) {
    assert.equal(isSyntheticEarthquake({ id: "bmkg-20261202044619", title }), false, title);
  }
});

test("explicit test and simulation markers are still rejected", () => {
  assert.equal(isSyntheticEarthquake({ id: "bmkg-1", title: "SIMULASI Gempa Bumi M 6.0" }), true);
  assert.equal(isSyntheticEarthquake({ id: "bmkg-1", title: "Test event, abaikan" }), true);
  assert.equal(isSyntheticEarthquake({ id: "bmkg-1", title: "Uji coba notifikasi gempa" }), true);
  assert.equal(isSyntheticEarthquake({ id: "bmkg-1", title: "Demo gempa untuk pelatihan" }), true);
  assert.equal(isSyntheticEarthquake({ id: "sim-test-001", title: "Gempa" }), true);
  assert.equal(isSyntheticEarthquake({ id: "p2_test_eq", title: "Gempa" }), true);
  assert.equal(isSyntheticEarthquake({ id: "bmkg-1", title: "Gempa", provider_event_id: "UJI-2026-01" }), true);
});

test("daemon uses the shared synthetic guard", () => {
  const daemon = fs.readFileSync(path.join(process.cwd(), "lib/server-daemon.ts"), "utf8");
  assert.match(daemon, /isSyntheticEarthquake\(/);
  assert.doesNotMatch(daemon, /\/test\|simul\|uji\|demo\/i\.test\(eq\.title\)/);
});

// B-6: an unknown depth must not borrow the 0-10 km group or its radius.
test("unknown or negative depth below M8 has no V1 range", () => {
  for (const depth of [Number.NaN, -5, null as unknown as number, undefined as unknown as number]) {
    const coverage = getV1Coverage(5.3, depth);
    assert.equal(coverage.isCovered, false, String(depth));
    assert.equal(coverage.v1DistanceKm, null, String(depth));
    assert.equal(coverage.depthGroup, "Kedalaman tidak diketahui");
  }
});

test("M8 and above keeps its 250 km range because every depth group is covered", () => {
  const coverage = getV1Coverage(8.1, Number.NaN);
  assert.equal(coverage.isCovered, true);
  assert.equal(coverage.v1DistanceKm, 250);
});

test("known depths keep the exact V1 table", () => {
  assert.equal(getV1Coverage(5.3, 20.5).v1DistanceKm, 50);
  assert.equal(getV1Coverage(4.2, 10).v1DistanceKm, 20);
  assert.equal(getV1DepthGroup(0), "0–10 km");
});

test("UI callers no longer invent a 10 km depth", () => {
  for (const file of [
    "app/(siaga)/alerts/page.tsx",
    "components/disaster/earthquake-list-modal.tsx",
    "components/map/map-inner.tsx",
    "lib/haversine.ts",
    "lib/earthquake-reconciliation.ts",
  ]) {
    assert.doesNotMatch(
      fs.readFileSync(path.join(process.cwd(), file), "utf8"),
      /depthKm \?\? 10\b|depthKm: number = 10\b|depth_km\) \|\| 10\b/,
      file
    );
  }
});
