import fs from "node:fs";
import path from "node:path";
import { isDummyEnvironmentRequested } from "./app-base-path";
import { validateDummyDatabaseUrl } from "./dummy/dummy-db-guard";
import { validateRuntimeEnvironmentConsistency } from "./runtime-env-consistency.mjs";

export type NodeEnvironment = "development" | "test" | "production";
export type DatabaseSslMode = "disable" | "require" | "verify-full";

export interface ExternalApiConfig {
  bmkg: {
    autogempaUrl: string;
    gempaterkiniUrl: string;
    gempadirasakanUrl: string;
    shakemapBaseUrl: string;
  };
  usgs: {
    earthquakeFeedUrl: string;
  };
  openMeteo: {
    forecastUrl: string;
    floodUrl: string;
  };
  rainViewer: {
    radarMapsUrl: string;
    tileHostFallback: string;
  };
  petaBencana: {
    reportsUrl: string;
  };
  googleSheets: {
    sheetId: string;
    exportUrl: string;
  };
}

export interface MapTileConfig {
  osmUrl: string;
  esriDarkUrl: string;
  esriLightUrl: string;
}

export interface EmailConfig {
  enabled: boolean;
  smtpHost?: string;
  smtpPort: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpSecure: boolean;
  smtpFrom: string;
  approvedTestRecipients: string[];
  /** When set, every outgoing email goes to this address instead (testing with real flows). */
  redirectAllTo?: string;
  /**
   * Gmail sending with the Google OAuth token (GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN), as SPARTA
   * Maintenance does: set GMAIL_USER instead of SMTP_USER/SMTP_PASS. The token must include the Gmail scope.
   */
  gmailOAuth?: { user: string; clientId: string; clientSecret: string; refreshToken: string };
}

export interface RuntimeConfig {
  nodeEnv: NodeEnvironment;
  databaseUrl: string;
  dummyDatabaseUrl?: string;
  isolatedDatabaseUrl?: string;
  productionReadOnlyDatabaseUrl?: string;
  jwtSecret: string;
  workerSecret: string;
  appUrl?: URL;
  spartaApiUrl?: URL;
  spartaLoginUrl?: URL;
  privateStorageRoot: string;
  dbPoolMax: number;
  dbConnectionTimeoutMs: number;
  dbIdleTimeoutMs: number;
  dbSslMode: DatabaseSslMode;
  dbSslCa?: string;
  externalApi: ExternalApiConfig;
  mapTile: MapTileConfig;
  email: EmailConfig;
}

export class RuntimeConfigError extends Error {
  readonly code = "INVALID_RUNTIME_CONFIG";

  constructor(message: string) {
    super(message);
    this.name = "RuntimeConfigError";
  }
}

const DEVELOPMENT_JWT_SECRET = "sparta-siaga-development-jwt-secret-only";
const DEVELOPMENT_DUMMY_JWT_SECRET = "sparta-siaga-development-dummy-jwt-secret-only";
const DEVELOPMENT_WORKER_SECRET = "sparta-siaga-development-worker-secret-only";
const DUMMY_WORKER_DISABLED_PLACEHOLDER = "dummy-worker-disabled-placeholder-32-chars";

const FORBIDDEN_PROD_SECRETS = new Set([
  "sparta-siaga-development-jwt-secret-only",
  "sparta-siaga-development-worker-secret-only",
  "build-time-jwt-secret-placeholder-min-32-chars",
  "build-time-worker-secret-placeholder-32-chars",
  "ci_build_validation_jwt_secret_must_be_32_chars_long",
  "ci_build_validation_worker_secret_must_be_32_chars",
  "playwright-isolated-worker-secret-32-chars",
]);

const FORBIDDEN_VAPID_KEYS = new Set([
  "BAh5v_2YEu78XM7VZoMKmUe0QNs2GiKb5B4fYtn14-ChYW1EpzbvbgORAat1Qux5cr2H_5lxya_UOEUdg7JcW7E",
  "dw-5D-q_3PY9j_PB9FK4KeCXT8lKBl2ZqBbaSUmt4SI",
]);

let localEnvCache: Record<string, string> | null = null;

