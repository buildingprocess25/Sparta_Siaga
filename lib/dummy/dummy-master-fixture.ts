import fs from "node:fs";
import path from "node:path";
import {
  CANONICAL_BRANCH_LIST,
  CanonicalBranchRecord,
} from "../branch-utils";
import { isValidHumanBusinessRole } from "../role-catalog";
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_KEYS,
  PermissionEffect,
  PermissionKey,
  ROLE_PERMISSION_CATALOG,
} from "../../types/permission";
import { Scope, SpartaRole, SystemRole } from "../../types/incident";

export const DUMMY_STORES_CSV_PATH = path.join(
  process.cwd(),
  "data",
  "dummy",
  "stores-dummy.csv"
);

export const EXPECTED_DUMMY_BRANCH_COUNTS: Readonly<Record<string, number>> = {
  SIDOARJO: 5,
  MANADO: 5,
  LOMBOK: 5,
  GORONTALO: 5,
  CIANJUR: 3,
  PALEMBANG: 3,
  BATAM: 2,
  BANJARMASIN: 2,
};

export const DUMMY_BRANCH_ORDER = Object.keys(
  EXPECTED_DUMMY_BRANCH_COUNTS
) as readonly string[];

export const DUMMY_BRANCH_ROLES = [
  { key: "bmc", label: "BMC" },
  { key: "bms", label: "BMS" },
  { key: "bes", label: "BES" },
  { key: "bec", label: "BEC" },
  { key: "bbs", label: "BBS" },
  { key: "bbc", label: "BBC" },
  { key: "bm", label: "BM Manager" },
] as const satisfies ReadonlyArray<{ key: SpartaRole; label: string }>;

export const DUMMY_ACTIVE_BUSINESS_ROLES: readonly SpartaRole[] = [
  "admin",
  "bm",
  "bmc",
  "bms",
  "bes",
  "bec",
  "bbs",
  "bbc",
];

export interface DummyBranchSpec {
  code: string;
  name: string;
  slug: string;
  aliases: string[];
  expectedStoreCount: number;
}

export interface DummyStoreSpec {
  id: string;
  kodeToko: string;
  namaToko: string;
  cabang: string;
  branchCode: string;
  alamat: string;
  latitude: number;
  longitude: number;
  latitudeText: string;
  longitudeText: string;
  frType: string;
  branchEmergencyContact: string;
}

export interface DummyAccountSpec {
  id: string;
  username: string;
  nik: string;
  name: string;
  email: string;
  systemRole: SystemRole;
  businessRole: SpartaRole;
  scope: Scope;
  branch: string | null;
  branchCode: string | null;
  status: "ACTIVE";
  source: "LOCAL";
}

export interface DummyRolePermissionSpec {
  id: string;
  businessRole: SpartaRole;
  permissionKey: PermissionKey;
  effect: PermissionEffect;
}

export interface DummyMasterFixture {
  branches: DummyBranchSpec[];
  stores: DummyStoreSpec[];
  accounts: DummyAccountSpec[];
  rolePermissions: DummyRolePermissionSpec[];
}

function toTitleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function buildCanonicalBranchMap(): Map<string, CanonicalBranchRecord> {
  const map = new Map<string, CanonicalBranchRecord>();
  for (const branch of CANONICAL_BRANCH_LIST) {
    map.set(branch.code.toUpperCase(), branch);
  }
  return map;
}

export function getDummyBranches(): DummyBranchSpec[] {
  const canonicalMap = buildCanonicalBranchMap();
  return DUMMY_BRANCH_ORDER.map((code) => {
    const canonical = canonicalMap.get(code);
    if (!canonical) {
      throw new Error(
        `Kode cabang dummy '${code}' tidak ditemukan di CANONICAL_BRANCH_LIST.`
      );
    }
    return {
      code: canonical.code,
      name: canonical.name,
      slug: canonical.code.toLowerCase(),
      aliases: [...canonical.aliases],
      expectedStoreCount: EXPECTED_DUMMY_BRANCH_COUNTS[code],
    };
  });
}

