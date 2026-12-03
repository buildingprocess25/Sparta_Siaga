import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  DEFAULT_ROLE_PERMISSIONS,
  OPERATIONAL_PERMISSIONS,
  ROLE_PERMISSION_CATALOG,
} from "../types/permission";
import {
  canSubmitInspectionAsync,
  checkUserPermission,
  getExpectedCoordinatorRole,
  getExpectedSpecialistRole,
} from "../lib/permission-service";
import {
  canActOnReport,
  canApproveAsBm,
  canCloseReport,
  canCreateEstimation,
  canCreateManagementInstruction,
  canInspectReport,
  canUpdateProgress,
  canViewReport,
  type UserContext,
} from "../lib/report-permissions";
import { checkClientPermission } from "../lib/client-permissions";
import {
  AUTO_INIT_ESTIMATION_NOTE_PREFIX,
  resolveHandlerForIncident,
} from "../lib/estimation-service";
import { deriveWorkflowActions } from "../lib/workflow-actions";
import { checkOperationalProgressGating } from "../lib/milestone-service";
import { getExternalSystemConfig } from "../lib/external-systems-config";
import type { IncidentRecord } from "../types/incident";
import type { UserIdentity } from "../lib/identity";

function makeIncident(overrides: Partial<IncidentRecord> = {}): IncidentRecord {
  return {
    id: "INC-TEST-HARDENING-001",
    date: "2026-12-03T00:00:00.000Z",
    disasterType: "earthquake",
    reportOrigin: "manual",
    tkpType: "toko",
    storeId: "T001",
    storeName: "Alfamart Test Bandung",
    branch: "BANDUNG",
    branchCode: "BZ01",
    locationCity: "Bandung",
    locationKind: "STORE",
    status: "confirmed_affected",
    progress: 0,
    timeline: [],
    createdAt: "2026-12-03T00:00:00.000Z",
    updatedAt: "2026-12-03T00:00:00.000Z",
    ...overrides,
  };
}

function makeUser(overrides: Partial<UserContext> = {}): UserContext {
  return {
    id: "usr_test_01",
    name: "Test User",
    email: "test@sparta.local",
    nik: "TEST001",
    role: "bms",
    systemRole: "USER",
    scope: "BRANCH",
    branch: "BANDUNG",
    branchCode: "BZ01",
    ...overrides,
  };
}

function toIdentity(user: UserContext): UserIdentity {
  return {
    id: user.id,
    userId: user.id,
    nik: user.nik || "TEST001",
    name: user.name,
    avatarUrl: null,
    systemRole: user.systemRole,
    businessRole: user.role,
    scope: user.scope,
    branch: user.branch,
    branchCode: user.branchCode ?? null,
    role: user.role,
    position: user.role || "User",
  };
}

test("Role catalogs grant WORK_READINESS_UPDATE to BES, ESTIMATION_TRIGGER + WORK_READINESS_UPDATE to BBS, and remove REPORT_CONFIRM from BM", () => {
  assert.ok(ROLE_PERMISSION_CATALOG.bes.includes("WORK_READINESS_UPDATE"));
  assert.equal(DEFAULT_ROLE_PERMISSIONS.bes.WORK_READINESS_UPDATE, "ALLOW");

  assert.ok(ROLE_PERMISSION_CATALOG.bbs.includes("ESTIMATION_TRIGGER"));
  assert.ok(ROLE_PERMISSION_CATALOG.bbs.includes("WORK_READINESS_UPDATE"));
  assert.equal(DEFAULT_ROLE_PERMISSIONS.bbs.ESTIMATION_TRIGGER, "ALLOW");
  assert.equal(DEFAULT_ROLE_PERMISSIONS.bbs.WORK_READINESS_UPDATE, "ALLOW");

  assert.ok(!ROLE_PERMISSION_CATALOG.bm.includes("REPORT_CONFIRM"));
  assert.equal(DEFAULT_ROLE_PERMISSIONS.bm.REPORT_CONFIRM, undefined);
});

test("Facility TKP helpers map Toko/DC/Building consistently across specialists, coordinators, and handlers", () => {
  assert.equal(getExpectedSpecialistRole({ tkpType: "toko" }), "bms");
  assert.equal(getExpectedSpecialistRole({ tkpType: "dc" }), "bes");
  assert.equal(getExpectedSpecialistRole({ locationKind: "FACILITY" }), "bes");
  assert.equal(getExpectedSpecialistRole({ tkpType: "building" }), "bbs");

  assert.equal(getExpectedCoordinatorRole({ tkpType: "toko" }), "bmc");
  assert.equal(getExpectedCoordinatorRole({ tkpType: "dc" }), "bec");
  assert.equal(getExpectedCoordinatorRole({ locationKind: "FACILITY" }), "bec");
  assert.equal(getExpectedCoordinatorRole({ tkpType: "building" }), "bbc");

  assert.equal(resolveHandlerForIncident({ tkpType: "toko" }), "BMS");
  assert.equal(resolveHandlerForIncident({ tkpType: "dc" }), "BES");
  assert.equal(resolveHandlerForIncident({ locationKind: "FACILITY" }), "BES");
  assert.equal(resolveHandlerForIncident({ tkpType: "building" }), "BUILDING");

  const buildingExt = getExternalSystemConfig("building");
  assert.equal(buildingExt.targetRole, "BBS");
  assert.equal(buildingExt.tkpType, "building");
});

