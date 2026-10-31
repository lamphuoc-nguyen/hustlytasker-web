import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { getProfileMembers, getWorkspaceMembers } from "@/lib/api"
import type { ProfileMemberResponse, WorkspaceMemberResponse } from "@/lib/api"
import { notifyTaskAssigneeSet } from "@/lib/task-events"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import { useWorkspaceMembers } from "./use-workspace-members"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getProfileMembers: vi.fn(), getWorkspaceMembers: vi.fn() }
})

const member = (userId: string, assignedOnly = false): WorkspaceMemberResponse =>
  ({ id: `m-${userId}`, userId, workspaceId: "ws-1", role: "MEMBER", joinedAt: "2026-10-01T00:00:00Z", assignedOnly })
const person = (userId: string): ProfileMemberResponse =>
  ({ userId, role: "USER", grantedAt: "2026-10-01T00:00:00Z", username: userId, displayName: userId.toUpperCase(), avatarUrl: null })

beforeEach(() => {
  vi.mocked(getWorkspaceMembers).mockReset().mockResolvedValue(okResponse([member("lan")]))
  vi.mocked(getProfileMembers).mockReset().mockResolvedValue(okResponse([person("lan"), person("minh")]))
})

async function loaded() {
  const hook = renderHook(() => useWorkspaceMembers("p-1", "ws-1"))
  await waitFor(() => expect(hook.result.current.loading).toBe(false))
  return hook
}

describe("useWorkspaceMembers — a task given to someone the roster doesn't hold yet", () => {
  it("reads again, keeping the rows on screen and never showing a load", async () => {
    const { result } = await loaded()
    expect(result.current.members.map((m) => m.userId)).toEqual(["lan"])

    let answer: (value: ReturnType<typeof okResponse<WorkspaceMemberResponse[]>>) => void = () => {}
    vi.mocked(getWorkspaceMembers).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    act(() => notifyTaskAssigneeSet("ws-1", "minh"))

    await waitFor(() => expect(getWorkspaceMembers).toHaveBeenCalledTimes(2))
    expect(result.current.loading).toBe(false)
    expect(result.current.members.map((m) => m.userId)).toEqual(["lan"])

    await act(async () => answer(okResponse([member("lan"), member("minh", true)])))

    await waitFor(() => expect(result.current.members.map((m) => m.displayName)).toEqual(["LAN", "MINH"]))
    expect(result.current.members[1].assignedOnly).toBe(true)
    expect(result.current.loading).toBe(false)
  })

  it("leaves it alone for someone it already holds, and for another folder", async () => {
    await loaded()
    act(() => notifyTaskAssigneeSet("ws-1", "lan"))
    act(() => notifyTaskAssigneeSet("ws-2", "minh"))
    expect(getWorkspaceMembers).toHaveBeenCalledTimes(1)
  })

  it("keeps the rows, and shows no error, when that second read fails", async () => {
    const { result } = await loaded()
    vi.mocked(getWorkspaceMembers).mockRejectedValue(new Error("nope"))
    act(() => notifyTaskAssigneeSet("ws-1", "minh"))

    await waitFor(() => expect(getWorkspaceMembers).toHaveBeenCalledTimes(2))
    await act(async () => {})
    expect(result.current.members.map((m) => m.userId)).toEqual(["lan"])
    expect(result.current.error).toBeNull()
  })

  it("still shows a load when the folder changes", async () => {
    const { result, rerender } = renderHook(({ folder }) => useWorkspaceMembers("p-1", folder), {
      initialProps: { folder: "ws-1" },
    })
    await waitFor(() => expect(result.current.loading).toBe(false))

    vi.mocked(getWorkspaceMembers).mockReturnValue(new Promise(() => {}))
    rerender({ folder: "ws-2" })
    await waitFor(() => expect(result.current.loading).toBe(true))
  })
})
