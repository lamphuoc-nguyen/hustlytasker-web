/**
 * billingService — plan and subscription endpoints (F17). Payments go through
 * Paddle; every write here needs the profile OWNER. The error codes below are
 * shared by every plan-gated feature (analytics, invoicing, payroll, client
 * portal, ...), so callers can tell "upgrade to use this" apart from an
 * ordinary failure.
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  BillingInterval,
  CheckoutRequest,
  CheckoutResponse,
  EntitlementsResponse,
  PlanCode,
  PlanResponse,
  SubscriptionEventResponse,
  SubscriptionResponse,
  UsageResponse,
} from "./types";

/** GRACE period after a lapsed payment: reads still work, writes are refused. */
export const BILLING_READ_ONLY = 1270;

/** The subscription is LOCKED (past grace) — gated features refuse until it's renewed. */
export const BILLING_LOCKED = 1271;

/** The profile's plan doesn't include the feature this endpoint belongs to. */
export const BILLING_FEATURE_NOT_IN_PLAN = 1272;

function billingPath(profileId: string): string {
  return `/api/v1/profiles/${encodeURIComponent(profileId)}/billing`;
}

/** The public plan catalog. Any signed-in user. */
export async function getPlans(): Promise<ApiResponse<PlanResponse[]>> {
  return apiFetch<PlanResponse[]>("/api/v1/billing/plans");
}

/** What the organization can do today. Any profile member. */
export async function getEntitlements(profileId: string): Promise<ApiResponse<EntitlementsResponse>> {
  return apiFetch<EntitlementsResponse>(`${billingPath(profileId)}/entitlements`);
}

/** Usage against each plan limit. Any profile member. */
export async function getUsage(profileId: string): Promise<ApiResponse<UsageResponse>> {
  return apiFetch<UsageResponse>(`${billingPath(profileId)}/usage`);
}

/** The subscription this profile owns. OWNER. */
export async function getSubscription(profileId: string): Promise<ApiResponse<SubscriptionResponse>> {
  return apiFetch<SubscriptionResponse>(`${billingPath(profileId)}/subscription`);
}

/** Starts a card-free trial of a plan. OWNER, rate limited. */
export async function startTrial(
  profileId: string,
  payload: { planCode: PlanCode; billingInterval: BillingInterval },
): Promise<ApiResponse<SubscriptionResponse>> {
  return apiFetch<SubscriptionResponse>(`${billingPath(profileId)}/trial`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Opens a checkout with the payment provider — send the browser to
 * `checkoutUrl`. The subscription stays PENDING until the provider's webhook
 * confirms payment. OWNER, rate limited.
 */
export async function createCheckout(
  profileId: string,
  payload: CheckoutRequest,
): Promise<ApiResponse<CheckoutResponse>> {
  return apiFetch<CheckoutResponse>(`${billingPath(profileId)}/checkout`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Upgrades apply now (prorated); downgrades at the end of the period. Needs an ACTIVE paid subscription. OWNER. */
export async function changePlan(
  profileId: string,
  payload: CheckoutRequest,
): Promise<ApiResponse<SubscriptionResponse>> {
  return apiFetch<SubscriptionResponse>(`${billingPath(profileId)}/change-plan`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Cancels at the end of the current period. OWNER, rate limited. */
export async function cancelSubscription(profileId: string): Promise<ApiResponse<SubscriptionResponse>> {
  return apiFetch<SubscriptionResponse>(`${billingPath(profileId)}/cancel`, { method: "POST" });
}

/**
 * Takes back a cancellation while the paid period is still running: the plan keeps renewing on the same date and
 * nothing is charged now. Refused with 1635 when there's no pending cancellation or the period has ended. OWNER,
 * rate limited.
 */
export async function resumeSubscription(profileId: string): Promise<ApiResponse<SubscriptionResponse>> {
  return apiFetch<SubscriptionResponse>(`${billingPath(profileId)}/resume`, { method: "POST" });
}

/** Redeems a gift or trial code (8–16 letters or digits 2–9). OWNER, 5 per hour. */
export async function redeemCode(
  profileId: string,
  code: string,
): Promise<ApiResponse<SubscriptionResponse>> {
  return apiFetch<SubscriptionResponse>(`${billingPath(profileId)}/redeem`, {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

/** The subscription's state changes, newest first (1–100, default 50). OWNER. */
export async function getSubscriptionEvents(
  profileId: string,
  limit = 50,
): Promise<ApiResponse<SubscriptionEventResponse[]>> {
  return apiFetch<SubscriptionEventResponse[]>(`${billingPath(profileId)}/events?limit=${limit}`);
}

/**
 * Lets another team share this plan. You must own both teams; the other team can't already have or share a plan
 * (1278), the plan's team slots must have room (1277), and the combined seats must fit. OWNER, rate limited.
 */
export async function addPlanPoolMember(profileId: string, memberProfileId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${billingPath(profileId)}/pool/members`, {
    method: "POST",
    body: JSON.stringify({ profileId: memberProfileId }),
  });
}

/** Stops another team sharing this plan. The plan's own team can't be removed. OWNER, rate limited. */
export async function removePlanPoolMember(profileId: string, memberProfileId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${billingPath(profileId)}/pool/members/${encodeURIComponent(memberProfileId)}`, {
    method: "DELETE",
  });
}

/** A fresh link to the payment provider's customer portal, or `url: null` before the first checkout. OWNER. */
export async function getBillingPortalUrl(
  profileId: string,
): Promise<ApiResponse<{ url: string | null }>> {
  return apiFetch<{ url: string | null }>(`${billingPath(profileId)}/portal-url`);
}
