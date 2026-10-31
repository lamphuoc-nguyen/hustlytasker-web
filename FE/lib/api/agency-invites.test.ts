import { beforeEach, describe, expect, it, vi } from "vitest"

import { TASK_ASSIGNEE_SET_EVENT, type TaskAssigneeSet } from "@/lib/task-events"
import { apiFetch } from "./client"
import { getAgencyInvitations, inviteToAgency, revokeAgencyInvitation } from "./profiles"
import { assignTask, bulkAssignTasks, createTask, createTaskBatch } from "./tasks"
import { getAssignableOutsiders } from "./workspaces"

vi.mock("./client", () => ({ apiFetch: vi.fn() }))

beforeEach(() => {
  vi.mocked(apiFetch).mockReset().mockResolvedValue({ code: 200, message: "OK", data: { workspaceId: "ws-from-task" } })
})

describe("agency invitations", () => {
  it("invites through the agency's own route", async () => {
    await inviteToAgency("p/1", { usernameOrEmail: "minh", message: "Hi" })
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/profiles/p%2F1/invitations", {
      method: "POST",
      body: JSON.stringify({ usernameOrEmail: "minh", message: "Hi" }),
    })
  })

  it("lists them, with or without a status", async () => {
    await getAgencyInvitations("p-1")
    expect(apiFetch).toHaveBeenLastCalledWith("/api/v1/profiles/p-1/invitations")
    await getAgencyInvitations("p-1", "PENDING")
    expect(apiFetch).toHaveBeenLastCalledWith("/api/v1/profiles/p-1/invitations?status=PENDING")
  })

  it("revokes one", async () => {
    await revokeAgencyInvitation("p-1", "inv/1")
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/profiles/p-1/invitations/inv%2F1/revoke", { method: "POST" })
  })

  it("reads who else in the agency a folder can assign", async () => {
    await getAssignableOutsiders("ws/1")
    expect(apiFetch).toHaveBeenCalledWith("/api/v1/workspaces/ws%2F1/assignable-outsiders")
  })
})

/** A roster holds only the folder's members, and an assignment can add one: every assigning call says who it went to. */
describe("telling the rosters who a task went to", () => {
  function listen() {
    const heard: TaskAssigneeSet[] = []
    const listener = (event: Event) => heard.push((event as CustomEvent<TaskAssigneeSet>).detail)
    window.addEventListener(TASK_ASSIGNEE_SET_EVENT, listener)
    return { heard, stop: () => window.removeEventListener(TASK_ASSIGNEE_SET_EVENT, listener) }
  }

  it("after assigning one task, in the folder the server says it is in", async () => {
    const { heard, stop } = listen()
    await assignTask("t-1", { assigneeId: "minh", version: 3 })
    stop()
    expect(heard).toEqual([{ workspaceId: "ws-from-task", assigneeId: "minh" }])
  })

  it("after assigning many, and after creating with an assignee", async () => {
    const { heard, stop } = listen()
    await bulkAssignTasks("ws-1", { items: [{ taskId: "t-1", version: 1 }], assigneeId: "minh" })
    await createTask("ws-1", { title: "One", assigneeId: "lan" })
    stop()
    expect(heard).toEqual([
      { workspaceId: "ws-1", assigneeId: "minh" },
      { workspaceId: "ws-1", assigneeId: "lan" },
    ])
  })

  it("once per person for a batch, and not for rows without one", async () => {
    const { heard, stop } = listen()
    await createTaskBatch("ws-1", {
      rows: [
        { title: "A", assigneeId: "minh" },
        { title: "B", assigneeId: "minh" },
        { title: "C" },
      ],
    })
    stop()
    expect(heard).toEqual([{ workspaceId: "ws-1", assigneeId: "minh" }])
  })

  it("says nothing when nobody was assigned, or the call failed", async () => {
    const { heard, stop } = listen()
    await bulkAssignTasks("ws-1", { items: [{ taskId: "t-1", version: 1 }], assigneeId: null })
    await createTask("ws-1", { title: "One" })
    vi.mocked(apiFetch).mockRejectedValue(new Error("refused"))
    await expect(assignTask("t-1", { assigneeId: "minh", version: 3 })).rejects.toThrow("refused")
    stop()
    expect(heard).toEqual([])
  })
})
