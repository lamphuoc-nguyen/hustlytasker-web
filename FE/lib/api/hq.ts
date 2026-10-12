/**
 * Velox HQ — the agency's internal boards and folders. Team only (a client-role member is refused); a board or folder
 * of another agency answers 404 like a missing one. Edits: the item's creator or an agency admin (else 1372).
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  CreateHqBoardRequest,
  CreateHqItemRequest,
  HqBoard,
  HqBoardAccess,
  HqBoardContent,
  HqBoardVisibility,
  HqBoardFile,
  HqActivity,
  HqComment,
  HqDocumentSaved,
  HqFile,
  HqFolder,
  HqItem,
  HqItemDetail,
  HqOverview,
  HqStage,
  UpdateHqBoardRequest,
  UpdateHqItemRequest,
} from "./types";

const base = (profileId: string) => `/api/v1/profiles/${encodeURIComponent(profileId)}/hq`;

export const HQ_BOARD_NOT_FOUND = 1368;
export const HQ_FOLDER_NAME_TAKEN = 1370;
export const HQ_NOT_EDITOR = 1372;
/** VX-R14 — the board is open to a named list of people, and the caller isn't on it. */
export const HQ_BOARD_NO_ACCESS = 1405;

export async function getHq(profileId: string): Promise<ApiResponse<HqOverview>> {
  return apiFetch<HqOverview>(base(profileId));
}

export async function getHqBoard(profileId: string, boardId: string): Promise<ApiResponse<HqBoard>> {
  return apiFetch<HqBoard>(`${base(profileId)}/boards/${encodeURIComponent(boardId)}`);
}

export async function createHqBoard(profileId: string, payload: CreateHqBoardRequest): Promise<ApiResponse<HqBoard>> {
  return apiFetch<HqBoard>(`${base(profileId)}/boards`, { method: "POST", body: JSON.stringify(payload) });
}

export async function updateHqBoard(
  profileId: string,
  boardId: string,
  payload: UpdateHqBoardRequest,
): Promise<ApiResponse<HqBoard>> {
  return apiFetch<HqBoard>(`${base(profileId)}/boards/${encodeURIComponent(boardId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** VX-R14 — who may open this board, plus the people the rule always lets in. Any teammate who may open it. */
export async function getHqBoardAccess(profileId: string, boardId: string): Promise<ApiResponse<HqBoardAccess>> {
  return apiFetch<HqBoardAccess>(`${base(profileId)}/boards/${encodeURIComponent(boardId)}/access`);
}

/**
 * VX-R14 — save the board's access whole: `memberIds` replaces the list (and is ignored while the board is TEAM).
 * The board's creator or an agency admin.
 */
export async function setHqBoardAccess(
  profileId: string,
  boardId: string,
  payload: { visibility: HqBoardVisibility; memberIds?: string[] },
): Promise<ApiResponse<HqBoardAccess>> {
  return apiFetch<HqBoardAccess>(`${base(profileId)}/boards/${encodeURIComponent(boardId)}/access`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function deleteHqBoard(profileId: string, boardId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${base(profileId)}/boards/${encodeURIComponent(boardId)}`, { method: "DELETE" });
}

export async function createHqFolder(profileId: string, name: string): Promise<ApiResponse<HqFolder>> {
  return apiFetch<HqFolder>(`${base(profileId)}/folders`, { method: "POST", body: JSON.stringify({ name }) });
}

export async function renameHqFolder(profileId: string, folderId: string, name: string): Promise<ApiResponse<HqFolder>> {
  return apiFetch<HqFolder>(`${base(profileId)}/folders/${encodeURIComponent(folderId)}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

/** Its boards move out of the folder; none are deleted. */
export async function deleteHqFolder(profileId: string, folderId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${base(profileId)}/folders/${encodeURIComponent(folderId)}`, { method: "DELETE" });
}

// ─── VX-D22: a board's stages and items ───

export const HQ_LAST_STAGE = 1376;
export const HQ_ASSIGNEE_NOT_ON_TEAM = 1377;

export async function getHqBoardContent(profileId: string, boardId: string): Promise<ApiResponse<HqBoardContent>> {
  return apiFetch<HqBoardContent>(`${base(profileId)}/boards/${encodeURIComponent(boardId)}/content`);
}