test("System ADMIN is blocked from ALL operational permissions (Zero Operational Bypass) while retaining administrative/monitoring access", async () => {
  const sysAdmin = makeUser({
    id: "usr_sysadmin_01",
    name: "System Admin",
    role: "admin",
    systemRole: "ADMIN",
    scope: "HO",
    branch: null,
    branchCode: null,
  });
  const sysAdminIdentity = toIdentity(sysAdmin);
  const report = makeIncident({ status: "pending_confirmation" });

  for (const perm of OPERATIONAL_PERMISSIONS) {
    const serverRes = await checkUserPermission({
      user: sysAdmin,
      permission: perm,
      report,
      overrides: [],
    });
    assert.equal(serverRes.authorized, false, `Server must deny ${perm} for System ADMIN`);

    const clientRes = checkClientPermission({
      identity: sysAdminIdentity,
      permission: perm,
      report,
    });
    assert.equal(clientRes.authorized, false, `Client must deny ${perm} for System ADMIN`);
  }

  const inspectionRes = await canSubmitInspectionAsync(sysAdmin, report);
  assert.equal(inspectionRes.authorized, false, "System ADMIN cannot submit inspection");

  assert.equal(canActOnReport(sysAdmin, report), false);
  assert.equal(canInspectReport(sysAdmin, report), false);
  assert.equal(canApproveAsBm(sysAdmin, report), false);
  assert.equal(canCreateEstimation(sysAdmin, report), false);
  assert.equal(canUpdateProgress(sysAdmin, report), false);
  assert.equal(canCloseReport(sysAdmin, report), false);

  // Administrative & monitoring permissions remain allowed
  for (const allowedPerm of [
    "REPORT_VIEW_ALL",
    "NOTIFICATION_VIEW",
    "ESTIMATION_VIEW",
  ] as const) {
    const serverRes = await checkUserPermission({
      user: sysAdmin,
      permission: allowedPerm,
      report: makeIncident({ status: "confirmed_affected", verification: { confirmedBy: "BMS", confirmedAt: "now", isDamaged: true, bmApproval: { decision: "approved", decidedBy: "BM", decidedAt: "now" } } }),
      overrides: [],
    });
    assert.equal(serverRes.authorized, true, `Server must allow ${allowedPerm} for System ADMIN`);

    const clientRes = checkClientPermission({
      identity: sysAdminIdentity,
      permission: allowedPerm,
      report,
    });
    assert.equal(clientRes.authorized, true, `Client must allow ${allowedPerm} for System ADMIN`);
  }

  assert.equal(canViewReport(sysAdmin, report), true);
  assert.equal(canCreateManagementInstruction(sysAdmin), false);
});

test("Only GM HO and SM HO may create management instructions, even with an ALLOW override", async () => {
  const allowOverride = [{
    id: "ov_mic", userId: "x", permissionKey: "MANAGEMENT_INSTRUCTION_CREATE", effect: "ALLOW",
    scopeType: "ALL_BRANCHES", branchCode: null, reason: "uji", startsAt: null, expiresAt: null, revokedAt: null,
  }] as any;
  const cases = [
    { role: "gm_ho", scope: "HO", allowed: true },
    { role: "sm_ho", scope: "HO", allowed: true },
    { role: "admin", scope: "HO", allowed: false },
    { role: "ho_admin", scope: "HO", allowed: false },
    { role: "bm", scope: "BRANCH", allowed: false },
  ] as const;

  for (const c of cases) {
    const user = makeUser({
      id: `usr_mic_${c.role}`,
      role: c.role,
      scope: c.scope,
      branch: c.scope === "HO" ? null : "BANDUNG",
      branchCode: c.scope === "HO" ? null : "BZ01",
    });
    const server = await checkUserPermission({ user, permission: "MANAGEMENT_INSTRUCTION_CREATE", report: makeIncident(), overrides: allowOverride });
    assert.equal(server.authorized, c.allowed, `server ${c.role}`);
    const client = checkClientPermission({ identity: { ...toIdentity(user), overrides: allowOverride } as any, permission: "MANAGEMENT_INSTRUCTION_CREATE", report: makeIncident() });
    assert.equal(client.authorized, c.allowed, `client ${c.role}`);
    assert.equal(canCreateManagementInstruction(user), c.allowed, `sync ${c.role}`);
    assert.equal(ROLE_PERMISSION_CATALOG[c.role]?.includes("MANAGEMENT_INSTRUCTION_CREATE") ?? false, c.allowed, `catalog ${c.role}`);
  }
});

