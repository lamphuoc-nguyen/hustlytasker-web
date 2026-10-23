import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import { getUsage } from "@/lib/api"
import ActionItemsView from "./action-items-view"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): Billing & storage prints its title, the figures and the state line; what
// the section is for sits behind the (?) after the title.

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/action-items",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    workspaceId: "ws-1",
    workspaceRole: "OWNER",
    profile: { id: "p-1", name: "Northstar", role: "OWNER" },
    loading: false,
  }),
}))
vi.mock("@/lib/hooks/use-my-invitations", () => ({ useMyInvitations: () => ({ invitations: [] }) }))
vi.mock("@/lib/hooks/use-notifications", () => ({ useNotifications: () => ({ unreadCount: 0 }) }))
vi.mock("@/lib/hooks/use-pending-client-request-count", () => ({ usePendingClientRequestCount: () => 0 }))
vi.mock("@/components/dashboard/task-requests-view", () => ({ default: () => null }))
vi.mock("@/components/dashboard/my-invitations-view", () => ({ default: () => null }))
vi.mock("@/components/dashboard/notifications-view", () => ({ default: () => null }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getUsage: vi.fn() }
})

describe("Action Items › Billing & storage — help tip", () => {
  it("moves the section's subtitle into the (?) after its title; figures and state stay printed", async () => {
    vi.mocked(getUsage).mockResolvedValue({
      code: 200,
      message: "OK",
      data: { storageUsedBytes: 1024, storageLimitBytes: 1024 * 1024 * 1024 },
    } as never)
    render(<ActionItemsView section="billing" />)

    expect(await screen.findByText("Nothing needs your attention.")).toBeVisible()
    expect(screen.getByRole("heading", { name: "Billing & storage" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Billing & storage" })).toHaveAccessibleDescription(
      "Payment issues and storage warnings."
    )
    expect(screen.getByText("Payment issues and storage warnings.")).not.toBeVisible()
  })
})
