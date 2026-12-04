import assert from "node:assert/strict";
import test from "node:test";
import { getEmailConfig } from "../lib/runtime-config";
import { buildEmailTransportOptions } from "../lib/email-service";

const google = {
  GOOGLE_CLIENT_ID: "client-id",
  GOOGLE_CLIENT_SECRET: "client-secret",
  GOOGLE_REFRESH_TOKEN: "refresh-token",
};

test("GMAIL_USER + token Google: kirim lewat Gmail OAuth seperti SPARTA Maintenance", () => {
  const email = getEmailConfig(
    { EMAIL_NOTIFICATIONS_ENABLED: "true", GMAIL_USER: "building_development@sat.co.id", EMAIL_REDIRECT_TO: "Uji@Example.com", ...google } as any,
    "production"
  );
  assert.equal(email.smtpHost, "smtp.gmail.com");
  assert.equal(email.smtpFrom, "SPARTA Siaga <building_development@sat.co.id>");
  assert.equal(email.redirectAllTo, "uji@example.com", "EMAIL_REDIRECT_TO dari Maintenance juga diterima");
  const options: any = buildEmailTransportOptions(email);
  assert.equal(options.service, "gmail");
  assert.deepEqual(options.auth, {
    type: "OAuth2",
    user: "building_development@sat.co.id",
    clientId: "client-id",
    clientSecret: "client-secret",
    refreshToken: "refresh-token",
  });
});

test("tanpa EMAIL_NOTIFICATIONS_ENABLED=true tidak ada email yang dikirim", () => {
  const email = getEmailConfig({ GMAIL_USER: "a@b.c", ...google } as any, "production");
  assert.equal(buildEmailTransportOptions(email), null);
});

test("GMAIL_USER tanpa token Google tidak dianggap terkonfigurasi", () => {
  const email = getEmailConfig({ EMAIL_NOTIFICATIONS_ENABLED: "true", GMAIL_USER: "a@b.c" } as any, "production");
  assert.equal(email.smtpHost, undefined);
  assert.equal(buildEmailTransportOptions(email), null);
});

test("SMTP biasa tetap jalan seperti sebelumnya", () => {
  const email = getEmailConfig(
    { EMAIL_NOTIFICATIONS_ENABLED: "true", SMTP_HOST: "smtp.example.com", SMTP_USER: "u", SMTP_PASS: "p" } as any,
    "production"
  );
  const options: any = buildEmailTransportOptions(email);
  assert.equal(options.host, "smtp.example.com");
  assert.deepEqual(options.auth, { user: "u", pass: "p" });
  assert.equal(email.smtpFrom, "SPARTA Siaga <siaga@sparta-alfamart.web.id>");
});