test("HO roles block operational actions; GM/SM HO keep MANAGEMENT_INSTRUCTION_CREATE", async () => {
  for (const hoRole of ["gm_ho", "sm_ho"] as const) {
    const hoUser = makeUser({
      id: `usr_${hoRole}`,
      role: hoRole,
      systemRole: "USER",
      scope: "HO",
      branch: null,
      branchCode: null,
    });
    const hoIdentity = toIdentity(hoUser);
    const report = makeIncident();

    const serverInstr = await checkUserPermission({
      user: hoUser,
      permission: "MANAGEMENT_INSTRUCTION_CREATE",
      report,
      overrides: [],
    });
    assert.equal(serverInstr.authorized, true, `Server must allow MANAGEMENT_INSTRUCTION_CREATE for HO ${hoRole}`);

    const clientInstr = checkClientPermission({
      identity: hoIdentity,
      permission: "MANAGEMENT_INSTRUCTION_CREATE",
      report,
    });
    assert.equal(clientInstr.authorized, true, `Client must allow MANAGEMENT_INSTRUCTION_CREATE for HO ${hoRole}`);

    const serverConfirm = await checkUserPermission({
      user: hoUser,
      permission: "REPORT_CONFIRM",
      report: makeIncident({ status: "pending_confirmation" }),
      overrides: [],
    });
    assert.equal(serverConfirm.authorized, false, `HO ${hoRole} must be denied operational REPORT_CONFIRM`);
  }
});

test("BES and BBS have branch-scoped readiness and estimation permissions", async () => {
  const besBandung = makeUser({ role: "bes", branch: "BANDUNG", branchCode: "BZ01" });
  const bbsBandung = makeUser({ role: "bbs", branch: "BANDUNG", branchCode: "BZ01" });

  const dcBandung = makeIncident({ tkpType: "dc", locationKind: "FACILITY", branch: "BANDUNG", branchCode: "BZ01" });
  const dcJakarta = makeIncident({ tkpType: "dc", locationKind: "FACILITY", branch: "JAKARTA", branchCode: "JZ01" });
  const bldBandung = makeIncident({ tkpType: "building", branch: "BANDUNG", branchCode: "BZ01" });
  const bldJakarta = makeIncident({ tkpType: "building", branch: "JAKARTA", branchCode: "JZ01" });

  const besOwnReadiness = await checkUserPermission({
    user: besBandung,
    permission: "WORK_READINESS_UPDATE",
    report: dcBandung,
    overrides: [],
  });
  assert.equal(besOwnReadiness.authorized, true);

  const besCrossReadiness = await checkUserPermission({
    user: besBandung,
    permission: "WORK_READINESS_UPDATE",
    report: dcJakarta,
    overrides: [],
  });
  assert.equal(besCrossReadiness.authorized, false);

  for (const perm of ["ESTIMATION_TRIGGER", "WORK_READINESS_UPDATE"] as const) {
    const bbsOwn = await checkUserPermission({
      user: bbsBandung,
      permission: perm,
      report: bldBandung,
      overrides: [],
    });
    assert.equal(bbsOwn.authorized, true, `BBS should be allowed ${perm} on own branch`);

    const bbsCross = await checkUserPermission({
      user: bbsBandung,
      permission: perm,
      report: bldJakarta,
      overrides: [],
    });
    assert.equal(bbsCross.authorized, false, `BBS should be denied ${perm} cross-branch`);
  }

  assert.equal(canCreateEstimation(besBandung, dcBandung), true);
  assert.equal(canCreateEstimation(bbsBandung, bldBandung), true);
  assert.equal(canCreateEstimation(besBandung, bldBandung), false);
});

test("Unified Opsi A milestone gating allows post-BM-approval work without deadlock and blocks pre-approval or terminal statuses", async () => {
  const confirmed = await checkOperationalProgressGating(makeIncident({ status: "confirmed_affected" }));
  assert.equal(confirmed.isProgressGated, false);

  const inEstimation = await checkOperationalProgressGating(makeIncident({ status: "in_estimation" }));
  assert.equal(inEstimation.isProgressGated, false);

  for (const blockedStatus of [
    "pending_confirmation",
    "verifying",
    "pending_bm_approval",
    "clarification_requested",
    "confirmed_safe",
    "rejected_invalid",
    "closed",
    "resolved",
  ] as const) {
    const res = await checkOperationalProgressGating(makeIncident({ status: blockedStatus }));
    assert.equal(res.isProgressGated, true, `Status '${blockedStatus}' must gate milestone/progress uploads`);
  }
});

