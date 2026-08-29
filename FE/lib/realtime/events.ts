import type { InvitationStatus, TaskStatusValue, WorkspaceRole } from "@/lib/api";

/**
 * Real-time event contract between the frontend and the backend's Socket.IO
 * gateway. This is the source of truth the backend must emit against —
 * nothing here is guessed at render time, so keep it in sync with whatever
 * the gateway actually sends.
 *
 * Connection:
 *   - Same-origin cookie auth as the REST API (see `lib/socket.ts`) — the
 *     HttpOnly `accessToken` cookie is sent automatically via
 *     `withCredentials`, no token in the handshake payload.
 *   - After connecting, the client emits `workspace:join` with the active
 *     `workspaceId` (see `CLIENT_EVENTS`) so the server can scope broadcasts
 *     to that workspace's room. Every payload below is only ever sent to
 *     members of that room.
 *
 * Self-notifications:
 *   - Every payload carries `actorId` — the user who performed the action.
 *     The client skips showing a toast when `actorId` matches the viewer's
 *     own id, since they already got feedback from the REST call that
 *     triggered it.
 */

export const CLIENT_EVENTS = {
  JOIN_WORKSPACE: "workspace:join",
  LEAVE_WORKSPACE: "workspace:leave",
} as const;

export const SERVER_EVENTS = {
  TASK_CREATED: "task:created",
  TASK_STATUS_CHANGED: "task:status_changed",
  TASK_ASSIGNED: "task:assigned",
  TASK_UNASSIGNED: "task:unassigned",
  INVITATION_CREATED: "invitation:created",
  INVITATION_ACCEPTED: "invitation:accepted",
  INVITATION_DECLINED: "invitation:declined",
  INVITATION_REVOKED: "invitation:revoked",
  MEMBER_ROLE_CHANGED: "member:role_changed",
  MEMBER_REMOVED: "member:removed",
  MEMBER_JOINED: "member:joined",
  CLIENT_CREATED: "client:created",
  CLIENT_UPDATED: "client:updated",
  CLIENT_REMOVED: "client:removed",
} as const;

interface BaseEventPayload {
  workspaceId: string;
  /** The user who performed the action — used to suppress self-notifications. */
  actorId: string;
  actorName: string;
}

export interface TaskCreatedPayload extends BaseEventPayload {
  taskId: string;
  title: string;
}

export interface TaskStatusChangedPayload extends BaseEventPayload {
  taskId: string;
  title: string;
  status: TaskStatusValue;
}

export interface TaskAssignedPayload extends BaseEventPayload {
  taskId: string;
  title: string;
  assigneeId: string;
  assigneeName: string;
}

export interface TaskUnassignedPayload extends BaseEventPayload {
  taskId: string;
  title: string;
}

export interface InvitationCreatedPayload extends BaseEventPayload {
  invitationId: string;
  invitedUserName: string;
  role: WorkspaceRole;
}

export interface InvitationStatusChangedPayload extends BaseEventPayload {
  invitationId: string;
  invitedUserName: string;
  status: InvitationStatus;
}

export interface MemberRoleChangedPayload extends BaseEventPayload {
  memberId: string;
  memberName: string;
  role: WorkspaceRole;
}

export interface MemberRemovedPayload extends BaseEventPayload {
  memberId: string;
  memberName: string;
}

export interface MemberJoinedPayload extends BaseEventPayload {
  memberId: string;
  memberName: string;
}

/** Clients still run on mock data (`lib/mock/clients.ts`) — no backend endpoint yet, so this is not wired up until one exists. */
export interface ClientChangedPayload extends BaseEventPayload {
  clientId: string;
  name: string;
}

export interface ClientToServerEvents {
  [CLIENT_EVENTS.JOIN_WORKSPACE]: (workspaceId: string) => void;
  [CLIENT_EVENTS.LEAVE_WORKSPACE]: (workspaceId: string) => void;
}

export interface ServerToClientEvents {
  [SERVER_EVENTS.TASK_CREATED]: (payload: TaskCreatedPayload) => void;
  [SERVER_EVENTS.TASK_STATUS_CHANGED]: (payload: TaskStatusChangedPayload) => void;
  [SERVER_EVENTS.TASK_ASSIGNED]: (payload: TaskAssignedPayload) => void;
  [SERVER_EVENTS.TASK_UNASSIGNED]: (payload: TaskUnassignedPayload) => void;
  [SERVER_EVENTS.INVITATION_CREATED]: (payload: InvitationCreatedPayload) => void;
  [SERVER_EVENTS.INVITATION_ACCEPTED]: (payload: InvitationStatusChangedPayload) => void;
  [SERVER_EVENTS.INVITATION_DECLINED]: (payload: InvitationStatusChangedPayload) => void;
  [SERVER_EVENTS.INVITATION_REVOKED]: (payload: InvitationStatusChangedPayload) => void;
  [SERVER_EVENTS.MEMBER_ROLE_CHANGED]: (payload: MemberRoleChangedPayload) => void;
  [SERVER_EVENTS.MEMBER_REMOVED]: (payload: MemberRemovedPayload) => void;
  [SERVER_EVENTS.MEMBER_JOINED]: (payload: MemberJoinedPayload) => void;
  [SERVER_EVENTS.CLIENT_CREATED]: (payload: ClientChangedPayload) => void;
  [SERVER_EVENTS.CLIENT_UPDATED]: (payload: ClientChangedPayload) => void;
  [SERVER_EVENTS.CLIENT_REMOVED]: (payload: ClientChangedPayload) => void;
}
