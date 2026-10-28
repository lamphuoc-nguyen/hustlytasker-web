/**
 * My pay — the signed-in member's OWN pay lines in one payroll period (owner decision D2; plan §8.3, the contract BE-SAL
 * builds). Own scope only: there is no user parameter, the server answers for the caller alone. Imported directly from
 * `@/lib/api/my-pay` (not re-exported from `@/lib/api`).
 */

import { apiFetch } from "./client";
import type { ApiResponse, PayrollPeriodStatus } from "./types";

/** Which part of the period a line counts in (the same three figures as `GET …/payroll/me/pending`). */
export type MyPayBucket = "IN_PROGRESS" | "NOT_COUNTED_OVERDUE" | "APPROVED";

/**
 * A task of the caller, or an adjustment to the caller's pay (an admin adds it, with a reason, to an OPEN period; it is
 * kept in that period's snapshot once locked).
 */
export type MyPayItemKind = "TASK" | "ADJUSTMENT";

/** LIVE = the tasks as they are now (OPEN period); SNAPSHOT = the caller's rows frozen at Lock (LOCKED / CLOSED). */
export type MyPayItemsSource = "LIVE" | "SNAPSHOT";

/** One line of the caller's pay. `valueVnd` is the caller's own pay for it, in dong — the only money field. */
export interface MyPayItem {
  kind: MyPayItemKind;
  /** null for an adjustment that isn't tied to a task. */
  taskId: string | null;
  title: string;
  /** The task's status code (`TASK_STATUSES`); null for an adjustment. */
  status: string | null;
  bucket: MyPayBucket;
  brandName: string | null;
  projectName: string | null;
  /** Dong; an adjustment can be negative. */
  valueVnd: number;
  /** An adjustment's reason. */
  reason: string | null;
  /** V103 — the due moment with `Z` (before: zone-less Vietnam wall time). Read through lib/deadline.ts. */
  deadline: string | null;
  /** V103 — all day in `deadlineTimeZone`; absent from older servers. */
  deadlineAllDay?: boolean;
  deadlineTimeZone?: string | null;
}

/** `GET /api/v1/workspaces/{ws}/payroll/me/items?periodId=` (plan §8.3). */
export interface MyPayItemsResponse {
  workspaceId: string;
  /** null (and no items) when no period was asked and the board has no OPEN period. */
  payrollPeriodId: string | null;
  periodName: string | null;
  periodStatus: PayrollPeriodStatus | null;
  source: MyPayItemsSource;
  /** The caller has a PAID payment in this period. */
  paid: boolean;
  payoutCurrency: string;
  items: MyPayItem[];
}

const BUCKETS: readonly MyPayBucket[] = ["IN_PROGRESS", "NOT_COUNTED_OVERDUE", "APPROVED"];

/**
 * Keeps exactly the contract's fields of a line. Whatever else a server might add (a client price, revenue, profit, a
 * rate, another person) never reaches the screen. A line with a bucket outside the contract is dropped.
 */
function contractItem(raw: Partial<MyPayItem> & Record<string, unknown>): MyPayItem | null {
  if (!raw || !BUCKETS.includes(raw.bucket as MyPayBucket)) return null;
  const value = Number(raw.valueVnd);
  return {
    kind: raw.kind === "ADJUSTMENT" ? "ADJUSTMENT" : "TASK",
    taskId: typeof raw.taskId === "string" && raw.taskId !== "" ? raw.taskId : null,
    title: typeof raw.title === "string" ? raw.title : "",
    status: typeof raw.status === "string" ? raw.status : null,
    bucket: raw.bucket as MyPayBucket,
    brandName: typeof raw.brandName === "string" ? raw.brandName : null,
    projectName: typeof raw.projectName === "string" ? raw.projectName : null,
    valueVnd: Number.isFinite(value) ? value : 0,
    reason: typeof raw.reason === "string" && raw.reason.trim() !== "" ? raw.reason : null,
    deadline: typeof raw.deadline === "string" ? raw.deadline : null,
    // V103: how the deadline was set — only when the server sent it, so a line from an older server stays as it was.
    ...(typeof raw.deadlineAllDay === "boolean" ? { deadlineAllDay: raw.deadlineAllDay } : {}),
    ...(typeof raw.deadlineTimeZone === "string" ? { deadlineTimeZone: raw.deadlineTimeZone } : {}),
  };
}

/**
 * The caller's own pay lines in one period of this board. `periodId` absent = the newest OPEN period, as the server
 * picks (the same default as `getMyPendingPay`). Any member, on plans with payroll.
 */
export async function getMyPayItems(
  workspaceId: string,
  periodId?: string,
): Promise<ApiResponse<MyPayItemsResponse>> {
  const query = periodId ? `?periodId=${encodeURIComponent(periodId)}` : "";
  const response = await apiFetch<MyPayItemsResponse>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/payroll/me/items${query}`,
  );
  const data = response.data;
  if (!data) return response;
  return {
    ...response,
    data: {
      workspaceId: data.workspaceId,
      payrollPeriodId: data.payrollPeriodId ?? null,
      periodName: data.periodName ?? null,
      periodStatus: data.periodStatus ?? null,
      source: data.source === "SNAPSHOT" ? "SNAPSHOT" : "LIVE",
      paid: data.paid === true,
      payoutCurrency: data.payoutCurrency,
      items: (Array.isArray(data.items) ? data.items : [])
        .map((item) => contractItem(item as Partial<MyPayItem> & Record<string, unknown>))
        .filter((item): item is MyPayItem => item !== null),
    },
  };
}
