/**
 * guestReviewService — the public review link a client receives after "Approve & send to client"
 * (`/r/{slug}` on the web, `/api/v1/review/share/{slug}` on the API).
 *
 * Like the client portal there is no login. Two independent proofs travel as headers instead:
 *
 *  - `X-Share-Unlock-Token` — this tab got past the link's password. Kept in session storage: it's a
 *    credential for someone else's content and shouldn't outlive the tab that earned it.
 *  - `X-Guest-Token` — who is commenting / deciding (name + email). Kept in local storage per link, so a
 *    client coming back from the notification email isn't asked for their name again. The backend session
 *    lives 30 days and can be revoked server-side; a stale one comes back as `GUEST_IDENTITY_REQUIRED`.
 *
 * Link failures are intentionally coarse: revoked, mistyped and never-existed are all `SHARE_UNAVAILABLE`.
 */

import { apiFetch, BASE_URL } from "./client";
import type {
  ApiResponse,
  ClientContactUnsubscribeResponse,
  ClientInviteLandingResponse,
  CreateGuestCommentRequest,
  GuestDecisionResponse,
  GuestIdentityResponse,
  GuestNotificationStatusResponse,
  GuestSubscriptionResponse,
  InitiateReviewCommentAttachmentResponse,
  PlaybackTicketResponse,
  ReviewCommentDeleteResponse,
  ReviewCommentReaction,
  ReviewCommentResponse,
  ShareContentResponse,
  ShareGateResponse,
  SignedUrlResponse,
  SubmitGuestDecisionRequest,
  UnlockShareResponse,
  UnsubscribePreviewResponse,
} from "./types";

/** Backend `ErrorCode` numbers the review page branches on. */
export const SHARE_UNAVAILABLE = 1159;
export const SHARE_EXPIRED = 1160;
export const SHARE_PASSWORD_REQUIRED = 1161;
export const SHARE_PASSWORD_INCORRECT = 1162;
export const GUEST_IDENTITY_REQUIRED = 1163;
/** A personal link (`/r/i/{token}`) that was revoked, or whose contact was archived — no detail on purpose. */
export const CLIENT_INVITE_UNAVAILABLE = 1591;
/** A contact unsubscribe link that doesn't exist. */
export const CLIENT_CONTACT_UNSUBSCRIBE_INVALID = 1592;

export interface StoredGuestIdentity {
  token: string;
  name: string;
  /** Empty for a session opened from a personal link whose contact has no email. */
  email: string;
  /**
   * Opened from a personal link: the agency's contact directory already decides how this person hears about the work,
   * so the page doesn't offer the typed-name email-code subscription.
   */
  invited?: boolean;
}

const unlockKey = (slug: string) => `hustlytasker.reviewUnlock.${slug}`;
const guestKey = (slug: string) => `hustlytasker.reviewGuest.${slug}`;

export function readShareUnlockToken(slug: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(unlockKey(slug));
  } catch {
    return null;
  }
}

function storeShareUnlockToken(slug: string, token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) window.sessionStorage.setItem(unlockKey(slug), token);
    else window.sessionStorage.removeItem(unlockKey(slug));
  } catch {
    // Storage disabled — the client just re-enters the password on reload.
  }
}

export function readGuestIdentity(slug: string): StoredGuestIdentity | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(guestKey(slug));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredGuestIdentity>;
    // A typed-name session always has an email; a personal link's may not (the contact has none).
    if (!parsed.token || !parsed.name || (!parsed.email && !parsed.invited)) return null;
    return {
      token: parsed.token,
      name: parsed.name,
      email: parsed.email ?? "",
      ...(parsed.invited ? { invited: true } : {}),
    };
  } catch {
    return null;
  }
}

export function storeGuestIdentity(slug: string, identity: StoredGuestIdentity | null): void {
  if (typeof window === "undefined") return;
  try {
    if (identity) window.localStorage.setItem(guestKey(slug), JSON.stringify(identity));
    else window.localStorage.removeItem(guestKey(slug));
  } catch {
    // Storage disabled — the client is asked for their name again next time.
  }
}

function sharePath(slug: string, suffix: string): string {
  return `/api/v1/review/share/${encodeURIComponent(slug)}${suffix}`;
}

/** `apiFetch` plus whichever of the two guest headers this browser holds for the link. */
function shareFetch<T>(slug: string, suffix: string, init: RequestInit = {}): Promise<ApiResponse<T>> {
  const unlockToken = readShareUnlockToken(slug);
  const guest = readGuestIdentity(slug);
  return apiFetch<T>(sharePath(slug, suffix), {
    ...init,
    headers: {
      ...(unlockToken ? { "X-Share-Unlock-Token": unlockToken } : {}),
      ...(guest ? { "X-Guest-Token": guest.token } : {}),
      ...(init.headers ?? {}),
    },
  });
}

