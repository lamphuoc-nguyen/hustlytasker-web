/**
 * payrollService — typed wrappers around every /api/v1/workspaces/{id}/payroll
 * endpoint (F13). Always scoped to the workspace's *current* cycle — there is
 * no endpoint to browse a past month, only `Workspace` rollover (see
 * `rolloverWorkspace` in ./workspaces) advances which cycle is "current".
 *
 * Bonus config (top1/top2/top3 percent-of-revenue) lives at the *Profile*
 * level, not the workspace — see `getBonusConfig`/`updateBonusConfig` in
 * ./profiles.
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  ConfirmPaymentRequest,
  MonthlyBonusResponse,
  PayrollDataResponse,
  PayrollLockStatusResponse,
  PayoutCurrencyResponse,
  PayrollResponse,
  MyPendingPayResponse,
} from "./types";

/** `confirmPayrollPayment` on a row already PAID with other figures (QA VQ-04): revert the payment first. */
export const PAYROLL_ALREADY_PAID = 1594;

/** One combined read: every editor's revenue, penalty, bonus, and payment status for the current cycle. Guarded Profile-ADMIN+. */
export async function getPayrollData(workspaceId: string): Promise<ApiResponse<PayrollDataResponse>> {
  return apiFetch<PayrollDataResponse>(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/payroll`);
}

/** The signed-in user's own confirmed payments across every workspace, newest first. Any signed-in user. */
export async function getMyPayrollHistory(): Promise<ApiResponse<PayrollResponse[]>> {
  return apiFetch<PayrollResponse[]>("/api/v1/users/me/payroll");
}

/** Current cycle's lock status on its own — `getPayrollData` already includes this, use this only for a lighter poll. */
export async function getPayrollLockStatus(
  workspaceId: string,
): Promise<ApiResponse<PayrollLockStatusResponse>> {
  return apiFetch<PayrollLockStatusResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/payroll/lock`,
  );
}

/**
 * Calculates top-1/2/3 bonuses for the current cycle from the Profile's
 * `BonusConfig` percentages — and locks the cycle as a side effect. Payments
 * can only be recorded once the cycle is locked. Refused with
 * `PAYROLL_HAS_PAYMENTS` if payments already exist. Requires workspace ADMIN+.
 */
export async function calculateMonthlyBonus(
  workspaceId: string,
): Promise<ApiResponse<MonthlyBonusResponse[]>> {
  return apiFetch<MonthlyBonusResponse[]>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/payroll/bonus`,
    { method: "POST" },
  );
}

/**
 * Reverts the current cycle's calculated bonuses and unlocks it (deletes the
 * PayrollLock). Refused with `PAYROLL_HAS_PAYMENTS` while any payment exists —
 * revert those first. Requires workspace ADMIN+.
 */
export async function revertMonthlyBonus(workspaceId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/payroll/bonus`, {
    method: "DELETE",
  });
}

/**
 * Records a payment for one editor in the current cycle. Only allowed while
 * the cycle is locked (`PAYROLL_CYCLE_NOT_LOCKED`). `bonus` must equal the
 * editor's calculated bonus, or 0 if they have none (`PAYROLL_BONUS_MISMATCH`);
 * `baseSalary` is caller-supplied and `totalAmount` must equal
 * `baseSalary + bonus`. A payment already recorded can't be changed here
 * (QA VQ-04): sending other figures for a PAID row is refused with
 * `PAYROLL_ALREADY_PAID` (revert it first), and resending the same figures
 * returns the stored row unchanged. Requires workspace ADMIN+.
 */
export async function confirmPayrollPayment(
  workspaceId: string,
  payload: ConfirmPaymentRequest,
): Promise<ApiResponse<PayrollResponse>> {
  return apiFetch<PayrollResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/payroll/payments`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/**
 * Sets the currency one member is paid in, in this workspace. Allowed locked or not: a recorded payment keeps the
 * currency and rate it was paid at. Requires workspace ADMIN+ and Profile ADMIN.
 */
export async function setPayoutCurrency(
  workspaceId: string,
  targetUserId: string,
  currency: string,
): Promise<ApiResponse<PayoutCurrencyResponse>> {
  return apiFetch<PayoutCurrencyResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/payroll/members/${encodeURIComponent(targetUserId)}/payout-currency`,
    { method: "PUT", body: JSON.stringify({ currency }) },
  );
}

/** Hard-deletes a confirmed payment for one editor in the current cycle, locked or not. Requires workspace ADMIN+. */
export async function revertPayrollPayment(
  workspaceId: string,
  targetUserId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/payroll/payments/${encodeURIComponent(targetUserId)}`,
    { method: "DELETE" },
  );
}

/**
 * Spec v2 §4/Q4 — the signed-in member's OWN pending pay in this workspace, with the tasks in Overdue left out and
 * counted separately (`overdueExcluded*`). Any member; there is no parameter for whose figures.
 */
export async function getMyPendingPay(workspaceId: string): Promise<ApiResponse<MyPendingPayResponse>> {
  return apiFetch<MyPendingPayResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/payroll/me/pending`,
  );
}
