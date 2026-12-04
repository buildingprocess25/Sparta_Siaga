export interface AlertViewer {
  systemRole?: string | null;
  scope?: string | null;
  businessRole?: string | null;
  branch?: string | null;
  branchCode?: string | null;
}

const HO_ROLES = new Set(["admin", "ho_admin", "gm_ho", "sm_ho"]);
const NATIONAL = new Set(["", "ALL", "NASIONAL", "NATIONAL"]);

const norm = (value?: string | null) => (value ?? "").trim().toUpperCase().replace(/\s+/g, " ");

/**
 * Whether a disaster alert gets the in-app popup and chime for this user. Branch staff only hear
 * alerts for their own branch; HO and System Admin hear every branch. Everyone still sees every
 * alert in the notification center and on the map.
 */
export function isAlertForViewer(viewer: AlertViewer | null | undefined, alertBranch?: string | null): boolean {
  if (!viewer) return false;
  if (viewer.systemRole === "ADMIN" || viewer.scope === "HO") return true;
  if (HO_ROLES.has((viewer.businessRole ?? "").toLowerCase())) return true;
  const target = norm(alertBranch);
  if (NATIONAL.has(target)) return true;
  return target === norm(viewer.branch) || (Boolean(viewer.branchCode) && target === norm(viewer.branchCode));
}
