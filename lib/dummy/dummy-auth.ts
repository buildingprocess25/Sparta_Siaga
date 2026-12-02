import bcrypt from "bcryptjs";
import {
  DUMMY_ACTIVE_BUSINESS_ROLES,
  DUMMY_BRANCH_ORDER,
} from "./dummy-master-fixture";

export const DUMMY_EMAIL_DOMAIN = "@dummy.siaga.internal";

const DUMMY_BUSINESS_ROLE_SET = new Set<string>(DUMMY_ACTIVE_BUSINESS_ROLES);
const DUMMY_BRANCH_SET = new Set<string>(DUMMY_BRANCH_ORDER);

// Valid 60-char bcrypt hash used strictly for constant-time timing parity when user is missing/rejected.
const CONSTANT_TIME_DUMMY_BCRYPT_HASH =
  "$2a$12$8K1p/a0dL1LXMIgoEDFrwOfMQ1/0V9zJ2aL1r5v0nZ8w2zW9X5Y2K";

export interface DummyIdentityCheckInput {
  id: string;
  nik?: string | null;
  email?: string | null;
  systemRole?: string | null;
  businessRole?: string | null;
  scope?: string | null;
  branch?: string | null;
  source?: string | null;
  ssoStatus?: string | null;
}

export function hasAnyDummyIdentityMarker(user: {
  id?: string | null;
  nik?: string | null;
  email?: string | null;
}): boolean {
  const id = (user.id || "").trim().toLowerCase();
  const nik = (user.nik || "").trim().toLowerCase();
  const email = (user.email || "").trim().toLowerCase();
  return (
    id.startsWith("usr_dummy_") ||
    nik.startsWith("dummy.") ||
    email.endsWith(DUMMY_EMAIL_DOMAIN)
  );
}

/**
 * Verifies that a user record strictly conforms to the provisioned 57 dummy accounts
 * (56 branch-scoped accounts + 1 non-System-Admin HO Admin account).
 */
export function isDummyAccountIdentity(user: DummyIdentityCheckInput | null | undefined): boolean {
  if (!user) return false;

  const id = (user.id || "").trim().toLowerCase();
  const nik = (user.nik || "").trim().toLowerCase();
  const email = (user.email || "").trim().toLowerCase();
  const systemRole = (user.systemRole || "").trim().toUpperCase();
  const source = (user.source || "LOCAL").trim().toUpperCase();
  const businessRole = (user.businessRole || "").trim().toLowerCase();
  const scope = (user.scope || "").trim().toUpperCase();
  const branch = (user.branch || "").trim().toUpperCase();

  if (!id.startsWith("usr_dummy_")) return false;
  if (!nik.startsWith("dummy.")) return false;
  if (!email.endsWith(DUMMY_EMAIL_DOMAIN)) return false;
  if (systemRole !== "USER") return false;
  if (source !== "LOCAL") return false;
  if (user.ssoStatus && user.ssoStatus !== "ACTIVE") return false;
  if (!DUMMY_BUSINESS_ROLE_SET.has(businessRole)) return false;

  if (businessRole === "admin") {
    return scope === "HO" && !branch;
  }

  return scope === "BRANCH" && DUMMY_BRANCH_SET.has(branch);
}

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_FAILURES_PER_IDENTIFIER = 5;
const MAX_FAILURES_PER_IP = 15;
const MAX_TRACKED_BUCKETS = 5000;

const failureStore = new Map<string, number[]>();

function pruneBucket(timestamps: number[], now: number): number[] {
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  return timestamps.filter((ts) => ts > cutoff);
}

function pruneStoreIfNeeded(now: number): void {
  if (failureStore.size <= MAX_TRACKED_BUCKETS) return;
  for (const [key, list] of failureStore.entries()) {
    const active = pruneBucket(list, now);
    if (active.length === 0) failureStore.delete(key);
    else failureStore.set(key, active);
  }
}

export function extractClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "unknown";
}

function normalizeIdentifierKey(identifier: string): string {
  return `id:${identifier.trim().toLowerCase()}`;
}

function normalizeIpKey(ip: string): string {
  return `ip:${ip.trim().toLowerCase() || "unknown"}`;
}

export function checkDummyLoginRateLimit(
  identifier: string,
  ip: string,
  now: number = Date.now()
): { allowed: true } | { allowed: false; retryAfterSeconds: number; reason: string } {
  const idKey = normalizeIdentifierKey(identifier);
  const ipKey = normalizeIpKey(ip);

  const idAttempts = pruneBucket(failureStore.get(idKey) || [], now);
  if (idAttempts.length > 0) failureStore.set(idKey, idAttempts);
  else failureStore.delete(idKey);

  const ipAttempts = pruneBucket(failureStore.get(ipKey) || [], now);
  if (ipAttempts.length > 0) failureStore.set(ipKey, ipAttempts);
  else failureStore.delete(ipKey);

  if (idAttempts.length >= MAX_FAILURES_PER_IDENTIFIER) {
    const oldest = idAttempts[0]!;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    return {
      allowed: false,
      retryAfterSeconds,
      reason: "Terlalu banyak percobaan login gagal untuk akun ini. Coba lagi beberapa menit.",
    };
  }

  if (ipAttempts.length >= MAX_FAILURES_PER_IP) {
    const oldest = ipAttempts[0]!;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    return {
      allowed: false,
      retryAfterSeconds,
      reason: "Terlalu banyak percobaan login gagal dari alamat jaringan Anda. Coba lagi nanti.",
    };
  }

  return { allowed: true };
}

export function recordDummyLoginFailure(
  identifier: string,
  ip: string,
  now: number = Date.now()
): void {
  pruneStoreIfNeeded(now);
  for (const key of [normalizeIdentifierKey(identifier), normalizeIpKey(ip)]) {
    const current = pruneBucket(failureStore.get(key) || [], now);
    current.push(now);
    failureStore.set(key, current);
  }
}

export function clearDummyLoginFailures(identifier: string): void {
  failureStore.delete(normalizeIdentifierKey(identifier));
}

export function resetDummyLoginRateLimiter(): void {
  failureStore.clear();
}

export async function verifyDummyPasswordConstantTime(
  candidate: string,
  hash: string | null | undefined
): Promise<boolean> {
  if (!hash) {
    await bcrypt.compare(candidate, CONSTANT_TIME_DUMMY_BCRYPT_HASH);
    return false;
  }
  return bcrypt.compare(candidate, hash);
}