function parseDummyStoresCsv(csvPath: string): DummyStoreSpec[] {
  if (!fs.existsSync(csvPath)) {
    throw new Error(`Fixture toko dummy tidak ditemukan: ${csvPath}`);
  }

  const raw = fs.readFileSync(csvPath, "utf8").replace(/^\uFEFF/, "");
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    throw new Error(`Fixture toko dummy kosong atau tidak memiliki baris data: ${csvPath}`);
  }

  const header = lines[0];
  if (header !== "kode_toko,nama_toko,cabang,latitude,longitude") {
    throw new Error(
      `Header CSV '${header}' tidak sesuai format 'kode_toko,nama_toko,cabang,latitude,longitude'.`
    );
  }

  const allowedBranches = new Set(DUMMY_BRANCH_ORDER);
  const seenCodes = new Set<string>();
  const branchCounts = new Map<string, number>();
  const stores: DummyStoreSpec[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map((col) => col.trim());
    if (cols.length !== 5) {
      throw new Error(
        `Baris ${i + 1} pada ${csvPath} memiliki ${cols.length} kolom (diharapkan 5).`
      );
    }

    const [kodeToko, namaToko, cabangRaw, latitudeText, longitudeText] = cols;
    if (!/^DMY\d{3}$/.test(kodeToko)) {
      throw new Error(`Kode toko '${kodeToko}' tidak sesuai pola DMY001–DMY030.`);
    }
    if (seenCodes.has(kodeToko)) {
      throw new Error(`Duplikasi kode toko dummy '${kodeToko}'.`);
    }
    seenCodes.add(kodeToko);

    if (!namaToko) {
      throw new Error(`Nama toko kosong pada kode '${kodeToko}'.`);
    }

    const cabang = cabangRaw.toUpperCase();
    if (!allowedBranches.has(cabang)) {
      throw new Error(
        `Cabang '${cabang}' pada toko '${kodeToko}' bukan bagian dari 8 cabang dummy yang disetujui.`
      );
    }

    const latitude = Number(latitudeText);
    const longitude = Number(longitudeText);
    if (!Number.isFinite(latitude) || latitude < -12 || latitude > 7) {
      throw new Error(`Latitude tidak valid pada toko '${kodeToko}': ${latitudeText}`);
    }
    if (!Number.isFinite(longitude) || longitude < 94 || longitude > 142) {
      throw new Error(`Longitude tidak valid pada toko '${kodeToko}': ${longitudeText}`);
    }

    branchCounts.set(cabang, (branchCounts.get(cabang) ?? 0) + 1);

    stores.push({
      id: `SAT-${kodeToko}`,
      kodeToko,
      namaToko,
      cabang,
      branchCode: cabang,
      alamat: `Lokasi Dummy ${namaToko}, Cabang ${cabang}`,
      latitude,
      longitude,
      latitudeText,
      longitudeText,
      frType: "R",
      branchEmergencyContact: `Duty Officer Dummy Cabang ${cabang}`,
    });
  }

  if (stores.length !== 30) {
    throw new Error(
      `Jumlah toko dummy harus tepat 30, ditemukan ${stores.length}.`
    );
  }

  for (const branch of DUMMY_BRANCH_ORDER) {
    const actualCount = branchCounts.get(branch) ?? 0;
    const expectedCount = EXPECTED_DUMMY_BRANCH_COUNTS[branch];
    if (actualCount !== expectedCount) {
      throw new Error(
        `Komposisi toko cabang '${branch}' tidak sesuai: ditemukan ${actualCount}, diharapkan ${expectedCount}.`
      );
    }
  }

  return stores;
}

