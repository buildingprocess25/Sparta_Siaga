import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

test("WhatsApp distribution never logs an invented phone number", () => {
  const source = read("lib/distribution-service.ts");
  assert.doesNotMatch(source, /\+628000000/);
  assert.doesNotMatch(source, /mockWaRecipient/);
  assert.match(source, /WHATSAPP_NOT_CONFIGURED_RECIPIENT = "WhatsApp belum dikonfigurasi"/);
  assert.match(source, /channel: "whatsapp",\s*recipient: WHATSAPP_NOT_CONFIGURED_RECIPIENT,\s*status: "not_configured"/);
});

test("notification center carries no fabricated earthquake popup", () => {
  const source = read("components/notifications/notification-center-sheet.tsx");
  assert.doesNotMatch(source, /handleTestDesktopPopup/);
  assert.doesNotMatch(source, /ESC-SID-9912/);
  assert.doesNotMatch(source, /Gempa M5\.6/);
});

test("simulation and testing-mode controls stay behind the server's allowed flag", () => {
  const modal = read("components/settings/system-settings-modal.tsx");
  assert.match(modal, /isAdmin && simulationAllowed && \(/);
  assert.match(modal, /activeTab === "testing" && isAdmin && simulationAllowed && \(/);
  assert.match(read("app/api/simulation/status/route.ts"), /if \(!allowed\) \{\s*return NextResponse\.json\(\{\s*allowed: false/);
});
