import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import { getProjectProgress } from "@/lib/api"
import type { ClientNode } from "@/lib/hooks/use-client-tree"
import ProjectsOverview from "./projects-overview"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the projects table prints its rows; why the projects past the first 30
// show no progress bar sits behind a (?) after the Progress column's header instead of a footer line.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
const tree = vi.hoisted(() => ({ roots: [] as unknown[] }))
vi.mock("@/lib/hooks/use-client-tree", () => ({
  useClientTree: () => ({ roots: tree.roots, foldersByClient: new Map(), loading: false, enabled: true }),
}))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getProjectProgress: vi.fn() }
})

function brands(count: number): ClientNode[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `Brand ${i + 1}`,
    parentId: null,
    brandFolderId: null,
    children: [],
    raw: { id: i + 1, name: `Brand ${i + 1}` } as ClientNode["raw"],
  }))
}

const HELP = "Progress is shown for the first 30 projects; open a project to see its own."

beforeEach(() => {
  vi.mocked(getProjectProgress).mockReset().mockRejectedValue(new Error("not needed here"))
})

describe("Projects overview — help tip", () => {
  it("past 30 projects, the Progress header's (?) says why the rest have no bar — no footer line", () => {
    tree.roots = brands(31)
    render(<ProjectsOverview workspaceId="ws-1" />)

    // A brand with no campaigns is its own project: its name shows as the project and as the brand.
    expect(screen.getAllByText("Brand 31")).toHaveLength(2)
    expect(screen.getByRole("button", { name: "About Progress" })).toHaveAccessibleDescription(HELP)
    expect(screen.getByText(HELP)).not.toBeVisible()
  })

  it("up to 30 projects, there's nothing to explain", () => {
    tree.roots = brands(3)
    render(<ProjectsOverview workspaceId="ws-1" />)
    expect(screen.getByText("Progress")).toBeVisible()
    expect(screen.queryByRole("button", { name: "About Progress" })).not.toBeInTheDocument()
  })
})
