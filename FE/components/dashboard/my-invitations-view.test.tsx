import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import MyInvitationsView from "./my-invitations-view"

const state = vi.hoisted(() => ({ loading: true }))

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => ({ switchToWorkspace: vi.fn() }) }))
vi.mock("@/lib/hooks/use-my-invitations", () => ({
  useMyInvitations: () => ({
    invitations: [],
    loading: state.loading,
    error: null,
    respondingId: null,
    accept: vi.fn(),
    decline: vi.fn(),
  }),
}))

beforeEach(() => {
  state.loading = true
})

describe("My Invitations — one loading string (WP3.D)", () => {
  it('says "Loading…" once while the list loads; the count waits for the list', () => {
    render(<MyInvitationsView />)
    expect(screen.getAllByText("Loading…")).toHaveLength(1)
    expect(screen.queryByText(/pending invitation/)).toBeNull()
  })

  it("shows the count once the list is in", () => {
    state.loading = false
    render(<MyInvitationsView />)
    expect(screen.getByText("0 pending invitations")).toBeVisible()
    expect(screen.queryByText("Loading…")).toBeNull()
  })
})
