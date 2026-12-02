const VALID_BASE_PATH_SEGMENT = /^[A-Za-z0-9._-]+$/;

/**
 * Normalizes an optional sub-path mount (e.g. "/pengujian") into canonical form without trailing slash.
 */
export function normalizeAppBasePathRaw(raw) {
  const trimmed = (raw || "").trim();
  if (!trimmed || trimmed === "/") {
    return "";
  }

  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const withoutTrailingSlash = withLeadingSlash.replace(/\/+$/, "");

  if (
    withoutTrailingSlash.includes("//") ||
    withoutTrailingSlash.includes("..") ||
    withoutTrailingSlash.includes("\\")
  ) {
    const err = new Error(`INVALID_APP_BASE_PATH: Path '${raw}' tidak valid.`);
    err.code = "INVALID_APP_BASE_PATH";
    throw err;
  }

  const segments = withoutTrailingSlash.slice(1).split("/");
  if (segments.some((seg) => !seg || !VALID_BASE_PATH_SEGMENT.test(seg))) {
    const err = new Error(`INVALID_APP_BASE_PATH: Path '${raw}' mengandung karakter terlarang.`);
    err.code = "INVALID_APP_BASE_PATH";
    throw err;
  }

  return withoutTrailingSlash;
}

function normalizeServerEnvFlag(value) {
  switch ((value || "").trim().toLowerCase()) {
    case "":
      return null;
    case "production":
    case "prod":
      return "production";
    case "development":
    case "dev":
      return "development";
    case "test":
    case "testing":
      return "test";
    case "dummy":
      return "dummy";
    default:
      return "__INVALID__";
  }
}

function normalizeClientEnvFlag(value) {
  switch ((value || "").trim().toLowerCase()) {
    case "":
      return null;
    case "production":
    case "prod":
      return "production";
    case "development":
    case "dev":
      return "development";
    case "test":
    case "testing":
      return "test";
    case "dummy":
      return "dummy";
    default:
      return "__INVALID__";
  }
}

function createConsistencyError(code, message) {
  const err = new Error(`${code}: ${message}`);
  err.code = code;
  return err;
}

export function isDummyRequestedFromEnv(env = process.env) {
  const appEnv = (env.APP_ENV || "").trim().toLowerCase();
  const spartaEnv = (env.SPARTA_ENVIRONMENT || "").trim().toLowerCase();
  const dummyFlag = (env.SPARTA_DUMMY_MODE || "").trim().toLowerCase();
  const publicEnv = (env.NEXT_PUBLIC_SPARTA_ENVIRONMENT || "").trim().toLowerCase();
  return (
    appEnv === "dummy" ||
    spartaEnv === "dummy" ||
    dummyFlag === "true" ||
    publicEnv === "dummy"
  );
}

export function resolveAppBasePathFromEnv(env = process.env) {
  return normalizeAppBasePathRaw(
    env.NEXT_PUBLIC_APP_BASE_PATH || env.SPARTA_APP_BASE_PATH || ""
  );
}

/**
 * Fail-closed consistency check across server environment flags, client NEXT_PUBLIC flags,
 * basePath configuration, and dummy worker guardrails.
 */
