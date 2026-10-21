import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import { ApiError, getPortalDocuments, getPortalRequests } from "@/lib/api"
import type { PortalRequestSummary } from "@/lib/api"
import { usePortal } from "@/lib/hooks/use-portal"
import PortalFilesView from "./portal-files-view"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getPortalRequests: vi.fn(), getPortalDocuments: vi.fn() }
})
vi.mock("@/lib/hooks/use-portal", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-portal")>()
  return { ...actual, usePortal: vi.fn() }
})

/** The backend's "this link doesn't include downloads" answer (1171). */
const LINK_UNAVAILABLE = new ApiError(403, "Unavailable", 1171)

function givenFiles(requests: PortalRequestSummary[], documents: "unavailable" | []) {
  vi.mocked(getPortalRequests).mockResolvedValue({ code: 200, message: "OK", data: requests })
  if (documents === "unavailable") vi.mocked(getPortalDocuments).mockRejectedValue(LINK_UNAVAILABLE)
  else
    vi.mocked(getPortalDocuments).mockResolvedValue({ code: 200, message: "OK", data: documents } as unknown as Awaited<
      ReturnType<typeof getPortalDocuments>
    >)
}

beforeEach(() => {
  vi.mocked(usePortal).mockReturnValue({ token: "tok", tasks: [] } as unknown as ReturnType<typeof usePortal>)
})

describe("PortalFilesView — empty states: headline and action printed, the why in a (?) (help tips)", () => {
  it("a link without downloads: what to do stays, why sits behind the (?)", async () => {
    givenFiles([], "unavailable")
    render(<PortalFilesView />)

    expect(await screen.findByText("Files aren't available on this link")).toBeVisible()
    expect(screen.getByText("Ask the team if you need access.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About file access" })).toHaveAccessibleDescription(
      "This link doesn't include file downloads."
    )
    expect(screen.getByText("This link doesn't include file downloads.")).not.toBeVisible()
  })

  it("no requested tasks: the headline and Go to Requests stay, when files show up is in the tip", async () => {
    givenFiles([], [])
    render(<PortalFilesView />)

    expect(await screen.findByText("No requested tasks yet")).toBeVisible()
    expect(screen.getByRole("link", { name: "Go to Requests" })).toBeVisible()
    // WP3.D: built on the design system's Empty, its one action inside it.
    const empty = screen.getByText("No requested tasks yet").closest('[data-slot="empty"]') as HTMLElement
    expect(empty).not.toBeNull()
    expect(within(empty).getByRole("link", { name: "Go to Requests" })).toBeVisible()
    const help = "Files for the work you request show up here once the team accepts the request."
    expect(screen.getByRole("button", { name: "About requested tasks" })).toHaveAccessibleDescription(help)
    expect(screen.getByText(help)).not.toBeVisible()
  })

  it("no files yet: only the headline is printed", async () => {
    givenFiles(
      [
        {
          id: "r1",
          title: "Launch cut",
          status: "ACCEPTED",
          taskId: "t1",
          createdAt: "2026-10-01T10:00:00",
        } as unknown as PortalRequestSummary,
      ],
      []
    )
    render(<PortalFilesView />)

    const [allFiles] = await screen.findAllByRole("button", { name: "All files" })
    fireEvent.click(allFiles)

    expect(await screen.findByText("No files yet")).toBeVisible()
    const help = "Deliverables for your requested tasks appear here once they're cleared for download."
    expect(screen.getByRole("button", { name: "About files" })).toHaveAccessibleDescription(help)
    expect(screen.getByText(help)).not.toBeVisible()
  })
})
