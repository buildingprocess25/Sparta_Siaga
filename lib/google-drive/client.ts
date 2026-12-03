import { google, type drive_v3 } from "googleapis";
import { isDummyEnvironment, isDummyEnvironmentRequested } from "@/lib/environment-policy";

// Same OAuth2 + refresh-token pattern as sparta-engineering/lib/google-drive/client.ts.
// Credentials come only from the environment; they are never logged or returned.

export interface DriveConfig {
  rootFolderId: string;
}

let cachedClient: drive_v3.Drive | null = null;

function env(name: string): string {
  return (process.env[name] ?? "").trim();
}

/**
 * Null when Drive is not configured for this environment; callers then keep files on the volume.
 * The dummy ecosystem only uses Drive with its own root, never the actual one.
 */
export function getDriveConfig(): DriveConfig | null {
  if (!env("GOOGLE_CLIENT_ID") || !env("GOOGLE_CLIENT_SECRET") || !env("GOOGLE_REFRESH_TOKEN")) return null;

  const actualRoot = env("GOOGLE_DRIVE_ROOT_FOLDER_ID");
  if (isDummyEnvironment() || isDummyEnvironmentRequested()) {
    const dummyRoot = env("GOOGLE_DRIVE_ROOT_FOLDER_ID_DUMMY");
    if (!dummyRoot || dummyRoot === actualRoot) return null;
    return { rootFolderId: dummyRoot };
  }
  return actualRoot ? { rootFolderId: actualRoot } : null;
}

export function getDriveClient(): drive_v3.Drive {
  if (typeof window !== "undefined") {
    throw new Error("Google Drive client must only run on the server");
  }
  if (cachedClient) return cachedClient;
  const oauth2Client = new google.auth.OAuth2(env("GOOGLE_CLIENT_ID"), env("GOOGLE_CLIENT_SECRET"));
  oauth2Client.setCredentials({ refresh_token: env("GOOGLE_REFRESH_TOKEN") });
  cachedClient = google.drive({ version: "v3", auth: oauth2Client });
  return cachedClient;
}
