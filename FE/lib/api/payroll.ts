/**
 * payrollService — typed wrappers around the payroll period routes (/api/v1/workspaces/{id}/payroll/**), contract
 * QA-OUTPUT/fix-evidence/ka-api-contract.md §1-§2. Pay goes by PERIOD: a workspace has its own list of periods
 * (OPEN → LOCKED → CLOSED), each task carries one (`payrollPeriodId`), and every Salary-page call names the period.
 * A workspace can have NO period at all (they are created by hand): `listPayrollPeriods` then answers `periods: []`.
 *
 * Bonus tiers live on the agency Profile (`getBonusConfig` / `updateBonusConfig` in ./profiles). The old cycle routes
 * (`GET …/payroll`, `…/payroll/lock`, `…/payroll/bonus`, `…/payroll/payments`) and Roll over are gone (404).
 *
 * Who may call what: the list is any member; the Salary page and its reads are Profile ADMIN; every write is
 * workspace OWNER/ADMIN and Profile ADMIN, workspace active, plan writable with payroll (contract §0).
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  ClosePayrollPeriodRequest,
  ClosePayrollPeriodResponse,
  CreatePayrollAdjustmentRequest,
  CreatePayrollPeriodRequest,
  MyPendingPayResponse,
  PayoutCurrencyResponse,
  PayrollDiscrepanciesResponse,
  PayrollPeriod,
  PayrollPeriodDetail,
  PayrollPeriodItem,
  PayrollPeriodListResponse,
  PayrollPeriodLockResponse,
  PayrollPeriodRanking,
  PayrollResponse,
  RecordPayrollPaymentRequest,
  RenamePayrollPeriodRequest,
  RevertPayrollPaymentRequest,
} from "./types";

// ─── Error codes the payroll screens branch on (texts: lib/api-error-messages.ts, lib/payroll-errors.ts) ───

/** Lock (already LOCKED/CLOSED), Unlock (CLOSED), Close (already CLOSED); a task's status or money in a LOCKED period. */
export const PAYROLL_CYCLE_LOCKED = 1197;
/** Lock: no Completed task with an editor. Record payment: nothing to pay this person in the period. */
export const PAYROLL_NO_COMPLETED_TASKS = 1199;
/** Record payment: the computed base is negative and no override was sent. Adjustment: amount 0. */
export const PAYROLL_AMOUNT_INVALID = 1200;
/** Revert payment: no PAID row. */
export const PAYROLL_PAYMENT_NOT_FOUND = 1201;
/** The period is still OPEN: Close and Record payment need it locked first; Unlock finds nothing to revert. */
export const PAYROLL_CYCLE_NOT_LOCKED = 1355;
/** Unlock: a PAID row in the period, or another period's adjustment points at one of its items. */
export const PAYROLL_HAS_PAYMENTS = 1357;
/** Record payment: already PAID with other figures (revert first). Adjustment: that change was already made up for. */
export const PAYROLL_ALREADY_PAID = 1594;
/** Bonus tiers: a rule is broken (ranks 1..10 each once, percent 0..100, at most 10). */
export const BONUS_TIER_INVALID = 1596;
/** Unknown period id, or one of another workspace (also the reports and finance lists for a bad `periodId`). */
export const PAYROLL_PERIOD_NOT_FOUND = 1603;
/** The period is not OPEN — only an open period takes tasks or adjustments (also Close's target). */
export const PAYROLL_PERIOD_NOT_OPEN = 1604;
/** Close: unfinished work and no `moveUnfinishedTo`. */
export const PAYROLL_PERIOD_HAS_UNFINISHED_TASKS = 1605;
/** Create / rename: the name is taken in this workspace (ignoring case). */
export const PAYROLL_PERIOD_NAME_TAKEN = 1606;
/** Record payment: `baseOverride` differs from the computed base and no reason was given. */
export const PAYROLL_BASE_OVERRIDE_NEEDS_REASON = 1607;
/** Delete: only an OPEN period with no task, item, payment, bonus or invoice can be deleted. */
export const PAYROLL_PERIOD_NOT_EMPTY = 1609;

/** The `periodId` word for "every period" (finance lists and reports; the same as sending nothing to finance). */
export const PAYROLL_PERIOD_ALL = "all";
/** The `periodId` word for "the rows without a period" (task list filter and finance lists only — not the reports). */
export const PAYROLL_PERIOD_NONE = "none";

