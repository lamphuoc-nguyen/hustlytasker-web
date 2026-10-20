import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import type { TaskProjectFiles } from "@/lib/api"
import { downloadTaskHandoffPackage, getTaskProjectFiles } from "@/lib/api"
import ProjectFilePanel from "@/components/dashboard/review/project-file-panel"

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getTaskProjectFiles: vi.fn(),
  downloadTaskHandoffPackage: vi.fn(async () => undefined),
}))

function files(overrides: Partial<TaskProjectFiles> = {}): TaskProjectFiles {
  return { files: [], notes: "", links: [], handoffUpdatedAt: null, handoffUpdatedById: null, canEdit: true, ...overrides }
}

const ABOUT = "Back up the editing project so anyone on the team can pick this edit up."
const DROP =
  "Drop the Premiere, After Effects, Resolve, Photoshop or Illustrator project for this deliverable — or a zip of the project folder. Every upload keeps the previous one as a backup."
const LINKS = "Link anything else the next editor needs — music, graphics, a whole shoot folder."

describe("ProjectFilePanel — the task view's Project file tab", () => {
  it("names each section and keeps its description behind the section's (?)", async () => {
    vi.mocked(getTaskProjectFiles).mockResolvedValue({ code: 200, message: "OK", data: files() })
    render(<ProjectFilePanel taskId="task-1" taskTitle="Launch cut" members={[]} />)

    expect(await screen.findByRole("heading", { name: "Project file" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Project file" })).toHaveAccessibleDescription(`${ABOUT} ${DROP}`)
    expect(screen.getByText(ABOUT, { exact: false })).not.toBeVisible()
    expect(screen.getByText("Team only")).toBeVisible()

    // The drop zone keeps its call to action; the format hint moved to the section's (?).
    expect(screen.getByText("Back up the project file")).toBeVisible()
    expect(screen.getByRole("button", { name: "Choose file" })).toBeVisible()

    expect(screen.getByRole("button", { name: "About Linked footage" })).toHaveAccessibleDescription(LINKS)
    expect(screen.getByText(LINKS)).not.toBeVisible()
    expect(screen.getByText("No links yet.")).toBeVisible()

    expect(screen.getByRole("button", { name: "About the handoff package" })).toHaveAccessibleDescription(
      "Project file, footage and notes in one zip."
    )
    expect(screen.getByText("Project file, footage and notes in one zip.")).not.toBeVisible()
  })

  it("a (?) next to the handoff button never starts the download; the button still does", async () => {
    vi.mocked(getTaskProjectFiles).mockResolvedValue({ code: 200, message: "OK", data: files({ canEdit: false }) })
    render(<ProjectFilePanel taskId="task-1" taskTitle="Launch cut" members={[]} />)

    fireEvent.click(await screen.findByRole("button", { name: "About the handoff package" }))
    expect(downloadTaskHandoffPackage).not.toHaveBeenCalled()
    // A reader has no drop zone, and the empty states stay printed.
    expect(screen.queryByText("Back up the project file")).not.toBeInTheDocument()
    expect(screen.getByText("No project file backed up yet.")).toBeVisible()
    expect(screen.getByText("No notes yet.")).toBeVisible()

    fireEvent.click(screen.getByRole("button", { name: "Download handoff package" }))
    await waitFor(() => expect(downloadTaskHandoffPackage).toHaveBeenCalledWith("task-1", "Launch cut - handoff.zip"))
  })
})