test("PATCH /api/incidents/[id] route explicitly enforces protected workflow field blocklist and allowlist", () => {
  const routePath = path.join(process.cwd(), "app", "api", "incidents", "[id]", "route.ts");
  const source = fs.readFileSync(routePath, "utf8");

  assert.match(source, /PROTECTED_WORKFLOW_FIELD_MUTATION/);
  assert.match(source, /ADMIN_OPERATIONAL_BYPASS_BLOCKED/);
  assert.match(source, /NO_ALLOWED_PATCH_FIELDS/);
  for (const field of ["status", "progress", "verification", "closedAt"]) {
    assert.ok(source.includes(`"${field}"`), `PATCH guard must block '${field}'`);
  }
  assert.ok(!source.includes("checkMutationAuthorization"), "Legacy generic PATCH workflow path must be removed");
});

test("deriveWorkflowActions emits SUBMIT_COMPLETION when progress >= 100 across undefined, WAITING_PIC_SUBMISSION, and REVISION_REQUIRED, and omits on terminal status", () => {
  const bmsUser = makeUser({ role: "bms", branch: "BANDUNG", branchCode: "BZ01" });

  for (const completionStatus of [undefined, "WAITING_PIC_SUBMISSION", "REVISION_REQUIRED"] as const) {
    const actions = deriveWorkflowActions(
      bmsUser,
      makeIncident({ status: "in_maintenance", progress: 100, completionApprovalStatus: completionStatus }),
      { canSubmitCompletion: true, completionStatus: completionStatus ?? null }
    );
    assert.ok(
      actions.some((a) => a.id === "SUBMIT_COMPLETION"),
      `SUBMIT_COMPLETION must be derived for completionStatus=${String(completionStatus)}`
    );
  }

  const closedActions = deriveWorkflowActions(
    bmsUser,
    makeIncident({ status: "closed", progress: 100, completionApprovalStatus: "WAITING_PIC_SUBMISSION" }),
    { canSubmitCompletion: true, completionStatus: "WAITING_PIC_SUBMISSION" }
  );
  assert.equal(
    closedActions.some((a) => a.id === "SUBMIT_COMPLETION"),
    false,
    "SUBMIT_COMPLETION must not be derived on closed reports"
  );
});

test("POST /estimation allows claiming auto-initialized routes while rejecting true duplicates, and revision loopback reopens route & milestone", () => {
  const estRoutePath = path.join(process.cwd(), "app", "api", "incidents", "[id]", "estimation", "route.ts");
  const estSource = fs.readFileSync(estRoutePath, "utf8");
  assert.ok(AUTO_INIT_ESTIMATION_NOTE_PREFIX.length > 0);
  assert.match(estSource, /AUTO_INIT_ESTIMATION_NOTE_PREFIX/);
  assert.match(estSource, /claimAutoInitializedRoute/);
  assert.match(estSource, /DUPLICATE_ROUTE/);

  const approvalSvcPath = path.join(process.cwd(), "lib", "completion-approval-service.ts");
  const approvalSource = fs.readFileSync(approvalSvcPath, "utf8");
  const revisionMatches = approvalSource.match(/requestMilestoneRevision\(/g) || [];
  const reopenMatches = approvalSource.match(/reopenForRevision\(/g) || [];
  assert.ok(revisionMatches.length >= 2, "Both rejectByCoordinator and rejectByManager must invoke requestMilestoneRevision");
  assert.ok(reopenMatches.length >= 2, "Both rejectByCoordinator and rejectByManager must invoke reopenForRevision");
});

test("OperationalReportCenter and ProgressUpdateModal enforce RBAC UI parity and Opsi A default milestone tab", () => {
  const orcPath = path.join(process.cwd(), "components", "reports", "operational-report-center.tsx");
  const orcSource = fs.readFileSync(orcPath, "utf8");
  assert.ok(!orcSource.includes("const canUpdateProgress = !isHoViewer && (\n    isSystemAdmin ||"), "System Admin must not be included in canUpdateProgress");
  assert.match(orcSource, /\["bms", "bes", "bbs", "bm"\]\.includes\(actorRoleLower\)/);
  assert.match(orcSource, /in_estimation/);
  assert.match(orcSource, /in_construction/);

  const progressModalPath = path.join(process.cwd(), "components", "incident", "progress-update-modal.tsx");
  const progressModalSource = fs.readFileSync(progressModalPath, "utf8");
  assert.match(progressModalSource, /routeWorkStatus === "NOT_READY"/);
  assert.match(progressModalSource, /setActiveTab\("milestone"\)/);
});
