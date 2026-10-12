/**
 * portalService — the public, no-login client portal surface
 * (`/api/v1/portal/share/{token}`), reached through a share link the team
 * hands a client.
 *
 * Two things make this module different from every other file in `lib/api`:
 *
 *  1. **There is no session.** Authorization is the opaque token in the URL,
 *     plus — for links the team put a passphrase on — an unlock token the
 *     caller has to echo back in `X-Portal-Unlock-Token`. `portalFetch` reads
 *     that from session storage so callers don't have to thread it through.
 *  2. **Every token failure looks identical.** Expired, revoked, mistyped and
 *     never-existed all come back as the same 404 by design, so nothing here
 *     should try to tell them apart or explain which one happened.
 *
 * The one exception to (2) is the passphrase gate: `PORTAL_PASSPHRASE_REQUIRED`
 * (401) and `PORTAL_PASSPHRASE_INCORRECT` (403) are distinct on purpose, since
 * a client typing their password in has to be told which of the two happened.
 */

import { ApiError, BASE_URL, apiFetch } from "./client";
import type {
  ApiResponse,
  PortalClientRequestResponse,
  PortalCommentResponse,
  PortalRequestSummary,
  PortalDocumentLink,
  PortalDocumentResponse,
  PortalSnapshotResponse,
  PortalNotifySubscriptionResponse,
  PortalUnsubscribePreviewResponse,
  PostTaskCommentRequest,
  SubmitPortalRatingRequest,
  RequestChangesRequest,
  SubmitClientRequestRequest,
  UnlockPortalResponse,
  PortalConversationMessage,
  PortalConversationPage,
} from "./types";

/** Backend `ErrorCode` numbers the portal gate is allowed to distinguish. */
export const PORTAL_PASSPHRASE_REQUIRED = 1222;
export const PORTAL_PASSPHRASE_INCORRECT = 1223;
/** The team switched off new requests for this client (CRM share-link dialog). */
export const PORTAL_REQUESTS_DISABLED = 1337;

/**
 * Session storage, not local storage: an unlock token is a credential for
 * someone else's data, and it should not outlive the browser tab that earned
 * it. Keyed per share token so one client's unlock never leaks into another
 * link opened in the same tab.
 */
function unlockStorageKey(token: string): string {
  return `hustlytasker.portalUnlock.${token}`;
}

export function readUnlockToken(token: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(unlockStorageKey(token));
  } catch {
    return null;
  }
}

export function storeUnlockToken(token: string, unlockToken: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (unlockToken) {
      window.sessionStorage.setItem(unlockStorageKey(token), unlockToken);
    } else {
      window.sessionStorage.removeItem(unlockStorageKey(token));
    }
  } catch {
    // Private mode / storage disabled — the portal still works, the client
    // just has to re-enter the passphrase on reload.
  }
}

/** True when this error is the gate asking for (or rejecting) a passphrase. */
export function isPassphraseError(error: unknown): error is ApiError {
  return (
    error instanceof ApiError &&
    (error.code === PORTAL_PASSPHRASE_REQUIRED || error.code === PORTAL_PASSPHRASE_INCORRECT)
  );
}

function portalPath(token: string, suffix = ""): string {
  return `/api/v1/portal/share/${encodeURIComponent(token)}${suffix}`;
}

/** `apiFetch` plus the unlock header, which every scoped portal route accepts. */
function portalFetch<T>(
  token: string,
  suffix: string,
  init: RequestInit = {},
): Promise<ApiResponse<T>> {
  const unlockToken = readUnlockToken(token);
  return apiFetch<T>(portalPath(token, suffix), {
    ...init,
    headers: {
      ...(unlockToken ? { "X-Portal-Unlock-Token": unlockToken } : {}),
      ...(init.headers ?? {}),
    },
  });
}

/**
 * Exchange a passphrase for an unlock token and remember it for this tab.
 * Throws `PORTAL_PASSPHRASE_INCORRECT` (403) both for a wrong passphrase and
 * for a link that has no passphrase at all — deliberately indistinguishable.
 */