/** Where the link stands (counts a view). Call before `getShareContent`. */
export async function getShareGate(slug: string): Promise<ApiResponse<ShareGateResponse>> {
  return shareFetch<ShareGateResponse>(slug, "/gate");
}

/** Exchange the link password for an unlock token and remember it for this tab. 5 tries / minute. */
export async function unlockShare(slug: string, password: string): Promise<ApiResponse<UnlockShareResponse>> {
  const response = await apiFetch<UnlockShareResponse>(sharePath(slug, "/unlock"), {
    method: "POST",
    body: JSON.stringify({ password }),
  });
  storeShareUnlockToken(slug, response.data.unlockToken);
  return response;
}

/** The assets and versions this link shows. */
export async function getShareContent(slug: string): Promise<ApiResponse<ShareContentResponse>> {
  return shareFetch<ShareContentResponse>(slug, "/content");
}

/** Fresh signed playback ticket for a READY video version (POST: every call mints a new one). */
export async function getGuestPlaybackTicket(
  slug: string,
  versionId: string,
): Promise<ApiResponse<PlaybackTicketResponse>> {
  return shareFetch<PlaybackTicketResponse>(slug, `/versions/${encodeURIComponent(versionId)}/playback`, {
    method: "POST",
  });
}

/** 15-minute signed URL to an image version. */
export async function getGuestImageViewUrl(slug: string, versionId: string): Promise<ApiResponse<SignedUrlResponse>> {
  return shareFetch<SignedUrlResponse>(slug, `/versions/${encodeURIComponent(versionId)}/view-url`);
}

/** 15-minute signed download URL — only when the link allows downloads (and, if set, the version is approved). */
export async function getGuestDownloadUrl(slug: string, versionId: string): Promise<ApiResponse<SignedUrlResponse>> {
  return shareFetch<SignedUrlResponse>(slug, `/versions/${encodeURIComponent(versionId)}/download-url`);
}

/** Public comments on a version, oldest first — the client's own plus team replies to them. */
export async function getGuestComments(slug: string, versionId: string): Promise<ApiResponse<ReviewCommentResponse[]>> {
  return shareFetch<ReviewCommentResponse[]>(slug, `/versions/${encodeURIComponent(versionId)}/comments`);
}

