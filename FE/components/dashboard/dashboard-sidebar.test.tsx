import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import DashboardSidebar from "@/components/dashboard/dashboard-sidebar"

const nav = vi.hoisted(() => ({ pathname: "/hq" }))
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => ({ workspaceId: "ws-1" }) }))
vi.mock("@/lib/hooks/use-pending-client-request-count", () => ({ usePendingClientRequestCount: () => 0 }))
vi.mock("@/lib/hooks/use-client-tree", () => ({
  useClientTree: () => ({ byId: new Map(), loading: false, enabled: true }),
}))
vi.mock("@/lib/hooks/use-last-project", () => ({ useLastProject: () => ({ projectId: null, path: null }) }))
vi.mock("@/components/dashboard/project-tree-panel", () => ({ default: () => <div>Project tree</div> }))

function renderAt(pathname: string) {
  nav.pathname = pathname
  return render(<DashboardSidebar hasFullAccess={false} canManageWorkspace account={<span>Account</span>} />)
}

beforeEach(() => {
  nav.pathname = "/hq"
})

describe("DashboardSidebar", () => {
  it("docks the brand tree beside the rail under Projects, with Browse for phones", () => {
    renderAt("/projects/5")
    expect(screen.getAllByText("Project tree").length).toBeGreaterThan(0)
    expect(screen.getByRole("button", { name: /Browse/ })).toBeInTheDocument()
  })

  it.each(["/hq", "/hq/board-1", "/discussions", "/files", "/trash"])(
    "shows only the rail on %s — no panel and nothing to browse",
    (pathname) => {
      renderAt(pathname)
      expect(screen.queryByText("Project tree")).not.toBeInTheDocument()
      expect(screen.queryByRole("button", { name: /Browse/ })).not.toBeInTheDocument()
      expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument()
    }
  )

  it("takes the logo home to HQ", () => {
    renderAt("/files")
    expect(screen.getAllByTitle("velox.")[0].closest("a")).toHaveAttribute("href", "/hq")
  })
})
