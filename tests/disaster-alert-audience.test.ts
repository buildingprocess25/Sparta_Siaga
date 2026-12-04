import assert from "node:assert/strict";
import test from "node:test";
import { isAlertForViewer } from "../lib/disaster-alert-audience";

test("popup gempa hanya untuk cabang terdampak, HO, dan System Admin", () => {
  const bmsBandung = { scope: "BRANCH", businessRole: "bms", branch: "Bandung", branchCode: "G004" };
  assert.equal(isAlertForViewer(bmsBandung, "BANDUNG"), true);
  assert.equal(isAlertForViewer(bmsBandung, "G004"), true);
  assert.equal(isAlertForViewer(bmsBandung, "GORONTALO"), false);
  assert.equal(isAlertForViewer(bmsBandung, "NASIONAL"), true);
  assert.equal(isAlertForViewer(bmsBandung, null), true);

  assert.equal(isAlertForViewer({ scope: "HO", businessRole: "gm_ho" }, "GORONTALO"), true);
  assert.equal(isAlertForViewer({ businessRole: "ho_admin", branch: "HEAD OFFICE" }, "GORONTALO"), true);
  assert.equal(isAlertForViewer({ systemRole: "ADMIN" }, "GORONTALO"), true);
  assert.equal(isAlertForViewer(null, "GORONTALO"), false);
});

test("email uji dialihkan ke satu alamat dan subjek menyebut penerima asli", async () => {
  const { redirectForTesting } = await import("../lib/email-service");
  assert.deepEqual(redirectForTesting("dc.bandung@alfamart.co.id", "Gempa M 5.1", undefined), {
    to: "dc.bandung@alfamart.co.id",
    subject: "Gempa M 5.1",
  });
  assert.deepEqual(redirectForTesting("dc.bandung@alfamart.co.id", "Gempa M 5.1", "uji@example.com"), {
    to: "uji@example.com",
    subject: "[UJI, aslinya ke dc.bandung@alfamart.co.id] Gempa M 5.1",
  });
});
