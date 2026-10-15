import { describe, expect, it, vi } from "vitest"
import { act, renderHook } from "@testing-library/react"
import { useState } from "react"

import { projectFolderScope, type ProjectViewName } from "@/components/dashboard/project/project-scope"
import { useAddressView } from "@/components/dashboard/project/use-address-view"

// Video review R1 (V08) — wave-1 review fixes: a view switch shows at once and is not flipped back while
// `router.replace` is still on its way; a `?folder=` that names no folder of the project scopes nothing.

/** What ProjectView does: its own view state, following the address, and a switch that only sets its own state. */
function useProjectViewState(requested: ProjectViewName | undefined) {
  const [view, setView] = useState<ProjectViewName>(requested ?? "list")
  const follow = vi.fn((next: ProjectViewName) => setView(next))
  useAddressView(requested, follow)
  return { view, change: (next: ProjectViewName) => setView(next), follow }
}

describe("useAddressView (V08 view switch)", () => {
  it("a switch to Kanban on ?view=list shows Kanban before the new address arrives, and stays there", () => {
    const { result, rerender } = renderHook(({ requested }) => useProjectViewState(requested), {
      initialProps: { requested: "list" as ProjectViewName | undefined },
    })
    act(() => result.current.change("kanban"))
    // Re-render with the OLD props (router.replace is a transition that needs the server).
    rerender({ requested: "list" })
    expect(result.current.view).toBe("kanban")
    // The new props land.
    rerender({ requested: "kanban" })
    expect(result.current.view).toBe("kanban")
  })

  it("follows an address that names another view (Back/Forward, a tree link)", () => {
    const { result, rerender } = renderHook(({ requested }) => useProjectViewState(requested), {
      initialProps: { requested: "kanban" as ProjectViewName | undefined },
    })
    rerender({ requested: "folders" })
    expect(result.current.view).toBe("folders")
    rerender({ requested: "list" })
    expect(result.current.view).toBe("list")
  })

  it("an address that names no view keeps the view on screen", () => {
    const { result, rerender } = renderHook(({ requested }) => useProjectViewState(requested), {
      initialProps: { requested: "kanban" as ProjectViewName | undefined },
    })
    rerender({ requested: undefined })
    expect(result.current.view).toBe("kanban")
  })
})

describe("projectFolderScope (V08 dead folder)", () => {
  const folders = [{ id: "f-x" }, { id: "f-y" }]

  it("no folder, a known folder, and a folder while the list is still loading", () => {
    expect(projectFolderScope(null, true, folders)).toBe("none")
    expect(projectFolderScope("f-x", true, folders)).toBe("open")
    expect(projectFolderScope("f-gone", false, [])).toBe("loading")
  })

  it("a deleted folder, or another project's, is gone once the list has loaded", () => {
    expect(projectFolderScope("f-gone", true, folders)).toBe("gone")
    expect(projectFolderScope("f-x", true, [])).toBe("gone")
  })
})
