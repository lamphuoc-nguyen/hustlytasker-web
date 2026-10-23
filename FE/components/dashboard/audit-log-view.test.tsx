import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import {
  getTeamAuditActionTypes,
  getTeamAuditActors,
  getTeamAuditLogs,
  getWorkspaceAuditActionTypes,
  getWorkspaceAuditActors,
  getWorkspaceAuditLogs,
} from "@/lib/api"
import type { AuditLogResponse, PageResponse } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import AuditLogView, { auditScopeText } from "./audit-log-view"

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Velox Studio", role: "OWNER" },
    workspaces: [{ id: "ws-1", name: "Main agency" }],
    workspaceId: "ws-1",
    workspaceRole: "OWNER",
    loading: false,
    error: null,
    reload: () => {},
  }),
}))

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getTeamAuditActionTypes: vi.fn(),
    getTeamAuditActors: vi.fn(),
    getTeamAuditLogs: vi.fn(),
    getWorkspaceAuditActionTypes: vi.fn(),
    getWorkspaceAuditActors: vi.fn(),
    getWorkspaceAuditLogs: vi.fn(),
  }
})

function emptyPage(): PageResponse<AuditLogResponse> {
  return { content: [], totalElements: 0, totalPages: 0, number: 0, size: 25, first: true, last: true, empty: true }
}

beforeEach(() => {
  for (const fn of [getTeamAuditActionTypes, getTeamAuditActors, getWorkspaceAuditActionTypes, getWorkspaceAuditActors]) {
    vi.mocked(fn).mockReset().mockResolvedValue(okResponse([]))
  }
  vi.mocked(getTeamAuditLogs).mockReset().mockResolvedValue(okResponse(emptyPage()))
  vi.mocked(getWorkspaceAuditLogs).mockReset().mockResolvedValue(okResponse(emptyPage()))
})

describe("AuditLogView — what the log covers is the title's tip", () => {
  it("tips the team log's scope, follows the scope switch, and keeps the empty state printed", async () => {
    render(<AuditLogView />)

    const tip = screen.getByRole("button", { name: "About Activity log" })
    expect(tip).toHaveAccessibleDescription(auditScopeText("team"))
    expect(screen.getByText(auditScopeText("team"))).not.toBeVisible()
    expect(await screen.findByText("Nothing has been logged for this agency yet.")).toBeVisible()

    // The scope switch is the shared SegmentedToggle, a radio group (WP3.F, D12).
    fireEvent.click(screen.getByRole("radio", { name: "This folder" }))
    expect(screen.getByRole("button", { name: "About Activity log" })).toHaveAccessibleDescription(
      auditScopeText("workspace")
    )
    expect(await screen.findByText("Nothing has been logged for this folder yet.")).toBeVisible()
    // The scope stays printed above the title.
    expect(screen.getByText("Velox Studio · Main agency")).toBeVisible()
  })
})
