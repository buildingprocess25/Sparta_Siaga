import assert from "node:assert/strict";
import test from "node:test";
import { inspectionPhotoCaption } from "../lib/inspection-photo-caption";

test("inspection photo caption follows file order and drops blanks", () => {
  const captions = ["  Plafon   gudang retak ", "", 7, "x".repeat(200)];
  assert.equal(inspectionPhotoCaption(captions, 0), "Plafon gudang retak");
  assert.equal(inspectionPhotoCaption(captions, 1), undefined);
  assert.equal(inspectionPhotoCaption(captions, 2), undefined);
  assert.equal(inspectionPhotoCaption(captions, 3)?.length, 120);
  assert.equal(inspectionPhotoCaption(captions, 9), undefined);
  assert.equal(inspectionPhotoCaption("Plafon", 0), undefined);
});
