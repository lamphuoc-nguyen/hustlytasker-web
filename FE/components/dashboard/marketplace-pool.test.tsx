import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { TaskListItemResponse } from "@/lib/api"
import { MarketplacePool } from "./marketplace-pool"

function card(id: string): TaskListItemResponse {
  return { id, title: `Task ${id}`, type: "Short form", deadline: null, jobPriceUSD: null } as TaskListItemResponse
}

function pool(overrides: Partial<Parameters<typeof MarketplacePool>[0]> = {}) {
  return (
    <MarketplacePool
      loading={false}
      tasks={[card("a"), card("b")]}
      total={2}
      hasMore={false}
      onShowMore={vi.fn()}
      claimingId={null}
      onPass={vi.fn()}
      onClaim={vi.fn()}
      {...overrides}
    />
  )
}

describe("MarketplacePool (BUG-S3-015)", () => {
  it("counts everything that is open to claim, not just the cards on screen", () => {
    render(pool({ total: 31, hasMore: true }))
    expect(screen.getByText("31 open")).toBeInTheDocument()
    expect(screen.getAllByRole("button", { name: "Claim" })).toHaveLength(2)
  })

  it("offers 'Show more' while cards are left, and asks for them", () => {
    const onShowMore = vi.fn()
    render(pool({ total: 31, hasMore: true, onShowMore }))
    fireEvent.click(screen.getByRole("button", { name: "Show more" }))
    expect(onShowMore).toHaveBeenCalledTimes(1)
  })

  it("has no 'Show more' once every card is on screen", () => {
    render(pool({ total: 2, hasMore: false }))
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument()
  })

  it("keeps the cards and says Loading on the button while more are read", () => {
    render(pool({ loading: true, total: 31, hasMore: true }))
    expect(screen.getAllByRole("button", { name: "Claim" })).toHaveLength(2)
    expect(screen.getByRole("button", { name: "Loading…" })).toBeDisabled()
    expect(screen.getByText("31 open")).toBeInTheDocument()
  })

  it("falls back to the cards it has while the total is unknown", () => {
    render(pool({ total: null }))
    expect(screen.getByText("2 open")).toBeInTheDocument()
  })

  it("says so when nothing is left to claim", () => {
    render(pool({ tasks: [], total: 0 }))
    expect(screen.getByText(/Nothing left to claim right now/)).toBeInTheDocument()
  })
})
