import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { NextRequest } from "next/server";
import {
  getAppBasePath,
  normalizeAppBasePath,
  withAppBasePath,
} from "../lib/app-base-path";
import {
  getAccessTokenCookieName,
  getRefreshTokenCookieName,
  getSessionCookieOptions,
  DUMMY_ACCESS_TOKEN_COOKIE,
  DUMMY_REFRESH_TOKEN_COOKIE,
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from "../lib/session-config";
import { validateRuntimeEnvironmentConsistency } from "../lib/runtime-env-consistency.mjs";
import { closeDbPool } from "../lib/db";
import { signSession } from "../lib/jwt";
import { GET as exportPdfRedirectGet } from "../app/api/incidents/[id]/export/pdf/route";
import { proxy } from "../proxy";

const ENV_KEYS = [
  "NODE_ENV",
  "APP_ENV",
  "SPARTA_ENVIRONMENT",
  "SPARTA_DUMMY_MODE",
  "SPARTA_DEV_DATA_MODE",
  "DATABASE_URL",
  "SPARTA_DUMMY_DATABASE_URL",
  "JWT_SECRET",
  "SPARTA_DUMMY_JWT_SECRET",
  "SPARTA_INTERNAL_WORKER_SECRET",
  "PRIVATE_STORAGE_ROOT",
  "SPARTA_DUMMY_PRIVATE_STORAGE_ROOT",
  "NEXT_PUBLIC_APP_BASE_PATH",
  "SPARTA_APP_BASE_PATH",
  "NEXT_PUBLIC_SPARTA_ENVIRONMENT",
  "SPARTA_AUTONOMOUS_WORKER_ENABLED",
] as const;

const ACTUAL_DB_URL = "postgresql://siaga_prod:prodpass@103.127.99.241:5432/siaga?sslmode=require";
const DUMMY_DB_URL = "postgresql://siaga_dummy_app:dummypass@103.127.99.241:5432/siaga_dummy?sslmode=require";
const ACTUAL_JWT = "actual-jwt-secret-only-min-32-characters-ok";
const DUMMY_JWT = "dummy-jwt-secret-only-min-32-characters-ok";

async function withEnv<T>(
  overrides: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>>,
  fn: () => Promise<T>
): Promise<T> {
  const backup: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    backup[key] = process.env[key];
    if (key in overrides) {
      const val = overrides[key];
      if (val === undefined) delete (process.env as Record<string, string | undefined>)[key];
      else (process.env as Record<string, string | undefined>)[key] = val;
    }
  }
  try {
    return await fn();
  } finally {
    await closeDbPool();
    (globalThis as Record<string, unknown>).dummyPool = undefined;
    (globalThis as Record<string, unknown>).isolatedPool = undefined;
    for (const key of ENV_KEYS) {
      if (backup[key] === undefined) delete (process.env as Record<string, string | undefined>)[key];
      else (process.env as Record<string, string | undefined>)[key] = backup[key];
    }
  }
}

