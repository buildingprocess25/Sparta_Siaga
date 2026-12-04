/**
 * SPARTA SIAGA — Head Office Approval Email Distribution Service (Phase 3)
 *
 * Automatically dispatches official notification emails to authorized Head Office (HO)
 * recipients when a disaster report receives initial confirmation from BnM Manager.
 *
 * Architectural Guarantees:
 * 1. Durable Outbox Pattern: Reuses `report_approval_outbox` table with atomic processing.
 * 2. Idempotency & Concurrency: Uses `FOR UPDATE SKIP LOCKED` and unique dedup keys to prevent duplicate deliveries.
 * 3. Audit & Traceability: Logs delivery records into `report_distributions` and updates `notification_logs`.
 * 4. Safe Retry & Error Tracking: Handles transient SMTP failures with bounded retries and detailed logging.
 * 5. Testing Isolation: Suppresses live email dispatch when Testing Mode is active.
 */

import { getDbPool } from "./db";
import { ReportApprovalEvent } from "./approval-event-service";
import {
  sendHoApprovalNotificationEmail,
  EmailSendResult,
} from "./email-service";
import fs from "node:fs";
import path from "node:path";
import { getAppBaseUrl } from "./notification-service";
import {
  buildHoApprovalEmailSubject,
  generateHoApprovalEmailHtml as renderHoApprovalEmailHtml,
  generateHoApprovalEmailText,
  type HoApprovalEmailLogos,
} from "./ho-approval-email-template";
import { isDevelopmentReadOnlyMode } from "./environment-policy";

export interface HoApprovalRecipient {
  userId: string;
  name: string;
  email: string;
  role: string;
}

export interface ApprovalEmailDispatchResult {
  recipient: string;
  userId: string;
  status: "sent" | "failed" | "not_configured" | "suppressed_testing_mode" | "deduplicated";
  providerMessageId?: string;
  errorMessage?: string;
  sentAt?: string;
}

export interface ProcessOutboxResult {
  outboxId: string;
  reportId: string;
  decision: "approved" | "safe";
  branch: string;
  totalRecipients: number;
  dispatches: ApprovalEmailDispatchResult[];
  processed: boolean;
  retryScheduled?: boolean;
}

const MAX_OUTBOX_RETRIES = 3;

/**
 * Resolves all active, authorized Head Office monitoring recipients from the database.
 * Deduplicates by normalized email address.
 */
export async function getAuthorizedHoRecipients(): Promise<HoApprovalRecipient[]> {
  try {
    const pool = getDbPool();
    const { rows } = await pool.query(
      `SELECT id, name, email, business_role, scope
       FROM users
       WHERE (scope = 'HO' OR business_role IN ('ho_admin', 'gm_ho', 'sm_ho'))
         AND status = 'ACTIVE'
         AND email IS NOT NULL
         AND TRIM(email) != ''
       ORDER BY id ASC`
    );

    const seenEmails = new Set<string>();
    const recipients: HoApprovalRecipient[] = [];

    for (const r of rows) {
      const emailNorm = (r.email || "").trim().toLowerCase();
      if (!emailNorm || seenEmails.has(emailNorm)) continue;
      seenEmails.add(emailNorm);
      recipients.push({
        userId: r.id,
        name: r.name,
        email: r.email.trim(),
        role: r.business_role || "ho_admin",
      });
    }

    return recipients;
  } catch (err) {
    console.error("[approval-email-service] Failed fetching HO recipients from DB:", err);
    return [];
  }
}

/**
 * HO approval email (SPARTA Maintenance style). Templates live in ho-approval-email-template.ts.
 */
export function generateHoApprovalEmailHtml(
  event: ReportApprovalEvent,
  recipientName?: string,
  logos?: HoApprovalEmailLogos
): string {
  return renderHoApprovalEmailHtml(event, recipientName, getAppBaseUrl(), logos);
}

/**
 * Header logos sent as inline attachments, so Outlook and other clients that block remote
 * images still show them. Falls back to public URLs when the files are not on disk.
 */
function brandLogoAttachments(): { logos?: HoApprovalEmailLogos; attachments?: Array<{ filename: string; path: string; cid: string }> } {
  const dir = path.join(process.cwd(), "public", "brand");
  const files = [
    { filename: "alfamart_logo.png", cid: "siaga-logo-alfamart" },
    { filename: "building_logo.png", cid: "siaga-logo-sparta" },
  ].map((f) => ({ ...f, path: path.join(dir, f.filename) }));
  if (!files.every((f) => fs.existsSync(f.path))) return {};
  return {
    logos: { alfamart: `cid:${files[0].cid}`, sparta: `cid:${files[1].cid}` },
    attachments: files,
  };
}

export { generateHoApprovalEmailText };

