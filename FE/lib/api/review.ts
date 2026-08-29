/**
 * reviewService — typed wrappers around the internal video review pipeline:
 *   - /api/v1/tasks/{taskId}/review-asset  (look up the current asset for a task)
 *   - /api/v1/review/task-upload/**        (F06: presigned upload to R2 + Mux encode)
 *   - /api/v1/review/versions/**           (F06 playback ticket, F07 timecode comments)
 *   - /api/v1/review/assets/**             (F07 approve & send to client / confirm fix)
 *
 * See `lib/review-upload.ts` for the browser-side orchestration (slicing a
 * File into parts and PUTting them to the presigned URLs this module hands
 * back) — this file only talks to our own API, never to R2 directly.
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  CompleteUploadRequest,
  CreateReviewCommentRequest,
  InitiateUploadRequest,
  InitiateUploadResponse,
  PlaybackTicketResponse,
  ReviewCommentResponse,
  TaskReviewAssetResponse,
  TaskStatusFlipResponse,
  UploadStatusResponse,
} from "./types";

/** The asset currently attached to a task, or `null` if nothing's been submitted yet. Requires MEMBER+. */
export async function getReviewAssetForTask(
  taskId: string,
): Promise<ApiResponse<TaskReviewAssetResponse | null>> {
  return apiFetch<TaskReviewAssetResponse | null>(
    `/api/v1/tasks/${encodeURIComponent(taskId)}/review-asset`,
  );
}

/**
 * Start a task-scoped upload (F06 C2) — only the task's current assignee may call this.
 * `idempotencyKey` should be a fresh UUID per upload attempt; resending the same key
 * re-signs URLs for the same session instead of starting a new one (safe to retry).
 */
export async function initiateTaskUpload(
  payload: InitiateUploadRequest,
  idempotencyKey: string,
): Promise<ApiResponse<InitiateUploadResponse>> {
  return apiFetch<InitiateUploadResponse>("/api/v1/review/task-upload/initiate", {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(payload),
  });
}

/** Finalize an upload after every part has been PUT to R2. */
export async function completeReviewUpload(
  uploadSessionId: string,
  payload: CompleteUploadRequest,
): Promise<ApiResponse<UploadStatusResponse>> {
  return apiFetch<UploadStatusResponse>(
    `/api/v1/review/uploads/${encodeURIComponent(uploadSessionId)}/complete`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** Cancel an in-progress upload — aborts the multipart upload on R2 and marks the version FAILED. */
export async function abortReviewUpload(uploadSessionId: string): Promise<ApiResponse<UploadStatusResponse>> {
  return apiFetch<UploadStatusResponse>(
    `/api/v1/review/uploads/${encodeURIComponent(uploadSessionId)}/abort`,
    { method: "POST" },
  );
}

/** Poll while a version is UPLOADING/UPLOADED/PROCESSING. */
export async function getReviewUploadStatus(uploadSessionId: string): Promise<ApiResponse<UploadStatusResponse>> {
  return apiFetch<UploadStatusResponse>(`/api/v1/review/uploads/${encodeURIComponent(uploadSessionId)}`);
}

/** Short-lived signed ticket to play back a READY version — reissue on expiry, don't cache long. */
export async function getReviewPlaybackTicket(versionId: string): Promise<ApiResponse<PlaybackTicketResponse>> {
  return apiFetch<PlaybackTicketResponse>(`/api/v1/review/versions/${encodeURIComponent(versionId)}/playback`);
}

/** Internal (staff-only) timecode comment thread for a version, newest first. */
export async function getReviewComments(versionId: string): Promise<ApiResponse<ReviewCommentResponse[]>> {
  return apiFetch<ReviewCommentResponse[]>(`/api/v1/review/versions/${encodeURIComponent(versionId)}/comments`);
}

/** Post a comment — 409 if the version isn't READY yet. */
export async function createReviewComment(
  versionId: string,
  payload: CreateReviewCommentRequest,
): Promise<ApiResponse<ReviewCommentResponse>> {
  return apiFetch<ReviewCommentResponse>(
    `/api/v1/review/versions/${encodeURIComponent(versionId)}/comments`,
    { method: "POST", body: JSON.stringify(payload) },
  );
}

/** Admin-only: approve the current cut and send it to the client (creates/reuses the /r/ share link). */
export async function approveAndSendToClient(assetId: string): Promise<ApiResponse<TaskStatusFlipResponse>> {
  return apiFetch<TaskStatusFlipResponse>(
    `/api/v1/review/assets/${encodeURIComponent(assetId)}/approve-send`,
    { method: "POST" },
  );
}

/** Admin or assignee: confirm the requested feedback (internal or client) has been fixed. */
export async function confirmReviewFixDone(assetId: string): Promise<ApiResponse<TaskStatusFlipResponse>> {
  return apiFetch<TaskStatusFlipResponse>(
    `/api/v1/review/assets/${encodeURIComponent(assetId)}/confirm-fix`,
    { method: "POST" },
  );
}
