const VALID_BASE_PATH_SEGMENT = /^[A-Za-z0-9._-]+$/;

/**
 * Normalizes an optional sub-path mount (e.g. "/pengujian") into canonical form without trailing slash.
 */
export function normalizeAppBasePath(raw?: string | null): string {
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
    throw new Error(`INVALID_APP_BASE_PATH: Path '${raw}' tidak valid.`);
  }

  const segments = withoutTrailingSlash.slice(1).split("/");
  if (segments.some((seg) => !seg || !VALID_BASE_PATH_SEGMENT.test(seg))) {
    throw new Error(`INVALID_APP_BASE_PATH: Path '${raw}' mengandung karakter terlarang.`);
  }

  return withoutTrailingSlash;
}

/**
 * Resolves the configured Next.js basePath for this runtime instance ("" for root mount, "/pengujian" for dummy).
 */
export function getAppBasePath(env: NodeJS.ProcessEnv = process.env): string {
  return normalizeAppBasePath(
    env.NEXT_PUBLIC_APP_BASE_PATH || env.SPARTA_APP_BASE_PATH || ""
  );
}

/**
 * Prepends the active app basePath to root-relative paths without double-prefixing or touching full URLs.
 */
export function withAppBasePath(pathname: string, basePath = getAppBasePath()): string {
  if (!pathname) {
    return basePath || "/";
  }
  if (/^(https?:\/\/|\/\/|blob:|data:|mailto:|tel:|#)/i.test(pathname)) {
    return pathname;
  }

  const normalizedBase = normalizeAppBasePath(basePath);
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  if (!normalizedBase) {
    return normalizedPath;
  }

  if (normalizedPath === normalizedBase || normalizedPath.startsWith(`${normalizedBase}/`)) {
    return normalizedPath;
  }

  return normalizedPath === "/" ? normalizedBase : `${normalizedBase}${normalizedPath}`;
}

/**
 * Detects whether dummy environment mode was explicitly requested via environment variables.
 */
export function isDummyEnvironmentRequested(env: NodeJS.ProcessEnv = process.env): boolean {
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

/**
 * Client-safe detection for Dummy Ecosystem / /pengujian subpath.
 */
export function isDummyClientMode(): boolean {
  if ((process.env.NEXT_PUBLIC_SPARTA_ENVIRONMENT || "").trim().toLowerCase() === "dummy") {
    return true;
  }
  const configuredBase = getAppBasePath();
  if (configuredBase === "/pengujian") {
    return true;
  }
  if (typeof window !== "undefined") {
    const p = window.location.pathname || "";
    if (p === "/pengujian" || p.startsWith("/pengujian/")) {
      return true;
    }
  }
  return false;
}