function payrollPath(workspaceId: string): string {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/payroll`;
}

function periodPath(workspaceId: string, periodId: string): string {
  return `${payrollPath(workspaceId)}/periods/${encodeURIComponent(periodId)}`;
}

// ─── Periods (§1) ───

/**
 * The workspace's periods, newest first, with `defaultPeriodId` (the newest OPEN one — the default of new tasks; null
 * when none is open) and `suggestedName` for the next one. Any member; the money totals and `tasksWithoutPeriodCount`
 * are null for editors. Never assume a period exists: `periods` can be empty.
 */
export async function listPayrollPeriods(workspaceId: string): Promise<ApiResponse<PayrollPeriodListResponse>> {
  return apiFetch<PayrollPeriodListResponse>(`${payrollPath(workspaceId)}/periods`);
}

/**
 * Creates an OPEN period; it becomes the newest OPEN one (the default of new tasks). An empty or absent name takes
 * the list's `suggestedName`. 1606 when the name is taken. Rate limited (60/h per admin).
 */
export async function createPayrollPeriod(
  workspaceId: string,
  payload: CreatePayrollPeriodRequest = {},
): Promise<ApiResponse<PayrollPeriod>> {
  return apiFetch<PayrollPeriod>(`${payrollPath(workspaceId)}/periods`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Renames a period, any status (CLOSED too) — the name is only a label. 1606 when taken. */
export async function renamePayrollPeriod(
  workspaceId: string,
  periodId: string,
  payload: RenamePayrollPeriodRequest,
): Promise<ApiResponse<PayrollPeriod>> {
  return apiFetch<PayrollPeriod>(periodPath(workspaceId, periodId), {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** Deletes an OPEN, empty period (no task, item, payment, bonus or invoice) — anything else is 1609. */
export async function deletePayrollPeriod(workspaceId: string, periodId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(periodPath(workspaceId, periodId), { method: "DELETE" });
}

/**
 * "Calculate bonuses": OPEN → LOCKED. Snapshots every Completed task with an editor of the period and computes the
 * bonuses from the profile's tiers. Refusals: 1197 already locked/closed, 1199 nothing to snapshot, 1357/1348 legacy
 * data, 1202 lost a race. Rate limited (20/h).
 */
export async function lockPayrollPeriod(
  workspaceId: string,
  periodId: string,
): Promise<ApiResponse<PayrollPeriodLockResponse>> {
  return apiFetch<PayrollPeriodLockResponse>(`${periodPath(workspaceId, periodId)}/bonus`, { method: "POST" });
}

/**
 * "Revert bonuses": LOCKED → OPEN, dropping the snapshot and the bonuses (the period's own adjustments stay). Refusals:
 * 1355 already OPEN, 1197 CLOSED (never reopens), 1357 a payment is recorded (revert it first) or another period's
 * adjustment points at this one. Rate limited (20/h).
 */
export async function unlockPayrollPeriod(workspaceId: string, periodId: string): Promise<ApiResponse<PayrollPeriod>> {
  return apiFetch<PayrollPeriod>(`${periodPath(workspaceId, periodId)}/bonus`, { method: "DELETE" });
}

/**
 * "Close period": LOCKED → CLOSED, for good. Unfinished work moves to `moveUnfinishedTo` (an OPEN period — relabel
 * only, nothing is paid twice), cancelled tasks leave the period. Refusals: 1355 OPEN, 1197 already CLOSED, 1605
 * unfinished work without a target, 1604 the target is not OPEN, 1603 unknown target. `unpaidEditors` is a warning.
 */
export async function closePayrollPeriod(
  workspaceId: string,
  periodId: string,
  payload: ClosePayrollPeriodRequest,
): Promise<ApiResponse<ClosePayrollPeriodResponse>> {
  return apiFetch<ClosePayrollPeriodResponse>(`${periodPath(workspaceId, periodId)}/close`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ─── Salary page (§2) ───

/**
 * The Salary page of one period: every editor's server-computed base, bonus, total, payout estimate, payment status
 * and Brand › Project › Sub-folder breakdown; totals; tasks without a period. Profile ADMIN.
 */
export async function getPayrollPeriodDetail(
  workspaceId: string,
  periodId: string,
): Promise<ApiResponse<PayrollPeriodDetail>> {
  return apiFetch<PayrollPeriodDetail>(periodPath(workspaceId, periodId));
}

/**
 * "Record payment" for one editor of a LOCKED or CLOSED period. The server computes the base (or takes `baseOverride`
 * with a required `overrideReason` — 1607), the bonus, the total and the payout in the editor's currency at today's
 * rate. The same figures again return the stored row; others while PAID are 1594. Rate limited (100/h).
 */
export async function recordPayrollPayment(
  workspaceId: string,
  periodId: string,
  payload: RecordPayrollPaymentRequest,
): Promise<ApiResponse<PayrollResponse>> {
  return apiFetch<PayrollResponse>(`${periodPath(workspaceId, periodId)}/payments`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * "Revert payment": the editor's PAID row becomes REVERTED (who, when, why are kept; nothing is deleted), in a LOCKED
 * or CLOSED period. The reason is required. 1201 when there is no PAID row. Rate limited (100/h).
 */
export async function revertPayrollPayment(
  workspaceId: string,
  periodId: string,
  userId: string,
  payload: RevertPayrollPaymentRequest,
): Promise<ApiResponse<PayrollResponse>> {
  return apiFetch<PayrollResponse>(`${periodPath(workspaceId, periodId)}/payments/${encodeURIComponent(userId)}`, {
    method: "DELETE",
    body: JSON.stringify(payload),
  });
}

/**
 * Reports › Monthly rank: one period's editors ranked by money, every period alike (old-app ones too) — `rankValueVnd`
 * desc (base pay, plus the editor's adjustments of the period when the workspace setting `monthlyRankCountsAdjustments`
 * is on), then tasks desc, then the bonus calculation's fixed order (userId). Each row has its tasks, base, adjustments
 * (null when they aren't counted), the bonus given at Lock (never recomputed) and the total; `adjustmentsCounted` says
 * which mode was used. An OPEN period answers `rankingAvailable: false` and no rows, whatever the setting. Same read rule
 * as the Salary page (team admin — 1103 otherwise; 1603 for an unknown or foreign period).
 */
export async function getPayrollPeriodRanking(
  workspaceId: string,
  periodId: string,
): Promise<ApiResponse<PayrollPeriodRanking>> {
  return apiFetch<PayrollPeriodRanking>(`${periodPath(workspaceId, periodId)}/ranking`);
}

/** "Changes after lock": snapshotted tasks changed since the Lock (empty for an OPEN period). Profile ADMIN. */
export async function getPayrollDiscrepancies(
  workspaceId: string,
  periodId: string,
): Promise<ApiResponse<PayrollDiscrepanciesResponse>> {
  return apiFetch<PayrollDiscrepanciesResponse>(`${periodPath(workspaceId, periodId)}/discrepancies`);
}

/**
 * Adds an adjustment (amount ≠ 0, may be negative, with a reason) for one editor into an OPEN period (1604). With
 * `sourceItemId` it makes up for one snapshot row of a discrepancy — once ever (1594). Rate limited (100/h).
 */
export async function createPayrollAdjustment(
  workspaceId: string,
  periodId: string,
  payload: CreatePayrollAdjustmentRequest,
): Promise<ApiResponse<PayrollPeriodItem>> {
  return apiFetch<PayrollPeriodItem>(`${periodPath(workspaceId, periodId)}/adjustments`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Removes an adjustment while its period is OPEN (1604 otherwise). */
export async function deletePayrollAdjustment(
  workspaceId: string,
  periodId: string,
  itemId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${periodPath(workspaceId, periodId)}/adjustments/${encodeURIComponent(itemId)}`, {
    method: "DELETE",
  });
}