export function buildDummyAccounts(branches: readonly DummyBranchSpec[]): DummyAccountSpec[] {
  const accounts: DummyAccountSpec[] = [];

  for (const branch of branches) {
    const branchTitle = toTitleCase(branch.code);
    for (const roleDef of DUMMY_BRANCH_ROLES) {
      if (!isValidHumanBusinessRole(roleDef.key)) {
        throw new Error(`Role '${roleDef.key}' tidak valid di role catalog.`);
      }
      const username = `dummy.${roleDef.key}.${branch.slug}`;
      accounts.push({
        id: `usr_dummy_${roleDef.key}_${branch.slug}`,
        username,
        nik: username,
        name: `Dummy ${roleDef.label} ${branchTitle}`,
        email: `${username}@dummy.siaga.internal`,
        systemRole: "USER",
        businessRole: roleDef.key,
        scope: "BRANCH",
        branch: branch.code,
        branchCode: branch.code,
        status: "ACTIVE",
        source: "LOCAL",
      });
    }
  }

  if (!isValidHumanBusinessRole("admin")) {
    throw new Error("Role HO Admin ('admin') tidak valid di role catalog.");
  }

  accounts.push({
    id: "usr_dummy_ho_admin",
    username: "dummy.ho.admin",
    nik: "dummy.ho.admin",
    name: "Dummy HO Admin",
    email: "dummy.ho.admin@dummy.siaga.internal",
    systemRole: "USER",
    businessRole: "admin",
    scope: "HO",
    branch: null,
    branchCode: null,
    status: "ACTIVE",
    source: "LOCAL",
  });

  if (accounts.length !== 57) {
    throw new Error(`Jumlah akun dummy harus tepat 57, ditemukan ${accounts.length}.`);
  }

  return accounts;
}

export function buildDummyRolePermissions(): DummyRolePermissionSpec[] {
  const entries: DummyRolePermissionSpec[] = [];
  const validPermissionSet = new Set<string>(PERMISSION_KEYS);

  for (const role of DUMMY_ACTIVE_BUSINESS_ROLES) {
    const catalog = ROLE_PERMISSION_CATALOG[role];
    const defaults = DEFAULT_ROLE_PERMISSIONS[role];
    if (!catalog || !defaults) {
      throw new Error(`Katalog atau default permission untuk role '${role}' tidak ditemukan.`);
    }
    for (const permissionKey of catalog) {
      if (!validPermissionSet.has(permissionKey)) {
        throw new Error(`Permission '${permissionKey}' pada role '${role}' tidak dikenal.`);
      }
      const effect = defaults[permissionKey] ?? "ALLOW";
      entries.push({
        id: `perm_${role}_${permissionKey.toLowerCase()}`,
        businessRole: role,
        permissionKey,
        effect,
      });
    }
  }

  return entries;
}

export function loadDummyMasterFixture(
  csvPath: string = DUMMY_STORES_CSV_PATH
): DummyMasterFixture {
  const branches = getDummyBranches();
  const stores = parseDummyStoresCsv(csvPath);
  const accounts = buildDummyAccounts(branches);
  const rolePermissions = buildDummyRolePermissions();

  return {
    branches,
    stores,
    accounts,
    rolePermissions,
  };
}

export function checkStoreCodeCollisionsWithLocalMaster(
  stores: readonly DummyStoreSpec[],
  masterCsvPath: string = path.join(process.cwd(), "data", "stores-master.csv")
): string[] {
  if (!fs.existsSync(masterCsvPath)) {
    return [];
  }
  const dummyCodes = new Set(stores.map((s) => s.kodeToko.toUpperCase()));
  const collisions: string[] = [];
  const lines = fs.readFileSync(masterCsvPath, "utf8").split(/\r?\n/);

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.split(",");
    const kodeToko = (cols[1] || "").trim().toUpperCase();
    if (kodeToko && dummyCodes.has(kodeToko)) {
      collisions.push(kodeToko);
    }
  }

  return Array.from(new Set(collisions));
}
