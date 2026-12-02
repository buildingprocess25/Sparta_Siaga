import { branchMasterEnabled } from "./sparta-rollout";

export type MasterLocationKind = "STORE" | "FACILITY";

/** The one query method this guard needs; a pg Pool satisfies it. */
export interface ReportLocationDb {
  query(sql: string, args?: unknown[]): Promise<{ rows: any[] }>;
}

export interface MasterLocation {
  kind: MasterLocationKind;
  id: string;
  branch: string | null;
  branchCode: string | null;
}

/**
 * Finds the location of a manual report in the master tables so the server, not the client,
 * decides which branch the report belongs to. Returns null when the location is not in master.
 */
export async function lookupReportLocation(
  db: ReportLocationDb,
  kind: MasterLocationKind,
  rawId: string | null | undefined,
  // stores.branch_code only exists after migration 021 (branch master stage).
  options: { includeBranchCode?: boolean } = {}
): Promise<MasterLocation | null> {
  const includeBranchCode = options.includeBranchCode ?? branchMasterEnabled();
  const id = (rawId ?? "").trim().replace(/^FACILITY:/, "");
  if (!id) return null;

  if (kind === "STORE") {
    const { rows } = await db.query(
      `SELECT kode_toko, cabang${includeBranchCode ? ", branch_code" : ""}
         FROM stores
        WHERE kode_toko = $1 OR id::text = $1
        LIMIT 1`,
      [id]
    );
    const store = rows[0] as { kode_toko: string; cabang: string | null; branch_code?: string | null } | undefined;
    return store
      ? { kind, id: store.kode_toko, branch: store.cabang ?? null, branchCode: includeBranchCode ? store.branch_code ?? null : null }
      : null;
  }

  const { rows } = await db.query(
    `SELECT id::text AS id, branch_id
       FROM facilities
      WHERE id::text = $1 OR code = $1
      LIMIT 1`,
    [id]
  );
  const facility = rows[0] as { id: string; branch_id: string | null } | undefined;
  return facility ? { kind, id: String(facility.id), branch: facility.branch_id ?? null, branchCode: null } : null;
}