function loadLocalEnvFile(): Record<string, string> {
  const loaded: Record<string, string> = {};
  for (const filename of [".env.local", ".env"]) {
    try {
      const fullPath = path.join(process.cwd(), filename);
      if (fs.existsSync(fullPath)) {
        const content = fs.readFileSync(fullPath, "utf8");
        for (const line of content.split(/\r?\n/)) {
          const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)?\s*$/);
          if (match) {
            const key = match[1];
            let val = (match[2] || "").trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
              val = val.slice(1, -1);
            }
            if (loaded[key] === undefined) {
              loaded[key] = val;
            }
            if (process.env[key] === undefined) {
              process.env[key] = val;
            }
          }
        }
      }
    } catch {
      // ignore missing files
    }
  }
  return loaded;
}

function getNodeEnvironment(value: string | undefined): NodeEnvironment {
  if (value === "production" || value === "test") return value;
  return "development";
}

function getEnvValue(env: NodeJS.ProcessEnv, name: string, nodeEnv: NodeEnvironment): string | undefined {
  const val = env[name]?.trim();
  if (val) return val;
  if (nodeEnv !== "production") {
    if (!localEnvCache) {
      localEnvCache = loadLocalEnvFile();
    }
    return localEnvCache[name];
  }
  return undefined;
}

function requireValue(env: NodeJS.ProcessEnv, name: string, nodeEnv: NodeEnvironment): string {
  const value = getEnvValue(env, name, nodeEnv);
  if (!value) throw new RuntimeConfigError(`${name} is required`);
  return value;
}

function parsePostgresUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
      throw new Error("unsupported protocol");
    }
    return raw;
  } catch {
    throw new RuntimeConfigError("DATABASE_URL must be a valid PostgreSQL URL");
  }
}

function parseOptionalUrl(
  env: NodeJS.ProcessEnv,
  names: string[],
  nodeEnv: NodeEnvironment
): URL | undefined {
  const selectedName = names.find((name) => getEnvValue(env, name, nodeEnv));
  if (!selectedName) return undefined;

  try {
    const raw = getEnvValue(env, selectedName, nodeEnv)!;
    const url = new URL(raw);
    const isLocalhost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (nodeEnv === "production" && url.protocol !== "https:" && !isLocalhost) {
      throw new RuntimeConfigError(`${selectedName} must use HTTPS in production`);
    }
    return url;
  } catch (error) {
    if (error instanceof RuntimeConfigError) throw error;
    throw new RuntimeConfigError(`${selectedName} must be a valid URL`);
  }
}

function parseBoundedInteger(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  minimum: number,
  maximum: number,
  nodeEnv: NodeEnvironment
): number {
  const raw = getEnvValue(env, name, nodeEnv);
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new RuntimeConfigError(`${name} must be an integer between ${minimum} and ${maximum}`);
  }
  return parsed;
}

function isAbsoluteStoragePath(value: string): boolean {
  return value.startsWith("/") || /^[A-Za-z]:[\\/]/.test(value);
}

function getDatabaseSslMode(
  env: NodeJS.ProcessEnv,
  nodeEnv: NodeEnvironment,
  databaseUrl?: string
): DatabaseSslMode {
  const value = getEnvValue(env, "DATABASE_SSL_MODE", nodeEnv);
  if (value) {
    if (value !== "disable" && value !== "require" && value !== "verify-full") {
      throw new RuntimeConfigError("DATABASE_SSL_MODE must be disable, require, or verify-full");
    }
    if (value === "verify-full" && !getEnvValue(env, "DATABASE_SSL_CA_BASE64", nodeEnv)) {
      throw new RuntimeConfigError("DATABASE_SSL_CA_BASE64 is required for verify-full");
    }
    return value;
  }
  if (databaseUrl && /sslmode=verify-full/i.test(databaseUrl)) {
    return getEnvValue(env, "DATABASE_SSL_CA_BASE64", nodeEnv) ? "verify-full" : "require";
  }
  if (databaseUrl && /sslmode=require/i.test(databaseUrl)) {
    return "require";
  }
  return nodeEnv === "production" ? "require" : "disable";
}