export async function addHqStage(profileId: string, boardId: string, name: string): Promise<ApiResponse<HqStage>> {
  return apiFetch<HqStage>(`${base(profileId)}/boards/${encodeURIComponent(boardId)}/stages`, {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export async function renameHqStage(profileId: string, stageId: string, name: string): Promise<ApiResponse<HqStage>> {
  return apiFetch<HqStage>(`${base(profileId)}/stages/${encodeURIComponent(stageId)}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

/** Its items move to the neighbouring stage; the board's last stage can't be deleted (1376). */
export async function deleteHqStage(profileId: string, stageId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${base(profileId)}/stages/${encodeURIComponent(stageId)}`, { method: "DELETE" });
}

export async function createHqItem(
  profileId: string,
  boardId: string,
  payload: CreateHqItemRequest,
): Promise<ApiResponse<HqItem>> {
  return apiFetch<HqItem>(`${base(profileId)}/boards/${encodeURIComponent(boardId)}/items`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateHqItem(
  profileId: string,
  itemId: string,
  payload: UpdateHqItemRequest,
): Promise<ApiResponse<HqItem>> {
  return apiFetch<HqItem>(`${base(profileId)}/items/${encodeURIComponent(itemId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** Drag and drop: the stage the card lands on, and where in that stage (0 = top). */
export async function moveHqItem(
  profileId: string,
  itemId: string,
  stageId: string,
  position: number,
): Promise<ApiResponse<HqItem>> {
  return apiFetch<HqItem>(`${base(profileId)}/items/${encodeURIComponent(itemId)}/move`, {
    method: "POST",
    body: JSON.stringify({ stageId, position }),
  });
}

export async function deleteHqItem(profileId: string, itemId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${base(profileId)}/items/${encodeURIComponent(itemId)}`, { method: "DELETE" });
}

// ─── VX-D23: the item page ───

export const HQ_DOCUMENT_CONFLICT = 1378;
export const HQ_NOTHING_TO_ANNOUNCE = 1379;

const itemPath = (profileId: string, itemId: string) => `${base(profileId)}/items/${encodeURIComponent(itemId)}`;

export async function getHqItem(profileId: string, itemId: string): Promise<ApiResponse<HqItemDetail>> {
  return apiFetch<HqItemDetail>(itemPath(profileId, itemId));
}

/** Autosave. A save based on a stale `baseVersion` is refused (1378) — refetch, never overwrite. Notifies nobody. */
export async function saveHqDocument(
  profileId: string,
  itemId: string,
  html: string,
  baseVersion: number,
): Promise<ApiResponse<HqDocumentSaved>> {
  return apiFetch<HqDocumentSaved>(`${itemPath(profileId, itemId)}/document`, {
    method: "PUT",
    body: JSON.stringify({ html, baseVersion }),
  });
}

/** "Notify team" — tells the people involved that the document changed. Nothing new: 1379. */
export async function announceHqItem(
  profileId: string,
  itemId: string,
): Promise<ApiResponse<{ announcedAt: string; notified: number }>> {
  return apiFetch<{ announcedAt: string; notified: number }>(`${itemPath(profileId, itemId)}/announce`, {
    method: "POST",
  });
}

export async function getHqComments(profileId: string, itemId: string): Promise<ApiResponse<HqComment[]>> {
  return apiFetch<HqComment[]>(`${itemPath(profileId, itemId)}/comments`);
}

export async function addHqComment(profileId: string, itemId: string, body: string): Promise<ApiResponse<HqComment>> {
  return apiFetch<HqComment>(`${itemPath(profileId, itemId)}/comments`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
}

export async function deleteHqComment(profileId: string, commentId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${base(profileId)}/comments/${encodeURIComponent(commentId)}`, { method: "DELETE" });
}

export async function getHqHistory(profileId: string, itemId: string): Promise<ApiResponse<HqActivity[]>> {
  return apiFetch<HqActivity[]>(`${itemPath(profileId, itemId)}/history`);
}

export async function getHqFiles(profileId: string, itemId: string): Promise<ApiResponse<HqFile[]>> {
  return apiFetch<HqFile[]>(`${itemPath(profileId, itemId)}/files`);
}

/** VX-E20 — every file on every item of a board, newest first. */
export async function getHqBoardFiles(profileId: string, boardId: string): Promise<ApiResponse<HqBoardFile[]>> {
  return apiFetch<HqBoardFile[]>(`${base(profileId)}/boards/${encodeURIComponent(boardId)}/files`);
}

/**
 * Uploads one file to an item: a ticket, the PUT straight to storage, then complete. 200 MB max; counts towards the
 * plan's storage (a full plan answers before any byte moves).
 */
export async function uploadHqFile(profileId: string, itemId: string, file: File): Promise<HqFile> {
  const contentType = file.type || "application/octet-stream";
  const { data: ticket } = await apiFetch<{ fileId: string; uploadUrl: string; contentType: string }>(
    `${itemPath(profileId, itemId)}/files`,
    { method: "POST", body: JSON.stringify({ fileName: file.name, contentType, sizeBytes: file.size }) },
  );
  const put = await fetch(ticket.uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": ticket.contentType } });
  if (!put.ok) throw new Error("The upload didn't go through. Try again.");
  const { data } = await apiFetch<HqFile>(`${base(profileId)}/files/${encodeURIComponent(ticket.fileId)}/complete`, {
    method: "POST",
  });
  return data;
}

export async function getHqFileDownloadUrl(profileId: string, fileId: string): Promise<string> {
  const { data } = await apiFetch<{ url: string }>(
    `${base(profileId)}/files/${encodeURIComponent(fileId)}/download-url`,
  );
  return data.url;
}

export async function deleteHqFile(profileId: string, fileId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${base(profileId)}/files/${encodeURIComponent(fileId)}`, { method: "DELETE" });
}