/** Create a guest session (name + email) for this link and remember its token. */
export async function createGuestIdentity(
  slug: string,
  payload: { name: string; email: string },
): Promise<StoredGuestIdentity> {
  const { data } = await shareFetch<GuestIdentityResponse>(slug, "/identity", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const identity = { token: data.guestToken, name: data.name, email: data.email };
  storeGuestIdentity(slug, identity);
  return identity;
}

export async function createGuestComment(
  slug: string,
  payload: CreateGuestCommentRequest,
): Promise<ApiResponse<ReviewCommentResponse>> {
  return shareFetch<ReviewCommentResponse>(slug, "/comments", { method: "POST", body: JSON.stringify(payload) });
}

/** Approve / request changes on a version. Re-sending the current decision is a 200 no-op. */
export async function submitGuestDecision(
  slug: string,
  payload: SubmitGuestDecisionRequest,
): Promise<ApiResponse<GuestDecisionResponse>> {
  return shareFetch<GuestDecisionResponse>(slug, "/decision", { method: "POST", body: JSON.stringify(payload) });
}

/** Preview an unsubscribe link from a review email — no side effect. */
export async function previewGuestUnsubscribe(token: string): Promise<ApiResponse<UnsubscribePreviewResponse>> {
  return apiFetch<UnsubscribePreviewResponse>(`/api/v1/review/share/unsubscribe?token=${encodeURIComponent(token)}`);
}

/** Actually unsubscribe. The token goes in the body to keep it out of access logs. Repeat clicks are fine. */
export async function confirmGuestUnsubscribe(token: string): Promise<ApiResponse<unknown>> {
  return apiFetch<unknown>("/api/v1/review/share/unsubscribe", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}

// ─── Own comments, reactions and images (RV E2) ───

/** Change the text of a comment this guest session wrote (anyone else's ⇒ 1304). */
export async function editGuestComment(
  slug: string,
  commentId: string,
  body: string,
): Promise<ApiResponse<ReviewCommentResponse>> {
  return shareFetch<ReviewCommentResponse>(slug, `/comments/${encodeURIComponent(commentId)}`, {
    method: "PATCH",
    body: JSON.stringify({ body }),
  });
}

/** Delete a comment this guest session wrote; deleting a top-level comment removes its replies too. */
export async function deleteGuestComment(
  slug: string,
  commentId: string,
): Promise<ApiResponse<ReviewCommentDeleteResponse>> {
  return shareFetch<ReviewCommentDeleteResponse>(slug, `/comments/${encodeURIComponent(commentId)}`, {
    method: "DELETE",
  });
}

/**
 * Mark a client-side thread done (`resolved`) or reopen it. Any guest on the link may, not only its author; the team's
 * threads stay theirs to close (1304). Top-level comments only.
 */
export async function setGuestThreadResolved(
  slug: string,
  commentId: string,
  resolved: boolean,
): Promise<ApiResponse<ReviewCommentResponse>> {
  return shareFetch<ReviewCommentResponse>(slug, `/comments/${encodeURIComponent(commentId)}/resolve`, {
    method: resolved ? "POST" : "DELETE",
  });
}

/** React to a public comment. Needs a guest session (1163 without). Returns the comment's reactions. */
export async function addGuestReaction(
  slug: string,
  commentId: string,
  emoji: string,
): Promise<ApiResponse<ReviewCommentReaction[]>> {
  return shareFetch<ReviewCommentReaction[]>(slug, `/comments/${encodeURIComponent(commentId)}/reactions`, {
    method: "POST",
    body: JSON.stringify({ emoji }),
  });
}

/** Remove this guest's own reaction. Returns the comment's reactions. */
export async function removeGuestReaction(
  slug: string,
  commentId: string,
  emoji: string,
): Promise<ApiResponse<ReviewCommentReaction[]>> {
  return shareFetch<ReviewCommentReaction[]>(
    slug,
    `/comments/${encodeURIComponent(commentId)}/reactions/${encodeURIComponent(emoji)}`,
    { method: "DELETE" },
  );
}

/** Upload ticket for one comment image. Needs a guest session and a link that allows comments; 30 per hour. */
export async function initiateGuestCommentAttachment(
  slug: string,
  payload: { fileName: string; mimeType: string; sizeBytes: number },
): Promise<ApiResponse<InitiateReviewCommentAttachmentResponse>> {
  return shareFetch<InitiateReviewCommentAttachmentResponse>(slug, "/comment-attachments/initiate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * An attachment's `url` is an API path that redirects to a short-lived storage link. It only reads the unlock token
 * from a header, so on a password-protected link a plain `<img>` can't load it — callers should fall back gracefully.
 */
export function guestAttachmentSrc(url: string): string {
  return url.startsWith("http") ? url : `${BASE_URL}${url}`;
}

// ─── Email updates (F08 D2, RV E6) ───

/**
 * Re-send the email code. A code is only useful if there's an update subscription waiting for confirmation, which
 * the backend creates when this guest approves or requests changes. Always answers 200, whatever the email.
 */
export async function requestGuestPin(slug: string, email: string): Promise<ApiResponse<null>> {
  return shareFetch<null>(slug, "/subscribe/request-pin", { method: "POST", body: JSON.stringify({ email }) });
}

/** Confirm the emailed code. 5 wrong tries kill the code (1169). */
export async function verifyGuestPin(
  slug: string,
  email: string,
  code: string,
): Promise<ApiResponse<GuestSubscriptionResponse>> {
  return shareFetch<GuestSubscriptionResponse>(slug, "/subscribe/verify-pin", {
    method: "POST",
    body: JSON.stringify({ email, code }),
  });
}

/** Whether this guest session gets emails about an asset in the link. Needs a guest session. */
export async function getGuestNotificationStatus(
  slug: string,
  assetId: string,
): Promise<ApiResponse<GuestNotificationStatusResponse>> {
  return shareFetch<GuestNotificationStatusResponse>(
    slug,
    `/notifications?${new URLSearchParams({ assetId }).toString()}`,
  );
}

// ─── Personal links and the contact opt-out (status automation v2, W5-C) ───

/**
 * Open a personal link (`/r/i/{token}`). On READY this browser holds the new guest session (and, for a password link,
 * the unlock) for the client link exactly as after the typed-name step, so `/r/{slug}` opens as this person with nothing
 * to type. Every call makes a new guest session — call it once per visit. A dead link is 404 · `CLIENT_INVITE_UNAVAILABLE`.
 */
export async function openClientInvite(token: string): Promise<ClientInviteLandingResponse> {
  const { data } = await apiFetch<ClientInviteLandingResponse>("/api/v1/client-invites/open", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
  if (data.status === "READY" && data.slug && data.guestToken) {
    storeShareUnlockToken(data.slug, data.unlockToken);
    storeGuestIdentity(data.slug, {
      token: data.guestToken,
      name: data.name || "Client",
      email: data.email ?? "",
      invited: true,
    });
  }
  return data;
}

/** Preview a contact's email opt-out link from a client message — no side effect. */
export async function previewContactUnsubscribe(token: string): Promise<ApiResponse<ClientContactUnsubscribeResponse>> {
  return apiFetch<ClientContactUnsubscribeResponse>(
    `/api/v1/client-contacts/unsubscribe?token=${encodeURIComponent(token)}`,
  );
}

/** Stop client emails to that contact (WhatsApp and Slack are unchanged). The token goes in the body; repeats are fine. */
export async function confirmContactUnsubscribe(token: string): Promise<ApiResponse<ClientContactUnsubscribeResponse>> {
  return apiFetch<ClientContactUnsubscribeResponse>("/api/v1/client-contacts/unsubscribe", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}