export function getJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const nodeEnv = getNodeEnvironment(env.NODE_ENV);
  if (isDummyEnvironmentRequested(env)) {
    const dummySecret =
      env.SPARTA_DUMMY_JWT_SECRET?.trim() ||
      (nodeEnv === "production" ? "" : DEVELOPMENT_DUMMY_JWT_SECRET);
    if (!dummySecret || (nodeEnv === "production" && dummySecret.length < 32)) {
      throw new RuntimeConfigError(
        "SPARTA_DUMMY_JWT_SECRET must contain at least 32 characters in dummy production"
      );
    }
    if (nodeEnv === "production") {
      const lower = dummySecret.toLowerCase();
      if (
        FORBIDDEN_PROD_SECRETS.has(dummySecret) ||
        lower.includes("development") ||
        lower.includes("placeholder")
      ) {
        throw new RuntimeConfigError(
          "SPARTA_DUMMY_JWT_SECRET cannot use development or placeholder secrets in production"
        );
      }
      const actualJwtSecret = env.JWT_SECRET?.trim();
      if (actualJwtSecret && dummySecret === actualJwtSecret) {
        throw new RuntimeConfigError(
          "SPARTA_DUMMY_JWT_SECRET must be distinct from actual JWT_SECRET"
        );
      }
    }
    return dummySecret;
  }

  const secret = env.JWT_SECRET?.trim() || (nodeEnv === "production" ? "" : DEVELOPMENT_JWT_SECRET);
  if (!secret || (nodeEnv === "production" && secret.length < 32)) {
    throw new RuntimeConfigError("JWT_SECRET must contain at least 32 characters in production");
  }
  if (nodeEnv === "production") {
    const lower = secret.toLowerCase();
    if (FORBIDDEN_PROD_SECRETS.has(secret) || lower.includes("development") || lower.includes("placeholder")) {
      throw new RuntimeConfigError("JWT_SECRET cannot use development or placeholder secrets in production");
    }
  }
  return secret;
}

function getWorkerSecret(env: NodeJS.ProcessEnv, nodeEnv: NodeEnvironment): string {
  if (isDummyEnvironmentRequested(env)) {
    return DUMMY_WORKER_DISABLED_PLACEHOLDER;
  }
  const secret = env.SPARTA_INTERNAL_WORKER_SECRET?.trim()
    || (nodeEnv === "production" ? "" : DEVELOPMENT_WORKER_SECRET);
  if (!secret || (nodeEnv === "production" && secret.length < 32)) {
    throw new RuntimeConfigError(
      "SPARTA_INTERNAL_WORKER_SECRET must contain at least 32 characters in production"
    );
  }
  if (nodeEnv === "production") {
    const lower = secret.toLowerCase();
    if (FORBIDDEN_PROD_SECRETS.has(secret) || lower.includes("development") || lower.includes("placeholder")) {
      throw new RuntimeConfigError(
        "SPARTA_INTERNAL_WORKER_SECRET cannot use development or placeholder secrets in production"
      );
    }
  }
  return secret;
}

export function validateVapidCredentials(
  env: NodeJS.ProcessEnv = process.env,
  nodeEnv?: NodeEnvironment
): void {
  if (isDummyEnvironmentRequested(env)) return;
  const currentEnv = nodeEnv || getNodeEnvironment(env.NODE_ENV);
  if (currentEnv !== "production") return;

  const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();

  if (publicKey && FORBIDDEN_VAPID_KEYS.has(publicKey)) {
    throw new RuntimeConfigError(
      "NEXT_PUBLIC_VAPID_PUBLIC_KEY cannot use development fallback in production"
    );
  }
  if (privateKey && FORBIDDEN_VAPID_KEYS.has(privateKey)) {
    throw new RuntimeConfigError(
      "VAPID_PRIVATE_KEY cannot use development fallback in production"
    );
  }
}

export function getExternalApiConfig(env: NodeJS.ProcessEnv = process.env): ExternalApiConfig {
  const nodeEnv = getNodeEnvironment(env.NODE_ENV);
  const sheetId =
    getEnvValue(env, "GOOGLE_SHEET_ID", nodeEnv) ||
    "1wvweYqTkS4PA1WKXARRn-vubv7qn6lqISHiSdKSZKcg";

  return {
    bmkg: {
      autogempaUrl:
        getEnvValue(env, "BMKG_AUTOGEMPA_URL", nodeEnv) ||
        "https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json",
      gempaterkiniUrl:
        getEnvValue(env, "BMKG_GEMPATERKINI_URL", nodeEnv) ||
        "https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json",
      gempadirasakanUrl:
        getEnvValue(env, "BMKG_GEMPADIRASAKAN_URL", nodeEnv) ||
        "https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json",
      shakemapBaseUrl:
        getEnvValue(env, "BMKG_SHAKEMAP_BASE_URL", nodeEnv) ||
        "https://data.bmkg.go.id/DataMKG/TEWS",
    },
    usgs: {
      earthquakeFeedUrl:
        getEnvValue(env, "USGS_EARTHQUAKE_FEED_URL", nodeEnv) ||
        "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson",
    },
    openMeteo: {
      forecastUrl:
        getEnvValue(env, "OPEN_METEO_FORECAST_URL", nodeEnv) ||
        "https://api.open-meteo.com/v1/forecast",
      floodUrl:
        getEnvValue(env, "OPEN_METEO_FLOOD_URL", nodeEnv) ||
        "https://flood-api.open-meteo.com/v1/flood",
    },
    rainViewer: {
      radarMapsUrl:
        getEnvValue(env, "RAINVIEWER_RADAR_MAPS_URL", nodeEnv) ||
        "https://api.rainviewer.com/public/weather-maps.json",
      tileHostFallback:
        getEnvValue(env, "RAINVIEWER_TILE_HOST_FALLBACK", nodeEnv) ||
        "https://tilecache.rainviewer.com",
    },
    petaBencana: {
      reportsUrl:
        getEnvValue(env, "PETABENCANA_API_URL", nodeEnv) ||
        "https://data.petabencana.id/reports",
    },
    googleSheets: {
      sheetId,
      exportUrl:
        getEnvValue(env, "GOOGLE_SHEET_EXPORT_URL", nodeEnv) ||
        `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`,
    },
  };
}