/**
 * Sets the currency one member is paid in, in this workspace (1117 not a member, 1512 unsupported). Recorded payments
 * keep the currency and rate they were paid at.
 */
export async function setPayoutCurrency(
  workspaceId: string,
  targetUserId: string,
  currency: string,
): Promise<ApiResponse<PayoutCurrencyResponse>> {
  return apiFetch<PayoutCurrencyResponse>(
    `${payrollPath(workspaceId)}/members/${encodeURIComponent(targetUserId)}/payout-currency`,
    { method: "PUT", body: JSON.stringify({ currency }) },
  );
}

// ─── My pay (§2.6) ───

/**
 * The signed-in member's OWN pay in one period of this workspace: in progress, approved but not yet paid (by brand),
 * paid or not. `periodId` absent = the newest OPEN period (no OPEN period: `payrollPeriodId` null and every figure 0).
 * Any member, on plans with payroll.
 */
export async function getMyPendingPay(
  workspaceId: string,
  periodId?: string,
): Promise<ApiResponse<MyPendingPayResponse>> {
  const query = periodId ? `?periodId=${encodeURIComponent(periodId)}` : "";
  return apiFetch<MyPendingPayResponse>(`${payrollPath(workspaceId)}/me/pending${query}`);
}

/** The signed-in user's own payments on every workspace (PAID and REVERTED, newest first). Any signed-in user. */
export async function getMyPayrollHistory(): Promise<ApiResponse<PayrollResponse[]>> {
  return apiFetch<PayrollResponse[]>("/api/v1/users/me/payroll");
}
