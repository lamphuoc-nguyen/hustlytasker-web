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

import { apiFetch, BASE_URL } from "./client";
import type {
  ApiResponse,
  CopyReviewItemsRequest,
  CopyReviewItemsResponse,
  CreateReviewFolderBatchRequest,
  CreateReviewFolderBatchResponse,
  DetachReviewVersionResponse,
  ReviewAssetVersionsResponse,
  ReviewFolderManifestResponse,
  StackReviewAssetsResponse,
  CompleteUploadRequest,
  CreateReviewCommentRequest,
  InitiateReviewCommentAttachmentRequest,
  InitiateReviewCommentAttachmentResponse,
  ReviewAssetStatusResponse,
  ReviewCommentDeleteResponse,
  ReviewCommentReaction,
  ReviewStatusHistoryEntry,
  CreateReviewShareRequest,
  CreateReviewFolderRequest,
  DeleteReviewItemsRequest,
  DeleteReviewItemsResponse,
  GetReviewFolderChildrenParams,
  GroupReviewItemsRequest,
  GroupReviewItemsResponse,
  InitiateUploadRequest,
  InitiateUploadResponse,
  MoveReviewItemsRequest,
  MoveReviewItemsResponse,
  PlaybackTicketResponse,
  RenameReviewFolderRequest,
  RestoreReviewItemsRequest,
  RestoreReviewItemsResponse,
  ReviewCommentResponse,
  ReviewFolderChildrenResponse,
  ReviewFolderDetailResponse,
  ReviewFolderResponse,
  ReviewTrashListResponse,
  ReviewShareLinkListResponse,
  ReviewShareLinkResponse,
  ReviewShareState,
  ReviewTreeResponse,
  SignedUrlResponse,
  TaskReviewAssetResponse,
  TaskStatusFlipResponse,
  UngroupReviewFolderResponse,
  UploadStatusResponse,
  ClientDownloadGrantResponse,
  TaskClientNoteResponse,
  TaskResponse,
} from "./types";