export function getMapTileConfig(env: NodeJS.ProcessEnv = process.env): MapTileConfig {
  const nodeEnv = getNodeEnvironment(env.NODE_ENV);
  return {
    osmUrl:
      getEnvValue(env, "NEXT_PUBLIC_MAP_TILE_OSM_URL", nodeEnv) ||
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    esriDarkUrl:
      getEnvValue(env, "NEXT_PUBLIC_MAP_TILE_ESRI_DARK_URL", nodeEnv) ||
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    esriLightUrl:
      getEnvValue(env, "NEXT_PUBLIC_MAP_TILE_ESRI_LIGHT_URL", nodeEnv) ||
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  };
}

export function getEmailConfig(env: NodeJS.ProcessEnv, nodeEnv: NodeEnvironment): EmailConfig {
  const enabled = getEnvValue(env, "EMAIL_NOTIFICATIONS_ENABLED", nodeEnv) === "true";
  const gmailUser = getEnvValue(env, "GMAIL_USER", nodeEnv)?.trim();
  const clientId = getEnvValue(env, "GOOGLE_CLIENT_ID", nodeEnv);
  const clientSecret = getEnvValue(env, "GOOGLE_CLIENT_SECRET", nodeEnv);
  const refreshToken = getEnvValue(env, "GOOGLE_REFRESH_TOKEN", nodeEnv);
  const gmailOAuth =
    gmailUser && clientId && clientSecret && refreshToken ? { user: gmailUser, clientId, clientSecret, refreshToken } : undefined;
  const smtpHost = getEnvValue(env, "SMTP_HOST", nodeEnv) || (gmailOAuth ? "smtp.gmail.com" : undefined);
  const smtpPort = parseBoundedInteger(env, "SMTP_PORT", 587, 1, 65535, nodeEnv);
  const smtpUser = getEnvValue(env, "SMTP_USER", nodeEnv);
  const smtpPass = getEnvValue(env, "SMTP_PASS", nodeEnv);
  const smtpSecure = getEnvValue(env, "SMTP_SECURE", nodeEnv) === "true";
  // Gmail sends as the authenticated account, so the default sender is that account.
  const smtpFrom =
    getEnvValue(env, "SMTP_FROM", nodeEnv) ||
    (gmailOAuth ? `SPARTA Siaga <${gmailOAuth.user}>` : "SPARTA Siaga <siaga@sparta-alfamart.web.id>");
  const rawApproved = getEnvValue(env, "APPROVED_TEST_EMAIL_RECIPIENTS", nodeEnv) || "novalalfian90@gmail.com";
  const approvedTestRecipients = rawApproved
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  return {
    enabled,
    smtpHost,
    smtpPort,
    smtpUser,
    smtpPass,
    smtpSecure,
    smtpFrom,
    approvedTestRecipients,
    // EMAIL_REDIRECT_TO is the name SPARTA Maintenance uses.
    redirectAllTo:
      (getEnvValue(env, "EMAIL_REDIRECT_ALL_TO", nodeEnv) || getEnvValue(env, "EMAIL_REDIRECT_TO", nodeEnv))?.trim().toLowerCase() ||
      undefined,
    gmailOAuth,
  };
}