export async function unlockPortal(
  token: string,
  passphrase: string,
): Promise<ApiResponse<UnlockPortalResponse>> {
  const response = await apiFetch<UnlockPortalResponse>(portalPath(token, "/unlock"), {
    method: "POST",
    body: JSON.stringify({ passphrase }),
  });
  storeUnlockToken(token, response.data.unlockToken);
  return response;
}

/** Tasks + invoices in the link's scope — everything the portal renders. */
export async function getPortalSnapshot(
  token: string,
): Promise<ApiResponse<PortalSnapshotResponse>> {
  return portalFetch<PortalSnapshotResponse>(token, "");
}

/** Client approves a deliverable. 409 if it isn't awaiting review, or was already approved. */
export async function approveDeliverable(
  token: string,
  taskId: string,
): Promise<ApiResponse<void>> {
  return portalFetch<void>(token, `/tasks/${encodeURIComponent(taskId)}/approve`, {
    method: "POST",
  });
}

/** Client asks for changes. `feedback` is required — an empty note is rejected. */
export async function requestChanges(
  token: string,
  taskId: string,
  payload: RequestChangesRequest,
): Promise<ApiResponse<void>> {
  return portalFetch<void>(token, `/tasks/${encodeURIComponent(taskId)}/request-changes`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Client asks for brand-new work. It lands in the team's Task Requests inbox
 * as NEW — no task exists until someone there accepts it. Rate limited to
 * 20/hour per IP; a period or brand outside the link's scope is one generic error.
 */
export async function submitClientRequest(
  token: string,
  payload: SubmitClientRequestRequest,
): Promise<ApiResponse<PortalClientRequestResponse>> {
  return portalFetch<PortalClientRequestResponse>(token, "/requests", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Every request filed in this link's scope (its client and sub-clients), newest first, up to 100 — with the
 * team's decision, their note when declined, and the task id once accepted.
 */
export async function getPortalRequests(token: string): Promise<ApiResponse<PortalRequestSummary[]>> {
  return portalFetch<PortalRequestSummary[]>(token, "/requests");
}

/** Client-visible comment feed for one task. Internal notes are never in here. */
export async function getPortalComments(
  token: string,
  taskId: string,
): Promise<ApiResponse<PortalCommentResponse[]>> {
  return portalFetch<PortalCommentResponse[]>(
    token,
    `/tasks/${encodeURIComponent(taskId)}/comments`,
  );
}

export async function postPortalComment(
  token: string,
  taskId: string,
  payload: PostTaskCommentRequest,
): Promise<ApiResponse<PortalCommentResponse>> {
  return portalFetch<PortalCommentResponse>(
    token,
    `/tasks/${encodeURIComponent(taskId)}/comments`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** VX-D30 — the brand's conversation with the team, oldest first (`before` = the older page). */
export async function getPortalConversation(
  token: string,
  before?: string,
): Promise<ApiResponse<PortalConversationPage>> {
  return portalFetch<PortalConversationPage>(
    token,
    `/conversation${before ? `?before=${encodeURIComponent(before)}` : ""}`,
  );
}

/** VX-D30 — write to the team. A Viewer link is refused (1387). */
export async function postPortalConversation(
  token: string,
  body: string,
): Promise<ApiResponse<PortalConversationMessage>> {
  return portalFetch<PortalConversationMessage>(token, "/conversation", {
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

/** Toggles — reacting with an emoji already on the comment removes it. */
export async function togglePortalReaction(
  token: string,
  commentId: string,
  emoji: string,
): Promise<ApiResponse<void>> {
  return portalFetch<void>(token, `/comments/${encodeURIComponent(commentId)}/reactions`, {
    method: "POST",
    body: JSON.stringify({ emoji }),
  });
}

/**
 * Ask for an email verification code. Rate limited on two windows at once
 * (per email and per IP), so a 429 here is the gate doing its job rather than
 * something to retry through.
 */
export async function requestNotifyPin(
  token: string,
  email: string,
): Promise<ApiResponse<void>> {
  return portalFetch<void>(token, "/notify/request-pin", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

/** Confirm the emailed code and start the subscription. */
export async function verifyNotifyPin(
  token: string,
  code: string,
): Promise<ApiResponse<PortalNotifySubscriptionResponse>> {
  return portalFetch<PortalNotifySubscriptionResponse>(token, "/notify/verify-pin", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

/** Deliverable files (READY review versions) in the link's scope. */
export async function getPortalDocuments(
  token: string,
): Promise<ApiResponse<PortalDocumentResponse[]>> {
  return portalFetch<PortalDocumentResponse[]>(token, "/documents");
}

/** Short-lived presigned URLs for the chosen versions — fetch them at click time, not up front. */
export async function getPortalDownloadLinks(
  token: string,
  versionIds: string[],
): Promise<ApiResponse<PortalDocumentLink[]>> {
  const query = versionIds.map((id) => `versionIds=${encodeURIComponent(id)}`).join("&");
  return portalFetch<PortalDocumentLink[]>(token, `/documents/download-links?${query}`);
}

/** Zip of the chosen assets. Streams a file, so it isn't an `apiFetch` route. */
export function portalZipUrl(token: string, assetIds: string[]): string {
  const params = new URLSearchParams();
  for (const id of assetIds) params.append("assetIds", id);
  return `${BASE_URL}${portalPath(token, "/documents/zip")}?${params.toString()}`;
}

/** Same story as the zip: a PDF stream rather than the JSON envelope. */
export function portalInvoicePdfUrl(token: string, invoiceId: string): string {
  return `${BASE_URL}${portalPath(token, `/invoices/${encodeURIComponent(invoiceId)}/pdf`)}`;
}

/**
 * Downloads one of the two streaming routes above.
 *
 * The unlock token is accepted as a header and *only* as a header, which a
 * plain navigation can't set — so a passphrase-protected link has to fetch the
 * bytes and save them from a blob. Unprotected links (the common case) skip all
 * of that and just open the URL, which keeps the browser's own download UI,
 * streams instead of buffering the whole file in memory, and works for the
 * PDF route's redirect-to-storage branch.
 */
export async function downloadPortalFile(
  token: string,
  url: string,
  fileName: string,
): Promise<void> {
  const unlockToken = readUnlockToken(token);
  if (!unlockToken) {
    window.open(url, "_blank", "noopener");
    return;
  }

  const response = await fetch(url, {
    credentials: "include",
    headers: { "X-Portal-Unlock-Token": unlockToken },
  });
  if (!response.ok) {
    throw new ApiError(response.status, response.statusText);
  }

  const blobUrl = URL.createObjectURL(await response.blob());
  try {
    const anchor = document.createElement("a");
    anchor.href = blobUrl;
    anchor.download = fileName;
    anchor.click();
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

/** Backend `ErrorCode` numbers for ratings. */
export const PORTAL_RATING_NOT_ELIGIBLE = 1178;
export const PORTAL_RATING_ALREADY_SUBMITTED = 1179;

/**
 * Rate finished work: three 1–5 scores and an optional note (max 5000). Only once the task is approved or complete,
 * and only once per task (1179 after that). Rate limited per IP.
 */
export async function submitPortalRating(
  token: string,
  taskId: string,
  payload: SubmitPortalRatingRequest,
): Promise<ApiResponse<{ success: boolean }>> {
  return portalFetch<{ success: boolean }>(token, `/tasks/${encodeURIComponent(taskId)}/rating`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Preview an unsubscribe link from a portal update email — no side effect (mail clients pre-fetch links). */
export async function previewPortalNotifyUnsubscribe(
  unsubscribeToken: string,
): Promise<ApiResponse<PortalUnsubscribePreviewResponse>> {
  return apiFetch<PortalUnsubscribePreviewResponse>(
    `/api/v1/portal/share/notify/unsubscribe?${new URLSearchParams({ token: unsubscribeToken }).toString()}`,
  );
}

/** Actually unsubscribe. The token goes in the body; repeat clicks are fine. */
export async function confirmPortalNotifyUnsubscribe(
  unsubscribeToken: string,
): Promise<ApiResponse<PortalNotifySubscriptionResponse>> {
  return apiFetch<PortalNotifySubscriptionResponse>("/api/v1/portal/share/notify/unsubscribe", {
    method: "POST",
    body: JSON.stringify({ token: unsubscribeToken }),
  });
}