/** The asset currently attached to a task, or `null` if nothing's been submitted yet. Requires MEMBER+. */
export async function getReviewAssetForTask(
  taskId: string,
  /** VX-OUTPUTS-001 — one named output of the task; omitted, the task's most recent upload answers. */
  assetId?: string | null,
): Promise<ApiResponse<TaskReviewAssetResponse | null>> {
  return apiFetch<TaskReviewAssetResponse | null>(
    `/api/v1/tasks/${encodeURIComponent(taskId)}/review-asset${
      assetId ? `?assetId=${encodeURIComponent(assetId)}` : ""
    }`,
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

/**
 * Start a plain library upload (F06 C1) — the asset always lands in the workspace ROOT folder
 * (the request has no folder field); move it afterwards with `moveReviewItems` to place it elsewhere.
 * Only `image/*` and `video/*` are accepted. Same idempotency contract as `initiateTaskUpload`.
 */
export async function initiateReviewUpload(
  payload: InitiateUploadRequest,
  idempotencyKey: string,
): Promise<ApiResponse<InitiateUploadResponse>> {
  return apiFetch<InitiateUploadResponse>("/api/v1/review/uploads/initiate", {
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

/** 15-minute signed URL to an IMAGE version's original — videos return 1307, use the playback ticket. */
export async function getReviewImageViewUrl(versionId: string): Promise<ApiResponse<SignedUrlResponse>> {
  return apiFetch<SignedUrlResponse>(`/api/v1/review/versions/${encodeURIComponent(versionId)}/view-url`);
}

// ─── File explorer (RV G) ───

/** Every live folder of the workspace (root included). Any member; > 2000 folders ⇒ 1321. */
export async function getReviewTree(workspaceId: string): Promise<ApiResponse<ReviewTreeResponse>> {
  return apiFetch<ReviewTreeResponse>(`/api/v1/review/tree?workspaceId=${encodeURIComponent(workspaceId)}`);
}

/**
 * A project's own folder (raw files & assets): found by `clientId`, created under the root named `name` on first use.
 * Uploading into it doesn't create tasks.
 */
export async function ensureProjectFolder(
  workspaceId: string,
  clientId: number,
  name: string,
): Promise<ApiResponse<ReviewFolderResponse>> {
  return apiFetch<ReviewFolderResponse>("/api/v1/review/project-folders", {
    method: "POST",
    body: JSON.stringify({ workspaceId, clientId, name }),
  });
}

/** Create a folder (no `parentId` = root). Duplicate names get " (n)" appended automatically. */
export async function createReviewFolder(
  payload: CreateReviewFolderRequest,
): Promise<ApiResponse<ReviewFolderResponse>> {
  return apiFetch<ReviewFolderResponse>("/api/v1/review/folders", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** A folder plus its ancestor breadcrumb (root down, excluding itself). */
export async function getReviewFolder(folderId: string): Promise<ApiResponse<ReviewFolderDetailResponse>> {
  return apiFetch<ReviewFolderDetailResponse>(`/api/v1/review/folders/${encodeURIComponent(folderId)}`);
}

/** Rename — sibling name clash ⇒ 1316 (no auto-suffix), stale rowVersion ⇒ 1317, root ⇒ 1320. */
export async function renameReviewFolder(
  folderId: string,
  payload: RenameReviewFolderRequest,
): Promise<ApiResponse<ReviewFolderResponse>> {
  return apiFetch<ReviewFolderResponse>(`/api/v1/review/folders/${encodeURIComponent(folderId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/**
 * Subfolders (first page only) + keyset-paginated assets of a folder. Pass `folderId = "root"`
 * together with `params.workspaceId` for the workspace root.
 */
export async function getReviewFolderChildren(
  folderId: string,
  params: GetReviewFolderChildrenParams = {},
): Promise<ApiResponse<ReviewFolderChildrenResponse>> {
  const query = new URLSearchParams();
  if (params.workspaceId) query.set("workspaceId", params.workspaceId);
  if (params.sort) query.set("sort", params.sort);
  if (params.dir) query.set("dir", params.dir);
  if (params.cursor) query.set("cursor", params.cursor);
  if (params.limit !== undefined) query.set("limit", String(params.limit));
  const qs = query.toString();
  return apiFetch<ReviewFolderChildrenResponse>(
    `/api/v1/review/folders/${encodeURIComponent(folderId)}/children${qs ? `?${qs}` : ""}`,
  );
}

/** Ungroup — assets go back to the parent and the folder is removed. */
export async function ungroupReviewFolder(folderId: string): Promise<ApiResponse<UngroupReviewFolderResponse>> {
  return apiFetch<UngroupReviewFolderResponse>(
    `/api/v1/review/folders/${encodeURIComponent(folderId)}/ungroup`,
    { method: "POST" },
  );
}

/** Move folders/assets (no `targetFolderId` = root). Whole batch rolls back on any conflict. */
export async function moveReviewItems(payload: MoveReviewItemsRequest): Promise<ApiResponse<MoveReviewItemsResponse>> {
  return apiFetch<MoveReviewItemsResponse>("/api/v1/review/items/move", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Group 2–200 assets from the same folder into a new folder. */
export async function groupReviewItems(payload: GroupReviewItemsRequest): Promise<ApiResponse<GroupReviewItemsResponse>> {
  return apiFetch<GroupReviewItemsResponse>("/api/v1/review/items/group", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ─── Trash (P6 E/F) ───

/** Move folders/assets to the trash (whole subtree, one deleteBatchId). Idempotent per row. */
export async function deleteReviewItems(
  payload: DeleteReviewItemsRequest,
): Promise<ApiResponse<DeleteReviewItemsResponse>> {
  return apiFetch<DeleteReviewItemsResponse>("/api/v1/review/trash", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Restore from the trash — restores each item's whole delete batch. Name clash at the old spot ⇒ 1230. */
export async function restoreReviewItems(
  payload: RestoreReviewItemsRequest,
): Promise<ApiResponse<RestoreReviewItemsResponse>> {
  return apiFetch<RestoreReviewItemsResponse>("/api/v1/review/trash/restore", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Trashed folders + assets, newest first, keyset-paginated (`nextCursor: null` = last page). */
export async function listReviewTrash(
  workspaceId: string,
  cursor?: string,
  limit?: number,
): Promise<ApiResponse<ReviewTrashListResponse>> {
  const query = new URLSearchParams({ workspaceId });
  if (cursor) query.set("cursor", cursor);
  if (limit !== undefined) query.set("limit", String(limit));
  return apiFetch<ReviewTrashListResponse>(`/api/v1/review/trash?${query.toString()}`);
}

/** Internal (staff-only) timecode comment thread for a version, newest first. */
export async function getReviewComments(versionId: string): Promise<ApiResponse<ReviewCommentResponse[]>> {
  return apiFetch<ReviewCommentResponse[]>(`/api/v1/review/versions/${encodeURIComponent(versionId)}/comments`);
}

/**
 * The client's comments on a version (left on the /r/ review link), oldest first — a separate list from the team
 * thread. Staff replies to these are public too: they show up on the client's link.
 */
export async function getReviewClientComments(versionId: string): Promise<ApiResponse<ReviewCommentResponse[]>> {
  return apiFetch<ReviewCommentResponse[]>(`/api/v1/review/versions/${encodeURIComponent(versionId)}/client-comments`);
}

/**
 * B2 — every note the client saved with the portal's Request changes on this task, newest first, each with the version
 * the portal showed and its date. Staff only (the task read's guard: whoever may read the task; 1125 otherwise). An API
 * older than V101 has no such route: callers treat any failure as "not known" and keep the task's `clientFeedback`.
 */
export async function getTaskClientNotes(taskId: string): Promise<ApiResponse<TaskClientNoteResponse[]>> {
  return apiFetch<TaskClientNoteResponse[]>(`/api/v1/tasks/${encodeURIComponent(taskId)}/client-notes`);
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

/**
 * Approve the current cut and send it to the client (creates/reuses the /r/ share link) — admins, or the editor under
 * Extended editor permissions. `expectedVersionId` is the head the reviewer had on screen: if a newer cut became the
 * head meanwhile the send is refused (1565) rather than putting an unreviewed cut in front of the client. At Sent to
 * client with the client link gone (1564 on Copy client link) this re-sends; with it live it is 1560.
 */
export async function approveAndSendToClient(
  assetId: string,
  expectedVersionId?: string | null,
): Promise<ApiResponse<TaskStatusFlipResponse>> {
  const query = expectedVersionId ? `?${new URLSearchParams({ expectedVersionId }).toString()}` : "";
  return apiFetch<TaskStatusFlipResponse>(
    `/api/v1/review/assets/${encodeURIComponent(assetId)}/approve-send${query}`,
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

/** Admin: send the cut back for internal fixes — A2 → A3, or A4 → A3 to open another round. */
export async function markReviewFeedbackDone(assetId: string): Promise<ApiResponse<TaskStatusFlipResponse>> {
  return apiFetch<TaskStatusFlipResponse>(
    `/api/v1/review/assets/${encodeURIComponent(assetId)}/feedback-done`,
    { method: "POST" },
  );
}

/**
 * Admin: confirm the task complete once the client approved on the review link (task at A2/A5 with an approved
 * asset). Calling it on an already-complete task is a no-op.
 */
export async function confirmReviewTaskComplete(taskId: string): Promise<ApiResponse<TaskStatusFlipResponse>> {
  return apiFetch<TaskStatusFlipResponse>(
    `/api/v1/review/tasks/${encodeURIComponent(taskId)}/confirm-complete`,
    { method: "POST" },
  );
}

/**
 * The client review link for the task holding this asset — the same one approve-send hands out, created if it
 * doesn't exist yet. Any workspace member.
 */
export async function getReviewClientLink(assetId: string): Promise<ApiResponse<ReviewShareLinkResponse>> {
  return apiFetch<ReviewShareLinkResponse>(
    `/api/v1/review/assets/${encodeURIComponent(assetId)}/share`,
    { method: "POST" },
  );
}

/**
 * VX-R02 — open or close client downloads for one task. Only decides anything while the agency's policy is MANUAL.
 * Allowed for whoever may send the task to the client (agency admin, or the assigned editor under team permissions).
 */
export async function setTaskClientDownload(
  taskId: string,
  granted: boolean,
): Promise<ApiResponse<ClientDownloadGrantResponse>> {
  return apiFetch<ClientDownloadGrantResponse>(
    `/api/v1/review/tasks/${encodeURIComponent(taskId)}/client-download`,
    { method: "POST", body: JSON.stringify({ granted }) },
  );
}

/** A workspace's staff-created /r/ links, newest first. List rows carry `items: null`. Requires MEMBER+. */
export async function listReviewShares(params: {
  workspaceId: string;
  state?: ReviewShareState;
  assetId?: string;
  cursor?: string;
  limit?: number;
}): Promise<ApiResponse<ReviewShareLinkListResponse>> {
  const query = new URLSearchParams({ workspaceId: params.workspaceId });
  if (params.state) query.set("state", params.state);
  if (params.assetId) query.set("assetId", params.assetId);
  if (params.cursor) query.set("cursor", params.cursor);
  if (params.limit) query.set("limit", String(params.limit));
  return apiFetch<ReviewShareLinkListResponse>(`/api/v1/review/shares?${query.toString()}`);
}

/** Create a /r/ link for 1–20 assets. Requires MEMBER+ in an active workspace with write access. */
export async function createReviewShare(
  payload: CreateReviewShareRequest,
): Promise<ApiResponse<ReviewShareLinkResponse>> {
  return apiFetch<ReviewShareLinkResponse>("/api/v1/review/shares", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * VX-R08 — put a password on a client review link, or take it off with an empty string. Setting one needs the
 * Share link protection plan feature; a brand that requires a password refuses the removal. The link's creator or a
 * workspace admin. Changing it drops every unlock the client already had.
 */
export async function setReviewSharePassword(
  shareId: string,
  password: string,
): Promise<ApiResponse<ReviewShareLinkResponse>> {
  return apiFetch<ReviewShareLinkResponse>(`/api/v1/review/shares/${encodeURIComponent(shareId)}`, {
    method: "PATCH",
    body: JSON.stringify({ password }),
  });
}

/** Revoke a link (or restore it with `revoked: false`) — takes effect immediately. The link's creator or a workspace admin. */
export async function revokeReviewShare(
  shareId: string,
  revoked = true,
): Promise<ApiResponse<ReviewShareLinkResponse>> {
  return apiFetch<ReviewShareLinkResponse>(
    `/api/v1/review/shares/${encodeURIComponent(shareId)}/revoke`,
    { method: "POST", body: JSON.stringify({ revoked }) },
  );
}

// ─── Review comments: edit, delete, resolve, reactions, attachments (RV C4, D4–D6) ───

function reviewCommentPath(commentId: string): string {
  return `/api/v1/review/comments/${encodeURIComponent(commentId)}`;
}

/** Change a comment's text (not its timecode, drawing or images). Only its author (1301). */
export async function editReviewComment(
  commentId: string,
  body: string,
): Promise<ApiResponse<ReviewCommentResponse>> {
  return apiFetch<ReviewCommentResponse>(reviewCommentPath(commentId), {
    method: "PATCH",
    body: JSON.stringify({ body }),
  });
}

/** Delete a comment — its author or a workspace admin (1302). Deleting a top-level comment deletes its replies too. */
export async function deleteReviewComment(commentId: string): Promise<ApiResponse<ReviewCommentDeleteResponse>> {
  return apiFetch<ReviewCommentDeleteResponse>(reviewCommentPath(commentId), { method: "DELETE" });
}

/** Mark a top-level comment resolved (replies can't be, 1293). Any workspace member. */
export async function resolveReviewComment(commentId: string): Promise<ApiResponse<ReviewCommentResponse>> {
  return apiFetch<ReviewCommentResponse>(`${reviewCommentPath(commentId)}/resolve`, { method: "POST" });
}

/** Reopen a resolved top-level comment. */
export async function reopenReviewComment(commentId: string): Promise<ApiResponse<ReviewCommentResponse>> {
  return apiFetch<ReviewCommentResponse>(`${reviewCommentPath(commentId)}/resolve`, { method: "DELETE" });
}

/** Add your reaction (adding the same emoji twice does nothing). Returns the comment's reactions. */
export async function addReviewReaction(
  commentId: string,
  emoji: string,
): Promise<ApiResponse<ReviewCommentReaction[]>> {
  return apiFetch<ReviewCommentReaction[]>(`${reviewCommentPath(commentId)}/reactions`, {
    method: "POST",
    body: JSON.stringify({ emoji }),
  });
}

/** Remove your own reaction. Returns the comment's reactions. */
export async function removeReviewReaction(
  commentId: string,
  emoji: string,
): Promise<ApiResponse<ReviewCommentReaction[]>> {
  return apiFetch<ReviewCommentReaction[]>(
    `${reviewCommentPath(commentId)}/reactions/${encodeURIComponent(emoji)}`,
    { method: "DELETE" },
  );
}

/** Get an upload ticket for one comment image (JPEG/PNG/WebP/GIF, 10 MB). 100 per hour per person. */
export async function initiateReviewCommentAttachment(
  payload: InitiateReviewCommentAttachmentRequest,
): Promise<ApiResponse<InitiateReviewCommentAttachmentResponse>> {
  return apiFetch<InitiateReviewCommentAttachmentResponse>("/api/v1/review/comment-attachments/initiate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * An attachment's `url` is a path on the API that checks access (via the auth cookie) and redirects to a 15-minute
 * storage link — so an `<img>` needs the API's origin in front of it.
 */
export function reviewAttachmentSrc(url: string): string {
  return url.startsWith("http") ? url : `${BASE_URL}${url}`;
}

// ─── Cut status and its history (RV C3, C7) ───

/** The task statuses a cut can be marked with, in the backend's order. */
export async function getReviewStatusOptions(): Promise<ApiResponse<string[]>> {
  return apiFetch<string[]>("/api/v1/review/statuses");
}

/**
 * Set (or clear, with `null`) a cut's status. Any workspace member. Pass the `rowVersion` you last saw to fail with
 * 1292 instead of overwriting someone else's change. Doesn't change the task itself.
 */
export async function setReviewAssetStatus(
  assetId: string,
  statusId: string | null,
  expectedRowVersion?: number,
): Promise<ApiResponse<ReviewAssetStatusResponse>> {
  return apiFetch<ReviewAssetStatusResponse>(`/api/v1/review/assets/${encodeURIComponent(assetId)}/status`, {
    method: "PUT",
    body: JSON.stringify({ statusId, expectedRowVersion }),
  });
}

/** Client decisions, status changes and completion for a cut, oldest first. */
export async function getReviewAssetStatusHistory(
  assetId: string,
): Promise<ApiResponse<ReviewStatusHistoryEntry[]>> {
  return apiFetch<ReviewStatusHistoryEntry[]>(
    `/api/v1/review/assets/${encodeURIComponent(assetId)}/status-history`,
  );
}

// ─── File explorer: batch folders, versions, stack/split, copy, folder download (RV H2–H7) ───

/** Create a folder tree from relative paths in one transaction. Same-named subfolders are reused, not renamed. */
export async function createReviewFolderBatch(
  payload: CreateReviewFolderBatchRequest,
): Promise<ApiResponse<CreateReviewFolderBatchResponse>> {
  return apiFetch<CreateReviewFolderBatchResponse>("/api/v1/review/folders/batch", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** An asset and every live version (uploading and failed ones included), newest first. */
export async function getReviewAssetVersions(assetId: string): Promise<ApiResponse<ReviewAssetVersionsResponse>> {
  return apiFetch<ReviewAssetVersionsResponse>(`/api/v1/review/assets/${encodeURIComponent(assetId)}/versions`);
}

/** A 15-minute download link to a version's original file (named after it). 1152 until it's ready. */
export async function getReviewVersionDownloadUrl(versionId: string): Promise<ApiResponse<SignedUrlResponse>> {
  return apiFetch<SignedUrlResponse>(`/api/v1/review/versions/${encodeURIComponent(versionId)}/download-url`);
}

/**
 * Split a version off into its own file in the same folder. Its comments go with it; share links stay on the
 * original. Not the last version (1331), not while uploading/processing (1330).
 */
export async function detachReviewVersion(versionId: string): Promise<ApiResponse<DetachReviewVersionResponse>> {
  return apiFetch<DetachReviewVersionResponse>(
    `/api/v1/review/versions/${encodeURIComponent(versionId)}/detach`,
    { method: "POST" },
  );
}

/**
 * Move every version of `sourceAssetId` onto `targetAssetId` (numbered after its versions) and remove the source.
 * Same media kind, source not in a share link (1333). If the target's head changes, its client link is revoked
 * and its task goes back to internal review.
 */
export async function stackReviewAssets(
  targetAssetId: string,
  sourceAssetId: string,
  expectedRowVersion?: number,
): Promise<ApiResponse<StackReviewAssetsResponse>> {
  return apiFetch<StackReviewAssetsResponse>(`/api/v1/review/assets/${encodeURIComponent(targetAssetId)}/stack`, {
    method: "POST",
    body: JSON.stringify({ sourceAssetId, expectedRowVersion }),
  });
}

/** Copy folders/files (sharing the media, no re-upload). Up to 500 folders and files per copy (1334). */
export async function copyReviewItems(
  payload: CopyReviewItemsRequest,
): Promise<ApiResponse<CopyReviewItemsResponse>> {
  return apiFetch<CopyReviewItemsResponse>("/api/v1/review/items/copy", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Download links for every finished file under a folder (`"root"` plus `workspaceId` for the workspace root).
 * Max 1000 files (1335); 12 per 10 minutes. Links expire in 15 minutes — ask again after that.
 */
export async function getReviewFolderManifest(
  folderKey: string,
  workspaceId?: string,
): Promise<ApiResponse<ReviewFolderManifestResponse>> {
  const query = workspaceId ? `?${new URLSearchParams({ workspaceId }).toString()}` : "";
  return apiFetch<ReviewFolderManifestResponse>(
    `/api/v1/review/folders/${encodeURIComponent(folderKey)}/manifest${query}`,
  );
}

/**
 * Spec v2 §10 guided "Confirm fix done" for a DOCUMENT task (a video task confirms on its review page): Fixing internal
 * feedback → Internal feedback fixed, Client requested changes → Client feedback fixed, closing the open notes and
 * telling the managers. The editor or an admin; works while T4 locks the status menu.
 */
export async function confirmDocumentFixDone(taskId: string, version: number): Promise<ApiResponse<TaskResponse>> {
  return apiFetch<TaskResponse>(`/api/v1/tasks/${encodeURIComponent(taskId)}/confirm-fix`, {
    method: "POST",
    body: JSON.stringify({ version }),
  });
}
