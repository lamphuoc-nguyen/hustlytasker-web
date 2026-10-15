/**
 * Velox discussions — the team's channels (VX-D30 page, VX-D29 dock). Team only (profile USER+). A channel is named by
 * its key: "project:{clientId}", "client:{brandId}", "dm:{userId}".
 */

import { apiFetch } from "./client";
import type {
  ApiResponse,
  DiscussionChannel,
  DiscussionFeed,
  DiscussionMessage,
  DiscussionThread,
  PostDiscussionMessageRequest,
} from "./types";

const base = (profileId: string) => `/api/v1/profiles/${encodeURIComponent(profileId)}/discussions`;
const channelPath = (profileId: string, key: string) => {
  const folder = /^folder:([^:]+):([^:]+)$/.exec(key)
  return folder ? `/api/v1/workspaces/${encodeURIComponent(folder[1])}/project-folders/${encodeURIComponent(folder[2])}/discussion`
    : `${base(profileId)}/channels/${encodeURIComponent(key)}`
};

function query(params: Record<string, string | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  return q.size > 0 ? `?${q.toString()}` : "";
}

/** Channels with messages the caller can see, newest activity first. */
export async function getDiscussionChannels(profileId: string): Promise<ApiResponse<DiscussionChannel[]>> {
  return apiFetch<DiscussionChannel[]>(`${base(profileId)}/channels`);
}

/** The newest page; or the page before `before`; or (polling) everything at or after `after`. ISO local times. */
export async function getDiscussionThread(
  profileId: string,
  channelKey: string,
  params: { before?: string; after?: string } = {},
): Promise<ApiResponse<DiscussionThread>> {
  return apiFetch<DiscussionThread>(`${channelPath(profileId, channelKey)}${query(params)}`);
}

export async function postDiscussionMessage(
  profileId: string,
  channelKey: string,
  payload: PostDiscussionMessageRequest,
): Promise<ApiResponse<DiscussionMessage>> {
  return apiFetch<DiscussionMessage>(`${channelPath(profileId, channelKey)}/messages`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Your own message only. */
export async function deleteDiscussionMessage(
  profileId: string,
  channelKey: string,
  messageId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${channelPath(profileId, channelKey)}/messages/${encodeURIComponent(messageId)}`, {
    method: "DELETE",
  });
}

export async function markDiscussionRead(profileId: string, channelKey: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${channelPath(profileId, channelKey)}/read`, { method: "POST" });
}

/** Threads: messages that mention you. */
export async function getDiscussionMentions(profileId: string, before?: string): Promise<ApiResponse<DiscussionFeed>> {
  return apiFetch<DiscussionFeed>(`${base(profileId)}/mentions${query({ before })}`);
}

/** Activity: the newest messages across channels you can see. */
export async function getDiscussionActivity(profileId: string, before?: string): Promise<ApiResponse<DiscussionFeed>> {
  return apiFetch<DiscussionFeed>(`${base(profileId)}/activity${query({ before })}`);
}

/** Messages containing the text (2+ characters). */
export async function searchDiscussions(profileId: string, q: string): Promise<ApiResponse<DiscussionFeed>> {
  return apiFetch<DiscussionFeed>(`${base(profileId)}/search${query({ q })}`);
}

/** The dock's unread badge — a project's team channel. */
export async function getProjectDiscussionUnread(
  profileId: string,
  projectId: number,
): Promise<ApiResponse<{ count: number }>> {
  return apiFetch<{ count: number }>(
    `/api/v1/profiles/${encodeURIComponent(profileId)}/projects/${projectId}/discussion/unread`,
  );
}

export function getFolderDiscussionUnread(workspaceId: string, folderId: string) {
  return apiFetch<{ count: number }>(`${channelPath("", `folder:${workspaceId}:${folderId}`)}/unread`)
}
