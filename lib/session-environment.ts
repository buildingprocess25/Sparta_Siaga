import { getActiveSessionEnvironmentTag, getSpartaEnvironment } from "./environment-policy";
import { hasAnyDummyIdentityMarker, isDummyAccountIdentity } from "./dummy/dummy-auth";

export function currentSessionEnvironment(): string { return getActiveSessionEnvironmentTag(); }
export function hasCurrentRefreshEnvironment(token: unknown): token is string {
  return typeof token === "string" && token.startsWith(`${currentSessionEnvironment()}.`) && /^[a-z-]+\.[A-Za-z0-9_-]{43}$/.test(token);
}
export function canUseSessionIdentity(user: {
  id: string;
  nik?: string | null;
  email?: string | null;
  source?: string | null;
  ssoStatus?: string | null;
  systemRole?: string | null;
  businessRole?: string | null;
  scope?: string | null;
  branch?: string | null;
}): boolean {
  const env = getSpartaEnvironment();
  if (env === "dummy") {
    return isDummyAccountIdentity(user);
  }
  if (env !== "production") return true;
  if (hasAnyDummyIdentityMarker(user)) return false;
  return !(user.source?.toUpperCase() === "DEVELOPMENT" || user.ssoStatus === "UAT_PERSONA" ||
    user.email?.toLowerCase().endsWith("@sparta-siaga.local") || /^(DEV_|UAT_)/i.test(user.nik || "") ||
    /^(USR-DEMO|USR-BMS-001|USR-BM-G001)/i.test(user.id));
}
