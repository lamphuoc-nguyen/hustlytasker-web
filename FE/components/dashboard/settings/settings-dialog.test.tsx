import { useState } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import SettingsDialog, { type SettingsAccess, type SettingsSection } from "@/components/dashboard/settings/settings-dialog"

const nav = vi.hoisted(() => ({ pathname: "/tasks" }))
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock("@/lib/hooks/use-my-invitations", () => ({ useMyInvitations: () => ({ invitations: [{}, {}] }) }))

// Each section's page view, stood in for — the dialog's job is which one shows, not what's in it. The stand-ins link
// with plain <a>: what the dialog intercepts is the anchor a <Link> renders, and a real <Link> would need the app router.
/* eslint-disable @next/next/no-html-link-for-pages */
vi.mock("@/components/dashboard/profile-settings", () => ({ default: () => <h1>Profile view</h1> }))
vi.mock("@/components/dashboard/notifications-view", () => ({
  default: () => (
    <div>
      <h1>Notifications view</h1>
      <a href="/notifications/preferences">Preferences</a>
      <a href="/projects/5">Project page</a>
    </div>
  ),
}))
vi.mock("@/components/dashboard/notification-preferences-view", () => ({ default: () => <h1>Preferences view</h1> }))
vi.mock("@/components/dashboard/my-invitations-view", () => ({ default: () => <h1>My invitations view</h1> }))
vi.mock("@/components/dashboard/availability-view", () => ({ default: () => <h1>Availability view</h1> }))
vi.mock("@/components/dashboard/workspace-settings-view", () => ({
  default: ({ initialTab }: { initialTab?: string }) => <h1>Agency view · {initialTab ?? "general"}</h1>,
}))
vi.mock("@/components/dashboard/team-settings-view", () => ({ default: () => <h1>Team view</h1> }))
vi.mock("@/components/dashboard/members-view", () => ({
  default: () => (
    <div>
      <h1>Members view</h1>
      <a href="/invitations">Pending invitations</a>
      <a href="/settings/workspace?tab=team">Team permissions</a>
    </div>
  ),
}))
vi.mock("@/components/dashboard/invitations-view", () => ({ default: () => <h1>Invitations view</h1> }))
vi.mock("@/components/dashboard/billing-view", () => ({ default: () => <h1>Billing view</h1> }))
vi.mock("@/components/dashboard/audit-log-view", () => ({ default: () => <h1>Audit view</h1> }))
vi.mock("@/components/dashboard/salary-view", () => ({ default: () => <h1>Salary view</h1> }))
vi.mock("@/components/dashboard/reports/reports-view", () => ({
  default: ({ tab }: { tab: string }) => <h1>Reports view · {tab}</h1>,
}))
vi.mock("@/components/dashboard/tasks-view", () => ({ default: () => <h1>Task board view</h1> }))
vi.mock("@/components/dashboard/task-requests-view", () => ({ default: () => <h1>Task requests view</h1> }))
vi.mock("@/components/dashboard/team-performance-view", () => ({ default: () => <h1>Team performance view</h1> }))
vi.mock("@/components/dashboard/clients-view", () => ({
  default: () => (
    <div>
      <h1>Brands view</h1>
      <a href="/files?folder=f-9">Brand files</a>
    </div>
  ),
}))
vi.mock("@/components/dashboard/files-view", () => ({
  default: ({ initialFolderId, fill }: { initialFolderId?: string; fill?: boolean }) => (
    <h1>
      Files view · {initialFolderId ?? "root"}
      {fill ? " · fill" : ""}
    </h1>
  ),
}))
vi.mock("@/components/dashboard/calendar-view", () => ({ default: () => <h1>Calendar view</h1> }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => ({ workspaceId: "ws-1" }) }))
vi.mock("@/lib/hooks/use-pending-client-request-count", () => ({
  usePendingClientRequestCount: (_ws: string | null, enabled: boolean) => (enabled ? 3 : 0),
}))
vi.mock("@/components/dashboard/admin-only-gate", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

const member: SettingsAccess = { hasFullAccess: false, canManageWorkspace: false, isTeamAdmin: false }
const admin: SettingsAccess = { hasFullAccess: false, canManageWorkspace: true, isTeamAdmin: false }

/** Renders the dialog the way the shell does: it owns the section and hands changes back. */
function Harness({ start, access, onClose }: { start: SettingsSection; access: SettingsAccess; onClose?: () => void }) {
  const [section, setSection] = useState<SettingsSection | null>(start)
  return (
    <SettingsDialog
      section={section}
      onSectionChange={setSection}
      onClose={() => {
        setSection(null)
        onClose?.()
      }}
      access={access}
    />
  )
}

/** A row of the list by its exact label — a trailing count (My invitations) allowed. */
const row = (name: string) => screen.queryByRole("button", { name: new RegExp(`^${name}\\s*(\\d+)?$`) })

beforeEach(() => {
  nav.pathname = "/tasks"
})

describe("SettingsDialog", () => {
  it("opens on General — the profile — with the account's and the agency's pages listed", () => {
    render(<Harness start="general" access={admin} />)
    expect(screen.getByRole("heading", { name: "Profile view" })).toBeInTheDocument()
    for (const name of ["General", "Notifications", "My invitations", "Availability", "Agency settings", "Team", "Team members", "Billing"]) {
      expect(row(name)).toBeInTheDocument()
    }
  })

  it("shows the agency-admin pages only to someone who can open them", () => {
    const adminOnly = [
      "Task requests",
      "Team performance",
      "Brands",
      "Files",
      "Invitations",
      "Audit log",
      "Salary & payroll",
      "Reports & analytics",
    ]
    const { unmount } = render(<Harness start="general" access={admin} />)
    for (const name of adminOnly) expect(row(name)).toBeInTheDocument()
    unmount()

    render(<Harness start="general" access={member} />)
    for (const name of adminOnly) expect(row(name)).not.toBeInTheDocument()
    // Everyone has a task board and a calendar.
    expect(row("Task board")).toBeInTheDocument()
    expect(row("Calendar")).toBeInTheDocument()
  })

  it("holds the workspace's work pages too, with the requests inbox counted", () => {
    render(<Harness start="general" access={admin} />)
    expect(row("Task requests")).toHaveTextContent("3")
    fireEvent.click(row("Task board")!)
    expect(screen.getByRole("heading", { name: "Task board view" })).toBeInTheDocument()
  })

  it("opens Files at the folder a link names, sized to the modal", () => {
    render(<Harness start="brands" access={admin} />)
    fireEvent.click(screen.getByRole("link", { name: "Brand files" }))
    expect(screen.getByRole("heading", { name: "Files view · f-9 · fill" })).toBeInTheDocument()
    expect(row("Files")).toHaveAttribute("aria-current", "page")
  })

  it("lets a team admin into the audit log", () => {
    render(<Harness start="general" access={{ ...member, isTeamAdmin: true }} />)
    expect(row("Audit log")).toBeInTheDocument()
    expect(row("Salary & payroll")).not.toBeInTheDocument()
  })

  it("switches section from the list", () => {
    render(<Harness start="general" access={admin} />)
    fireEvent.click(row("Billing")!)
    expect(screen.getByRole("heading", { name: "Billing view" })).toBeInTheDocument()
    expect(row("Billing")).toHaveAttribute("aria-current", "page")
  })

  it("counts invitations waiting on the account beside My invitations", () => {
    render(<Harness start="general" access={member} />)
    expect(row("My invitations")).toHaveTextContent("2")
  })

  it("follows a link to another section inside the modal instead of leaving the page", () => {
    render(<Harness start="notifications" access={member} />)
    const click = fireEvent.click(screen.getByRole("link", { name: "Preferences" }))
    expect(click).toBe(false) // default prevented: no navigation
    expect(screen.getByRole("heading", { name: "Preferences view" })).toBeInTheDocument()
    // Preferences belongs to Notifications' row.
    expect(row("Notifications")).toHaveAttribute("aria-current", "page")
  })

  it("carries a link's tab into the section it opens", () => {
    render(<Harness start="members" access={admin} />)
    fireEvent.click(screen.getByRole("link", { name: "Team permissions" }))
    expect(screen.getByRole("heading", { name: "Agency view · team" })).toBeInTheDocument()
  })

  it("lets any other link navigate as usual", () => {
    render(<Harness start="notifications" access={member} />)
    const click = fireEvent.click(screen.getByRole("link", { name: "Project page" }))
    expect(click).toBe(true)
  })

  it("closes once the page behind it changes", () => {
    const onClose = vi.fn()
    const { rerender } = render(<Harness start="notifications" access={member} onClose={onClose} />)
    nav.pathname = "/projects/5"
    rerender(<Harness start="notifications" access={member} onClose={onClose} />)
    expect(onClose).toHaveBeenCalled()
  })
})
