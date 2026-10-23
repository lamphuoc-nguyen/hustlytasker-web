import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import type { ApiResponse, UserResponse } from "@/lib/api"
import { ApiError, getCurrentUser, logoutAllDevices } from "@/lib/api"
import { createTaskDraftKey, writeCreateTaskDraft } from "@/lib/create-task-draft"
import SignOutEverywhereCard from "./sign-out-everywhere-card"

const replace = vi.fn()

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getCurrentUser: vi.fn(), logoutAllDevices: vi.fn() }
})

vi.mock("@/lib/socket", () => ({ disconnectSocket: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }))

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

function draftKey(userId: string, workspaceId: string) {
  return createTaskDraftKey({ userId, workspaceId, form: "several", context: "global" })!
}

beforeEach(() => {
  localStorage.clear()
  replace.mockReset()
  vi.mocked(getCurrentUser).mockReset().mockResolvedValue(ok({ id: "u-1" } as UserResponse))
  vi.mocked(logoutAllDevices).mockReset().mockResolvedValue(ok(null))
})

describe("SignOutEverywhereCard — help tip", () => {
  it("keeps what the card is for behind the title's (?); the confirmation stays in view", () => {
    const about = "Signed in somewhere you no longer use? Sign out of every device at once, including this one."
    render(<SignOutEverywhereCard />)

    expect(screen.getByRole("heading", { name: "Sessions" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Sessions" })).toHaveAccessibleDescription(about)
    expect(screen.getByText(about)).not.toBeVisible()

    fireEvent.click(screen.getByRole("button", { name: "Sign out of all devices" }))
    expect(screen.getByText("Sign out of all devices? You'll need to sign in again here too.")).toBeVisible()
  })
})

describe("SignOutEverywhereCard (VQ-20)", () => {
  it("clears the signed-in user's create-task drafts on sign-out, and nobody else's", async () => {
    writeCreateTaskDraft(draftKey("u-1", "ws-1"), { names: "QA" }, "global", Date.now())
    writeCreateTaskDraft(draftKey("u-1", "ws-2"), { names: "QA" }, "global", Date.now())
    writeCreateTaskDraft(draftKey("u-2", "ws-1"), { names: "QA" }, "global", Date.now())
    render(<SignOutEverywhereCard />)

    fireEvent.click(screen.getByRole("button", { name: "Sign out of all devices" }))
    fireEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }))
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"))

    expect(localStorage.getItem(draftKey("u-1", "ws-1"))).toBeNull()
    expect(localStorage.getItem(draftKey("u-1", "ws-2"))).toBeNull()
    expect(localStorage.getItem(draftKey("u-2", "ws-1"))).not.toBeNull()
  })

  it("explains a failure in English, never with the backend's Vietnamese message", async () => {
    vi.mocked(logoutAllDevices).mockRejectedValue(new ApiError(500, "Lỗi hệ thống"))
    render(<SignOutEverywhereCard />)

    fireEvent.click(screen.getByRole("button", { name: "Sign out of all devices" }))
    fireEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }))

    expect(await screen.findByText("Couldn't sign you out. Please try again.")).toBeInTheDocument()
    expect(screen.queryByText("Lỗi hệ thống")).not.toBeInTheDocument()
    expect(replace).not.toHaveBeenCalled()
  })
})
