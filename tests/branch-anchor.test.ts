import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { branchAnchor, splitBranchRegions, type LatLng } from "../lib/map/branch-anchor";
import { aggregateBranchRegions, branchRegionLabel } from "../lib/map/branch-regions";

const masterStores = () =>
  fs
    .readFileSync("data/stores-master.csv", "utf8")
    .split(/\r?\n/)
    .slice(1)
    .map((l) => ({ cabang: l.split(",")[0], m: l.match(/"?(-?\d+\.\d+)[ ,]+(-?\d+\.\d+)"?\s*$/) }))
    .filter((r): r is { cabang: string; m: RegExpMatchArray } => !!r.m)
    .map((r) => ({ cabang: r.cabang, latitude: Number(r.m[1]), longitude: Number(r.m[2]) }));

test("branch dot sits on a real store nearest the median", () => {
  const pts: LatLng[] = [[-7.45, 112.70], [-7.30, 112.75], [-7.29, 112.79], [-0.86, 134.07], [-10.16, 123.6]];
  assert.deepEqual(branchAnchor(pts), [-7.29, 112.79]);
  assert.equal(branchAnchor([]), null);
});

test("far-apart stores of one branch form separate regions, largest first", () => {
  const pts: LatLng[] = [[-7.4, 112.7], [-7.3, 112.8], [-1.2, 116.9], [-0.86, 134.07], [-0.9, 134.0]];
  const regions = splitBranchRegions(pts, (p) => p);
  assert.deepEqual(regions.map((r) => r.length), [2, 2, 1]);
  assert.deepEqual(splitBranchRegions([[-6.9, 107.6], [-6.2, 106.8]] as LatLng[], (p) => p).length, 1);
});

test("store master: only spread-out branches are split, each dot on its own region", () => {
  const dots = aggregateBranchRegions(masterStores(), (cabang, stores, info) => ({ cabang, total: stores.length, ...info }));
  const split = [...new Set(dots.filter((d) => d.region).map((d) => d.cabang))].sort();
  assert.deepEqual(split, ["CIKOKOL", "SIDOARJO"]);

  const sidoarjo = dots.filter((d) => d.cabang === "SIDOARJO");
  assert.deepEqual(sidoarjo.map((d) => d.total), [582, 215, 137, 66]);
  const main = sidoarjo[0];
  assert.ok(main.latitude > -7.6 && main.latitude < -7.1 && main.longitude > 112.5 && main.longitude < 113);
  assert.ok(main.bounds.east < 115, "main region focus stays in East Java");
  assert.equal(branchRegionLabel({ cabang: main.cabang, region: sidoarjo[1].region }), "SIDOARJO · wilayah 2/4");
  assert.equal(branchRegionLabel({ cabang: "BANDUNG" }), "BANDUNG");
});