/**
 * Process a single outbox row, dispatching emails to all authorized HO recipients,
 * recording delivery audit in `report_distributions`, and handling retries/errors.
 */
async function processSingleOutboxRow(
  client: any,
  row: any,
  event: ReportApprovalEvent,
  recipients: HoApprovalRecipient[]
): Promise<ProcessOutboxResult> {
  const dispatches: ApprovalEmailDispatchResult[] = [];
  let successCount = 0;
  let failureCount = 0;

  const currentPayload = typeof row.payload === "string" ? JSON.parse(row.payload) : (row.payload || {});
  const currentRetryCount: number = currentPayload.retryCount || 0;

  const subject = buildHoApprovalEmailSubject(event);
  const brand = brandLogoAttachments();

  for (const recipient of recipients) {
    // 1. Idempotency check: check if email was already recorded in report_distributions
    const existingCheck = await client.query(
      `SELECT status FROM report_distributions
       WHERE report_id = $1 AND channel = 'email' AND recipient = $2 AND status = 'sent'
       LIMIT 1`,
      [event.reportId, recipient.email]
    );

    if (existingCheck.rows.length > 0) {
      dispatches.push({
        recipient: recipient.email,
        userId: recipient.userId,
        status: "deduplicated",
      });
      successCount++;
      continue;
    }

    // 2. Dispatch email
    const html = generateHoApprovalEmailHtml(event, recipient.name, brand.logos);
    const text = generateHoApprovalEmailText(event);

    const sendRes: EmailSendResult = await sendHoApprovalNotificationEmail({
      to: recipient.email,
      subject,
      html,
      text,
      reportId: event.reportId,
      branch: event.branch,
      attachments: brand.attachments,
    });

    dispatches.push({
      recipient: recipient.email,
      userId: recipient.userId,
      status: sendRes.status as any,
      providerMessageId: sendRes.providerMessageId,
      errorMessage: sendRes.errorMessage,
      sentAt: sendRes.sentAt,
    });

    if (sendRes.status === "sent" || sendRes.status === "suppressed_testing_mode" || sendRes.status === "not_configured") {
      successCount++;
    } else {
      failureCount++;
    }

    // 3. Persist delivery audit log to report_distributions
    try {
      await client.query(
        `INSERT INTO report_distributions (
          report_id, channel, recipient, status, provider_message_id, attempted_at, sent_at, error_message
        ) VALUES ($1, 'email', $2, $3, $4, NOW(), $5, $6)`,
        [
          event.reportId,
          recipient.email,
          sendRes.status,
          sendRes.providerMessageId || null,
          sendRes.sentAt ? new Date(sendRes.sentAt) : null,
          sendRes.errorMessage || null,
        ]
      );
    } catch (distErr) {
      console.warn(`[approval-email-service] Failed logging to report_distributions for ${recipient.email}:`, distErr);
    }
  }

  // 4. Determine outbox completion vs retry
  const allFailed = failureCount > 0 && successCount === 0;
  const shouldRetry = allFailed && currentRetryCount < MAX_OUTBOX_RETRIES;

  const distributionAudit = {
    processedAt: new Date().toISOString(),
    totalRecipients: recipients.length,
    successCount,
    failureCount,
    retryCount: shouldRetry ? currentRetryCount + 1 : currentRetryCount,
    dispatches,
  };

  const updatedPayload = {
    ...currentPayload,
    emailDistribution: distributionAudit,
    retryCount: distributionAudit.retryCount,
  };

  if (!shouldRetry) {
    // Completed processing (mark processed_at)
    await client.query(
      `UPDATE report_approval_outbox
       SET processed_at = NOW(),
           payload = $1::jsonb
       WHERE id = $2`,
      [JSON.stringify(updatedPayload), row.id]
    );

    // Update notification_logs delivery status
    try {
      await client.query(
        `UPDATE notification_logs
         SET delivery_status = $1,
             delivery_channel = 'email',
             delivery_attempted_at = NOW(),
             sent_at = NOW()
         WHERE disaster_id = $2 AND recipient_group = 'HO'`,
        [successCount > 0 ? "sent" : "failed", event.reportId]
      );
    } catch (notifErr) {
      console.warn(`[approval-email-service] Failed updating notification_logs for ${event.reportId}:`, notifErr);
    }

    return {
      outboxId: row.id,
      reportId: event.reportId,
      decision: event.decision,
      branch: event.branch,
      totalRecipients: recipients.length,
      dispatches,
      processed: true,
      retryScheduled: false,
    };
  } else {
    // Schedule retry by leaving processed_at as NULL and recording error
    await client.query(
      `UPDATE report_approval_outbox
       SET payload = $1::jsonb
       WHERE id = $2`,
      [JSON.stringify(updatedPayload), row.id]
    );

    console.warn(
      `[approval-email-service] Retry ${currentRetryCount + 1}/${MAX_OUTBOX_RETRIES} scheduled for outbox item ${row.id}`
    );

    return {
      outboxId: row.id,
      reportId: event.reportId,
      decision: event.decision,
      branch: event.branch,
      totalRecipients: recipients.length,
      dispatches,
      processed: false,
      retryScheduled: true,
    };
  }
}

