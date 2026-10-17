import { beforeEach, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import { ReviewPageBreadcrumb } from "./review-page-breadcrumb"

let search = new URLSearchParams()
vi.mock("next/navigation", () => ({ useSearchParams: () => search }))

beforeEach(() => {
  search = new URLSearchParams()
})

it("keeps the reviewed task's source folder on standalone project navigation", () => {
  search = new URLSearchParams("folderScope=september")
  const page = render(<ReviewPageBreadcrumb clientId={1002} clientName="October only" workspaceId="october" />)
  expect(screen.getByRole("link", { name: "October only" })).toHaveAttribute(
    "href", "/dashboard/projects/1002?folderScope=october"
  )

  page.rerender(<ReviewPageBreadcrumb clientId={1001} clientName="Shared campaign" workspaceId="september" />)
  expect(screen.getByRole("link", { name: "Shared campaign" })).toHaveAttribute(
    "href", "/dashboard/projects/1001?folderScope=september"
  )
})

it("preserves Storage origin instead of exposing a project link when review was opened there", () => {
  search = new URLSearchParams("from=files")
  render(<ReviewPageBreadcrumb clientId={1002} clientName="October only" workspaceId="october" />)
  expect(screen.getByRole("link", { name: "Storage" })).toHaveAttribute("href", "/dashboard/files")
  expect(screen.queryByRole("link", { name: "October only" })).not.toBeInTheDocument()
})