export function isTestExecutionContext(): boolean {
  if (process.env.NODE_ENV === "test" || process.env.SPARTA_TEST_MODE === "true") {
    return true;
  }
  const allArgs = [...(process.execArgv || []), ...(process.argv || [])];
  if (allArgs.some((arg) => arg === "--test" || arg.startsWith("--test-"))) {
    return true;
  }
  const cmd = allArgs.join(" ").toLowerCase();
  return (
    cmd.includes("test-") ||
    cmd.includes("scripts\\test") ||
    cmd.includes("scripts/test") ||
    cmd.includes("tests\\") ||
    cmd.includes("tests/") ||
    /\.(test|spec)\.[cm]?[jt]sx?\b/.test(cmd) ||
    cmd.includes("playwright") ||
    cmd.includes("jest") ||
    cmd.includes("vitest")
  );
}

export function getRuntimeConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  try {
    validateRuntimeEnvironmentConsistency(env);
  } catch (err) {
    throw new RuntimeConfigError(err instanceof Error ? err.message : String(err));
  }
  const nodeEnv = getNodeEnvironment(env.NODE_ENV);
  const isDummy = isDummyEnvironmentRequested(env);

  if (isDummy) {
    const rawDummyUrl = getEnvValue(env, "SPARTA_DUMMY_DATABASE_URL", nodeEnv);
    if (!rawDummyUrl) {
      throw new RuntimeConfigError("Missing required environment variable: SPARTA_DUMMY_DATABASE_URL");
    }

    let dummyDatabaseUrl: string;
    try {
      const validated = validateDummyDatabaseUrl(rawDummyUrl, {
        purpose: "runtime",
        roleKind: "app",
        allowIsolatedDev: false,
        referenceProdDatabaseUrl: env.DATABASE_URL?.trim() || undefined,
        envVarName: "SPARTA_DUMMY_DATABASE_URL",
      });
      dummyDatabaseUrl = validated.url;
    } catch (err) {
      throw new RuntimeConfigError(err instanceof Error ? err.message : String(err));
    }

    const dummyStorageRoot =
      getEnvValue(env, "SPARTA_DUMMY_PRIVATE_STORAGE_ROOT", nodeEnv) ||
      (nodeEnv === "production" ? "" : "storage-dummy");

    if (!dummyStorageRoot) {
      throw new RuntimeConfigError("SPARTA_DUMMY_PRIVATE_STORAGE_ROOT is required in dummy production");
    }
    if (nodeEnv === "production" && !isAbsoluteStoragePath(dummyStorageRoot)) {
      throw new RuntimeConfigError("SPARTA_DUMMY_PRIVATE_STORAGE_ROOT must be absolute in dummy production");
    }

    const actualStorageRoot = getEnvValue(env, "PRIVATE_STORAGE_ROOT", nodeEnv);
    if (actualStorageRoot) {
      const resolvedDummyStorage = path.resolve(dummyStorageRoot);
      const resolvedActualStorage = path.resolve(actualStorageRoot);
      const rel = path.relative(resolvedActualStorage, resolvedDummyStorage);
      if (
        resolvedDummyStorage === resolvedActualStorage ||
        (!rel.startsWith("..") && !path.isAbsolute(rel))
      ) {
        throw new RuntimeConfigError(
          "SPARTA_DUMMY_PRIVATE_STORAGE_ROOT cannot reuse or be inside actual PRIVATE_STORAGE_ROOT"
        );
      }
    }

    const dbSslMode = getDatabaseSslMode(env, nodeEnv, dummyDatabaseUrl);
    const dbSslCaBase64 = getEnvValue(env, "DATABASE_SSL_CA_BASE64", nodeEnv);

    return {
      nodeEnv,
      databaseUrl: dummyDatabaseUrl,
      dummyDatabaseUrl,
      jwtSecret: getJwtSecret(env),
      workerSecret: getWorkerSecret(env, nodeEnv),
      appUrl: parseOptionalUrl(env, ["APP_BASE_URL", "NEXT_PUBLIC_APP_URL"], nodeEnv),
      privateStorageRoot: dummyStorageRoot,
      dbPoolMax: parseBoundedInteger(env, "DATABASE_POOL_MAX", 10, 1, 50, nodeEnv),
      dbConnectionTimeoutMs: parseBoundedInteger(
        env,
        "DATABASE_CONNECTION_TIMEOUT_MS",
        5_000,
        1_000,
        120_000,
        nodeEnv
      ),
      dbIdleTimeoutMs: parseBoundedInteger(
        env,
        "DATABASE_IDLE_TIMEOUT_MS",
        30_000,
        1_000,
        120_000,
        nodeEnv
      ),
      dbSslMode,
      dbSslCa: dbSslCaBase64
        ? Buffer.from(dbSslCaBase64, "base64").toString("utf8")
        : undefined,
      externalApi: getExternalApiConfig(env),
      mapTile: getMapTileConfig(env),
      email: {
        enabled: false,
        smtpPort: 587,
        smtpSecure: false,
        smtpFrom: "SPARTA Siaga Dummy <dummy@dummy.siaga.internal>",
        approvedTestRecipients: [],
      },
    };
  }

  const rawDatabaseUrl = getEnvValue(env, "DATABASE_URL", nodeEnv);
  const rawIsolatedUrl = getEnvValue(env, "SPARTA_ISOLATED_TEST_DATABASE_URL", nodeEnv);
  const isolatedDatabaseUrl = rawIsolatedUrl ? parsePostgresUrl(rawIsolatedUrl) : undefined;
  const rawReadOnlyUrl = getEnvValue(env, "SPARTA_PRODUCTION_READONLY_DATABASE_URL", nodeEnv);
  const productionReadOnlyDatabaseUrl = rawReadOnlyUrl ? parsePostgresUrl(rawReadOnlyUrl) : undefined;

  let databaseUrl: string;
  if (rawDatabaseUrl) {
    databaseUrl = parsePostgresUrl(rawDatabaseUrl);
  } else if (nodeEnv === "production" && !isTestExecutionContext()) {
    throw new RuntimeConfigError("Missing required environment variable: DATABASE_URL");
  } else {
    databaseUrl = "postgresql://isolated-guard@127.0.0.1:5432/siaga_blocked";
  }

  const privateStorageRoot = getEnvValue(env, "PRIVATE_STORAGE_ROOT", nodeEnv)
    || (nodeEnv === "production" ? "" : "storage");

  if (!privateStorageRoot) {
    throw new RuntimeConfigError("PRIVATE_STORAGE_ROOT is required in production");
  }
  if (nodeEnv === "production" && !isAbsoluteStoragePath(privateStorageRoot)) {
    throw new RuntimeConfigError("PRIVATE_STORAGE_ROOT must be absolute in production");
  }

  const dbSslMode = getDatabaseSslMode(env, nodeEnv, databaseUrl);
  const dbSslCaBase64 = getEnvValue(env, "DATABASE_SSL_CA_BASE64", nodeEnv);

  return {
    nodeEnv,
    databaseUrl,
    isolatedDatabaseUrl,
    productionReadOnlyDatabaseUrl,
    jwtSecret: getJwtSecret(env),
    workerSecret: getWorkerSecret(env, nodeEnv),
    appUrl: parseOptionalUrl(env, ["APP_BASE_URL", "NEXT_PUBLIC_APP_URL"], nodeEnv),
    spartaApiUrl: parseOptionalUrl(env, ["SPARTA_API_URL"], nodeEnv),
    spartaLoginUrl: parseOptionalUrl(env, ["SPARTA_LOGIN_URL"], nodeEnv),
    privateStorageRoot,
    dbPoolMax: parseBoundedInteger(env, "DATABASE_POOL_MAX", 10, 1, 50, nodeEnv),
    dbConnectionTimeoutMs: parseBoundedInteger(
      env,
      "DATABASE_CONNECTION_TIMEOUT_MS",
      5_000,
      1_000,
      120_000,
      nodeEnv
    ),
    dbIdleTimeoutMs: parseBoundedInteger(
      env,
      "DATABASE_IDLE_TIMEOUT_MS",
      30_000,
      1_000,
      120_000,
      nodeEnv
    ),
    dbSslMode,
    dbSslCa: dbSslCaBase64
      ? Buffer.from(dbSslCaBase64, "base64").toString("utf8")
      : undefined,
    externalApi: getExternalApiConfig(env),
    mapTile: getMapTileConfig(env),
    email: getEmailConfig(env, nodeEnv),
  };
}

export function validateProductionConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const config = getRuntimeConfig({ ...env, NODE_ENV: "production" });
  validateVapidCredentials(env, "production");
  return config;
}

export function validateDummyRuntimeConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const dummyEnv: NodeJS.ProcessEnv = {
    ...env,
    NODE_ENV: "production",
    SPARTA_ENVIRONMENT: env.SPARTA_ENVIRONMENT?.trim() || "dummy",
  };
  return getRuntimeConfig(dummyEnv);
}
