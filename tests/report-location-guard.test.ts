import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { lookupReportLocation } from "../lib/report-location-guard";

type Row = Record<string, unknown>;

function fakeDb(stores: Row[], facilities: Row[]) {
  const calls: string[] = [];
  return {
    calls,
    async query(sql: string, args: unknown[] = []) {
      calls.push(sql);
      const key = String(args[0]);
      if (/FROM stores/i.test(sql)) {
        return { rows: stores.filter((s) => s.kode_toko === key || String(s.id) === key) };
      }
      if (/FROM facilities/i.test(sql)) {
        return { rows: facilities.filter((f) => String(f.id) === key || f.code === key) };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
}

const stores = [{ id: 7, kode_toko: "1VN3", cabang: "LAMPUNG", branch_code: "LPG" }];
const facilities = [{ id: "42", code: "DC-PLB", branch_id: "PALEMBANG" }];

test("store is found by kode_toko and returns its master branch", async () => {
  const found = await lookupReportLocation(fakeDb(stores, facilities), "STORE", "1VN3", { includeBranchCode: true });
  assert.deepEqual(found, { kind: "STORE", id: "1VN3", branch: "LAMPUNG", branchCode: "LPG" });
});

test("unknown store returns null", async () => {
  assert.equal(await lookupReportLocation(fakeDb(stores, facilities), "STORE", "ZZZZ"), null);
});

test("facility id with FACILITY: prefix is found and returns its master branch", async () => {
  const found = await lookupReportLocation(fakeDb(stores, facilities), "FACILITY", "FACILITY:42");
  assert.deepEqual(found, { kind: "FACILITY", id: "42", branch: "PALEMBANG", branchCode: null });
});

test("a store code sent as a facility is not accepted", async () => {
  assert.equal(await lookupReportLocation(fakeDb(stores, facilities), "FACILITY", "1VN3"), null);
});

test("empty id returns null without querying", async () => {
  const db = fakeDb(stores, facilities);
  assert.equal(await lookupReportLocation(db, "STORE", "  "), null);
  assert.equal(db.calls.length, 0);
});

test("manual report route checks the location against master before creating", () => {
  const route = fs.readFileSync(path.join(process.cwd(), "app/api/incidents/route.ts"), "utf8");
  const post = route.slice(route.indexOf("export async function POST"));
  const lookupAt = post.indexOf("lookupReportLocation(");
  const createAt = post.indexOf("dbCreateIncident(");
  assert.ok(lookupAt > 0, "POST must call lookupReportLocation");
  assert.ok(createAt < 0 || lookupAt < createAt, "lookup must happen before the report is created");
  assert.match(post, /LOCATION_NOT_IN_MASTER/);
  assert.match(post, /LOCATION_BRANCH_MISMATCH/);
});

test("stores.branch_code is not queried while the branch master stage is off (migration 021 not applied)", async () => {
  const db = fakeDb(stores, facilities);
  const found = await lookupReportLocation(db, "STORE", "1VN3", { includeBranchCode: false });
  assert.deepEqual(found, { kind: "STORE", id: "1VN3", branch: "LAMPUNG", branchCode: null });
  assert.doesNotMatch(db.calls[0], /branch_code/);
});
