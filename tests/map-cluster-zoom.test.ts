import test from "node:test";
import assert from "node:assert/strict";
import { getClusterZoomTarget } from "../lib/map/cluster-zoom";

test("bounds for spread stores", () => {
  const target = getClusterZoomTarget(
    [
      { latitude: -2.85, longitude: 104.33 },
      { latitude: -2.95, longitude: 104.4 },
    ],
    10
  );
  assert.deepEqual(target, {
    kind: "bounds",
    bounds: [
      [-2.95, 104.33],
      [-2.85, 104.4],
    ],
  });
});

test("center fallback when every store shares one coordinate", () => {
  const point = { latitude: -5.2455, longitude: 104.4688 };
  const target = getClusterZoomTarget([point, point, point], 10);
  assert.deepEqual(target, { kind: "center", lat: -5.2455, lng: 104.4688, zoom: 13 });
});

test("center zoom is capped at 18", () => {
  const target = getClusterZoomTarget([{ latitude: -6.2, longitude: 106.8 }], 17);
  assert.deepEqual(target, { kind: "center", lat: -6.2, lng: 106.8, zoom: 18 });
});

test("empty input throws", () => {
  assert.throws(() => getClusterZoomTarget([], 10));
});