function createSwHarness(options: {
  source: string;
  initialCaches?: Record<string, string[]>;
  clientUrls?: string[];
  networkHandler?: (reqUrl: string) => { status: number; body: string };
}) {
  const listeners = new Map<string, Array<(event: any) => void>>();
  const cacheStore = new Map<string, Map<string, any>>();
  for (const [cacheName, entries] of Object.entries(options.initialCaches || {})) {
    const m = new Map<string, any>();
    for (const u of entries) m.set(u, { url: u, status: 200 });
    cacheStore.set(cacheName, m);
  }

  let skipWaitingCalled = false;
  let clientsClaimCalled = false;
  const deletedCaches: string[] = [];
  const clientMessages: Array<{ url: string; message: unknown }> = [];
  const navigatedClients: Array<{ url: string; target: string }> = [];
  const focusedClients: string[] = [];
  const openedWindows: string[] = [];
  const shownNotifications: Array<{ title: string; options: unknown }> = [];

  const mockClients = (options.clientUrls || []).map((url) => ({
    url,
    postMessage(msg: unknown) {
      clientMessages.push({ url, message: msg });
    },
    navigate(target: string) {
      navigatedClients.push({ url, target });
    },
    focus() {
      focusedClients.push(url);
      return Promise.resolve();
    },
  }));

  const context: Record<string, any> = {
    URL,
    Response: class MockResponse {
      body: any;
      status: number;
      headers: Record<string, string>;
      constructor(body: any, init: { status?: number; headers?: Record<string, string> } = {}) {
        this.body = body;
        this.status = init.status ?? 200;
        this.headers = init.headers ?? {};
      }
      clone() {
        return new MockResponse(this.body, { status: this.status, headers: { ...this.headers } });
      }
    },
    caches: {
      async open(name: string) {
        if (!cacheStore.has(name)) cacheStore.set(name, new Map());
        const bucket = cacheStore.get(name)!;
        return {
          async addAll(urls: string[]) {
            for (const u of urls) bucket.set(u, { url: u, status: 200 });
          },
          async put(req: any, res: any) {
            const key = typeof req === "string" ? req : req.url;
            bucket.set(key, res);
          },
        };
      },
      async keys() {
        return Array.from(cacheStore.keys());
      },
      async delete(name: string) {
        deletedCaches.push(name);
        return cacheStore.delete(name);
      },
      async match(req: any) {
        const key = typeof req === "string" ? req : new URL(req.url).pathname;
        for (const bucket of cacheStore.values()) {
          if (bucket.has(key)) return bucket.get(key);
        }
        return undefined;
      },
    },
    fetch: async (req: any) => {
      const url = typeof req === "string" ? req : req.url;
      if (options.networkHandler) {
        const res = options.networkHandler(url);
        return new context.Response(res.body, { status: res.status });
      }
      return new context.Response("ok", { status: 200 });
    },
  };

  const selfObj: Record<string, any> = {
    location: { origin: "https://siaga.sparta-alfamart.web.id" },
    skipWaiting() {
      skipWaitingCalled = true;
      return Promise.resolve();
    },
    clients: {
      claim() {
        clientsClaimCalled = true;
        return Promise.resolve();
      },
      async matchAll() {
        return mockClients;
      },
      openWindow(target: string) {
        openedWindows.push(target);
        return Promise.resolve();
      },
    },
    registration: {
      async showNotification(title: string, opts: unknown) {
        shownNotifications.push({ title, options: opts });
      },
    },
    addEventListener(type: string, fn: (event: any) => void) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type)!.push(fn);
    },
  };
  context.self = selfObj;

  vm.runInNewContext(options.source, context);

  async function dispatchWaitUntil(type: string, extra: Record<string, unknown> = {}) {
    const waitPromises: Promise<unknown>[] = [];
    const ev = {
      ...extra,
      waitUntil(p: Promise<unknown>) {
        waitPromises.push(Promise.resolve(p));
      },
    };
    for (const fn of listeners.get(type) || []) {
      fn(ev);
    }
    await Promise.all(waitPromises);
  }

  function dispatchFetch(request: { url: string; method?: string; mode?: string; referrer?: string }) {
    let respondedWith: Promise<unknown> | null = null;
    const ev = {
      request: {
        method: request.method || "GET",
        mode: request.mode || "cors",
        referrer: request.referrer || "",
        url: request.url,
      },
      respondWith(p: Promise<unknown>) {
        respondedWith = Promise.resolve(p);
      },
    };
    for (const fn of listeners.get("fetch") || []) {
      fn(ev);
    }
    return {
      intercepted: respondedWith !== null,
      responsePromise: respondedWith,
    };
  }

  return {
    cacheStore,
    deletedCaches,
    clientMessages,
    navigatedClients,
    focusedClients,
    openedWindows,
    shownNotifications,
    getSkipWaitingCalled: () => skipWaitingCalled,
    getClientsClaimCalled: () => clientsClaimCalled,
    dispatchWaitUntil,
    dispatchFetch,
    dispatchMessage(data: unknown) {
      const replies: unknown[] = [];
      const ev = {
        data,
        ports: [{ postMessage: (msg: unknown) => replies.push(msg) }],
      };
      for (const fn of listeners.get("message") || []) fn(ev);
      return replies;
    },
  };
}

