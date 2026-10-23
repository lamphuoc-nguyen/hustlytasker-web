import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { getProjectAccess } from "@/lib/api"
import type { ProjectAccessResponse } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import ProjectAccessCheck from "./project-access-check"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): "What can the team do here?" prints the toggle, the answers and the
// values they depend on; what the check is and where Sending's rules live sit behind the (?) next to the toggle.

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getProjectAccess: vi.fn() }
})

const MEMBERS = [
  { userId: "u-ed", role: "MEMBER", username: "qa-editor", displayName: "QA Editor", avatarUrl: null },
] as WorkspaceMemberRow[]

const ANSWER: ProjectAccessResponse = {
  clientId: 12,
  taskId: null,
  taskTitle: null,
  taskAssigneeId: null,
  extendedEditorPermissions: true,
  supervisorReviewEveryRound: false,
  taskSentToClientBefore: false,
  members: [
    {
      userId: "u-ed",
      workspaceRole: "MEMBER",
      profileRole: "USER",
      answers: [{ capability: "OPEN_PROJECT", verdict: "ALLOWED", reason: "WORKSPACE_ADMIN" }],
    },
  ],
}

const ABOUT = "Check one person against this project — the server answers, so it holds for what they can actually do."
const SAME_CHECK =
  "Each line is the answer of the same check the endpoint runs — not a copy of the rules kept in this screen. Nobody is signed in as anyone: this reports what the server would decide."

beforeEach(() => {
  vi.mocked(getProjectAccess).mockReset().mockResolvedValue({ code: 200, message: "OK", data: ANSWER })
})

function renderCheck() {
  return render(<ProjectAccessCheck workspaceId="ws-1" projectId={12} members={MEMBERS} tasks={[]} />)
}

describe("Access check — help tip", () => {
  it("collapsed: only the toggle and its (?) — the explanation is in the tip", () => {
    renderCheck()
    const toggle = screen.getByRole("button", { name: "What can the team do here?" })
    expect(toggle).toHaveAttribute("aria-expanded", "false")
    const tip = screen.getByRole("button", { name: "About the access check" })
    expect(tip).toHaveAccessibleDescription(expect.stringContaining(ABOUT))
    expect(tip).toHaveAccessibleDescription(expect.stringContaining(SAME_CHECK))
    expect(tip).toHaveAccessibleDescription(expect.stringContaining("Sending follows Folder settings → Team permissions"))
    expect(screen.getByText(ABOUT, { exact: false })).not.toBeVisible()
  })

  it("open: the answers and the settings' values stay printed; the long explanation does not", async () => {
    renderCheck()
    fireEvent.click(screen.getByRole("button", { name: "What can the team do here?" }))

    expect(await screen.findByText("Open this project")).toBeVisible()
    const values = screen.getByText(/In the agency: User\./)
    expect(values).toBeVisible()
    expect(values).toHaveTextContent("Extended editor permissions: on · Supervisor review every round: off")
    expect(screen.getByText(SAME_CHECK, { exact: false })).not.toBeVisible()
    // The (?) doesn't toggle the section.
    fireEvent.click(screen.getByRole("button", { name: "About the access check" }))
    expect(screen.getByRole("button", { name: "What can the team do here?" })).toHaveAttribute("aria-expanded", "true")
  })
})
