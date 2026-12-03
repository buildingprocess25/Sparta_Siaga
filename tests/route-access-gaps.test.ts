import test from "node:test";
import assert from "node:assert/strict";
import { closeDbPool } from "../lib/db";
import { signSession } from "../lib/jwt";
import { getAccessTokenCookieName } from "../lib/session-config";
import { POST as expirationPost } from "../app/api/incidents/expiration/route";
import { GET as distributionsGet } from "../app/api/incidents/[id]/distributions/route";
import { POST as instructionsPost } from "../app/api/incidents/[id]/instructions/route";

const ENV = {
  NODE_ENV: "production",
  APP_ENV: "production",
  SPARTA_ENVIRONMENT: "production",
  NEXT_PUBLIC_SPARTA_ENVIRONMENT: "production",
  DATABASE_URL: "postgresql://siaga_app:pass@127.0.0.1:5432/siaga?sslmode=disable",
  JWT_SECRET: "route-access-gaps-test-secret-min-32-chars",
  SPARTA_INTERNAL_WORKER_SECRET: "route-access-gaps-worker-secret-32chars",
};

const manualSidoarjoReport = {
  id: "LAP-MAN-001",
  date: "2026-12-01",
  disaster_type: "flood",
  report_origin: "manual",
  tkp_type: "toko",
  store_id: "T001",
  store_name: "Toko Sidoarjo",
  branch: "SIDOARJO",
  status: "pending_confirmation",
  progress: 0,
  verification: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

const user = (id: string, role: string, scope: "BRANCH" | "HO", branch: string | null) => ({
  id,
  nik: id,
  name: id,
  email: `${id}@example.test`,
  system_role: "USER",
  business_role: role,
  scope,
  branch,
  status: "ACTIVE",
  source: "LOCAL",
  token_version: 1,
  created_at: "2026-11-30T00:00:00Z",
  updated_at: "2026-11-30T00:00:00Z",
});

async function withMocks<T>(userRow: Record<string, unknown> | null, fn: () => Promise<T>): Promise<T> {
  const backup = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
  Object.assign(process.env, ENV);
  const query = async (sql: string) => {
      if (sql.includes("FROM incidents")) return { rows: [manualSidoarjoReport], rowCount: 1 };
      if (sql.includes("FROM users") && userRow) return { rows: [userRow], rowCount: 1 };
      if (sql.includes("FROM role_permissions")) {
        return { rows: [{ business_role: "gm_ho", permission_key: "MANAGEMENT_INSTRUCTION_CREATE", effect: "ALLOW" }], rowCount: 1 };
      }
    return { rows: [], rowCount: 0 };
  };
  (globalThis as Record<string, unknown>).isolatedPool = {
    query,
    connect: async () => ({ query, release: () => {} }),
    end: async () => {},
  };
  try {
    return await fn();
  } finally {
    await closeDbPool().catch(() => {});
    (globalThis as Record<string, unknown>).isolatedPool = undefined;
    for (const [k, v] of Object.entries(backup)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

async function cookieFor(id: string) {
  return `${getAccessTokenCookieName()}=${await signSession({ id, nik: id, systemRole: "USER", v: 1 })}`;
}

const params = { params: Promise.resolve({ id: manualSidoarjoReport.id }) };

test("production lifecycle endpoint refuses a simulated clock", async () => {
  await withMocks(null, async () => {
    const res = await expirationPost(
      new Request("https://siaga.test/api/incidents/expiration", {
        method: "POST",
        headers: { authorization: `Bearer ${ENV.SPARTA_INTERNAL_WORKER_SECRET}`, "content-type": "application/json" },
        body: JSON.stringify({ simulatedNow: "2030-01-01T00:00:00Z" }),
      })
    );
    assert.equal(res.status, 403);
    assert.equal((await res.json()).code, "SIMULATED_CLOCK_FORBIDDEN");
  });
});

test("distribution records need a session and the report's branch", async () => {
  await withMocks(user("bmc_bandung", "bmc", "BRANCH", "BANDUNG"), async () => {
    const anonymous = await distributionsGet(new Request("https://siaga.test/api/incidents/LAP-MAN-001/distributions"), params);
    assert.equal(anonymous.status, 401);

    const otherBranch = await distributionsGet(
      new Request("https://siaga.test/api/incidents/LAP-MAN-001/distributions", { headers: { cookie: await cookieFor("bmc_bandung") } }),
      { params: Promise.resolve({ id: manualSidoarjoReport.id }) }
    );
    assert.equal(otherBranch.status, 403);
  });
});

test("HO cannot instruct on a manual report BnM has not confirmed", async () => {
  await withMocks(user("gm_ho_01", "gm_ho", "HO", null), async () => {
    const res = await instructionsPost(
      new Request("https://siaga.test/api/incidents/LAP-MAN-001/instructions", {
        method: "POST",
        headers: { cookie: await cookieFor("gm_ho_01"), "content-type": "application/json" },
        body: JSON.stringify({ instruction_text: "Segera cek lokasi" }),
      }),
      params
    );
    assert.equal(res.status, 403);
    assert.match((await res.json()).error, /tidak berhak mengakses laporan ini/);
  });
});
