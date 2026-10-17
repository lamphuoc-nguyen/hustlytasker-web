import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import WorkspaceSwitcher from "./workspace-switcher"

const push = vi.fn()
const selectTeam = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => ({
  profile: { id: "a", name: "Hustly Team" }, profiles: [{ id: "a", name: "Hustly Team" }, { id: "b", name: "Phúc stu" }],
  loading: false, selectTeam,
}) }))
beforeEach(() => { push.mockReset(); selectTeam.mockReset().mockResolvedValue(undefined) })
describe("header workspace switcher", () => {
  it("switches teams from the header then opens Global View", async () => {
    render(<WorkspaceSwitcher />)
    fireEvent.click(screen.getByRole("button", { name: "Switch workspace: Hustly Team" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Phúc stu" }))
    await waitFor(() => expect(selectTeam).toHaveBeenCalledWith("b"))
    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/tasks"))
  })
  it("creates a team workspace from the same header without showing monthly folders", async () => {
    const create = vi.fn()
    render(<WorkspaceSwitcher onCreateWorkspace={create} />)
    fireEvent.click(screen.getByRole("button", { name: "Switch workspace: Hustly Team" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: "Create workspace" }))
    expect(create).toHaveBeenCalledOnce()
    expect(selectTeam).not.toHaveBeenCalled()
  })
})
