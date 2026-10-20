import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import type { PortalTask } from "@/lib/api"
import { DEFAULT_PORTAL_APPEARANCE } from "@/lib/portal-appearance"
import PortalPreviewDialog from "./portal-preview-dialog"
import PortalPreviewReview from "./portal-preview-review"

const BRAND = { id: 7, name: "Northstar", parentId: null, children: [], raw: { acceptsRequests: true } }

vi.mock("@/lib/hooks/use-client-tree", () => ({
  useClientTree: () => ({ roots: [BRAND], byId: new Map([[7, BRAND]]) }),
}))
vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => ({ profile: null }) }))

const TOOLS_HELP = "The tools a client gets on this link. Compare needs a link that shows every version."

const SAMPLE: PortalTask = {
  id: "s1",
  title: "Campaign main video",
  status: "AWAITING_REVIEW",
  needsYourAction: true,
  deadline: null,
  productLink: null,
  clientFeedback: null,
  clientReviewedAt: null,
  workspaceId: "sample",
  clientId: 7,
  deliverable: null,
}

describe("PortalPreviewDialog — the sample banner (help tips)", () => {
  it("prints which link it's shown as, with the 'not live' note behind a (?)", () => {
    render(
      <PortalPreviewDialog open onOpenChange={vi.fn()} defaultClientId={7} appearance={DEFAULT_PORTAL_APPEARANCE} />
    )

    expect(screen.getByText("Preview · sample content, shown as an Approver link.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About this preview" })).toHaveAccessibleDescription(
      "This is not a live client session — nothing here is sent or saved."
    )
    expect(screen.getByText("This is not a live client session — nothing here is sent or saved.")).not.toBeVisible()
    // The dialog's own one-line subtitle stays.
    expect(screen.getByText("Sample content — nothing here is live.")).toBeVisible()
  })
})

describe("PortalPreviewReview — what a link's tools are (help tips)", () => {
  it("puts what the review tools are behind a (?) after them on a link that can comment", () => {
    render(<PortalPreviewReview task={SAMPLE} projectName="Northstar" role="APPROVER" onBack={vi.fn()} />)

    expect(screen.getByRole("button", { name: "About the review tools" })).toHaveAccessibleDescription(TOOLS_HELP)
    expect(screen.getByText(TOOLS_HELP)).not.toBeVisible()
  })

  it("keeps a Viewer link's limits printed — they are its state", () => {
    render(<PortalPreviewReview task={SAMPLE} projectName="Northstar" role="VIEWER" onBack={vi.fn()} />)

    expect(screen.queryByRole("button", { name: "About the review tools" })).toBeNull()
    expect(screen.getByText("A Viewer link only watches — no comment, section, drawing or compare.")).toBeVisible()
    expect(screen.getByText("A Viewer link reads comments but can't write any.")).toBeVisible()
    expect(screen.getByText("A Viewer link can't approve or ask for changes.")).toBeVisible()
  })

  it("the (?) beside the tools doesn't press a tool", () => {
    render(<PortalPreviewReview task={SAMPLE} projectName="Northstar" role="COMMENTER" onBack={vi.fn()} />)

    const tip = screen.getByRole("button", { name: "About the review tools" })
    fireEvent.pointerDown(tip, { pointerType: "touch" })
    fireEvent.click(tip)
    expect(screen.queryByRole("status")).toBeNull()
  })
})
