import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

test("layout no longer renders StoreDetailSheet", () => {
  assert.doesNotMatch(read("app/(siaga)/layout.tsx"), /StoreDetailSheet/);
});

test("panel renders weather for stores", () => {
  const panel = read("components/map/location-detail-panel.tsx");
  assert.match(panel, /import \{ StoreWeatherSection \} from "\.\/store-weather-section"/);
  assert.match(panel, /<StoreWeatherSection\b/);
});

test("panel keeps AHO and PIC sections", () => {
  const panel = read("components/map/location-detail-panel.tsx");
  assert.match(panel, /Tiket AHO Aktif/);
  assert.match(panel, /Penanggung Jawab Toko/);
});

test("panel shows store ownership label", () => {
  assert.match(read("components/map/location-detail-panel.tsx"), /getStoreOwnershipLabel\(/);
});

test("weather section handles failure", () => {
  assert.match(read("components/map/store-weather-section.tsx"), /Data cuaca belum bisa dimuat/);
});