export function validateRuntimeEnvironmentConsistency(env = process.env) {
  const nodeEnv = (env.NODE_ENV || "").trim().toLowerCase();
  const appEnv = normalizeServerEnvFlag(env.APP_ENV);
  const spartaEnv = normalizeServerEnvFlag(env.SPARTA_ENVIRONMENT);

  if (appEnv === "__INVALID__" || spartaEnv === "__INVALID__") {
    throw createConsistencyError(
      "ENV_CONFLICT_SERVER_FLAGS",
      "Nilai APP_ENV atau SPARTA_ENVIRONMENT tidak dikenali."
    );
  }
  if (appEnv && spartaEnv && appEnv !== spartaEnv) {
    throw createConsistencyError(
      "ENV_CONFLICT_SERVER_FLAGS",
      `APP_ENV ('${appEnv}') bertentangan dengan SPARTA_ENVIRONMENT ('${spartaEnv}').`
    );
  }

  const serverEnv = appEnv || spartaEnv || null;
  const dummyFlag = (env.SPARTA_DUMMY_MODE || "").trim().toLowerCase() === "true";
  if (dummyFlag && serverEnv && serverEnv !== "dummy") {
    throw createConsistencyError(
      "ENV_CONFLICT_SERVER_FLAGS",
      `SPARTA_DUMMY_MODE=true bertentangan dengan environment server '${serverEnv}'.`
    );
  }

  const publicEnv = normalizeClientEnvFlag(env.NEXT_PUBLIC_SPARTA_ENVIRONMENT);
  if (publicEnv === "__INVALID__") {
    throw createConsistencyError(
      "ENV_CONFLICT_CLIENT_FLAG",
      "Nilai NEXT_PUBLIC_SPARTA_ENVIRONMENT tidak dikenali."
    );
  }
  if (nodeEnv === "production" && (publicEnv === "development" || publicEnv === "test")) {
    throw createConsistencyError(
      "ENV_CONFLICT_CLIENT_FLAG",
      `NEXT_PUBLIC_SPARTA_ENVIRONMENT='${publicEnv}' tidak valid pada NODE_ENV=production.`
    );
  }

  const serverDummy = serverEnv === "dummy" || (!serverEnv && dummyFlag);
  const clientDummy = publicEnv === "dummy";

  if (!serverDummy && clientDummy) {
    throw createConsistencyError(
      "ENV_CONFLICT_SERVER_CLIENT_MODE",
      "NEXT_PUBLIC_SPARTA_ENVIRONMENT=dummy bertentangan dengan konfigurasi server non-dummy."
    );
  }
  if (serverDummy && publicEnv && publicEnv !== "dummy") {
    throw createConsistencyError(
      "ENV_CONFLICT_SERVER_CLIENT_MODE",
      `Environment server dummy bertentangan dengan NEXT_PUBLIC_SPARTA_ENVIRONMENT='${publicEnv}'.`
    );
  }
  if (serverDummy && nodeEnv === "production" && !publicEnv) {
    throw createConsistencyError(
      "ENV_CONFLICT_SERVER_CLIENT_MODE",
      "Mode dummy Production mewajibkan NEXT_PUBLIC_SPARTA_ENVIRONMENT=dummy agar bundle klien dan server konsisten."
    );
  }

  const isDummy = serverDummy || clientDummy;

  if (isDummy && (env.SPARTA_DEV_DATA_MODE || "").trim()) {
    throw createConsistencyError(
      "ENV_CONFLICT_DUMMY_DEV_MODE",
      "SPARTA_DEV_DATA_MODE tidak boleh diaktifkan bersama Ekosistem Dummy."
    );
  }

  if (isDummy && (env.SPARTA_AUTONOMOUS_WORKER_ENABLED || "").trim().toLowerCase() === "true") {
    throw createConsistencyError(
      "ENV_CONFLICT_DUMMY_WORKER_ENABLED",
      "SPARTA_AUTONOMOUS_WORKER_ENABLED=true dilarang pada Ekosistem Dummy."
    );
  }

  const serverBase = normalizeAppBasePathRaw(env.SPARTA_APP_BASE_PATH || "");
  const clientBase = normalizeAppBasePathRaw(env.NEXT_PUBLIC_APP_BASE_PATH || "");

  if (serverBase && clientBase && serverBase !== clientBase) {
    throw createConsistencyError(
      "ENV_CONFLICT_BASE_PATH",
      `SPARTA_APP_BASE_PATH ('${serverBase}') tidak sama dengan NEXT_PUBLIC_APP_BASE_PATH ('${clientBase}').`
    );
  }
  if (nodeEnv === "production" && Boolean(serverBase) !== Boolean(clientBase)) {
    throw createConsistencyError(
      "ENV_CONFLICT_BASE_PATH_PARTIAL",
      `Konfigurasi basePath parsial: SPARTA_APP_BASE_PATH='${serverBase}' dan NEXT_PUBLIC_APP_BASE_PATH='${clientBase}' harus konsisten.`
    );
  }

  const appBasePath = clientBase || serverBase || "";
  if (!isDummy && (appBasePath === "/pengujian" || appBasePath.startsWith("/pengujian/"))) {
    throw createConsistencyError(
      "ENV_CONFLICT_ACTUAL_ON_DUMMY_BASE_PATH",
      "Instance non-dummy dilarang menggunakan basePath /pengujian."
    );
  }

  if (isDummy && nodeEnv === "production") {
    const actualJwt = (env.JWT_SECRET || "").trim();
    const dummyJwt = (env.SPARTA_DUMMY_JWT_SECRET || "").trim();
    if (actualJwt && dummyJwt && actualJwt === dummyJwt) {
      throw createConsistencyError(
        "ENV_CONFLICT_DUMMY_ACTUAL_CREDENTIALS",
        "SPARTA_DUMMY_JWT_SECRET tidak boleh sama dengan JWT_SECRET aktual."
      );
    }
  }

  return {
    isDummy,
    serverEnv: serverEnv || (serverDummy ? "dummy" : nodeEnv === "production" ? "production" : "development"),
    publicEnv,
    appBasePath,
    workerEnabled: (env.SPARTA_AUTONOMOUS_WORKER_ENABLED || "").trim().toLowerCase() === "true",
  };
}
