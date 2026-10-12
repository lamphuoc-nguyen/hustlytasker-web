"use client"

import { useEffect } from "react"

import { toast } from "@/components/ui/toast"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { getSocket } from "@/lib/socket"
import {
  CLIENT_EVENTS,
  SERVER_EVENTS,
  type ClientChangedPayload,
  type InvitationCreatedPayload,
  type InvitationStatusChangedPayload,
  type MemberJoinedPayload,
  type MemberRemovedPayload,
  type MemberRoleChangedPayload,
  type TaskAssignedPayload,
  type TaskCreatedPayload,
  type TaskStatusChangedPayload,
  type TaskUnassignedPayload,
} from "@/lib/realtime/events"

/**
 * Connects to the workspace's Socket.IO room and surfaces every CRUD event
 * as a toast. Mount once near the top of the authenticated app (see
 * `DashboardShell`) — it no-ops until both the current user and the active
 * workspace have resolved, and tears the room membership down on unmount.
 */
/**
 * The API has no Socket.IO server yet (see the API's PROJECT_STATE: no WebSocket/SSE infrastructure — the bell polls).
 * Until one exists the client stays off, instead of re-polling `/socket.io` and logging a 404 every second or so.
 */
const REALTIME_ENABLED = process.env.NEXT_PUBLIC_REALTIME_ENABLED === "true"