/**
 * Main Outbox Processor:
 * Safely fetches unprocessed approval events from `report_approval_outbox` with `FOR UPDATE SKIP LOCKED`,
 * sends automated notification emails to authorized Head Office recipients, and marks them processed.
 */
export async function processReportApprovalOutbox(options?: {
  reportId?: string;
  limit?: number;
}): Promise<ProcessOutboxResult[]> {
  if (isDevelopmentReadOnlyMode()) {
    return [];
  }
  const pool = getDbPool();
  const client = await pool.connect();
  const results: ProcessOutboxResult[] = [];

  try {
    // 1. Resolve authorized HO recipients
    const recipients = await getAuthorizedHoRecipients();
    if (recipients.length === 0) {
      console.log("[approval-email-service] No active HO recipients found in database; outbox items will mark not_configured or empty.");
    }

    await client.query("BEGIN");

    // 2. Query unprocessed outbox items with row-level lock
    let query = `
      SELECT id, report_id, decision, outcome_status, disaster_type,
             report_origin, branch, store_id, store_name, location_city,
             decided_by_user_id, decided_by_name, decided_by_role, decided_at,
             decision_notes, condition, evidence_count, published_to_ho,
             payload, processed_at, created_at
      FROM report_approval_outbox
      WHERE processed_at IS NULL
    `;
    const params: unknown[] = [];
    if (options?.reportId) {
      params.push(options.reportId);
      query += ` AND report_id = $${params.length}`;
    }
    query += ` ORDER BY created_at ASC FOR UPDATE SKIP LOCKED`;
    if (options?.limit) {
      params.push(options.limit);
      query += ` LIMIT $${params.length}`;
    } else {
      query += ` LIMIT 20`;
    }

    const { rows: outboxRows } = await client.query(query, params);

    for (const row of outboxRows) {
      const event: ReportApprovalEvent = {
        eventId: row.id,
        reportId: row.report_id,
        decision: row.decision,
        outcomeStatus: row.outcome_status,
        disasterType: row.disaster_type,
        reportOrigin: row.report_origin,
        branch: row.branch,
        storeId: row.store_id || "",
        storeName: row.store_name || "",
        locationCity: row.location_city,
        decidedBy: {
          userId: row.decided_by_user_id,
          name: row.decided_by_name,
          role: row.decided_by_role,
        },
        decidedAt: row.decided_at,
        decisionNotes: row.decision_notes,
        condition: row.condition,
        evidenceCount: row.evidence_count,
        publishedToHo: row.published_to_ho,
        createdAt: row.created_at,
        source: (typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload)?.source,
      };

      const outboxRes = await processSingleOutboxRow(client, row, event, recipients);
      results.push(outboxRes);
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[approval-email-service] Transaction error processing approval outbox:", err);
    throw err;
  } finally {
    client.release();
  }

  return results;
}

/**
 * Get high-level audit summary of the approval outbox.
 */
export async function getApprovalOutboxStatus(reportId?: string): Promise<{
  total: number;
  unprocessed: number;
  processed: number;
  recentItems: any[];
}> {
  try {
    const pool = getDbPool();
    let query = `
      SELECT 
        COUNT(*)::int as total,
        COUNT(CASE WHEN processed_at IS NULL THEN 1 END)::int as unprocessed,
        COUNT(CASE WHEN processed_at IS NOT NULL THEN 1 END)::int as processed
      FROM report_approval_outbox
    `;
    const params: unknown[] = [];
    if (reportId) {
      params.push(reportId);
      query += ` WHERE report_id = $1`;
    }
    const { rows: stats } = await pool.query(query, params);

    let listQuery = `
      SELECT id, report_id, decision, outcome_status, branch, store_name,
             decided_by_name, processed_at, created_at,
             payload->'emailDistribution' as email_distribution
      FROM report_approval_outbox
    `;
    if (reportId) {
      listQuery += ` WHERE report_id = $1`;
    }
    listQuery += ` ORDER BY created_at DESC LIMIT 10`;

    const { rows: recentItems } = await pool.query(listQuery, params);

    return {
      total: stats[0]?.total || 0,
      unprocessed: stats[0]?.unprocessed || 0,
      processed: stats[0]?.processed || 0,
      recentItems,
    };
  } catch (err) {
    console.error("[approval-email-service] Failed reading outbox status:", err);
    return { total: 0, unprocessed: 0, processed: 0, recentItems: [] };
  }
}