test("1. Helper withAppBasePath konsisten untuk root / dan subpath /pengujian tanpa double-prefix", () => {
  assert.equal(normalizeAppBasePath(""), "");
  assert.equal(normalizeAppBasePath("/"), "");
  assert.equal(normalizeAppBasePath("/pengujian/"), "/pengujian");

  // Root mount
  assert.equal(withAppBasePath("/api/incidents", ""), "/api/incidents");
  assert.equal(withAppBasePath("/brand/building_logo.png", ""), "/brand/building_logo.png");
  assert.equal(withAppBasePath("/", ""), "/");

  // Subpath /pengujian
  assert.equal(withAppBasePath("/", "/pengujian"), "/pengujian");
  assert.equal(withAppBasePath("/api/incidents?status=open", "/pengujian"), "/pengujian/api/incidents?status=open");
  assert.equal(withAppBasePath("/brand/building_logo.png", "/pengujian"), "/pengujian/brand/building_logo.png");
  assert.equal(withAppBasePath("/icons/icon-192x192.png", "/pengujian"), "/pengujian/icons/icon-192x192.png");
  assert.equal(withAppBasePath("/uploads/avatars/a.jpg", "/pengujian"), "/pengujian/uploads/avatars/a.jpg");

  // Idempotent — no /pengujian/pengujian double prefix
  assert.equal(withAppBasePath("/pengujian", "/pengujian"), "/pengujian");
  assert.equal(withAppBasePath("/pengujian/api/auth/login", "/pengujian"), "/pengujian/api/auth/login");

  // Non-relative / special schemes remain untouched
  assert.equal(withAppBasePath("https://sparta-alfamart.web.id/#/modules", "/pengujian"), "https://sparta-alfamart.web.id/#/modules");
  assert.equal(withAppBasePath("blob:https://siaga.sparta-alfamart.web.id/123", "/pengujian"), "blob:https://siaga.sparta-alfamart.web.id/123");
  assert.equal(withAppBasePath("data:image/png;base64,abc", "/pengujian"), "data:image/png;base64,abc");
  assert.equal(withAppBasePath("#section", "/pengujian"), "#section");

  assert.equal(getAppBasePath({ NEXT_PUBLIC_APP_BASE_PATH: "/pengujian" } as any), "/pengujian");
});