export function useRealtimeNotifications() {
  const { user } = useCurrentUser()
  const { workspaceId } = useActiveWorkspace()

  useEffect(() => {
    if (!REALTIME_ENABLED || !user || !workspaceId) return

    const currentUserId = user.id
    const socket = getSocket()
    const isSelf = (actorId: string) => actorId === currentUserId

    function onTaskCreated(payload: TaskCreatedPayload) {
      if (isSelf(payload.actorId)) return
      toast.add({
        type: "info",
        title: "New task created",
        description: `${payload.actorName} added "${payload.title}"`,
      })
    }

    function onTaskStatusChanged(payload: TaskStatusChangedPayload) {
      if (isSelf(payload.actorId)) return
      toast.add({
        type: "info",
        title: "Task status updated",
        description: `"${payload.title}" is now ${payload.status}`,
      })
    }

    function onTaskAssigned(payload: TaskAssignedPayload) {
      if (isSelf(payload.actorId)) return
      const forMe = payload.assigneeId === currentUserId
      toast.add({
        type: forMe ? "success" : "info",
        title: forMe ? "You were assigned a task" : "Task assigned",
        description: forMe
          ? `"${payload.title}"`
          : `"${payload.title}" assigned to ${payload.assigneeName}`,
      })
    }

    function onTaskUnassigned(payload: TaskUnassignedPayload) {
      if (isSelf(payload.actorId)) return
      toast.add({
        type: "info",
        title: "Task unassigned",
        description: `"${payload.title}" is back in the queue`,
      })
    }

    function onInvitationCreated(payload: InvitationCreatedPayload) {
      if (isSelf(payload.actorId)) return
      toast.add({
        type: "info",
        title: "Invitation sent",
        description: `${payload.actorName} invited ${payload.invitedUserName} as ${payload.role.toLowerCase()}`,
      })
    }

    function onInvitationStatusChanged(payload: InvitationStatusChangedPayload) {
      if (isSelf(payload.actorId)) return
      const verb =
        payload.status === "ACCEPTED"
          ? "accepted"
          : payload.status === "DECLINED"
            ? "declined"
            : payload.status === "REVOKED"
              ? "revoked"
              : "updated"
      toast.add({
        type: payload.status === "ACCEPTED" ? "success" : "info",
        title: `Invitation ${verb}`,
        description: payload.invitedUserName,
      })
    }

    function onMemberRoleChanged(payload: MemberRoleChangedPayload) {
      if (isSelf(payload.actorId)) return
      toast.add({
        type: "info",
        title: "Member role changed",
        description: `${payload.memberName} is now ${payload.role.toLowerCase()}`,
      })
    }

    function onMemberRemoved(payload: MemberRemovedPayload) {
      if (isSelf(payload.actorId)) return
      toast.add({
        type: "info",
        title: "Member removed",
        description: payload.memberName,
      })
    }

    function onMemberJoined(payload: MemberJoinedPayload) {
      if (isSelf(payload.actorId)) return
      toast.add({
        type: "success",
        title: "New member joined",
        description: payload.memberName,
      })
    }

    function onClientCreated(payload: ClientChangedPayload) {
      if (isSelf(payload.actorId)) return
      toast.add({ type: "info", title: "New client added", description: payload.name })
    }

    function onClientUpdated(payload: ClientChangedPayload) {
      if (isSelf(payload.actorId)) return
      toast.add({ type: "info", title: "Client updated", description: payload.name })
    }

    function onClientRemoved(payload: ClientChangedPayload) {
      if (isSelf(payload.actorId)) return
      toast.add({ type: "info", title: "Client removed", description: payload.name })
    }

    socket.on(SERVER_EVENTS.TASK_CREATED, onTaskCreated)
    socket.on(SERVER_EVENTS.TASK_STATUS_CHANGED, onTaskStatusChanged)
    socket.on(SERVER_EVENTS.TASK_ASSIGNED, onTaskAssigned)
    socket.on(SERVER_EVENTS.TASK_UNASSIGNED, onTaskUnassigned)
    socket.on(SERVER_EVENTS.INVITATION_CREATED, onInvitationCreated)
    socket.on(SERVER_EVENTS.INVITATION_ACCEPTED, onInvitationStatusChanged)
    socket.on(SERVER_EVENTS.INVITATION_DECLINED, onInvitationStatusChanged)
    socket.on(SERVER_EVENTS.INVITATION_REVOKED, onInvitationStatusChanged)
    socket.on(SERVER_EVENTS.MEMBER_ROLE_CHANGED, onMemberRoleChanged)
    socket.on(SERVER_EVENTS.MEMBER_REMOVED, onMemberRemoved)
    socket.on(SERVER_EVENTS.MEMBER_JOINED, onMemberJoined)
    socket.on(SERVER_EVENTS.CLIENT_CREATED, onClientCreated)
    socket.on(SERVER_EVENTS.CLIENT_UPDATED, onClientUpdated)
    socket.on(SERVER_EVENTS.CLIENT_REMOVED, onClientRemoved)

    if (!socket.connected) socket.connect()
    socket.emit(CLIENT_EVENTS.JOIN_WORKSPACE, workspaceId)

    return () => {
      socket.emit(CLIENT_EVENTS.LEAVE_WORKSPACE, workspaceId)
      socket.off(SERVER_EVENTS.TASK_CREATED, onTaskCreated)
      socket.off(SERVER_EVENTS.TASK_STATUS_CHANGED, onTaskStatusChanged)
      socket.off(SERVER_EVENTS.TASK_ASSIGNED, onTaskAssigned)
      socket.off(SERVER_EVENTS.TASK_UNASSIGNED, onTaskUnassigned)
      socket.off(SERVER_EVENTS.INVITATION_CREATED, onInvitationCreated)
      socket.off(SERVER_EVENTS.INVITATION_ACCEPTED, onInvitationStatusChanged)
      socket.off(SERVER_EVENTS.INVITATION_DECLINED, onInvitationStatusChanged)
      socket.off(SERVER_EVENTS.INVITATION_REVOKED, onInvitationStatusChanged)
      socket.off(SERVER_EVENTS.MEMBER_ROLE_CHANGED, onMemberRoleChanged)
      socket.off(SERVER_EVENTS.MEMBER_REMOVED, onMemberRemoved)
      socket.off(SERVER_EVENTS.MEMBER_JOINED, onMemberJoined)
      socket.off(SERVER_EVENTS.CLIENT_CREATED, onClientCreated)
      socket.off(SERVER_EVENTS.CLIENT_UPDATED, onClientUpdated)
      socket.off(SERVER_EVENTS.CLIENT_REMOVED, onClientRemoved)
    }
  }, [user, workspaceId])
}
