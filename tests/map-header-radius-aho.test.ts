import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { shouldDrawV1Radius } from "../lib/map/v1-radius";

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

test("V1 radius is drawn for the focused earthquake at any zoom", () => {
  assert.equal(shouldDrawV1Radius("eq-1", "eq-1", 4), true);
});

test("other earthquakes get their radius only from zoom 7", () => {
  assert.equal(shouldDrawV1Radius("eq-2", "eq-1", 6), false);
  assert.equal(shouldDrawV1Radius("eq-2", null, 5), false);
  assert.equal(shouldDrawV1Radius("eq-2", "eq-1", 7), true);
});

test("map radius uses the incident token, not a hardcoded red", () => {
  const inner = read("components/map/map-inner.tsx");
  assert.match(inner, /shouldDrawV1Radius\(eq\.id, selectedEarthquakeId, currentZoom\)/);
  assert.match(inner, /resolveCssColor\("--incident-red"/);
  assert.doesNotMatch(inner, /color: "#dc2626"/);
});

test("header quake chip follows the national assessment, title stays on one line", () => {
  const page = read("app/(siaga)/monitoring/page.tsx");
  assert.match(page, /headerQuakeStatus = focusQuake/);
  assert.match(page, /HEADER_TONE_CLASS\[headerQuakeStatus\.tone\]/);
  assert.doesNotMatch(page, /text-red-600 dark:text-red-400 bg-red-500\/10/);
  assert.match(page, /hidden xl:inline whitespace-nowrap[^"]*">\s*Peta Monitoring/);
});

test("AHO section times out and offers a retry", () => {
  const panel = read("components/map/location-detail-panel.tsx");
  assert.match(panel, /const AHO_TIMEOUT_MS = 10_000;/);
  assert.match(panel, /Data tiket AHO belum bisa dimuat/);
  assert.match(panel, /setAhoAttempt\(\(n\) => n \+ 1\)/);
  assert.match(panel, />\s*Coba lagi\s*</);
});