test("2. Audit statis: nol fetch('/api/...'), <a href='/api/...'>, window.open('/api/...'), atau <Image src='/brand/...'> tanpa withAppBasePath di client", () => {
  const roots = ["app", "components", "lib"];
  const exts = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"]);
  const violations: string[] = [];

  function walk(dir: string) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (exts.has(path.extname(entry.name))) {
        const rel = full.replace(/\\/g, "/");
        if (rel.startsWith("app/api/")) continue;
        const lines = fs.readFileSync(full, "utf8").split(/\r?\n/);
        lines.forEach((line, idx) => {
          const t = line.trim();
          if (t.startsWith("//") || t.startsWith("*") || line.includes("withAppBasePath")) return;
          if (
            /fetch\s*\(\s*['"`]\/api\//.test(line) ||
            /(?:href|src)\s*=\s*(?:\{\s*)?['"`]\/(?:api|brand|icons)\//.test(line) ||
            /window\.(?:open|location(?:\.href|\.replace|\.assign)?)\s*(?:=|\()\s*['"`]\//.test(line)
          ) {
            violations.push(`${rel}:${idx + 1}: ${t}`);
          }
        });
      }
    }
  }

  for (const r of roots) walk(path.join(process.cwd(), r));
  assert.deepEqual(violations, []);
});

test("3. Redirect PDF API (/api/incidents/:id/export/pdf), cookie path, dan proxy terpisah bersih untuk actual (/) vs dummy (/pengujian)", async () => {
  const actualIncidentRow = {
    id: "INC-2026-001",
    date: "2026-11-30",
    disaster_type: "earthquake",
    report_origin: "automatic_earthquake",
    tkp_type: "toko",
    store_id: "STR001",
    store_name: "ALFAMART BANDUNG 01",
    branch: "BANDUNG",
    location_city: "BANDUNG",
    status: "verifying",
    progress: 0,
    verification: null,
    created_at: "2026-11-30T00:00:00Z",
    updated_at: "2026-11-30T00:00:00Z",
  };
  const actualBmcUserRow = {
    id: "usr_actual_bmc_01",
    external_user_id: "sparta-portal-101",
    nik: "2024001",
    name: "Actual BMC Bandung",
    email: "bmc.bandung@alfamart.co.id",
    system_role: "USER",
    business_role: "bmc",
    scope: "BRANCH",
    branch: "BANDUNG",
    status: "ACTIVE",
    source: "SPARTA",
    token_version: 1,
    created_at: "2026-11-30T00:00:00Z",
    updated_at: "2026-11-30T00:00:00Z",
  };
  const dummyIncidentRow = {
    id: "INC-2026-001",
    date: "2026-11-30",
    disaster_type: "earthquake",
    report_origin: "automatic_earthquake",
    tkp_type: "toko",
    store_id: "DMY001",
    store_name: "DUMMY REO",
    branch: "SIDOARJO",
    location_city: "MANGGARAI",
    status: "verifying",
    progress: 0,
    verification: null,
    created_at: "2026-11-30T00:00:00Z",
    updated_at: "2026-11-30T00:00:00Z",
  };
  const dummyBmcUserRow = {
    id: "usr_dummy_bmc_sidoarjo",
    nik: "dummy.bmc.sidoarjo",
    name: "Dummy BMC Sidoarjo",
    email: "dummy.bmc.sidoarjo@dummy.siaga.internal",
    system_role: "USER",
    business_role: "bmc",
    scope: "BRANCH",
    branch: "SIDOARJO",
    status: "ACTIVE",
    source: "LOCAL",
    token_version: 1,
    created_at: "2026-11-30T00:00:00Z",
    updated_at: "2026-11-30T00:00:00Z",
  };

  function makeMockPool(incidentRow: Record<string, unknown>, userRow: Record<string, unknown>) {
    return {
      async query(sql: string) {
        if (sql.includes("FROM incidents i")) return { rows: [incidentRow], rowCount: 1 };
        if (sql.includes("FROM users")) return { rows: [userRow], rowCount: 1 };
        return { rows: [], rowCount: 0 };
      },
      async connect() {
        return { query: this.query, release: () => {} };
      },
      async end() {},
    };
  }

  // A. Actual root (/)
  await withEnv(
    {
      NODE_ENV: "production",
      APP_ENV: "production",
      SPARTA_ENVIRONMENT: "production",
      NEXT_PUBLIC_SPARTA_ENVIRONMENT: "production",
      NEXT_PUBLIC_APP_BASE_PATH: "",
      SPARTA_APP_BASE_PATH: "",
      DATABASE_URL: ACTUAL_DB_URL,
      JWT_SECRET: ACTUAL_JWT,
      SPARTA_INTERNAL_WORKER_SECRET: "actual-worker-secret-min-32-chars-ok",
      PRIVATE_STORAGE_ROOT: "/app/storage",
    },
    async () => {
      (globalThis as Record<string, unknown>).isolatedPool = makeMockPool(actualIncidentRow, actualBmcUserRow);
      assert.equal(getAccessTokenCookieName(), ACCESS_TOKEN_COOKIE);
      assert.equal(getRefreshTokenCookieName(), REFRESH_TOKEN_COOKIE);
      assert.equal(getSessionCookieOptions().path, "/");

      const jwt = await signSession({ id: actualBmcUserRow.id, nik: actualBmcUserRow.nik, systemRole: "USER", v: 1 });
      const res = await exportPdfRedirectGet(
        new Request("https://siaga.sparta-alfamart.web.id/api/incidents/INC-2026-001/export/pdf", {
          headers: { cookie: `${ACCESS_TOKEN_COOKIE}=${jwt}` },
        }),
        { params: Promise.resolve({ id: "INC-2026-001" }) }
      );
      assert.equal(res.status, 307);
      assert.equal(
        res.headers.get("location"),
        "https://siaga.sparta-alfamart.web.id/api/incidents/INC-2026-001/export/monitoring-pdf"
      );

      const unauthProxy = await proxy(new NextRequest("https://siaga.sparta-alfamart.web.id/monitoring"));
      assert.equal(unauthProxy.status, 307);
      assert.equal(unauthProxy.headers.get("location"), "https://siaga.sparta-alfamart.web.id/login");
    }
  );

  // B. Dummy subpath (/pengujian)
  await withEnv(
    {
      NODE_ENV: "production",
      APP_ENV: "dummy",
      SPARTA_ENVIRONMENT: "dummy",
      NEXT_PUBLIC_SPARTA_ENVIRONMENT: "dummy",
      NEXT_PUBLIC_APP_BASE_PATH: "/pengujian",
      SPARTA_APP_BASE_PATH: "/pengujian",
      SPARTA_DUMMY_DATABASE_URL: DUMMY_DB_URL,
      SPARTA_DUMMY_JWT_SECRET: DUMMY_JWT,
      SPARTA_DUMMY_PRIVATE_STORAGE_ROOT: "/app/storage-dummy",
    },
    async () => {
      (globalThis as Record<string, unknown>).dummyPool = makeMockPool(dummyIncidentRow, dummyBmcUserRow);
      assert.equal(getAccessTokenCookieName(), DUMMY_ACCESS_TOKEN_COOKIE);
      assert.equal(getRefreshTokenCookieName(), DUMMY_REFRESH_TOKEN_COOKIE);
      assert.equal(getSessionCookieOptions().path, "/pengujian");

      const jwt = await signSession({ id: dummyBmcUserRow.id, nik: dummyBmcUserRow.nik, systemRole: "USER", v: 1 });
      const res = await exportPdfRedirectGet(
        new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/incidents/INC-2026-001/export/pdf", {
          headers: { cookie: `${DUMMY_ACCESS_TOKEN_COOKIE}=${jwt}` },
        }),
        { params: Promise.resolve({ id: "INC-2026-001" }) }
      );
      assert.equal(res.status, 307);
      assert.equal(
        res.headers.get("location"),
        "https://siaga.sparta-alfamart.web.id/pengujian/api/incidents/INC-2026-001/export/monitoring-pdf"
      );

      const unauthProxy = await proxy(new NextRequest("https://siaga.sparta-alfamart.web.id/pengujian/monitoring"));
      assert.equal(unauthProxy.status, 307);
      assert.equal(unauthProxy.headers.get("location"), "https://siaga.sparta-alfamart.web.id/pengujian/login");
    }
  );
});

test("4. PWA isolation: perbandingan SW v2 (legacy bug) vs SW v3 (bypass /pengujian, cleanup cache v2, push/click/message)", async () => {
  // Simulasi perilaku SW v2 lama (tanpa guard /pengujian): mencegat navigasi & membocorkan push ke tab /pengujian
  const legacyV2Source = `
    const CACHE_NAME = "sparta-siaga-static-v2";
    self.addEventListener("fetch", (event) => {
      const req = event.request;
      if (req.mode === "navigate") {
        event.respondWith(fetch(req));
      }
    });
    self.addEventListener("push", (event) => {
      event.waitUntil(self.clients.matchAll({ type: "window" }).then((clients) => {
        for (const c of clients) c.postMessage({ type: "SPARTA_PUSH_RECEIVED", legacy: true });
      }));
    });
  `;
  const v2 = createSwHarness({
    source: legacyV2Source,
    clientUrls: ["https://siaga.sparta-alfamart.web.id/pengujian/monitoring"],
  });
  const v2NavDummy = v2.dispatchFetch({
    url: "https://siaga.sparta-alfamart.web.id/pengujian/monitoring",
    mode: "navigate",
  });
  assert.equal(v2NavDummy.intercepted, true, "SW v2 lama memang mencegat /pengujian sebelum upgrade ke v3");
  await v2.dispatchWaitUntil("push");
  assert.equal(v2.clientMessages.length, 1, "SW v2 lama mengirim pesan push ke client /pengujian");

  // Eksekusi public/sw.js (v3) aktual
  const swV3Source = fs.readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8");
  const v3 = createSwHarness({
    source: swV3Source,
    initialCaches: {
      "sparta-siaga-static-v2": ["/offline.html", "/pengujian/stale"],
    },
    clientUrls: [
      "https://siaga.sparta-alfamart.web.id/pengujian/monitoring",
      "https://siaga.sparta-alfamart.web.id/monitoring",
    ],
  });

  // 1. Install & Activate membersihkan cache v2 lama serta memanggil skipWaiting() + clients.claim()
  await v3.dispatchWaitUntil("install");
  assert.equal(v3.getSkipWaitingCalled(), true);
  assert.ok(v3.cacheStore.has("sparta-siaga-static-v3"));

  await v3.dispatchWaitUntil("activate");
  assert.equal(v3.getClientsClaimCalled(), true);
  assert.ok(v3.deletedCaches.includes("sparta-siaga-static-v2"));
  assert.equal(v3.cacheStore.has("sparta-siaga-static-v2"), false);

  // 2. Seluruh request /pengujian + referrer /pengujian dilewati total (intercepted === false)
  for (const url of [
    "https://siaga.sparta-alfamart.web.id/pengujian",
    "https://siaga.sparta-alfamart.web.id/pengujian/login",
    "https://siaga.sparta-alfamart.web.id/pengujian/api/incidents",
    "https://siaga.sparta-alfamart.web.id/pengujian/brand/building_logo.png",
  ]) {
    assert.equal(v3.dispatchFetch({ url, mode: "navigate" }).intercepted, false, `Expected bypass for ${url}`);
  }
  assert.equal(
    v3.dispatchFetch({
      url: "https://siaga.sparta-alfamart.web.id/brand/building_logo.png",
      referrer: "https://siaga.sparta-alfamart.web.id/pengujian/monitoring",
    }).intercepted,
    false,
    "Request dengan referrer /pengujian tidak boleh ditangani SW v3"
  );

  // 3. Request PWA aktual pada root / tetap ditangani normal
  assert.equal(
    v3.dispatchFetch({
      url: "https://siaga.sparta-alfamart.web.id/monitoring",
      mode: "navigate",
    }).intercepted,
    true
  );
  assert.equal(
    v3.dispatchFetch({
      url: "https://siaga.sparta-alfamart.web.id/brand/building_logo.png",
      referrer: "https://siaga.sparta-alfamart.web.id/monitoring",
    }).intercepted,
    true
  );

  // 4. Push & NotificationClick mengabaikan client /pengujian dan hanya menghubungi client actual /
  await v3.dispatchWaitUntil("push", {
    data: {
      json: () => ({ title: "Gempa", body: "M5.4", url: "/monitoring" }),
    },
  });
  assert.equal(v3.clientMessages.length, 1);
  assert.equal(v3.clientMessages[0].url, "https://siaga.sparta-alfamart.web.id/monitoring");

  await v3.dispatchWaitUntil("notificationclick", {
    action: "open_app",
    notification: {
      close() {},
      data: { url: "/monitoring" },
    },
  });
  assert.deepEqual(v3.focusedClients, ["https://siaga.sparta-alfamart.web.id/monitoring"]);

  // 5. Ping metadata SW v3 via MessageChannel
  const pingReplies = v3.dispatchMessage({ type: "SPARTA_SW_PING" });
  assert.deepEqual(JSON.parse(JSON.stringify(pingReplies[0])), {
    version: "v3",
    cacheName: "sparta-siaga-static-v3",
    excludedSubpaths: ["/pengujian"],
  });
});

test("5. Fail-closed: konfigurasi environment/basePath saling bertentangan ditolak validator, supervisor, dan healthcheck", async () => {
  const conflicts: Array<[string, Record<string, string | undefined>, RegExp]> = [
    [
      "APP_ENV vs SPARTA_ENVIRONMENT",
      { NODE_ENV: "production", APP_ENV: "production", SPARTA_ENVIRONMENT: "dummy", NEXT_PUBLIC_SPARTA_ENVIRONMENT: "dummy" },
      /ENV_CONFLICT_SERVER_FLAGS/,
    ],
    [
      "Server dummy vs Client production",
      { NODE_ENV: "production", SPARTA_ENVIRONMENT: "dummy", NEXT_PUBLIC_SPARTA_ENVIRONMENT: "production" },
      /ENV_CONFLICT_SERVER_CLIENT_MODE/,
    ],
    [
      "Server dummy Production tanpa NEXT_PUBLIC_SPARTA_ENVIRONMENT",
      { NODE_ENV: "production", SPARTA_ENVIRONMENT: "dummy", NEXT_PUBLIC_SPARTA_ENVIRONMENT: "" },
      /ENV_CONFLICT_SERVER_CLIENT_MODE/,
    ],
    [
      "Server production vs Client dummy",
      { NODE_ENV: "production", SPARTA_ENVIRONMENT: "production", NEXT_PUBLIC_SPARTA_ENVIRONMENT: "dummy" },
      /ENV_CONFLICT_SERVER_CLIENT_MODE/,
    ],
    [
      "basePath parsial pada production",
      {
        NODE_ENV: "production",
        SPARTA_ENVIRONMENT: "dummy",
        NEXT_PUBLIC_SPARTA_ENVIRONMENT: "dummy",
        SPARTA_APP_BASE_PATH: "/pengujian",
        NEXT_PUBLIC_APP_BASE_PATH: "",
      },
      /ENV_CONFLICT_BASE_PATH_PARTIAL/,
    ],
    [
      "basePath server vs client berbeda",
      {
        NODE_ENV: "production",
        SPARTA_ENVIRONMENT: "dummy",
        NEXT_PUBLIC_SPARTA_ENVIRONMENT: "dummy",
        SPARTA_APP_BASE_PATH: "/pengujian",
        NEXT_PUBLIC_APP_BASE_PATH: "/lain",
      },
      /ENV_CONFLICT_BASE_PATH/,
    ],
    [
      "Actual memakai /pengujian",
      {
        NODE_ENV: "production",
        SPARTA_ENVIRONMENT: "production",
        NEXT_PUBLIC_SPARTA_ENVIRONMENT: "production",
        SPARTA_APP_BASE_PATH: "/pengujian",
        NEXT_PUBLIC_APP_BASE_PATH: "/pengujian",
      },
      /ENV_CONFLICT_ACTUAL_ON_DUMMY_BASE_PATH/,
    ],
    [
      "Worker diaktifkan pada dummy",
      {
        NODE_ENV: "production",
        SPARTA_ENVIRONMENT: "dummy",
        NEXT_PUBLIC_SPARTA_ENVIRONMENT: "dummy",
        SPARTA_APP_BASE_PATH: "/pengujian",
        NEXT_PUBLIC_APP_BASE_PATH: "/pengujian",
        SPARTA_AUTONOMOUS_WORKER_ENABLED: "true",
      },
      /ENV_CONFLICT_DUMMY_WORKER_ENABLED/,
    ],
    [
      "SPARTA_DEV_DATA_MODE aktif pada dummy",
      {
        NODE_ENV: "production",
        SPARTA_ENVIRONMENT: "dummy",
        NEXT_PUBLIC_SPARTA_ENVIRONMENT: "dummy",
        SPARTA_DEV_DATA_MODE: "isolated",
      },
      /ENV_CONFLICT_DUMMY_DEV_MODE/,
    ],
  ];

  for (const [label, envMap, pattern] of conflicts) {
    assert.throws(
      () => validateRuntimeEnvironmentConsistency(envMap as NodeJS.ProcessEnv),
      pattern,
      `Seharusnya gagal untuk kasus: ${label}`
    );
  }

  // Test supervisor menolak startup saat worker aktif di dummy maupun saat env konflik
  const supWorkerRes = spawnSync(process.execPath, ["scripts/supervise-web-worker.mjs"], {
    cwd: process.cwd(),
    encoding: "utf8",
    env: {
      ...process.env,
      NODE_ENV: "production",
      APP_ENV: "dummy",
      SPARTA_ENVIRONMENT: "dummy",
      NEXT_PUBLIC_SPARTA_ENVIRONMENT: "dummy",
      SPARTA_APP_BASE_PATH: "/pengujian",
      NEXT_PUBLIC_APP_BASE_PATH: "/pengujian",
      SPARTA_AUTONOMOUS_WORKER_ENABLED: "true",
    },
  });
  assert.equal(supWorkerRes.status, 1);
  assert.match(supWorkerRes.stderr, /ENV_CONFLICT_DUMMY_WORKER_ENABLED/);

  const supConflictRes = spawnSync(process.execPath, ["scripts/supervise-web-worker.mjs"], {
    cwd: process.cwd(),
    encoding: "utf8",
    env: {
      ...process.env,
      NODE_ENV: "production",
      APP_ENV: "production",
      SPARTA_ENVIRONMENT: "production",
      NEXT_PUBLIC_SPARTA_ENVIRONMENT: "dummy",
      SPARTA_APP_BASE_PATH: "/pengujian",
      NEXT_PUBLIC_APP_BASE_PATH: "/pengujian",
      SPARTA_AUTONOMOUS_WORKER_ENABLED: "false",
    },
  });
  assert.equal(supConflictRes.status, 1);
  assert.match(supConflictRes.stderr, /ENV_CONFLICT_SERVER_CLIENT_MODE/);

  // Test health-combined.mjs terhadap loopback server ephemeral untuk /api/health/live & /pengujian/api/health/live
  const server = http.createServer((req, res) => {
    if (req.url === "/api/health/live" || req.url === "/pengujian/api/health/live") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", url: req.url }));
      return;
    }
    res.writeHead(404);
    res.end("not found");
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? String(addr.port) : "3004";

  const runAsyncHealth = (envOverrides: Record<string, string>) =>
    new Promise<{ status: number | null; stderr: string }>((resolve) => {
      const child = spawn(process.execPath, ["scripts/health-combined.mjs"], {
        cwd: process.cwd(),
        env: { ...process.env, ...envOverrides },
      });
      let stderr = "";
      child.stderr.on("data", (chunk) => {
        stderr += String(chunk);
      });
      child.on("close", (code) => resolve({ status: code, stderr }));
    });

  try {
    const actualHealth = await runAsyncHealth({
      NODE_ENV: "production",
      APP_ENV: "production",
      SPARTA_ENVIRONMENT: "production",
      NEXT_PUBLIC_SPARTA_ENVIRONMENT: "production",
      SPARTA_APP_BASE_PATH: "",
      NEXT_PUBLIC_APP_BASE_PATH: "",
      SPARTA_AUTONOMOUS_WORKER_ENABLED: "false",
      PORT: port,
    });
    assert.equal(actualHealth.status, 0, actualHealth.stderr);

    const dummyHealth = await runAsyncHealth({
      NODE_ENV: "production",
      APP_ENV: "dummy",
      SPARTA_ENVIRONMENT: "dummy",
      NEXT_PUBLIC_SPARTA_ENVIRONMENT: "dummy",
      SPARTA_APP_BASE_PATH: "/pengujian",
      NEXT_PUBLIC_APP_BASE_PATH: "/pengujian",
      SPARTA_AUTONOMOUS_WORKER_ENABLED: "false",
      PORT: port,
    });
    assert.equal(dummyHealth.status, 0, dummyHealth.stderr);

    const dummyHealthWorkerOn = await runAsyncHealth({
      NODE_ENV: "production",
      APP_ENV: "dummy",
      SPARTA_ENVIRONMENT: "dummy",
      NEXT_PUBLIC_SPARTA_ENVIRONMENT: "dummy",
      SPARTA_APP_BASE_PATH: "/pengujian",
      NEXT_PUBLIC_APP_BASE_PATH: "/pengujian",
      SPARTA_AUTONOMOUS_WORKER_ENABLED: "true",
      PORT: port,
    });
    assert.equal(dummyHealthWorkerOn.status, 1);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("6. Docker & .dockerignore mengecualikan kredensial lokal, SQL seed hash dummy, dan uploads aktual serta menyiapkan argumen dummy", () => {
  const dockerignore = fs.readFileSync(path.join(process.cwd(), ".dockerignore"), "utf8");
  for (const requiredPattern of [
    "*.credentials.local",
    "scratch",
    "database/dummy",
    "public/uploads",
    "storage",
    "storage-dummy",
  ]) {
    assert.ok(dockerignore.includes(requiredPattern), `.dockerignore missing ${requiredPattern}`);
  }

  const dockerfile = fs.readFileSync(path.join(process.cwd(), "Dockerfile"), "utf8");
  for (const expectedLine of [
    "ARG SPARTA_ENVIRONMENT=",
    "ARG NEXT_PUBLIC_SPARTA_ENVIRONMENT=",
    "ARG NEXT_PUBLIC_APP_BASE_PATH=",
    "ARG SPARTA_APP_BASE_PATH=",
    "ARG SPARTA_DUMMY_PRIVATE_STORAGE_ROOT=",
    "mkdir -p /app/storage /app/storage-dummy",
    "rm -rf /app/public/uploads /app/public/simulasi-uat /app/database/dummy /app/scratch",
    'find /app -name "*.credentials.local" -delete',
  ]) {
    assert.ok(dockerfile.includes(expectedLine), `Dockerfile missing ${expectedLine}`);
  }
});
